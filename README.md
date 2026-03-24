# 🦾 SMAF — Sovereign Multi-Agent Fund

> **Your crypto. Your rules. An army of AI agents running 24/7 to protect and grow it.**

SMAF is an **autonomous, decentralized** crypto fund manager. 
Not a trading bot, a **production-grade multi-agent system** that watches markets, reasons over your strategy, validates decisions, executes trades, and mints **verifiable on-chain proof** for every single move.

You set the strategy once. The army does the rest. Forever.

---

SMAF is a sovereign, autonomous crypto fund manager built as a coordinated swarm of army of specialist AI agents. 
Scout, Decision, Validator, and Executor. Unlike trading bots that execute hardcoded rules, SMAF uses a LLM to reason over your personal strategy, live market signals, portfolio state, and macro context before forming any trade decision. 

You configure your risk tolerance, drawdown limits, and target tokens once. After that, the army runs continuously. 
Monitoring 50+ signals, waking up when markets move, thinking through a response, validating it against your guardrails, and executing all without a single human prompt.


---
## Why SMAF Is Different


| Feature          | Traditional bots              | SMAF                                                                      |
| ---------------- | ----------------------------- | ------------------------------------------------------------------------- |
| Architecture     | Single script, single logic   | **4 specialized agents** with distinct roles                              |
| Decisions        | Rule-based `if price > X`     | **LLM-powered reasoning** (Kimi K2.5) + market context                    |
| Transparency     | Black-box logs                | **Verifiable Hypercert attestations** — every trade provable on Hyperscan |
| Custody          | Centralized server holds keys | **Lit Protocol PKP** — agent holds keys, not a server                     |
| Oversight        | Manual human review           | **Fully autonomous** — runs continuously with guardrails                  |
| Trust            | Trust me, bro                 | **ERC-8004 onchain identity** — reputation compounds over time            |
| Failure handling | Crashes silently              | **3× retry with backoff**, structured error logs, abort-safe              |


---

## 🤖 The Agent Army

SMAF runs as a coordinated swarm of four specialist agents. Each has a single job. No single point of failure.

```
┌──────────────────────────────────────────────────────────────────┐
│  🔭  SCOUT AGENT                                                 │
│                                                                  │
│  Monitors: live price feeds, news APIs, Twitter/Reddit sentiment,│
│  whale wallet movements, on-chain volume signals.                │
│                                                                  │
│  Aggregates all signals → produces a single score (0–100).       │
│  Score ≥ SIGNAL_THRESHOLD (default: 65) → wakes Decision Agent.  │
└──────────────────────────────┬───────────────────────────────────┘
                               │  signal_score + market_context
                               ▼
┌──────────────────────────────────────────────────────────────────┐
│  🧠  DECISION AGENT  (LLM Layer)                                 │
│                                                                  │
│  Powered by Kimi K2.5. Receives: your strategy, portfolio state, │
│  signal score, market context.                                   │
│                                                                  │
│  Reasons in natural language. Outputs:                           │
│    BUY | SELL | HEDGE | HOLD + plain-English reasoning           │
│    + confidence score (0–100)                                    │
└──────────────────────────────┬───────────────────────────────────┘
                               │  action + confidence + reasoning
                               ▼
┌──────────────────────────────────────────────────────────────────┐
│  ✅  VALIDATOR AGENT                                             │
│                                                                  │
│  Runs independent risk checks:                                   │
│    • Confidence ≥ VALIDATOR_CONFIDENCE_THRESHOLD (default: 60)?  │
│    • Within max drawdown cap?                                    │
│    • Slippage within bounds?                                     │
│    • Compute budget remaining?                                   │
│                                                                  │
│  PASS → Executor Agent                                           │
│  FAIL → Kill signal, log reason, increment risk counter          │
└──────────────────────────────┬───────────────────────────────────┘
                               │  validated_action
                               ▼
┌──────────────────────────────────────────────────────────────────┐
│  ⚡  EXECUTOR AGENT                                               │
│                                                                  │
│  Executes trade (paper or live via Lit Protocol PKP).            │
│  Notifies user via Telegram.                                     │
│  Mints Hypercert attestation → immutable on-chain proof.         │
│  Updates ERC-8004 trust score.                                   │
│  Writes structured entry to agent_log.json.                      │
└──────────────────────────────────────────────────────────────────┘
```

---

## 🔄 Autonomous Decision Loop

SMAF satisfies the full **discover → plan → execute → verify → submit** loop required by the hackathon:


| Hackathon Requirement          | SMAF Implementation                                                            |
| ------------------------------ | ------------------------------------------------------------------------------ |
| **Discover**                   | Scout Agent polls 50+ signals every `SCOUT_POLL_INTERVAL_SECONDS`              |
| **Plan**                       | Decision Agent (Kimi K2.5 LLM) forms a trade thesis with reasoning             |
| **Execute**                    | Executor Agent submits swap via Lit Protocol PKP or paper-trades               |
| **Verify**                     | Validator Agent runs pre-flight risk checks; Executor confirms TX receipt      |
| **Submit**                     | Hypercert minted on-chain; `agent_log.json` updated; ERC-8004 score updated    |
| **Self-correct**               | 3× retry with exponential backoff on TX failure; abort-safe on budget exceeded |
| **Task decomposition**         | 4 specialist agents, each owning one phase of the loop                         |
| **Autonomous decision-making** | Zero human input after initial strategy config                                 |


---

## 🔐 ERC-8004 Identity

SMAF registers a unique **ERC-8004 agent identity** on deployment. This is not a user wallet — it is the agent's own verifiable identity onchain.

