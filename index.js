#!/usr/bin/env node
/**
 * SMAF - Sovereign Multi-Agent Fund
 * Entry point: MongoDB + Telegram bot + Agent army
 *
 * Usage:
 *   node index.js
 *   USE_MOCK_DATA=true node index.js
 */

require('dotenv').config();
const { connect, disconnect } = require('./src/db/mongodb');
const { launch, stop } = require('./src/telegram/bot');
const { start } = require('./src/orchestrator');

async function main() {
  const cfg = require('./config/constants');
  console.log('\n========================================');
  console.log('  SMAF - Sovereign Multi-Agent Fund');
  console.log('========================================');
  console.log('  Scout poll:', cfg.SCOUT_POLL_INTERVAL_SECONDS, 'sec | Threshold:', cfg.SIGNAL_THRESHOLD, cfg.FORCE_WAKE ? '| FORCE_WAKE=on' : '');
  console.log('  USE_SAMPLE_DATA:', cfg.USE_SAMPLE_DATA, '(random 5 from news.json + tweets.json)');
  console.log('  USE_MOCK_DATA:', cfg.USE_MOCK_DATA, '| SIGNAL_ONLY:', cfg.SIGNAL_ONLY_MODE);
  console.log('========================================\n');

  // 1. Connect MongoDB
  try {
    await connect();
    console.log('[Main] MongoDB connected');
  } catch (e) {
    console.error('[Main] MongoDB failed:', e.message);
  }
  const dbOk = !!require('./src/db/mongodb').getDb();

  // 2. Start orchestrator FIRST (before bot - bot.launch() can block on long-poll)
  console.log('[Main] Starting orchestrator...');
  const intervalId = start((result) => {
    if (result.pipeline?.ran && result.pipeline.results?.length > 0) {
      for (const r of result.pipeline.results) {
        console.log('[Main] Signal for user', r.user, ':', r.executor?.signal?.action);
      }
    }
  });
  console.log('[Main] Orchestrator started - Scout will run first tick now\n');

  // 3. Launch Telegram bot in background (launch even if DB failed - bot will show error on /start)
  if (cfg.TELEGRAM_BOT_TOKEN) {
    launch().then((b) => {
      if (b) console.log('[Main] Telegram bot launched');
      else console.warn('[Main] Telegram bot init returned null');
    }).catch((e) => {
      console.error('[Main] Telegram bot failed:', e);
    });
  } else {
    console.log('[Main] No TELEGRAM_BOT_TOKEN - bot skipped');
  }

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\n[Main] Shutting down...');
    clearInterval(intervalId);
    stop();
    await disconnect();
    process.exit(0);
  });
}

main().catch((e) => {
  console.error('[Main] Startup error:', e);
  process.exit(1);
});
