/**
 * CoinGecko simple price API — USD prices for portfolio & fills.
 * Uses Pro API base URL + x-cg-pro-api-key when COINGECKO_API_KEY is set.
 */

const https = require('https');
const config = require('../../config/constants');

/** Uppercase ticker → CoinGecko id */
const SYMBOL_TO_ID = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  BNB: 'binancecoin',
  XRP: 'ripple',
  ADA: 'cardano',
  DOGE: 'dogecoin',
  AVAX: 'avalanche-2',
  DOT: 'polkadot',
  MATIC: 'matic-network',
  USDC: 'usd-coin',
  USDT: 'tether',
};

/**
 * Demo keys (CG-…) must use api.coingecko.com + x-cg-demo-api-key.
 * Pro keys use pro-api.coingecko.com + x-cg-pro-api-key.
 */
function getApiConfig() {
  const key = config.COINGECKO_API_KEY || '';
  const publicBase = config.COINGECKO_BASE_URL || 'https://api.coingecko.com/api/v3';
  if (!key) {
    return { base: publicBase, headers: {} };
  }
  if (key.startsWith('CG-')) {
    return { base: publicBase, headers: { 'x-cg-demo-api-key': key } };
  }
  return { base: 'https://pro-api.coingecko.com/api/v3', headers: { 'x-cg-pro-api-key': key } };
}

function httpGetJson(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 400) {
          reject(new Error(`CoinGecko HTTP ${res.statusCode}: ${data.slice(0, 200)}`));
          return;
        }
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => {
      req.destroy();
      reject(new Error('CoinGecko request timeout'));
    });
  });
}

/**
 * @param {string[]} symbols — uppercase tickers e.g. ['BTC','ETH']
 * @returns {Promise<Record<string, number>>} symbol → USD price
 */
async function getUsdPricesForSymbols(symbols) {
  const upper = [...new Set(symbols.map((s) => String(s).toUpperCase()))];
  const idToSymbol = {};
  const ids = [];
  for (const sym of upper) {
    const id = SYMBOL_TO_ID[sym];
    if (!id) continue;
    ids.push(id);
    idToSymbol[id] = sym;
  }
  if (ids.length === 0) return {};

  const { base, headers } = getApiConfig();
  const url = `${base}/simple/price?ids=${encodeURIComponent(ids.join(','))}&vs_currencies=usd`;

  let data;
  try {
    data = await httpGetJson(url, headers);
  } catch (e) {
    console.error('[CoinGecko] getUsdPricesForSymbols failed:', e.message);
    return {};
  }

  /** @type {Record<string, number>} */
  const out = {};
  for (const id of ids) {
    const sym = idToSymbol[id];
    const usd = data[id]?.usd;
    if (typeof usd === 'number' && usd > 0) out[sym] = usd;
  }
  return out;
}

/**
 * @param {string} symbol
 * @returns {Promise<number|null>}
 */
async function getUsdPrice(symbol) {
  const prices = await getUsdPricesForSymbols([symbol]);
  const p = prices[String(symbol).toUpperCase()];
  return typeof p === 'number' ? p : null;
}

module.exports = {
  getUsdPricesForSymbols,
  getUsdPrice,
  SYMBOL_TO_ID,
};
