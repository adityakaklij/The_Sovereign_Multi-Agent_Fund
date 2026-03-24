/**
 * DECISION AGENT
 * Loads user strategy, portfolio state, market context
 * Uses Kimi K2.5 LLM to make Buy/Sell/Hedge/Hold decision with reasoning
 */

const { chat, parseDecisionResponse } = require('../llm/kimi');

const DEFAULT_USER_PROFILE = {
  strategy: 'Growth + Protection',
  maxDrawdown: 12,
  favoriteAssets: ['BTC', 'ETH', 'SOL'],
  rules: [
    'If BTC drops >8%, move 50% BTC to USDC',
    'If ETH drops >10% with no fundamental issue, deploy 20% of reserve',
    'ANY exploit/rug signal on held token → EXIT IMMEDIATELY',
  ],
  portfolio: { BTC: 10000, ETH: 2500, USDC: 3000 },
  reserve: 3000,
};

function buildDecisionPrompt(scoutOutput, userProfile = DEFAULT_USER_PROFILE) {
  const signalsText = scoutOutput.signals
    .map((s) => `${s.source}: ${JSON.stringify(s.data)}`)
    .join('\n');
  const level = scoutOutput.level;
  const breakdown = scoutOutput.breakdown.map((b) => `${b.source}: ${b.score} - ${b.reason}`).join('\n');

  return `You are a crypto fund Decision Agent. Based on the following market signals, decide: BUY, SELL, HEDGE, or HOLD.

## Market Signals (Score: ${scoutOutput.totalScore}, Level: ${level})
${signalsText}

## Signal breakdown
${breakdown}

## User Profile
- Strategy: ${userProfile.strategy}
- Max drawdown: ${userProfile.maxDrawdown}%
- Favorite assets: ${userProfile.favoriteAssets.join(', ')}
- Rules: ${userProfile.rules.join('; ')}
- Portfolio (USD): ${JSON.stringify(userProfile.portfolio)}
- Reserve: $${userProfile.reserve}

## Task
1. Analyze the signals
2. Decide: BUY / SELL / HEDGE / HOLD
3. If BUY/SELL/HEDGE: specify amount in USD and token (e.g. $5000 BTC, $600 ETH)
4. Provide clear reasoning in 2-3 sentences

Respond in this format:
ACTION: [BUY|SELL|HEDGE|HOLD]
AMOUNT: $X (if applicable)
TOKEN: [BTC|ETH|USDC|etc]
REASONING: ...`;
}

async function run(scoutOutput, userProfile) {
  const prompt = buildDecisionPrompt(scoutOutput, userProfile || DEFAULT_USER_PROFILE);

  const response = await chat([
    { role: 'system', content: 'You are a crypto fund Decision Agent. Be concise and decisive.' },
    { role: 'user', content: prompt },
  ]);

  const parsed = parseDecisionResponse(response);
  parsed.rawResponse = response;

  return {
    action: parsed.action,
    amount: parsed.amount,
    token: parsed.token,
    reasoning: parsed.reasoning,
    rawResponse: parsed.rawResponse,
    userProfile: userProfile || DEFAULT_USER_PROFILE,
    scoutContext: {
      level: scoutOutput.level,
      totalScore: scoutOutput.totalScore,
    },
  };
}

module.exports = { run, buildDecisionPrompt, DEFAULT_USER_PROFILE };
