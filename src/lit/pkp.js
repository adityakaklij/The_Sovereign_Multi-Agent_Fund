/**
 * Lit Protocol PKP - Programmable Key Pair
 * Creates/secures user wallets. Priority:
 * 1) DStack create_wallet HTTP API (LIT_DSTACK_* in .env)
 * 2) On-chain mint when LIT_ENABLED + ETHEREUM_PRIVATE_KEY
 * 3) Placeholder for schema
 * No React/1inch swaps - signing only when real trades enabled.
 */

const config = require('../../config/constants');
const User = require('../models/User');

/** @returns {Promise<object | null>} litWallet-shaped object or null if not configured */
async function fetchDstackLitWallet() {
  const url = config.LIT_DSTACK_CREATE_WALLET_URL;
  const key = config.LIT_DSTACK_API_KEY;
  if (!url || !key) return null;
  const res = await fetch(url, {
    method: 'GET',
    headers: { accept: 'application/json', 'X-Api-Key': key },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`LIT_DSTACK create_wallet HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('LIT_DSTACK create_wallet: invalid JSON');
  }
  const raw = data.wallet_address;
  if (raw == null || typeof raw !== 'string') {
    throw new Error('LIT_DSTACK create_wallet: missing wallet_address');
  }
  const addr = raw.trim();
  if (!addr) {
    throw new Error('LIT_DSTACK create_wallet: empty wallet_address');
  }
  return {
    pkpTokenId: 'dstack',
    pkpPublicKey: null,
    address: addr,
    source: 'dstack',
  };
}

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
  try {
    litWallet = await fetchDstackLitWallet();
  } catch (e) {
    console.warn('[Lit] DStack create_wallet:', e.message);
  }
  if (!litWallet && config.LIT_ENABLED && config.ETHEREUM_PRIVATE_KEY) {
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
  if (user.litWallet.source === 'dstack') return null;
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
