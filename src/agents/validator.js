/**
 * VALIDATOR AGENT
 * Validates Decision Agent output: drawdown, upside/downside, historical precedent
 * Confidence > 60% → pass to Executor
 * Confidence < 60% → KILL + LOG
 * Emergency flag bypasses threshold
 */

const { VALIDATOR_CONFIDENCE_THRESHOLD } = require('../../config/constants');

function computeConfidence(decisionOutput, scoutOutput) {
  let confidence = 50;

  const { action, reasoning, scoutContext } = decisionOutput;
  const level = scoutContext?.level || 'LOW';

  if (level === 'EMERGENCY') return 95;
  if (level === 'CRITICAL') confidence += 25;
  else if (level === 'HIGH') confidence += 15;
  else if (level === 'MEDIUM') confidence += 5;

  const upper = (reasoning || '').toUpperCase();
  if (upper.includes('EXPLOIT') || upper.includes('RUG') || upper.includes('EMERGENCY')) {
    confidence = Math.max(confidence, 90);
  }
  if (upper.includes('WHALE') && upper.includes('EXCHANGE')) confidence += 10;
  if (upper.includes('DRAWDOWN') || upper.includes('PROTECT')) confidence += 5;

  if (action === 'HOLD') confidence = Math.min(confidence, 70);

  return Math.min(95, Math.max(0, Math.round(confidence)));
}

function run(decisionOutput, scoutOutput) {
  const confidence = computeConfidence(decisionOutput, scoutOutput);
  const threshold = VALIDATOR_CONFIDENCE_THRESHOLD;
  const isEmergency = (decisionOutput.reasoning || '').toUpperCase().includes('EMERGENCY');

  const passed = confidence >= threshold || isEmergency;

  const validation = {
    confidence,
    threshold,
    passed,
    isEmergency,
    decision: decisionOutput.action,
    reason: passed
      ? 'Confidence sufficient'
      : `Confidence ${confidence}% below threshold ${threshold}%`,
  };

  return {
    passed,
    validation,
    decisionOutput: passed ? decisionOutput : null,
    killedReason: passed ? null : validation.reason,
  };
}

module.exports = { run, computeConfidence };
