/**
 * Hypercert attestation for SMAF trade decisions
 * https://www.hyperscan.dev/agents/guides/create-hypercert
 *
 * Mints org.hypercerts.claim.activity when a trade executes — verifiable audit trail.
 * Requires: Bluesky account + app password (Settings → App Passwords)
 */

const config = require('../../config/constants');

const BSKY_SERVICE = 'https://bsky.social';
const COLLECTION = 'org.hypercerts.claim.activity';

/** Build Hyperscan direct-view URL from at:// URI so link opens without searching */
function hyperscanUrlFromAtUri(atUri) {
  const m = String(atUri).match(/^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (!m) return `https://www.hyperscan.dev/data?uri=${encodeURIComponent(atUri)}`;
  const [, did, collection, rkey] = m;
  return `https://www.hyperscan.dev/data?did=${encodeURIComponent(did)}&collection=${encodeURIComponent(collection)}&rkey=${encodeURIComponent(rkey)}`;
}

/**
 * Mint a hypercert attesting to an executed trade.
 * Only call when amountApplied > 0 (trade actually executed).
 *
 * @param {Object} opts - { action, amount, token, reasoning, confidence, amountApplied, priceUsd?, quantity? }
 * @returns {{ uri?: string, cid?: string, skipped?: boolean, error?: string }}
 */
async function mintTradeAttestation(opts) {
  const { action, amount, token, reasoning, confidence, amountApplied, priceUsd, quantity } = opts;

  if (!config.HYPERCERT_ENABLED) {
    return { skipped: true, reason: 'HYPERCERT_ENABLED=false' };
  }

  if (!amountApplied || amountApplied <= 0) {
    return { skipped: true, reason: 'No trade executed (amountApplied=0)' };
  }

  if (action === 'HOLD') {
    return { skipped: true, reason: 'HOLD decisions not attested' };
  }

  const identifier = config.BSKY_IDENTIFIER;
  const password = config.BSKY_APP_PASSWORD;
  if (!identifier || !password) {
    return { skipped: true, reason: 'BSKY_IDENTIFIER or BSKY_APP_PASSWORD not set' };
  }

  try {
    const { AtpAgent } = require('@atproto/api');
    const agent = new AtpAgent({ service: BSKY_SERVICE });
    await agent.login({ identifier, password });

    const actionLabel = action === 'BUY' ? 'Deployed' : action === 'SELL' ? 'Sold' : 'Hedged';
    const title = `SMAF: ${actionLabel} $${amountApplied} ${token}`.slice(0, 256);
    const fillNote =
      priceUsd != null && quantity != null
        ? `Spot ~$${Number(priceUsd).toFixed(2)} qty ${String(quantity).slice(0, 24)}.`
        : '';
    const shortDescription = [
      reasoning?.slice(0, 120) || 'Agent trade decision',
      fillNote,
      `Confidence: ${confidence}%.`,
      config.SIGNAL_ONLY_MODE ? 'Paper trade.' : 'Executed.',
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 500);

    const record = {
      $type: COLLECTION,
      title,
      shortDescription,
      createdAt: new Date().toISOString(),
      workScope: `crypto-trading autonomous agent ${action} ${token}`,
    };

    const result = await agent.com.atproto.repo.createRecord({
      repo: agent.session.did,
      collection: COLLECTION,
      record,
    });

    const uri = result.data.uri;
    const hyperscanUrl = hyperscanUrlFromAtUri(uri);
    console.log('[Hypercert] Attested:', uri);

    return { uri, cid: result.data.cid, hyperscanUrl };
  } catch (e) {
    if (e.code === 'MODULE_NOT_FOUND' && e.message?.includes('@atproto/api')) {
      return { skipped: true, reason: 'Run: npm install @atproto/api' };
    }
    console.error('[Hypercert] Mint failed:', e.message);
    return { error: e.message };
  }
}

/**
 * Mint a hypercert attesting to a deposit (for testing attestation flow).
 *
 * @param {Object} opts - { amount, token }
 * @returns {{ uri?: string, hyperscanUrl?: string, skipped?: boolean, error?: string }}
 */
async function mintDepositAttestation(opts) {
  const { amount, token } = opts;

  if (!config.HYPERCERT_ENABLED) {
    return { skipped: true, reason: 'HYPERCERT_ENABLED=false' };
  }

  if (!amount || amount <= 0) {
    return { skipped: true, reason: 'Invalid amount' };
  }

  const identifier = config.BSKY_IDENTIFIER;
  const password = config.BSKY_APP_PASSWORD;
  if (!identifier || !password) {
    return { skipped: true, reason: 'BSKY_IDENTIFIER or BSKY_APP_PASSWORD not set' };
  }

  try {
    const { AtpAgent } = require('@atproto/api');
    const agent = new AtpAgent({ service: BSKY_SERVICE });
    await agent.login({ identifier, password });

    const title = `SMAF: Deposited $${amount} ${token}`.slice(0, 256);
    const shortDescription = [
      `User added $${amount} ${token} to paper portfolio reserve.`,
      config.SIGNAL_ONLY_MODE ? 'Paper trade.' : 'Deposit.',
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 500);

    const record = {
      $type: COLLECTION,
      title,
      shortDescription,
      createdAt: new Date().toISOString(),
      workScope: `crypto-fund deposit ${token}`,
    };

    const result = await agent.com.atproto.repo.createRecord({
      repo: agent.session.did,
      collection: COLLECTION,
      record,
    });

    const uri = result.data.uri;
    const hyperscanUrl = hyperscanUrlFromAtUri(uri);
    console.log('[Hypercert] Deposit attested:', uri);

    return { uri, cid: result.data.cid, hyperscanUrl };
  } catch (e) {
    if (e.code === 'MODULE_NOT_FOUND' && e.message?.includes('@atproto/api')) {
      return { skipped: true, reason: 'Run: npm install @atproto/api' };
    }
    console.error('[Hypercert] Deposit attestation failed:', e.message);
    return { error: e.message };
  }
}

module.exports = {
  mintTradeAttestation,
  mintDepositAttestation,
  hyperscanUrlFromAtUri,
};
