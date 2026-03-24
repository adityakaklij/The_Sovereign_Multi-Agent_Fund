/**
 * User model - MongoDB
 * Links Telegram user to SMAF account, preferences, Lit wallet
 */

const { getDb } = require('../db/mongodb');
const coingecko = require('../services/coingecko');

const DEFAULT_PREFERENCES = {
  strategy: 'Growth + Protection',
  maxDrawdown: 12,
  favoriteAssets: ['BTC', 'ETH', 'SOL'],
  tokenPreference: 'top5_by_mcap', // top5_by_mcap | top10_by_volume | custom
  rules: [
    'If BTC drops >8%, move 50% BTC to USDC',
    'If ETH drops >10% with no fundamental issue, deploy 20% of reserve',
    'ANY exploit/rug signal on held token → EXIT IMMEDIATELY',
  ],
  portfolio: { BTC: 0, ETH: 0, USDC: 0 },
  /** @type {Record<string, { qty: number, costUsd: number }>} */
  positions: {},
  reserve: 0,
  riskLevel: 'medium', // low | medium | high
};

function normalizePosition(pos) {
  if (!pos || typeof pos !== 'object') return { qty: 0, costUsd: 0 };
  return {
    qty: Math.max(0, Number(pos.qty) || 0),
    costUsd: Math.max(0, Number(pos.costUsd) || 0),
  };
}

/**
 * Legacy portfolios stored crypto as USD notional. Convert to qty + cost when price known.
 */
function migrateLegacyToPositions(portfolio, positions, prices) {
  const pos = { ...positions };
  const skip = new Set(['USDC', 'USDT']);
  for (const [k, v] of Object.entries(portfolio)) {
    if (skip.has(k)) continue;
    const legacyUsd = Number(v) || 0;
    if (legacyUsd <= 0) continue;
    const p = prices[k];
    if (!p || p <= 0) continue;
    const existing = normalizePosition(pos[k]);
    if (existing.qty > 0 || existing.costUsd > 0) continue;
    const qty = legacyUsd / p;
    pos[k] = { qty, costUsd: legacyUsd };
  }
  return pos;
}

async function findByTelegramId(telegramId) {
  const db = getDb();
  if (!db) return null;
  return db.collection('users').findOne({ telegramId: String(telegramId) });
}

