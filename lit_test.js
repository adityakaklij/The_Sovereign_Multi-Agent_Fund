// -----------------------------
// 🔐 CONFIG
// -----------------------------
const PRIVATE_KEY = "0xe225d22c9bf3dcdd71b892383de0263f17adf17a4c187eb8d5d066c8149cdc"; // site owner wallet
const VALIDATION_CID = "QmT5Vi5byp1vcjE9gkxdWYz3zmScg3BBoM5wnWcUEqXiF7"; // required

import { createLitClient } from "@lit-protocol/lit-client";
import { nagaDev } from "@lit-protocol/networks";
import {
  createAuthManager,
  generateSessionKeyPair,
  storagePlugins,
  ViemAccountAuthenticator,
} from "@lit-protocol/auth";
import { api as wrappedKeysApi } from "@lit-protocol/wrapped-keys";
import { privateKeyToAccount } from "viem/accounts";

// ============================================
// Step 1: Create Lit Client
// ============================================
const litClient = await createLitClient({
  network: nagaDev,
});
console.log("✅ Lit Client created");

// ============================================
// Step 2: Create Auth Manager (Node.js storage)
// ============================================
const authManager = createAuthManager({
  storage: storagePlugins.localStorageNode({
    appName: "my-node-app",
    networkName: "naga-dev",
    storagePath: "./lit-auth-storage",
  }),
});
console.log("✅ Auth Manager created");

// ============================================
// Step 3: Create account from private key
// ============================================
// Replace with your private key (fund it via Chronicle Yellowstone Faucet)
const myAccount = privateKeyToAccount(
    PRIVATE_KEY
);
console.log("✅ Account:", myAccount.address);

// ============================================
// Step 4: Authenticate with EOA
// ============================================
const authData = await ViemAccountAuthenticator.authenticate(myAccount);
console.log("✅ Authenticated with EOA");

// ============================================
// Step 5: Mint a PKP for the user
// ============================================
const mintResult = await litClient.mintWithAuth({
  account: myAccount,
  authData: authData,
  scopes: ["sign-anything"],
});
const pkpPublicKey = mintResult.pkp.pubkey;
console.log("✅ PKP minted:", pkpPublicKey);

// ============================================
// Step 6: Generate session key pair
// ============================================
const sessionKeyPair = generateSessionKeyPair();

// ============================================
// Step 7: Create delegation auth sig
// ============================================
const delegationAuthSig = await authManager.generatePkpDelegationAuthSig({
  pkpPublicKey,
  authData,
  sessionKeyPair,
  authConfig: {
    resources: [
      ["pkp-signing", "*"],
      ["lit-action-execution", "*"],
      ["access-control-condition-decryption", "*"],
    ],
    expiration: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  },
  litClient,
});
console.log("✅ Delegation auth sig created");

// ============================================
// Step 8: Create PKP session sigs
// ============================================
const pkpSessionSigs = await authManager.createPkpSessionSigs({
  sessionKeyPair,
  pkpPublicKey,
  delegationAuthSig,
  litClient,
});
console.log("✅ PKP session sigs created");

// ============================================
// Step 9: Generate a wrapped key (USER WALLET)
// ============================================
const { id, generatedPublicKey } = await wrappedKeysApi.generatePrivateKey({
  pkpSessionSigs,
  litClient,
  network: "evm",
  memo: "user wallet",
});
console.log("✅ Wallet created");