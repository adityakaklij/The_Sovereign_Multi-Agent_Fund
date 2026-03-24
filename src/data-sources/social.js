/**
 * Social Data - Twitter / X and Reddit
 * Or data/tweets.json when USE_SAMPLE_DATA
 */

const config = require('../../config/constants');
const fs = require('fs');
const path = require('path');

/** Load random 5 from data/tweets.json when USE_SAMPLE_DATA */
function fetchSampleTweets() {
  try {
    const filePath = path.resolve(process.cwd(), config.SAMPLE_TWEETS_PATH || 'data/tweets.json');
    const raw = fs.readFileSync(filePath, 'utf-8');
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || arr.length === 0) return [];
    const shuffled = [...arr].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, 5).map((t) => {
      const text = t.content || t.text || '';
      const score = /dump|crash|sell|bear|short/i.test(text) ? 15 : /pump|bull|moon|buy/i.test(text) ? 20 : 10;
      return { content: text, sentimentScore: score };
    });
  } catch (e) {
    console.error('[Social] Sample load failed:', e.message);
    return [];
  }
}

async function fetchTwitterRecent(query = 'bitcoin OR ethereum crypto') {
  if (!config.TWITTER_BEARER_TOKEN && !config.USE_MOCK_DATA) {
    return [];
  }
  const params = new URLSearchParams({
    query: `${query} -is:retweet lang:en`,
    'tweet.fields': 'created_at,public_metrics',
    max_results: '20',
  });
  const res = await fetch(
    `${config.TWITTER_API_BASE}/tweets/search/recent?${params}`,
    { headers: { Authorization: `Bearer ${config.TWITTER_BEARER_TOKEN}` } }
  );
  if (!res.ok) return [];
  const data = await res.json();
  return data.data || [];
}

async function fetchReddit(subreddits = ['cryptocurrency', 'ethereum', 'bitcoin']) {
  if (!config.REDDIT_CLIENT_ID && !config.USE_MOCK_DATA) {
    return [];
  }
  const auth = Buffer.from(`${config.REDDIT_CLIENT_ID}:${config.REDDIT_CLIENT_SECRET}`).toString('base64');
  const tokenRes = await fetch('https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': config.REDDIT_USER_AGENT,
    },
    body: 'grant_type=client_credentials',
  });
  if (!tokenRes.ok) return [];
  const { access_token } = await tokenRes.json();
  const sub = subreddits[0];
  const res = await fetch(`https://oauth.reddit.com/r/${sub}/hot?limit=15`, {
    headers: { Authorization: `Bearer ${access_token}`, 'User-Agent': config.REDDIT_USER_AGENT },
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.data?.children || []).map((c) => ({
    title: c.data?.title,
    score: c.data?.score,
    subreddit: c.data?.subreddit,
    created_utc: c.data?.created_utc,
  }));
}

async function getTwitterSignals() {
  if (config.USE_MOCK_DATA) return mockTwitter();
  try {
    return await fetchTwitterRecent();
  } catch (e) {
    console.error('[Social] Twitter API failed:', e.message, '- using', config.NO_MOCK_FALLBACK ? 'empty' : 'mock');
    if (config.NO_MOCK_FALLBACK) return [];
    return mockTwitter();
  }
}

async function getRedditSignals() {
  if (config.USE_MOCK_DATA) return mockReddit();
  try {
    return await fetchReddit();
  } catch (e) {
    console.error('[Social] Reddit API failed:', e.message, '- using', config.NO_MOCK_FALLBACK ? 'empty' : 'mock');
    if (config.NO_MOCK_FALLBACK) return [];
    return mockReddit();
  }
}

function mockTwitter() {
  return [
    { text: 'MicroStrategy selling BTC - huge whale move to exchange', created_at: new Date().toISOString(), public_metrics: { like_count: 500 }, sentimentScore: 15 },
    { text: 'ETH accumulation by whales while price dumps', created_at: new Date().toISOString(), public_metrics: { like_count: 200 }, sentimentScore: 10 },
  ];
}

function mockReddit() {
  return [
    { title: 'Smart contract exploit on DeFi protocol - exit now', score: 1500, subreddit: 'cryptocurrency', sentimentScore: 20 },
  ];
}

/** Scout Agent expects array of { sentimentScore } */
async function fetchSocialSignals() {
  if (config.USE_SAMPLE_DATA) return fetchSampleTweets();
  const [twitter, reddit] = await Promise.all([getTwitterSignals(), getRedditSignals()]);
  const tweets = twitter.map((t) => ({ sentimentScore: (t.public_metrics?.like_count || 0) > 300 ? 15 : 5 }));
  const redditPosts = reddit.map((r) => ({ sentimentScore: r.sentimentScore ?? (r.score > 1000 ? 25 : 10) }));
  return [...tweets, ...redditPosts];
}

module.exports = { getTwitterSignals, getRedditSignals, fetchSocialSignals };
