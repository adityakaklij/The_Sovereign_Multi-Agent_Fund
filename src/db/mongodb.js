/**
 * MongoDB connection for SMAF
 * Stores: users, preferences, trades, logs
 */

const { MongoClient } = require('mongodb');
const config = require('../../config/constants');

let client = null;
let db = null;

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

async function connect() {
  if (db) return db;
  let lastErr;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const opts = {
        serverSelectionTimeoutMS: 8000,
      };
      // Atlas SSL fix: if MONGODB_TLS_INSECURE=true, relax TLS (dev only)
      if (config.MONGODB_TLS_INSECURE) {
        opts.tls = true;
        opts.tlsAllowInvalidCertificates = true;
        opts.tlsAllowInvalidHostnames = true;
      }
      client = new MongoClient(config.MONGODB_URI, opts);
      await client.connect();
      db = client.db();
  // Ensure indexes
  await db.collection('users').createIndex({ telegramId: 1 }, { unique: true });
  await db.collection('users').createIndex({ status: 1 });
  await db.collection('trades').createIndex({ userId: 1, timestamp: -1 });
  return db;
    } catch (e) {
      lastErr = e;
      if (client) {
        try { await client.close(); } catch (_) {}
        client = null;
        db = null;
      }
      if (attempt < MAX_RETRIES) {
        console.warn(`[MongoDB] Attempt ${attempt}/${MAX_RETRIES} failed: ${e.message}. Retrying in ${RETRY_DELAY_MS / 1000}s...`);
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      }
    }
  }
  throw lastErr;
}

async function disconnect() {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}

function getDb() {
  return db;
}

module.exports = { connect, disconnect, getDb };
