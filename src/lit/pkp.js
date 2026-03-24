/**
 * Lit Protocol PKP - Programmable Key Pair
 * Creates/secures user wallets. When LIT_ENABLED + ETHEREUM_PRIVATE_KEY:
 * mints real PKP for signing. Otherwise creates placeholder for schema.
 * No React/1inch swaps - signing only when real trades enabled.
 */

const config = require('../../config/constants');
const User = require('../models/User');

let litClient = null;

async function connect() {
  if (!config.LIT_ENABLED || !config.ETHEREUM_PRIVATE_KEY) return null;
  try {
    const { LitNodeClient } = require('@lit-protocol/lit-node-client');
    const { LIT_NETWORK } = require('@lit-protocol/constants');
    litClient = new LitNodeClient({ litNetwork: LIT_NETWORK.DatilTest || config.LIT_NETWORK });
    await litClient.connect();
    return litClient;
  } catch (e) {
    console.warn('[Lit] SDK not available:', e.message);
    return null;
  }
}

async function disconnect() {
  if (litClient) {
    await litClient.disconnect();
    litClient = null;
  }
}

/**
 * Create PKP wallet for user. When Lit configured: mints real PKP.
 * Otherwise: creates placeholder (address, pkpTokenId) for schema.
 */
async function createWalletForUser(telegramId) {
  const user = await User.findByTelegramId(telegramId);
  if (!user) throw new Error('User not found');
  if (user.litWallet) return user.litWallet;

  let litWallet = null;
  if (config.LIT_ENABLED && config.ETHEREUM_PRIVATE_KEY) {
    if (!litClient) await connect();
    if (litClient) {
      try {
        const { LitContracts } = require('@lit-protocol/contracts-sdk');
        const ethers = require('ethers');
        const signer = new ethers.Wallet(config.ETHEREUM_PRIVATE_KEY);
        const contracts = new LitContracts({ signer });
        await contracts.connect();
        const authMethod = {
          authMethodType: 10,
          accessToken: JSON.stringify({ telegramId: String(telegramId) }),
        };
        const { pkpTokenId, pkpPublicKey } = await contracts.mintWithAuth({
          authMethod,
          scopes: [1],
        });
        const address = pkpPublicKey ? `0x${String(pkpPublicKey).slice(-40)}` : null;
        litWallet = { pkpTokenId: String(pkpTokenId), pkpPublicKey, address };
      } catch (e) {
        console.warn('[Lit] Mint failed, using placeholder:', e.message);
      }
    }
  }

  if (!litWallet) {
    // Placeholder for schema - no real PKP without Lit setup
    const hex = Buffer.from(`smaf:${telegramId}`).toString('hex').padEnd(40, '0').slice(0, 40);
    const placeholder = `0x${hex}`;
    litWallet = {
      pkpTokenId: 'pending',
      pkpPublicKey: null,
      address: placeholder,
      placeholder: true,
    };
  }

  await User.setLitWallet(telegramId, litWallet);
  return litWallet;
}

/**
 * Get signer for user (when real trades enabled). Returns null in signal-only mode.
 */
async function getSignerForUser(telegramId) {
  if (config.SIGNAL_ONLY_MODE) return null;
  const user = await User.findByTelegramId(telegramId);
  if (!user?.litWallet?.pkpTokenId || user.litWallet.placeholder) return null;
  if (!litClient) await connect();
  if (!litClient) return null;
  try {
    const { PKPEthersWallet } = require('@lit-protocol/pkp-ethers');
    const pkpWallet = new PKPEthersWallet({
      litNodeClient: litClient,
      pkpPubKey: user.litWallet.pkpPublicKey,
    });
    await pkpWallet.init();
    return pkpWallet;
  } catch (e) {
    console.warn('[Lit] getSigner failed:', e.message);
    return null;
  }
}

module.exports = { connect, disconnect, createWalletForUser, getSignerForUser };