async function create(telegramId, telegramUsername = '', telegramFirstName = '') {
  const db = getDb();
  if (!db) throw new Error('DB not connected');
  const doc = {
    telegramId: String(telegramId),
    telegramUsername: telegramUsername || '',
    telegramFirstName: telegramFirstName || '',
    status: 'onboarding', // onboarding | active | paused
    onboardingStep: 0,
    preferences: { ...DEFAULT_PREFERENCES },
    litWallet: null, // { pkpTokenId, pkpPublicKey, address } when Lit ready
    wallet: null, // { address, privateKey } - user EOA for deposits/signing
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await db.collection('users').insertOne(doc);
  return doc;
}

async function findOrCreate(telegramId, telegramUsername = '', telegramFirstName = '') {
  let user = await findByTelegramId(telegramId);
  if (!user) {
    user = await create(telegramId, telegramUsername, telegramFirstName);
  }
  return user;
}

async function updatePreferences(telegramId, updates) {
  const db = getDb();
  if (!db) throw new Error('DB not connected');
  const result = await db.collection('users').findOneAndUpdate(
    { telegramId: String(telegramId) },
    { $set: { preferences: updates, updatedAt: new Date() } },
    { returnDocument: 'after' }
  );
  return result;
}

async function updateOnboardingStep(telegramId, step, status = null) {
  const db = getDb();
  if (!db) throw new Error('DB not connected');
  const update = { onboardingStep: step, updatedAt: new Date() };
  if (status) update.status = status;
  const result = await db.collection('users').findOneAndUpdate(
    { telegramId: String(telegramId) },
    { $set: update },
    { returnDocument: 'after' }
  );
  return result;
}

async function setLitWallet(telegramId, litWallet) {
  const db = getDb();
  if (!db) throw new Error('DB not connected');
  const result = await db.collection('users').findOneAndUpdate(
    { telegramId: String(telegramId) },
    { $set: { litWallet, updatedAt: new Date() } },
    { returnDocument: 'after' }
  );
  return result;
}

async function setWallet(telegramId, wallet) {
  const db = getDb();
  if (!db) throw new Error('DB not connected');
  const result = await db.collection('users').findOneAndUpdate(
    { telegramId: String(telegramId) },
    { $set: { wallet, updatedAt: new Date() } },
    { returnDocument: 'after' }
  );
  return result;
}

async function setActive(telegramId) {
  const db = getDb();
  if (!db) throw new Error('DB not connected');
  const result = await db.collection('users').findOneAndUpdate(
    { telegramId: String(telegramId) },
    { $set: { status: 'active', onboardingStep: 999, updatedAt: new Date() } },
    { returnDocument: 'after' }
  );
  return result;
}

async function getActiveUsers() {
  const db = getDb();
  if (!db) return [];
  return db.collection('users').find({ status: 'active' }).toArray();
}

/**
 * Apply a trade signal to the user's portfolio (paper trade).
 * Uses CoinGecko USD price for qty and cost basis; updates legacy portfolio[] mark-to-market.
 */
async function applyPortfolioDelta(telegramId, signal) {
  const emptyFill = { amountApplied: 0, priceUsd: null, quantity: null, fillSide: null };
  const user = await findByTelegramId(telegramId);
  if (!user) return emptyFill;

  const { action, amount, token } = signal;
  const amt = Number(amount) || 0;
  if (!action || amt <= 0 || !token || action === 'HOLD') return emptyFill;

  const tok = String(token).toUpperCase();
  const pref = user.preferences || {};
  const portfolio = { ...(pref.portfolio || {}) };
  let reserve = Number(pref.reserve ?? (portfolio.USDC || 0)) || 0;
  let positions = { ...(pref.positions || {}) };

  const priceKeys = [...new Set([tok, ...Object.keys(portfolio).filter((k) => !['USDC', 'USDT'].includes(k))])];
  const prices = await coingecko.getUsdPricesForSymbols(priceKeys);
  positions = migrateLegacyToPositions(portfolio, positions, prices);

  const priceUsd = prices[tok] || null;
  let amountApplied = 0;
  let quantity = null;

  if (action === 'BUY') {
    amountApplied = Math.min(amt, reserve);
    if (amountApplied <= 0) {
      const merged = { ...pref, portfolio, positions, reserve };
      await updatePreferences(telegramId, merged);
      return emptyFill;
    }

    if (priceUsd && priceUsd > 0) {
      const qty = amountApplied / priceUsd;
      quantity = qty;
      reserve = Math.max(0, reserve - amountApplied);
      const cur = normalizePosition(positions[tok]);
      positions[tok] = {
        qty: cur.qty + qty,
        costUsd: cur.costUsd + amountApplied,
      };
      portfolio.USDC = Math.max(0, (Number(portfolio.USDC) || 0) - amountApplied);
      portfolio[tok] = positions[tok].qty * priceUsd;
    } else {
      reserve = Math.max(0, reserve - amountApplied);
      portfolio[tok] = Math.max(0, (Number(portfolio[tok]) || 0) + amountApplied);
      portfolio.USDC = Math.max(0, (Number(portfolio.USDC) || 0) - amountApplied);
    }
  } else if (action === 'SELL' || action === 'HEDGE') {
    const cur = normalizePosition(positions[tok]);
    const legacyUsd = Number(portfolio[tok]) || 0;
    let valueUsd = priceUsd && cur.qty > 0 ? cur.qty * priceUsd : legacyUsd;

    if (priceUsd && cur.qty > 0) {
      valueUsd = cur.qty * priceUsd;
    }

    amountApplied = Math.min(amt, valueUsd);
    if (amountApplied <= 0) {
      const merged = { ...pref, portfolio, positions, reserve };
      await updatePreferences(telegramId, merged);
      return emptyFill;
    }

    if (priceUsd && priceUsd > 0 && cur.qty > 0) {
      let qtySold = amountApplied / priceUsd;
      if (qtySold > cur.qty) qtySold = cur.qty;
      quantity = qtySold;
      const costRemoved = cur.costUsd * (qtySold / cur.qty);
      positions[tok] = {
        qty: Math.max(0, cur.qty - qtySold),
        costUsd: Math.max(0, cur.costUsd - costRemoved),
      };
      reserve += amountApplied;
      portfolio[tok] = positions[tok].qty * priceUsd;
      portfolio.USDC = (Number(portfolio.USDC) || 0) + amountApplied;
    } else {
      const current = legacyUsd;
      amountApplied = Math.min(amt, current);
      if (amountApplied <= 0) {
        const merged = { ...pref, portfolio, positions, reserve };
        await updatePreferences(telegramId, merged);
        return emptyFill;
      }
      portfolio[tok] = Math.max(0, current - amountApplied);
      reserve += amountApplied;
      portfolio.USDC = (Number(portfolio.USDC) || 0) + amountApplied;
    }
  }

  const merged = { ...pref, portfolio, positions, reserve };
  await updatePreferences(telegramId, merged);

  return {
    amountApplied,
    priceUsd,
    quantity,
    fillSide: action === 'BUY' || action === 'SELL' || action === 'HEDGE' ? action : null,
  };
}

/**
 * Add funds to paper portfolio (deposit). Token defaults to USDC (reserve).
 */
async function addDeposit(telegramId, amount, token = 'USDC') {
  const user = await findByTelegramId(telegramId);
  if (!user) return { ok: false, error: 'User not found' };

  const amt = Number(amount) || 0;
  if (amt <= 0) return { ok: false, error: 'Amount must be positive' };

  const tok = String(token || 'USDC').toUpperCase();
  if (!SWAP_TOKENS.includes(tok)) return { ok: false, error: `Use: ${SWAP_TOKENS.join(', ')}` };

  const pref = user.preferences || {};
  const portfolio = { ...(pref.portfolio || {}) };
  let reserve = Number(pref.reserve ?? (portfolio.USDC || 0)) || 0;
  let positions = { ...(pref.positions || {}) };

  if (tok === 'USDC') {
    reserve += amt;
    portfolio.USDC = (Number(portfolio.USDC) || 0) + amt;
  } else {
    const prices = await coingecko.getUsdPricesForSymbols([tok, ...Object.keys(portfolio).filter((k) => !['USDC', 'USDT'].includes(k))]);
    positions = migrateLegacyToPositions(portfolio, positions, prices);
    const px = prices[tok];
    if (!px || px <= 0) return { ok: false, error: `No live USD price for ${tok}. Try again in a moment.` };
    const qty = amt / px;
    const cur = normalizePosition(positions[tok]);
    positions[tok] = { qty: cur.qty + qty, costUsd: cur.costUsd + amt };
    portfolio[tok] = positions[tok].qty * px;
  }

  const merged = { ...pref, portfolio, positions, reserve };
  await updatePreferences(telegramId, merged);
  return { ok: true, amount: amt, token: tok };
}

/** Supported swap tokens */
const SWAP_TOKENS = ['BTC', 'ETH', 'SOL', 'USDC', 'BNB', 'XRP'];

/**
 * Apply manual swap: fromToken -> toToken (paper trade at CoinGecko spot).
 * Reserve = USDC.
 */
async function applySwap(telegramId, fromToken, amount, toToken) {
  const user = await findByTelegramId(telegramId);
  if (!user) return { ok: false, error: 'User not found' };

  const amt = Number(amount) || 0;
  if (amt <= 0) return { ok: false, error: 'Amount must be positive' };

  const from = String(fromToken || '').toUpperCase();
  const to = String(toToken || '').toUpperCase();
  if (!SWAP_TOKENS.includes(from) || !SWAP_TOKENS.includes(to)) {
    return { ok: false, error: `Use: ${SWAP_TOKENS.join(', ')}` };
  }
  if (from === to) return { ok: false, error: 'From and to must differ' };

  const pref = user.preferences || {};
  const portfolio = { ...(pref.portfolio || {}) };
  let reserve = Number(pref.reserve ?? (portfolio.USDC || 0)) || 0;
  let positions = { ...(pref.positions || {}) };

  const prices = await coingecko.getUsdPricesForSymbols([
    from,
    to,
    ...Object.keys(portfolio).filter((k) => !['USDC', 'USDT'].includes(k)),
  ]);
  positions = migrateLegacyToPositions(portfolio, positions, prices);

  const pxFrom = from === 'USDC' ? 1 : prices[from];
  const pxTo = to === 'USDC' ? 1 : prices[to];

  const fromBalanceUsd =
    from === 'USDC'
      ? reserve
      : (() => {
          const cur = normalizePosition(positions[from]);
          if (cur.qty > 0 && pxFrom) return cur.qty * pxFrom;
          return Number(portfolio[from]) || 0;
        })();

  if (amt > fromBalanceUsd) return { ok: false, error: `Insufficient ${from}. You have ~$${fromBalanceUsd.toFixed(2)}` };

  if (from === 'USDC') {
    if (!pxTo) return { ok: false, error: `No live price for ${to}` };
    reserve -= amt;
    portfolio.USDC = Math.max(0, (Number(portfolio.USDC) || 0) - amt);
    const qtyBuy = amt / pxTo;
    const cur = normalizePosition(positions[to]);
    positions[to] = { qty: cur.qty + qtyBuy, costUsd: cur.costUsd + amt };
    portfolio[to] = positions[to].qty * pxTo;
  } else if (to === 'USDC') {
    if (!pxFrom) return { ok: false, error: `No live price for ${from}` };
    const cur = normalizePosition(positions[from]);
    const qtySell = amt / pxFrom;
    if (qtySell > cur.qty + 1e-12) return { ok: false, error: `Insufficient ${from}` };
    const costRemoved = cur.costUsd * (qtySell / cur.qty);
    positions[from] = {
      qty: Math.max(0, cur.qty - qtySell),
      costUsd: Math.max(0, cur.costUsd - costRemoved),
    };
    reserve += amt;
    portfolio.USDC = (Number(portfolio.USDC) || 0) + amt;
    portfolio[from] = positions[from].qty * pxFrom;
  } else {
    if (!pxFrom || !pxTo) return { ok: false, error: 'Missing live price for swap pair' };
    const cur = normalizePosition(positions[from]);
    const qtySell = amt / pxFrom;
    if (qtySell > cur.qty + 1e-12) return { ok: false, error: `Insufficient ${from}` };
    const costRemoved = cur.costUsd * (qtySell / cur.qty);
    positions[from] = {
      qty: Math.max(0, cur.qty - qtySell),
      costUsd: Math.max(0, cur.costUsd - costRemoved),
    };
    const qtyBuy = amt / pxTo;
    const curTo = normalizePosition(positions[to]);
    positions[to] = { qty: curTo.qty + qtyBuy, costUsd: curTo.costUsd + amt };
    portfolio[from] = positions[from].qty * pxFrom;
    portfolio[to] = positions[to].qty * pxTo;
  }

  const merged = { ...pref, portfolio, positions, reserve };
  await updatePreferences(telegramId, merged);
  return { ok: true, from, to, amount: amt };
}

/**
 * Live portfolio summary for UI (Telegram /portfolio).
 */
async function getLivePortfolioSummary(user) {
  const pref = user.preferences || {};
  const portfolio = { ...(pref.portfolio || {}) };
  const reserve = Number(pref.reserve ?? 0) || 0;
  let positions = { ...(pref.positions || {}) };

  const keys = [
    ...Object.keys(portfolio).filter((k) => !['USDC', 'USDT'].includes(k)),
    ...Object.keys(positions),
  ];
  const unique = [...new Set(keys)];
  const prices = await coingecko.getUsdPricesForSymbols(unique);
  positions = migrateLegacyToPositions(portfolio, positions, prices);

  const lines = [];
  let totalCostUsd = reserve;
  let totalValueUsd = reserve;
  const seen = new Set();

  for (const tok of unique) {
    const pos = normalizePosition(positions[tok]);
    if (pos.qty <= 0) continue;
    const px = prices[tok];
    if (!px || px <= 0) continue;
    const valueUsd = pos.qty * px;
    const costUsd = pos.costUsd;
    const pnlPct = costUsd > 0 ? ((valueUsd - costUsd) / costUsd) * 100 : 0;
    lines.push({
      symbol: tok,
      qty: pos.qty,
      priceUsd: px,
      valueUsd,
      costUsd,
      pnlPct,
      legacy: false,
    });
    seen.add(tok);
    totalCostUsd += costUsd;
    totalValueUsd += valueUsd;
  }

  for (const [tok, v] of Object.entries(portfolio)) {
    if (['USDC', 'USDT'].includes(tok) || seen.has(tok)) continue;
    const leg = Number(v) || 0;
    if (leg <= 0) continue;
    const px = prices[tok];
    if (px && px > 0) {
      const qty = leg / px;
      lines.push({
        symbol: tok,
        qty,
        priceUsd: px,
        valueUsd: leg,
        costUsd: leg,
        pnlPct: 0,
        legacy: true,
      });
    } else {
      lines.push({
        symbol: tok,
        qty: null,
        priceUsd: null,
        valueUsd: leg,
        costUsd: leg,
        pnlPct: 0,
        legacy: true,
      });
    }
    totalCostUsd += leg;
    totalValueUsd += leg;
  }

  const totalPnlPct = totalCostUsd > 0 ? ((totalValueUsd - totalCostUsd) / totalCostUsd) * 100 : 0;

  return {
    reserveUsd: reserve,
    lines,
    totalCostUsd,
    totalValueUsd,
    totalPnlPct,
    prices,
  };
}

/** Convert DB user to decision-agent profile format (USD exposure at live prices). */
async function toDecisionProfile(user) {
  const p = user.preferences || DEFAULT_PREFERENCES;
  const portfolio = { ...(p.portfolio || {}) };
  const positions = { ...(p.positions || {}) };

  const keys = new Set([
    ...Object.keys(portfolio).filter((k) => k !== 'USDC' && k !== 'USDT'),
    ...Object.keys(positions),
    ...((p.favoriteAssets || []) || []),
  ]);
  const symbols = [...keys].filter((k) => typeof k === 'string' && /^[A-Z0-9]+$/.test(k));
  const prices = await coingecko.getUsdPricesForSymbols(symbols);
  const migrated = migrateLegacyToPositions(portfolio, positions, prices);

  const portfolioUsd = {};
  for (const sym of symbols) {
    const pos = normalizePosition(migrated[sym]);
    if (pos.qty > 0 && prices[sym]) {
      portfolioUsd[sym] = pos.qty * prices[sym];
    } else {
      const leg = Number(portfolio[sym]) || 0;
      if (leg > 0) portfolioUsd[sym] = leg;
    }
  }

  return {
    strategy: p.strategy,
    maxDrawdown: p.maxDrawdown,
    favoriteAssets: p.favoriteAssets || ['BTC', 'ETH', 'SOL'],
    rules: p.rules || [],
    portfolio: portfolioUsd,
    reserve: p.reserve || 0,
  };
}

/**
 * Initialize positions from onboarding USD targets (Step 4) using spot prices.
 */
async function buildPositionsFromUsdPortfolio(portfolio) {
  const keys = Object.keys(portfolio).filter((k) => !['USDC', 'USDT'].includes(k));
  const prices = await coingecko.getUsdPricesForSymbols(keys);
  const positions = {};
  const outPortfolio = { ...portfolio };
  for (const k of keys) {
    const usd = Number(portfolio[k]) || 0;
    if (usd <= 0) continue;
    const px = prices[k];
    if (!px || px <= 0) continue;
    const qty = usd / px;
    positions[k] = { qty, costUsd: usd };
    outPortfolio[k] = qty * px;
  }
  return { positions, portfolio: outPortfolio, prices };
}

module.exports = {
  findByTelegramId,
  create,
  findOrCreate,
  updatePreferences,
  updateOnboardingStep,
  setLitWallet,
  setWallet,
  setActive,
  getActiveUsers,
  applyPortfolioDelta,
  applySwap,
  addDeposit,
  toDecisionProfile,
  getLivePortfolioSummary,
  buildPositionsFromUsdPortfolio,
  DEFAULT_PREFERENCES,
  SWAP_TOKENS,
};
