/**
 * News Feed - Crypto news aggregation
 * CryptoPanic API, or data/news.json when USE_SAMPLE_DATA
 */

const config = require('../../config/constants');
const fs = require('fs');
const path = require('path');

/** Load random 5 from data/news.json when USE_SAMPLE_DATA */
function fetchSampleNews() {
  try {
    const filePath = path.resolve(process.cwd(), config.SAMPLE_NEWS_PATH || 'data/news.json');
    const raw = fs.readFileSync(filePath, 'utf-8');
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || arr.length === 0) return [];
    const shuffled = [...arr].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, 5).map((n) => {
      const text = (n.title || '') + ' ' + (n.summary || '');
      const sentiment = /sell|liquidat|dump|crash|loss|exit|debt/i.test(text) ? 'negative'
        : /buy|acquire|raise|growth|bull|pump/i.test(text) ? 'positive' : 'neutral';
      return { title: n.title, url: n.url || '#', sentiment, published_at: n.date || new Date().toISOString() };
    });
  } catch (e) {
    console.error('[NewsFeed] Sample load failed:', e.message);
    return [];
  }
}

async function fetchCryptoPanic() {
  if (!config.CRYPTOPANIC_API_KEY && !config.USE_MOCK_DATA) {
    console.warn('[NewsFeed] No CRYPTOPANIC_API_KEY - returning empty');
    return [];
  }
  const url = `${config.CRYPTOPANIC_BASE_URL}/posts/?auth_token=${config.CRYPTOPANIC_API_KEY}&public=true`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return (data.results || []).slice(0, 20);
}

/** Scout Agent expects array of { title, sentiment } */
async function fetchNews() {
  if (config.USE_SAMPLE_DATA) return fetchSampleNews();
  if (config.USE_MOCK_DATA) return mockNews();
  try {
    const raw = await fetchCryptoPanic();
    const items = Array.isArray(raw) ? raw : (raw?.results || []);
    return items.slice(0, 15).map((n) => {
      const votes = n.votes || {};
      const neg = votes.negative || 0;
      const pos = votes.positive || 0;
      const sentiment = neg > pos ? 'negative' : pos > neg ? 'positive' : 'neutral';
      return { title: n.title, url: n.url, sentiment, published_at: n.published_at };
    });
  } catch (e) {
    console.error('[NewsFeed] API failed:', e.message, '- using', config.NO_MOCK_FALLBACK ? 'empty' : 'mock fallback');
    if (config.NO_MOCK_FALLBACK) return [];
    return mockNews();
  }
}

function mockNews() {
  return [
    { title: 'MicroStrategy begins liquidating BTC holdings', url: 'https://example.com/mstr-btc', sentiment: 'negative', published_at: new Date().toISOString() },
    { title: 'ETH down 14% as broader market corrects', url: 'https://example.com/eth-drop', sentiment: 'negative', published_at: new Date().toISOString() },
  ];
}

module.exports = { getNews: fetchNews, fetchNews };
