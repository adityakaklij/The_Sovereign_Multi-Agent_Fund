/**
 * SCOUT AGENT
 * Runs every 15-30 mins (configurable)
 * Aggregates: News, Twitter, Reddit, Price oracles, Volume, Whale movements
 * Scores signals - if score > threshold → wake Decision Agent
 */

const {
  SCOUT_POLL_INTERVAL_SECONDS,
  SCOUT_POLL_INTERVAL_MINUTES,
  SIGNAL_THRESHOLD,
  SCOUT_EMERGENCY_THRESHOLD,
  FORCE_WAKE,
} = require('../../config/constants');
const priceOracle = require('../data-sources/priceOracle');
const newsFeed = require('../data-sources/newsFeed');
const social = require('../data-sources/social');
const whaleAlert = require('../data-sources/whaleAlert');

const SIGNAL_LEVELS = Object.freeze({
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
  EMERGENCY: 'EMERGENCY',
});

async function aggregateSignals() {
  const results = await Promise.allSettled([
    priceOracle.fetchPriceData(),
    newsFeed.fetchNews(),
    social.fetchSocialSignals(),
    whaleAlert.fetchWhaleMovements(),
  ]);

  const signals = [];
  const errors = [];

  results.forEach((result, i) => {
    if (result.status === 'fulfilled' && result.value) {
      const name = ['price', 'news', 'social', 'whale'][i];
      signals.push({ source: name, data: result.value });
    } else if (result.status === 'rejected') {
      errors.push(result.reason?.message || String(result.reason));
    }
  });

  return { signals, errors };
}

function scoreSignals({ signals }) {
  let totalScore = 0;
  const breakdown = [];
  let emergency = false;

  for (const { source, data } of signals) {
    let score = 0;
    let reason = '';

    if (source === 'price') {
      const { priceChange24h, volumeChange, volatility } = data;
      if (Math.abs(priceChange24h) > 8) score += 25;
      else if (Math.abs(priceChange24h) > 5) score += 15;
      else if (Math.abs(priceChange24h) > 3) score += 8;
      if (volumeChange > 200) score += 20;
      else if (volumeChange > 100) score += 12;
      if (volatility === 'high') score += 10;
      reason = `Price ${priceChange24h > 0 ? '+' : ''}${priceChange24h}%, Vol +${volumeChange}%`;
    } else if (source === 'news') {
      score = data.reduce((s, n) => s + (n.sentiment === 'negative' ? 15 : n.sentiment === 'positive' ? 8 : 5), 0);
      reason = `${data.length} news items`;
    } else if (source === 'social') {
      score = data.reduce((s, p) => s + (p.sentimentScore || 0), 0);
      reason = `Social: ${data.length} posts`;
    } else if (source === 'whale') {
      const large = data.filter((w) => Math.abs(w.usdValue) > 10_000_000);
      if (large.some((w) => w.toExchange && w.amount < 0)) {
        score += 40;
        if (large.some((w) => Math.abs(w.usdValue) > 50_000_000)) emergency = true;
      } else if (large.some((w) => !w.toExchange && w.amount > 0)) {
        score += 25;
      }
      reason = `${data.length} whale tx, ${large.length} large`;
    }

    totalScore += Math.min(score, 40);
    breakdown.push({ source, score, reason });
  }

  const level =
    emergency || totalScore >= (SCOUT_EMERGENCY_THRESHOLD || 80)
      ? SIGNAL_LEVELS.EMERGENCY
      : totalScore >= 70
        ? SIGNAL_LEVELS.CRITICAL
        : totalScore >= 50
          ? SIGNAL_LEVELS.HIGH
          : totalScore >= 30
            ? SIGNAL_LEVELS.MEDIUM
            : SIGNAL_LEVELS.LOW;

  return { totalScore, level, breakdown };
}

function logSignals(signals) {
  const names = ['price', 'news', 'social', 'whale'];
  for (const name of names) {
    const s = signals.find((x) => x.source === name);
    if (!s) {
      console.log(`[Scout] ${name}: no data (API may have failed)`);
      continue;
    }
    const data = s.data;
    if (name === 'news') {
      const arr = Array.isArray(data) ? data : [];
      console.log(`[Scout] News: ${arr.length} items`);
      arr.slice(0, 6).forEach((n, i) => console.log(`  ${i + 1}. [${n.sentiment || '?'}] ${(n.title || String(n)).slice(0, 70)}`));
    } else if (name === 'price') {
      console.log(`[Scout] Price: BTC 24h ${(data.priceChange24h ?? '?')}%, Vol +${data.volumeChange ?? '?'}%, Volatility: ${data.volatility ?? '?'}`);
    } else if (name === 'social') {
      const arr = Array.isArray(data) ? data : [];
      const total = arr.reduce((sum, p) => sum + (p.sentimentScore || 0), 0);
      console.log(`[Scout] Social: ${arr.length} posts, sentimentScore: ${total}`);
    } else if (name === 'whale') {
      const arr = Array.isArray(data) ? data : [];
      const large = arr.filter((w) => Math.abs(w.usdValue || 0) > 1e6);
      console.log(`[Scout] Whale: ${arr.length} tx, ${large.length} over $1M`);
      large.slice(0, 3).forEach((w, i) => console.log(`  ${i + 1}. $${((w.usdValue || 0) / 1e6).toFixed(1)}M toExchange=${w.toExchange}`));
    }
  }
}

async function run() {
  const tickTime = new Date().toISOString();
  console.log('[Scout] Poll at', tickTime);

  const { signals, errors } = await aggregateSignals();

  if (errors.length > 0) {
    console.warn('[Scout] Data source errors:', errors);
  }

  logSignals(signals);

  const { totalScore, level, breakdown } = scoreSignals({ signals });

  console.log('[Scout] Score breakdown:', breakdown.map((b) => `${b.source}=${b.score}`).join(', '));
  const naturalWake = totalScore >= SIGNAL_THRESHOLD || level === SIGNAL_LEVELS.EMERGENCY;
  const shouldWake = FORCE_WAKE || naturalWake;
  console.log('[Scout] Total:', totalScore, '| Level:', level, '| Threshold:', SIGNAL_THRESHOLD, '| shouldWake:', shouldWake, FORCE_WAKE ? '(FORCE_WAKE)' : '');

  return {
    shouldWake,
    totalScore,
    level,
    breakdown,
    signals,
    timestamp: tickTime,
  };
}

function getPollIntervalMs() {
  if (SCOUT_POLL_INTERVAL_SECONDS) return SCOUT_POLL_INTERVAL_SECONDS * 1000;
  return SCOUT_POLL_INTERVAL_MINUTES * 60 * 1000;
}

module.exports = { run, aggregateSignals, scoreSignals, getPollIntervalMs, SIGNAL_LEVELS };
