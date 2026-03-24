/**
 * Wallet Generator - Creates EOA wallets for new users
 * Uses ethers to generate address + privateKey, stored in DB
 * Lit PKP flow (lit_test.js) can be used later when gas-funded
 */

const { Wallet } = require('ethers');

/**
 * Generate a new EOA wallet (address + private key)
 * @returns {{ address: string, privateKey: string }}
 */
function createWallet() {
  const wallet = Wallet.createRandom();
  return {
    address: wallet.address,
    privateKey: wallet.privateKey,
  };
}

module.exports = { createWallet };
