# 🦾 SMAF — Sovereign Multi-Agent Fund

> **Your crypto. Your rules. An army of AI agents running 24/7 to protect and grow it.**

SMAF is an **autonomous, decentralized** crypto fund manager. Not a trading bot — a **multi-agent system** that watches markets, makes decisions, validates them, executes trades, and mints **on-chain proof** for every move. You set the strategy once. The army does the rest.

---

## Why It's Different

| Traditional bots | SMAF |
|-----------------|------|
| Single script, single logic | **4 specialized agents** with distinct roles |
| Black-box decisions | **Verifiable attestations** on Hyperscan — every trade is provable |
| Centralized, trust-me architecture | **Decentralized** — Lit Protocol wallets, Hypercerts proofs |
| Reactive, rule-only | **LLM-powered reasoning** (Kimi K2.5) + rules + market context |
| Manual oversight | **Autonomous** — runs continuously, minimal user interaction |

---

## The Agent Army

```
┌─────────────────────────────────────────────────────────────────┐
│  SCOUT                                                           │
│  Eyes on the market. News, Twitter, Reddit, price oracles,       │
│  whale movements. Aggregates signals, scores them.               │
│  Score > threshold? → Wake the Decision Agent.                   │
└─────────────────────────┬───────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│  DECISION                                                        │
│  Kimi K2.5 LLM. Loads your strategy, portfolio, market context. │
│  Outputs: BUY | SELL | HEDGE | HOLD + reasoning.                │
└─────────────────────────┬───────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│  VALIDATOR                                                       │
│  Confidence check. Drawdown risk. Upside/downside.               │
│  > 60%? → Executor. < 60%? → Kill & log.                         │
└─────────────────────────┬───────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│  EXECUTOR                                                        │
│  Emits signals, logs trades, notifies via Telegram.             │
│  Mints Hypercert attestation — verifiable proof on-chain.        │
└─────────────────────────────────────────────────────────────────┘
```

Each agent has a job. No single point of failure. No opaque black box.

---

## What It Does

- **Autonomous management** — Set risk, drawdown, tokens once. The system runs.
- **Multi-signal intelligence** — Combines news, social, prices, whale alerts into a single score.
- **LLM-powered decisions** — Kimi K2.5 reasons over your strategy and market context.
- **Paper trading first** — Signals only by default. Flip a switch for real trades when ready.
- **Verifiable proof** — Every executed trade (and deposit) gets a [Hypercert](https://www.hyperscan.dev) attestation. Audit trail, not just logs.
- **Telegram-first** — Onboard via `/start`, get notified on trades. Minimal friction.

---

## Decentralized Stack

| Layer | Tech |
|-------|------|
| **Identity & wallet** | Lit Protocol PKP (when enabled) |
| **Proof / attestation** | Hypercerts on ATProto (Bluesky) → viewable on [Hyperscan](https://www.hyperscan.dev) |
| **Persistence** | MongoDB (users, preferences, trade logs) |

Your strategy. Your wallet. Provable on-chain.

---

## Quick Start

```bash
# Install
npm install

# Run with mock data (no API keys)
npm run start:mock

# Run for real — copy .env.example and add keys
cp .env.example .env
npm start
```

Then message your Telegram bot: `/start` → set risk, drawdown, tokens → deposit funds → the army takes over.

---

## Configuration

| Variable | Description | Default |
|----------|-------------|---------|
| `SCOUT_POLL_INTERVAL_SECONDS` | How often Scout polls (seconds) | 60 |
| `SIGNAL_THRESHOLD` | Score to wake Decision Agent (0–100) | 65 |
| `VALIDATOR_CONFIDENCE_THRESHOLD` | Min confidence to execute | 60 |
| `SIGNAL_ONLY_MODE` | `true` = signals only, no real tx | true |
| `HYPERCERT_ENABLED` | Mint attestations on trades/deposits | false |

See [.env.example](.env.example) for full list. [docs/HYPERCERT.md](docs/HYPERCERT.md) for attestation setup.

---

## Project Structure

```
config/constants.js     # Config — keys, thresholds, modes
src/
  agents/
    scout.js             # Aggregates & scores signals
    decision.js          # Kimi LLM — Buy/Sell/Hedge/Hold
    validator.js         # Confidence check
    executor.js          # Signals, logs, notifications
  hypercert/
    client.js            # Mint attestations (trades + deposits)
  models/
    User.js              # Portfolio, preferences
    TradeLog.js          # Trades + hypercert URIs
  telegram/
    bot.js               # /start, /deposit, /portfolio, /status
  orchestrator.js        # Main loop — Scout → Decision → Validator → Executor
index.js                 # Entry point
```

---

## Roadmap

- [x] Agent army (Scout → Decision → Validator → Executor)
- [x] Telegram bot, onboarding, paper trading
- [x] Hypercert attestations for trades & deposits
- [ ] Lit Protocol — real on-chain execution via PKP
- [ ] Multi-chain, DEX integrations

---

## License

ISC

---

**SMAF** — Sovereign. Multi-Agent. Fund.
