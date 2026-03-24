/**
 * Trade / Signal logging - MongoDB
 * Logs every decision (executed or cancelled), reasons, confidence
 */

const { getDb } = require('../db/mongodb');

async function log(userId, signal, decisionOutput, validatorOutput, executorResult, fill = null) {
  const db = getDb();
  if (!db) return null;
  const doc = {
    userId: String(userId),
    action: signal?.action || decisionOutput?.action,
    amount: signal?.amount,
    token: signal?.token,
    reasoning: decisionOutput?.reasoning,
    confidence: validatorOutput?.validation?.confidence,
    passed: validatorOutput?.passed ?? false,
    dryRun: executorResult?.signal?.dryRun ?? true,
    userMessage: executorResult?.userMessage,
    hypercertUri: null,
    priceUsd: fill?.priceUsd ?? null,
    quantity: fill?.quantity ?? null,
    amountApplied: fill?.amountApplied ?? null,
    timestamp: new Date(),
  };
  const result = await db.collection('trades').insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

async function addHypercertUri(tradeId, hypercertUri) {
  const db = getDb();
  if (!db) return null;
  await db.collection('trades').updateOne(
    { _id: tradeId },
    { $set: { hypercertUri, updatedAt: new Date() } }
  );
}

async function getRecentForUser(userId, limit = 20) {
  const db = getDb();
  if (!db) return [];
  return db
    .collection('trades')
    .find({ userId: String(userId) })
    .sort({ timestamp: -1 })
    .limit(limit)
    .toArray();
}

module.exports = { log, addHypercertUri, getRecentForUser };
