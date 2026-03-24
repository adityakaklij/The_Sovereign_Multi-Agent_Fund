/**
 * Lit Protocol - Get PKP signer for transaction signing
 * Used by Executor when real trades enabled
 */

async function getPkpSigner(pkpTokenId) {
  try {
    const { LitNodeClient } = require('@lit-protocol/lit-node-client');
    const { PKPEthersWallet } = require('@lit-protocol/pkp-ethers');
    const { LIT_NETWORK } = require('@lit-protocol/constants');

    const client = new LitNodeClient({ litNetwork: LIT_NETWORK.Cayenne });
    await client.connect();

    const wallet = new PKPEthersWallet({
      pkpPublicKey: null,
      rpcUrl: 'https://chain-rpc.litprotocol.com/http',
      controllerAuthSig: null,
    });
    await wallet.init();

    return wallet;
  } catch (e) {
    console.error('[Lit] getPkpSigner error:', e.message);
    return null;
  }
}

module.exports = { getPkpSigner };
