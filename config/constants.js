/**
 * SMAF - Sovereign Multi-Agent Fund
 * All API keys and configurable constants in one place.
 * Update values here or via .env for easy testing and deployment.
 */

require('dotenv').config();

module.exports = {
  // ============ AGENT RUNTIME ============
  /** Scout poll interval in SECONDS (e.g. 60 = 1 min). Use this for testing. Min 10. */
  SCOUT_POLL_INTERVAL_SECONDS: Math.max(10, parseInt(process.env.SCOUT_POLL_INTERVAL_SECONDS || '60', 10)),
  /** @deprecated Use SCOUT_POLL_INTERVAL_SECONDS. Kept for backward compat. */
  SCOUT_POLL_INTERVAL_MINUTES: Math.max(1, parseInt(process.env.SCOUT_POLL_INTERVAL_MINUTES || '15', 10)),
  /** Scout emergency threshold - score above this = EMERGENCY level */
  SCOUT_EMERGENCY_THRESHOLD: parseInt(process.env.SCOUT_EMERGENCY_THRESHOLD || '80', 10),
  /** Signal score threshold to wake Decision Agent (0-100). Set to 0 to always wake for testing */
  SIGNAL_THRESHOLD: parseInt(process.env.SIGNAL_THRESHOLD || '65', 10),
  /** Force pipeline to run every tick (ignore score) - for testing */
  FORCE_WAKE: process.env.FORCE_WAKE === 'true',
  /** Validator confidence threshold - pass to Executor if above (0-100) */
  VALIDATOR_CONFIDENCE_THRESHOLD: parseInt(process.env.VALIDATOR_CONFIDENCE_THRESHOLD || '60', 10),
  /** Emergency signals bypass threshold check */
  EMERGENCY_BYPASS_THRESHOLD: true,

  // ============ TRADING (Signal-only mode) ============
  /** When true, Executor only emits signals - NO real trades */
  SIGNAL_ONLY_MODE: process.env.SIGNAL_ONLY_MODE !== 'false',
  /** Executor dry run - no real tx (alias for SIGNAL_ONLY_MODE) */
  EXECUTOR_DRY_RUN: process.env.SIGNAL_ONLY_MODE !== 'false',

  // ============ LLM - Kimi K2.5 (Moonshot AI) ============
  KIMI_API_KEY: process.env.KIMI_API_KEY || '',
  KIMI_BASE_URL: process.env.KIMI_BASE_URL || 'https://api.moonshot.ai/v1',
  KIMI_MODEL: process.env.KIMI_MODEL || 'moonshot-v1-128k',

  // ============ MONGODB ============
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/smaf',
  /** Atlas SSL workaround - set true only for dev if tlsv1 alert internal error persists */
  MONGODB_TLS_INSECURE: process.env.MONGODB_TLS_INSECURE === 'true',

  // ============ PRICE ORACLES ============
  /** CoinGecko - free tier, no key needed for basic */
  COINGECKO_API_KEY: process.env.COINGECKO_API_KEY || '',
  COINGECKO_BASE_URL: 'https://api.coingecko.com/api/v3',
  /** CoinMarketCap - optional fallback */
  COINMARKETCAP_API_KEY: process.env.COINMARKETCAP_API_KEY || '',

  // ============ NEWS ============
  /** CryptoPanic - crypto news aggregator */
  CRYPTOPANIC_API_KEY: process.env.CRYPTOPANIC_API_KEY || '',
  CRYPTOPANIC_BASE_URL: 'https://cryptopanic.com/api/v1',

  // ============ SOCIAL - Twitter / X ============
  TWITTER_BEARER_TOKEN: process.env.TWITTER_BEARER_TOKEN || '',
  TWITTER_API_BASE: 'https://api.twitter.com/2',

  // ============ REDDIT ============
  REDDIT_CLIENT_ID: process.env.REDDIT_CLIENT_ID || '',
  REDDIT_CLIENT_SECRET: process.env.REDDIT_CLIENT_SECRET || '',
  REDDIT_USER_AGENT: process.env.REDDIT_USER_AGENT || 'SMAF-Scout-Agent/1.0',

  // ============ WHALE ALERT ============
  WHALE_ALERT_API_KEY: process.env.WHALE_ALERT_API_KEY || '',

  // ============ TELEGRAM (User notifications) ============
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || '',

  // ============ LIT PROTOCOL (wallet signing) ============
  LIT_NETWORK: process.env.LIT_NETWORK || 'datil-test',
  LIT_ENABLED: process.env.LIT_ENABLED === 'true',
  /** Ethereum private key for Lit PKP minting (needs tstLPX on Chronicle) */
  ETHEREUM_PRIVATE_KEY: process.env.ETHEREUM_PRIVATE_KEY || '',
  /** DStack (Phala) HTTP API: GET create_wallet returns { wallet_address } — see docs/LIT_DSTACK_WALLET.md */
  LIT_DSTACK_CREATE_WALLET_URL: process.env.LIT_DSTACK_CREATE_WALLET_URL || '',
  LIT_DSTACK_API_KEY: process.env.LIT_DSTACK_API_KEY || '',

  // ============ SIMULATION MODE ============
  /** Use mock data for testing. Set USE_MOCK_DATA=true for mock (default: false = real APIs) */
  USE_MOCK_DATA: process.env.USE_MOCK_DATA === 'true',
  /** When true, load random 5 from data/news.json and data/tweets.json for testing */
  USE_SAMPLE_DATA: process.env.USE_SAMPLE_DATA === 'true',
  /** Paths to sample data files */
  SAMPLE_NEWS_PATH: process.env.SAMPLE_NEWS_PATH || 'data/news.json',
  SAMPLE_TWEETS_PATH: process.env.SAMPLE_TWEETS_PATH || 'data/tweets.json',
  /** When true, never fall back to mock on API error - return empty instead */
  NO_MOCK_FALLBACK: process.env.NO_MOCK_FALLBACK === 'true',

  // ============ HYPERCERT (Trade attestation) ============
  /** Mint hypercerts for executed trades — verifiable audit trail on Hyperscan */
  HYPERCERT_ENABLED: process.env.HYPERCERT_ENABLED === 'true',
  /** Bluesky handle for attestations */
  BSKY_IDENTIFIER: process.env.BSKY_IDENTIFIER || '',
  /** Bluesky app password: Settings → App Passwords */
  BSKY_APP_PASSWORD: process.env.BSKY_APP_PASSWORD || '',
};
