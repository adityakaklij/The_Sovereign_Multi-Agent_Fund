/**
 * Whale Alert - On-chain whale movements
 * Large transfers, exchange inflows/outflows
 */

const config = require('../../config/constants');

async function fetchWhaleAlerts(minUsd = 1000000) {
  if (!config.WHALE_ALERT_API_KEY && !config.USE_MOCK_DATA) {
    return [];
  }
  const url = `https://api.whale-alert.io/v1/transactions?min_value=${minUsd}&api_key=${config.WHALE_ALERT_API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return data.transactions || [];
}

async function getWhaleMovements(minUsd = 1000000) {
  if (config.USE_MOCK_DATA) return mockWhaleAlerts();
  try {
    return await fetchWhaleAlerts(minUsd);
  } catch (e) {
    console.error('[WhaleAlert] API failed:', e.message, '- using', config.NO_MOCK_FALLBACK ? 'empty' : 'mock');
    if (config.NO_MOCK_FALLBACK) return [];
    return mockWhaleAlerts();
  }
}

/** Scout Agent expects: [{ usdValue, toExchange, amount }] */
async function fetchWhaleMovements() {
  const raw = await getWhaleMovements();
  return raw.map((t) => ({
    usdValue: t.amount_usd ?? t.usdValue ?? 0,
    toExchange: (t.to?.owner_type || t.to_owner_type) === 'exchange',
    amount: (t.to?.owner_type || t.to_owner_type) === 'exchange' ? -(t.amount || 1) : (t.amount || 1),
  }));
}

function mockWhaleAlerts() {
  return [
    { amount_usd: 180000000, from: { owner_type: 'unknown' }, to: { owner_type: 'exchange' }, blockchain: 'bitcoin', symbol: 'btc', transaction_type: 'transfer', timestamp: Math.floor(Date.now() / 1000) },
    { amount_usd: 50000000, from: { owner_type: 'exchange' }, to: { owner_type: 'unknown' }, blockchain: 'ethereum', symbol: 'eth', transaction_type: 'transfer', timestamp: Math.floor(Date.now() / 1000) - 3600 },
  ];
}

module.exports = { getWhaleMovements, fetchWhaleMovements };
