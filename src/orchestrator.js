/**
 * ORCHESTRATOR
 * Main loop: Scout → Decision → Validator → Executor
 * Loads active users from MongoDB, runs pipeline per user
 * Logs trades, sends Telegram notifications
 */

const config = require('../config/constants');
const scout = require('./agents/scout');
const decision = require('./agents/decision');
const validator = require('./agents/validator');
const executor = require('./agents/executor');
const User = require('./models/User');
const TradeLog = require('./models/TradeLog');
const telegram = require('./telegram/bot');
const hypercert = require('./hypercert/client');

async function runPipelineForUser(scoutOutput, user) {
  if (!scoutOutput.shouldWake) return null;

  const userProfile = await User.toDecisionProfile(user);

  const decisionOutput = await decision.run(scoutOutput, userProfile);
  const validatorOutput = validator.run(decisionOutput, scoutOutput);
  const executorOutput = await executor.run(decisionOutput, validatorOutput);

  if (validatorOutput.passed && executorOutput.signal) {
    const fill = await User.applyPortfolioDelta(user.telegramId, executorOutput.signal);
    const tradeDoc = await TradeLog.log(user.telegramId, executorOutput.signal, decisionOutput, validatorOutput, executorOutput, fill);
    const sig = executorOutput.signal;
    const { amountApplied } = fill;

    let hypercertResult = null;
    if (amountApplied > 0 && sig.action !== 'HOLD') {
      hypercertResult = await hypercert.mintTradeAttestation({
        action: sig.action,
        amount: sig.amount,
        token: sig.token,
        reasoning: decisionOutput.reasoning,
        confidence: validatorOutput.validation?.confidence,
        amountApplied,
        priceUsd: fill.priceUsd,
        quantity: fill.quantity,
      });
      if (hypercertResult?.uri && tradeDoc?._id) {
        await TradeLog.addHypercertUri(tradeDoc._id, hypercertResult.uri);
      }
    }

    let userMsg = executorOutput.userMessage;
    if (fill.amountApplied > 0 && fill.priceUsd) {
      const q =
        fill.quantity != null && Number.isFinite(fill.quantity)
          ? fill.quantity.toFixed(8).replace(/\.?0+$/, '')
          : '—';
      userMsg += `\n\n📊 *Fill*: ${q} ${sig.token} @ $${fill.priceUsd.toFixed(2)} (CoinGecko)`;
    }
    if (amountApplied > 0 && hypercertResult?.hyperscanUrl) {
      userMsg += `\n\n📜 [View attestation](${hypercertResult.hyperscanUrl})`;
    }

    if (amountApplied > 0) {
      console.log('[Orchestrator] Portfolio updated:', sig.action, amountApplied, sig.token, fill.priceUsd, hypercertResult?.uri ? '| attested' : '');
      await telegram.sendNotification(user.telegramId, userMsg);
    } else if (sig.action === 'BUY' && sig.amount > 0) {
      const reserve = userProfile.reserve || 0;
      await telegram.sendNotification(
        user.telegramId,
        `⚠️ *Signal received*: Deploy $${sig.amount} into ${sig.token}, but your reserve is $${reserve}.\n\n` +
        `Use \`/deposit ${sig.amount}\` to add funds, then the next signal can execute.`
      );
    } else {
      await telegram.sendNotification(user.telegramId, executorOutput.userMessage);
    }
  }

  return {
    ran: true,
    user: user.telegramId,
    decision: decisionOutput,
    validator: validatorOutput.validation,
    executor: executorOutput,
  };
}

async function tick() {
  const tickStart = Date.now();
  console.log('\n---------- [Orchestrator] Tick', new Date().toISOString(), '----------');

  const scoutOutput = await scout.run();

  console.log(
    `[Orchestrator] Scout: score=${scoutOutput.totalScore} level=${scoutOutput.level} shouldWake=${scoutOutput.shouldWake}`
  );

  const activeUsers = await User.getActiveUsers();
  console.log('[Orchestrator] Active users:', activeUsers.length, activeUsers.length ? `(${activeUsers.map((u) => u.telegramId).join(', ')})` : '');

  if (activeUsers.length === 0) {
    if (scoutOutput.shouldWake) {
      console.log('[Orchestrator] ⚠️ No active users - pipeline skipped. Complete /start in Telegram to activate.');
    } else {
      console.log('[Orchestrator] Score below threshold - no wake. Add active users or lower SIGNAL_THRESHOLD for testing.');
    }
    console.log('[Orchestrator] Tick done in', Date.now() - tickStart, 'ms\n');
    return { scoutOutput, pipeline: null };
  }

  if (!scoutOutput.shouldWake) {
    const intervalSec = scout.getPollIntervalMs() / 1000;
    console.log('[Orchestrator] Score below threshold - sleeping. Next poll in', intervalSec, 'sec.');
    console.log('[Orchestrator] Tick done in', Date.now() - tickStart, 'ms\n');
    return { scoutOutput, pipeline: null };
  }

  console.log('[Orchestrator] Running pipeline for', activeUsers.length, 'user(s)...');

  const results = [];
  for (const user of activeUsers) {
    try {
      const r = await runPipelineForUser(scoutOutput, user);
      if (r) results.push(r);
    } catch (err) {
      console.error(`[Orchestrator] User ${user.telegramId} error:`, err);
    }
  }

  console.log('[Orchestrator] Pipeline complete.', results.length, 'user(s) processed. Tick done in', Date.now() - tickStart, 'ms\n');
  return { scoutOutput, pipeline: { ran: true, results } };
}

function start(onTick) {
  const intervalMs = scout.getPollIntervalMs();

  const intervalSec = intervalMs / 1000;
  console.log(`[Orchestrator] Starting. Scout poll every ${intervalSec} sec`);
  console.log(`[Orchestrator] SIGNAL_ONLY_MODE=${config.SIGNAL_ONLY_MODE} (no real trades)`);

  const run = async () => {
    try {
      const result = await tick();
      if (onTick) onTick(result);
    } catch (err) {
      console.error('[Orchestrator] Error:', err);
    }
  };

  run();
  return setInterval(run, intervalMs);
}

module.exports = { start, tick, runPipelineForUser };
