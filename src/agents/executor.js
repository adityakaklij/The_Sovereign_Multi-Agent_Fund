/**
 * EXECUTOR AGENT
 * For now: SIGNALS ONLY - no real trading
 * - Final consensus check
 * - Emits BUY/SELL/HEDGE signal
 * - Logs as if tx would be built (Lit Protocol, Hypercert placeholder)
 * - User notification placeholder
 */

const { EXECUTOR_DRY_RUN } = require('../../config/constants');

function buildTransactionDescription(decisionOutput) {
  const { action, amount, token } = decisionOutput;
  let desc = `${action} ${amount ? `$${amount}` : ''} ${token ? token : ''}`.trim();
  return desc || action;
}

function emitSignal(decisionOutput, validatorOutput) {
  const txDesc = buildTransactionDescription(decisionOutput);
  const signal = {
    type: 'TRADE_SIGNAL',
    action: decisionOutput.action,
    amount: decisionOutput.amount,
    token: decisionOutput.token,
    reasoning: decisionOutput.reasoning,
    confidence: validatorOutput.validation.confidence,
    transactionDescription: txDesc,
    dryRun: EXECUTOR_DRY_RUN,
    timestamp: new Date().toISOString(),
  };

  if (EXECUTOR_DRY_RUN) {
    console.log('[Executor] SIGNAL (dry run):', JSON.stringify(signal, null, 2));
  }

  return signal;
}

async function run(decisionOutput, validatorOutput) {
  if (!validatorOutput.passed || !validatorOutput.decisionOutput) {
    return { success: false, reason: 'Validator rejected', signal: null };
  }

  const signal = emitSignal(decisionOutput, validatorOutput);

  const userMessage = formatUserNotification(decisionOutput, validatorOutput);

  const result = {
    success: true,
    signal,
    userMessage,
    hypercertPlaceholder: {
      wouldMint: true,
      data: {
        decision: decisionOutput.action,
        reasoning: decisionOutput.reasoning,
        confidence: validatorOutput.validation.confidence,
        txHash: EXECUTOR_DRY_RUN ? '0x_dry_run_placeholder' : null,
      },
    },
  };

  return result;
}

function formatUserNotification(decisionOutput, validatorOutput) {
  const { action, amount, token, reasoning } = decisionOutput;
  const conf = validatorOutput.validation.confidence;

  if (action === 'HOLD') {
    return `No action taken. ${reasoning || 'Market conditions do not warrant a trade.'}`;
  }

  const prefix = validatorOutput.validation.isEmergency ? '⚠️ EMERGENCY ' : '';
  const actionText =
    action === 'BUY'
      ? `Deployed $${amount} into ${token}`
      : action === 'SELL'
        ? `Sold ${token} position`
        : action === 'HEDGE'
          ? `Moved $${amount} ${token} to USDC`
          : action;

  return `${prefix}${actionText}. ${reasoning || ''} (Confidence: ${conf}%)`;
}

module.exports = { run, emitSignal, buildTransactionDescription };
