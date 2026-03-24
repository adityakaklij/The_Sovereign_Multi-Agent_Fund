/**
 * Kimi K2.5 LLM Client
 * OpenAI-compatible API - Moonshot AI platform
 * https://api.moonshot.ai/v1
 */

const { KIMI_API_KEY, KIMI_BASE_URL, KIMI_MODEL, USE_MOCK_DATA } = require('../../config/constants');

/** Mock LLM response when no API key - simulates Saylor BTC dump scenario */
function mockDecisionResponse() {
  return `ACTION: HEDGE
AMOUNT: $5000
TOKEN: BTC
REASONING: MicroStrategy whale sell + BTC down 6.2% + volume spike. Moving 50% BTC to USDC to protect portfolio per user rules. Historical precedent shows avg 18% further drop after whale dumps.`;
}

async function chat(messages, options = {}) {
  if (!KIMI_API_KEY) {
    if (USE_MOCK_DATA) {
      return mockDecisionResponse();
    }
    throw new Error('KIMI_API_KEY is not configured. Add it to .env');
  }

  const response = await fetch(`${KIMI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${KIMI_API_KEY}`,
    },
    body: JSON.stringify({
      model: options.model || KIMI_MODEL,
      messages,
      temperature: 1, //options.temperature ?? 1,
      max_tokens: options.max_tokens ?? 4096,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Kimi API error ${response.status}: ${err}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}

function parseDecisionResponse(text) {
  const decision = { action: 'HOLD', amount: 0, token: '', reasoning: text };

  const upper = text.toUpperCase();
  const actionMatch = text.match(/ACTION:\s*(BUY|SELL|HEDGE|HOLD)/i);
  if (actionMatch) {
    decision.action = actionMatch[1].toUpperCase();
  } else if (upper.includes('HEDGE') || upper.includes('SWAP') || (upper.includes('MOVE') && upper.includes('USDC'))) {
    decision.action = 'HEDGE';
  } else if (upper.includes('BUY') && !upper.includes("DON'T BUY")) {
    decision.action = 'BUY';
  } else if (upper.includes('EXIT') || upper.includes('LIQUIDAT')) {
    decision.action = 'SELL';
  } else if (upper.includes('SELL') && !upper.includes('WHALE SELL') && !upper.includes('SELL ORDER')) {
    decision.action = 'SELL';
  } else if (upper.includes('HOLD') || upper.includes('WAIT')) {
    decision.action = 'HOLD';
  }

  const amountMatch = text.match(/\$[\d,]+(?:\.\d+)?/);
  if (amountMatch) {
    decision.amount = parseFloat(amountMatch[0].replace(/[$,]/g, ''));
  }

  const tokenMatch = text.match(/\b(BTC|ETH|USDC|SOL|AVAX|MATIC)\b/i);
  if (tokenMatch) {
    decision.token = tokenMatch[1].toUpperCase();
  }

  const reasonMatch = text.match(/REASONING:\s*(.+?)(?=\n\n|\n[A-Z]+:|$)/is);
  if (reasonMatch) {
    decision.reasoning = reasonMatch[1].trim();
  }

  return decision;
}

module.exports = { chat, parseDecisionResponse };
