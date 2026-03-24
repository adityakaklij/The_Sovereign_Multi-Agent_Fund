/**
 * Lit Protocol - PKP minting (when ETH private key + capacity credits configured)
 * Uses @lit-protocol/contracts-sdk and ethers
 */

const config = require('../../config/constants');

async function mintPkpForUser(telegramId) {
  const privateKey = config.LIT_ETH_PRIVATE_KEY || config.ETHEREUM_PRIVATE_KEY;
  if (!privateKey) throw new Error('LIT_ETH_PRIVATE_KEY not configured');

  try {
    const ethers = require('ethers');
    const { LitContracts } = require('@lit-protocol/contracts-sdk');
    const { LIT_NETWORK, LIT_RPC } = require('@lit-protocol/constants');

    const rpcUrl = LIT_RPC?.CHRONICLE_YELLOWSTONE || 'https://chain-rpc.litprotocol.com/http';
    const provider = new ethers.providers.JsonRpcProvider(rpcUrl);
    const signer = new ethers.Wallet(privateKey, provider);

    const litContracts = new LitContracts({ signer, network: LIT_NETWORK.Cayenne });
    await litContracts.connect();

    const authMethod = {
      authMethodType: 10,
      accessToken: JSON.stringify({ telegramId }),
    };

    const mintResult = await litContracts.mintWithAuth({
      authMethod,
      scopes: ['0'],
    });

    const pkpTokenId = mintResult?.pkpTokenId || mintResult?.pkp?.tokenId;
    const pkpPublicKey = mintResult?.pkp?.publicKey;
    const address = mintResult?.pkp?.ethAddress;

    return {
      pkpTokenId: String(pkpTokenId),
      pkpPublicKey: pkpPublicKey || null,
      address: address || null,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
  } catch (e) {
    console.error('[Lit] mintPkpForUser error:', e);
    throw e;
  }
}

module.exports = { mintPkpForUser };