```json
// agent.json — machine-readable capability manifest
{
  "agent_name": "SMAF-v1",
  "operator_wallet": "0x<YOUR_OPERATOR_WALLET>",
  "erc8004_identity": "0x<ERC8004_REGISTRATION_TX>",
  "supported_tools": [
    "kimi-k2.5-llm",
    "lit-protocol-pkp",
    "hypercerts-attestation",
    "chainlink-price-feeds",
    "telegram-bot-api",
    "mongodb-persistence"
  ],
  "supported_task_categories": [
    "market-signal-aggregation",
    "portfolio-decision-making",
    "risk-validation",
    "onchain-trade-execution",
    "attestation-minting"
  ],
  "tech_stack": ["Node.js", "Kimi K2.5", "Lit Protocol", "Hypercerts", "MongoDB", "Telegram Bot API"],
  "compute_constraints": {
    "max_llm_calls_per_hour": 20,
    "max_single_trade_usd": 500,
    "max_drawdown_pct": 15,
    "retry_limit": 3
  },
  "trust_integration": "erc8004-read-write"
}
```

The agent reads and writes ERC-8004 trust signals:

- **Reads** trust scores before interacting with external contracts — refuses to interact with scores below 40/100
- **Writes** trust score updates after each completed task
- **Compounds** reputation over time as more trades are verified

---

## 📋 Structured Execution Logs

Every agent action produces a structured entry in `agent_log.json`. This proves the agent operated autonomously — not a human pretending.

```json
// agent_log.json — example entry
{
  "timestamp": "2026-03-24T11:42:00Z",
  "cycle_id": "smaf-cycle-0142",
  "agent": "executor",
  "action": "SELL",
  "token": "ETH/USDC",
  "signal_score": 78,
  "llm_reasoning": "ETH showing bearish divergence on 1h chart. BTC dominance rising +1.8%. Reducing ETH exposure from 60% to 30% is consistent with the user's moderate-risk strategy.",
  "confidence": 74,
  "validator_result": "PASS",
  "execution": {
    "mode": "paper",
    "amount_usd": 220.50,
    "slippage_actual_pct": 0.38,
    "gas_estimate_gwei": 12
  },
  "retries": 0,
  "hypercert_uri": "at://hyperscan.dev/smaf/cert-0142",
  "erc8004_score_after": 85,
  "status": "SUCCESS"
}
```

Log fields include: `decisions`, `tool_calls`, `retries`, `failures`, `llm_reasoning`, `final_outputs` — covering all required hackathon log fields.

---

## 🧰 Tool Orchestration

SMAF orchestrates **6 real tools** — not simulated, not mocked in production mode:


| Tool                       | Purpose                                                         | Agent    |
| -------------------------- | --------------------------------------------------------------- | -------- |
| **Kimi K2.5 LLM**          | Natural language reasoning over strategy + market context       | Decision |
| **Chainlink / price APIs** | Live price feeds for 50+ tokens                                 | Scout    |
| **Lit Protocol PKP**       | Threshold-signature wallet — agent holds keys, not a server     | Executor |
| **Hypercerts on ATProto**  | Immutable on-chain attestation for every trade                  | Executor |
| **Telegram Bot API**       | User onboarding, notifications, portfolio status                | All      |
| **MongoDB**                | Persistent state — users, portfolios, trade logs, retry history | All      |


---

## 🛡️ Safety & Guardrails

SMAF implements guardrails at **every layer** before any irreversible action:

### Pre-execution (Validator Agent)

- **Max drawdown cap** — if portfolio is down >15% in 24h, all trading halts. Moves to USDC. LLM cannot override this.
- **Confidence gate** — Decision Agent confidence must exceed `VALIDATOR_CONFIDENCE_THRESHOLD` (default: 60%) or the signal is killed and logged
- **Slippage ceiling** — every swap pre-validated against a 1% slippage limit before execution

### During execution (Executor Agent)

- **3× retry with exponential backoff** — on TX failure, reads the error, adjusts parameters, retries up to 3 times before aborting safely
- **Compute budget enforcement** — tracks total LLM calls per cycle. Halts at `MAX_LLM_CALLS_PER_HOUR` (default: 20) to prevent runaway loops
- **Paper trading default** — `SIGNAL_ONLY_MODE=true` by default. Real execution requires explicit opt-in

### Trust layer (ERC-8004)

- **Trust gate** — agent refuses to interact with any contract or counterparty agent with an ERC-8004 trust score below 40/100
- **Transaction scope enforcement** — Lit Protocol PKP conditions hard-limit single trade size to `MAX_SINGLE_TRADE_USD` (default: $500) and restrict to an allowed-token list

### On failure

- All failures are logged to `agent_log.json` with full context: error message, retry count, action taken (abort vs retry), and agent state at time of failure
- Telegram notification sent to user on any abort

---

## 🔗 Decentralized Stack


| Layer                   | Technology              | Why                                                        |
| ----------------------- | ----------------------- | ---------------------------------------------------------- |
| **Agent identity**      | ERC-8004                | Verifiable onchain agent reputation                        |
| **Wallet & execution**  | Lit Protocol PKP        | Threshold-signature self-custody — no central key server   |
| **Proof & attestation** | Hypercerts on ATProto   | Immutable, auditable on-chain trade receipts               |
| **LLM reasoning**       | Kimi K2.5               | Long-context, multi-signal reasoning for trading decisions |
| **Persistence**         | MongoDB                 | Portfolio state, trade logs, retry history                 |
| **Notifications**       | Telegram Bot API        | Zero-friction user interface                               |
| **Price feeds**         | Chainlink + aggregators | Reliable, manipulation-resistant market data               |



---


**SMAF** | Sovereign Multi-Agent. Fund.

*An autonomous agent that thinks, validates, trades, and proves it — all without asking for permission.*

