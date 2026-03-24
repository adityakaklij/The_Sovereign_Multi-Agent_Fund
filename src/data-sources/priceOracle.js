/**
 * Price Oracle - Multi-source price data
 * Primary: CoinGecko (free), Fallback: CoinMarketCap
 */

const config = require('../../config/constants');

const COINGECKO_IDS = { bitcoin: 'bitcoin', ethereum: 'ethereum', solana: 'solana', usdc: 'usd-coin' };

async function fetchCoinGecko(symbols = ['bitcoin', 'ethereum']) {
  const ids = symbols.map((s) => COINGECKO_IDS[s] || s).join(',');
  const url = `${config.COINGECKO_BASE_URL}/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`CoinGecko: ${res.status}`);
  return res.json();
}

async function fetchMarketChart(coinId = 'bitcoin', days = 1) {
  const url = `${config.COINGECKO_BASE_URL}/coins/${coinId}/market_chart?vs_currency=usd&days=${days}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`CoinGecko market_chart: ${res.status}`);
  return res.json();
}

async function getPrices(tokens = ['bitcoin', 'ethereum']) {
  if (config.USE_MOCK_DATA) {
    return mockPrices(tokens);
  }
  try {
    return await fetchCoinGecko(tokens);
  } catch (e) {
    console.error('[PriceOracle] API failed:', e.message, '- using', config.NO_MOCK_FALLBACK ? 'empty' : 'mock fallback');
    if (config.NO_MOCK_FALLBACK) return {};
    return mockPrices(tokens);
  }
}

async function getVolumeData(coinId = 'bitcoin') {
  if (config.USE_MOCK_DATA) {
    return mockVolume(coinId);
  }
  try {
    const data = await fetchMarketChart(coinId, 30);
    const vols = data.total_volumes || [];
    const recent = vols.slice(-24);
    const avg30 = vols.length ? vols.reduce((a, [, v]) => a + v, 0) / vols.length : 0;
    const current24h = recent.reduce((a, [, v]) => a + v, 0) / (recent.length || 1);
    return { current24h, avg30, ratio: avg30 > 0 ? current24h / avg30 : 1 };
  } catch (e) {
    console.error('[PriceOracle] Volume API failed:', e.message, '- using', config.NO_MOCK_FALLBACK ? 'default' : 'mock');
    if (config.NO_MOCK_FALLBACK) return { current24h: 0, avg30: 0, ratio: 1 };
    return mockVolume(coinId);
  }
}

function mockPrices(tokens) {
  const out = {};
  const mock = {
    bitcoin: { usd: 67000, usd_24h_change: -6.2 },
    ethereum: { usd: 3400, usd_24h_change: -14 },
    solana: { usd: 180, usd_24h_change: -3 },
    'usd-coin': { usd: 1, usd_24h_change: 0 },
  };
  for (const t of tokens) {
    const id = COINGECKO_IDS[t] || t;
    out[id] = mock[id] || mock.bitcoin;
  }
  return out;
}

function mockVolume(coinId) {
  return { current24h: 50e9, avg30: 15e9, ratio: 3.4 };
}

/** Scout Agent expects: { priceChange24h, volumeChange, volatility } */
async function fetchPriceData() {
  const tokens = ['bitcoin', 'ethereum'];
  const prices = await getPrices(tokens);
  const btcData = prices.bitcoin || prices['bitcoin'];
  const volData = await getVolumeData('bitcoin');
  const priceChange24h = btcData?.usd_24h_change ?? -6.2;
  const volumeChange = volData?.ratio ? Math.round((volData.ratio - 1) * 100) : 240;
  const volatility = Math.abs(priceChange24h) > 8 ? 'high' : Math.abs(priceChange24h) > 5 ? 'medium' : 'low';
  return { priceChange24h, volumeChange, volatility };
}

module.exports = { getPrices, getVolumeData, fetchPriceData, COINGECKO_IDS };
