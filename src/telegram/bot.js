/**
 * Telegram Bot - SMAF
 * Onboarding, /status, /portfolio, trade notifications
 */

const { Telegraf, Markup } = require('telegraf');
const config = require('../../config/constants');
const { getDb } = require('../db/mongodb');
const User = require('../models/User');
const TradeLog = require('../models/TradeLog');
const litPkp = require('../lit/pkp');
const walletGenerator = require('../wallet/generator');
const hypercert = require('../hypercert/client');

let bot = null;
let sendNotificationFn = null;

/**
 * Address to show users: Lit/DStack or on-chain PKP first (non-placeholder), then EOA, then placeholder lit.
 * DStack `wallet_address` from the API is stored on `litWallet.address` and must match what we display here.
 */
function getPublicAddressForDisplay(user) {
  const lit = user.litWallet;
  if (lit?.address && !lit.placeholder) return lit.address;
  if (user.wallet?.address) return user.wallet.address;
  return lit?.address || null;
}

function getBot() {
  if (!config.TELEGRAM_BOT_TOKEN) return null;
  if (bot) return bot;
  bot = new Telegraf(config.TELEGRAM_BOT_TOKEN);
  return bot;
}

function initBot() {
  const b = getBot();
  if (!b) return null;

  // Log incoming /start and commands for debugging
  b.use(async (ctx, next) => {
    const cmd = ctx.message?.text || ctx.message?.caption;
    if (cmd?.startsWith('/')) {
      console.log('[Telegram] Incoming:', ctx.from?.id, cmd);
    }
    return next();
  });

  b.catch((err, ctx) => {
    console.error('[Telegram] Handler error:', err?.message, 'for update', ctx.updateType);
    ctx.reply?.('Something went wrong. Please try again.').catch(() => {});
  });

  /** Send onboarding step message (0 = step 1, 1 = step 2, etc.) */
  async function sendOnboardingStep(ctx, id, step) {
    const steps = [
      {
        msg: `Welcome to SMAF - Sovereign Multi-Agent Fund.\n\nI'll manage your crypto funds autonomously. Let's set up your preferences.\n\nStep 1/5: What's your risk tolerance?`,
        kb: Markup.inlineKeyboard([
          [Markup.button.callback('Low (protect capital)', 'risk:low')],
          [Markup.button.callback('Medium (balanced)', 'risk:medium')],
          [Markup.button.callback('High (growth focus)', 'risk:high')],
        ]),
      },
      {
        msg: `Step 2/5: Max drawdown (how much loss before we act)?`,
        kb: Markup.inlineKeyboard([
          [Markup.button.callback('5%', 'drawdown:5'), Markup.button.callback('8%', 'drawdown:8')],
          [Markup.button.callback('12%', 'drawdown:12'), Markup.button.callback('15%', 'drawdown:15')],
        ]),
      },
      {
        msg: `Step 3/5: Preferred tokens?`,
        kb: Markup.inlineKeyboard([
          [Markup.button.callback('Top 5 by market cap', 'tokens:top5')],
          [Markup.button.callback('Top 10 by volume', 'tokens:top10')],
          [Markup.button.callback('BTC, ETH, SOL only', 'tokens:btc_eth_sol')],
        ]),
      },
      {
        msg: `Step 4/5: Initial portfolio (USD values for each). Reply with numbers, e.g:\nBTC:1000 ETH:500 USDC:500\n\nOr skip with /skip`,
        kb: null,
      },
    ];
    const s = steps[Math.min(step, 3)] || steps[0];
    if (s.kb) await ctx.reply(s.msg, s.kb);
    else await ctx.reply(s.msg);
  }

  // /start - Create user, begin onboarding or show menu
  b.start(async (ctx) => {
    try {
      if (!getDb()) {
        await ctx.reply(
          '⚠️ Database is not connected. Check the terminal for "[Main] MongoDB failed" and fix MONGODB_URI.\n\n' +
          'For Atlas SSL errors: try local MongoDB (mongodb://localhost:27017/smaf) or add your IP to Atlas Network Access.'
        );
        return;
      }
      const id = ctx.from.id;
      const username = ctx.from.username || '';
      const firstName = ctx.from.first_name || '';

      const user = await User.findOrCreate(String(id), username, firstName);

      if (user.status === 'active') {
        await ctx.reply(
          `Welcome back! Your SMAF agent is active.\n\n` +
          `Use /help for all commands.`
        );
        return;
      }

      // Onboarding - resume from current step instead of resetting
      const step = user.onboardingStep ?? 0;
      if (step >= 5) {
        // Step 5 in progress or stuck - complete onboarding (skips wallet if exists)
        return finishOnboarding(ctx, String(id));
      }
      await sendOnboardingStep(ctx, id, step);
    } catch (e) {
      console.error('[Telegram] /start error:', e.message);
      await ctx.reply('Something went wrong. Please try again later.');
    }
  });

  // Risk level
  b.action(/risk:(.+)/, async (ctx) => {
    const risk = ctx.match[1];
    const id = String(ctx.from.id);
    await ctx.answerCbQuery();
    const pref = { ...User.DEFAULT_PREFERENCES, riskLevel: risk };
    await User.updatePreferences(id, pref);
    await User.updateOnboardingStep(id, 2);

    await ctx.editMessageText(`Risk: ${risk} ✓`);
    await ctx.reply(
      `Step 2/5: Max drawdown (how much loss before we act)?`,
      Markup.inlineKeyboard([
        [Markup.button.callback('5%', 'drawdown:5'), Markup.button.callback('8%', 'drawdown:8')],
        [Markup.button.callback('12%', 'drawdown:12'), Markup.button.callback('15%', 'drawdown:15')],
      ])
    );
  });

  // Max drawdown
  b.action(/drawdown:(.+)/, async (ctx) => {
    const pct = parseInt(ctx.match[1], 10);
    const id = String(ctx.from.id);
    await ctx.answerCbQuery();
    const user = await User.findByTelegramId(id);
    const pref = { ...user.preferences, maxDrawdown: pct };
    await User.updatePreferences(id, pref);
    await User.updateOnboardingStep(id, 3);

    await ctx.editMessageText(`Max drawdown: ${pct}% ✓`);
    await ctx.reply(
      `Step 3/5: Preferred tokens?`,
      Markup.inlineKeyboard([
        [Markup.button.callback('Top 5 by market cap', 'tokens:top5')],
        [Markup.button.callback('Top 10 by volume', 'tokens:top10')],
        [Markup.button.callback('BTC, ETH, SOL only', 'tokens:btc_eth_sol')],
      ])
    );
  });

  // Token preference
  b.action(/tokens:(.+)/, async (ctx) => {
    const choice = ctx.match[1];
    const id = String(ctx.from.id);
    await ctx.answerCbQuery();
    const user = await User.findByTelegramId(id);
    const assets = choice === 'top5' ? ['BTC', 'ETH', 'SOL', 'BNB', 'XRP'] : choice === 'top10' ? ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'DOGE', 'AVAX', 'DOT', 'MATIC'] : ['BTC', 'ETH', 'SOL'];
    const pref = { ...user.preferences, favoriteAssets: assets, tokenPreference: choice === 'top5' ? 'top5_by_mcap' : choice === 'top10' ? 'top10_by_volume' : 'custom' };
    await User.updatePreferences(id, pref);
    await User.updateOnboardingStep(id, 4);

    await ctx.editMessageText(`Tokens: ${assets.join(', ')} ✓`);
    await ctx.reply(
      `Step 4/5: Initial portfolio (USD values for each). Reply with numbers, e.g:\nBTC:1000 ETH:500 USDC:500\n\nOr skip with /skip`
    );
  });

  // Text handler for portfolio
  b.on('text', async (ctx, next) => {
    const id = String(ctx.from.id);
    const user = await User.findByTelegramId(id);
    if (user?.status !== 'onboarding' || user?.onboardingStep !== 4) return next();

    const text = ctx.message.text.trim();
    if (text === '/skip') {
      await User.updateOnboardingStep(id, 5);
      await ctx.reply(`Portfolio: default (empty) ✓`);
      return finishOnboarding(ctx, id);
    }

    const portfolio = { BTC: 0, ETH: 0, USDC: 0 };
    const parts = text.split(/\s+/);
    for (const p of parts) {
      const m = p.match(/^(BTC|ETH|USDC|SOL):(\d+)$/i);
      if (m) portfolio[m[1].toUpperCase()] = parseInt(m[2], 10);
    }
    const reserve = (portfolio.USDC || 0) + (portfolio.USDT || 0);
    let positions = {};
    let portfolioOut = portfolio;
    try {
      const built = await User.buildPositionsFromUsdPortfolio(portfolio);
      positions = built.positions;
      portfolioOut = built.portfolio;
    } catch (e) {
      console.warn('[Telegram] buildPositionsFromUsdPortfolio:', e.message);
    }
    const pref = { ...user.preferences, portfolio: portfolioOut, positions, reserve };
    await User.updatePreferences(id, pref);
    await User.updateOnboardingStep(id, 5);
    await ctx.reply(`Portfolio: ${JSON.stringify(portfolioOut)} ✓`);
    return finishOnboarding(ctx, id);
  });

  async function finishOnboarding(ctx, id) {
    const user = await User.findByTelegramId(id);
    const hasWallet = user?.wallet?.address;

    if (!hasWallet) {
      await ctx.reply(`Step 5/5: Creating your wallet...`);
      try {
        const { address, privateKey } = walletGenerator.createWallet();
        await User.setWallet(id, { address, privateKey });
        console.log('[Telegram] Wallet created for user', id, 'address:', address);
      } catch (e) {
        console.error('[Telegram] Wallet creation failed:', e.message);
      }
      try {
        await litPkp.createWalletForUser(id);
      } catch (e) {
        console.warn('[Telegram] Lit wallet:', e.message);
      }
    } else {
      console.log('[Telegram] Resuming user', id, '- wallet already exists:', user.wallet.address);
    }

    await User.setActive(id);
    await ctx.reply(
      `✅ Setup complete! Your SMAF agent is now active.\n\n` +
        `Your wallet has been created. Use /address to view your public address.\n\n` +
        `I'll notify you when trades are executed. Use /status for updates.`
    );
  }

  // /help - Show all commands
  const HELP_TEXT = `*SMAF Commands*

/start - Start or resume setup
/help - Show this help
/deposit - Add funds (e.g. \`/deposit 1000\` or \`/deposit 500 USDC\`)
/status - Latest signals & account status
/portfolio - Your holdings & total funds
/address - Your wallet address (public key)
/swap - Manually swap (e.g. \`/swap 100 USDC BTC\`)
/settings - View preferences`;

  b.command('help', async (ctx) => {
    await ctx.reply(HELP_TEXT, { parse_mode: 'Markdown' });
  });

  // /deposit - Add funds to paper portfolio
  b.command('deposit', async (ctx) => {
    const id = String(ctx.from.id);
    const user = await User.findByTelegramId(id);
    if (!user) {
      await ctx.reply('Use /start to create your account.');
      return;
    }
    const args = (ctx.message.text || '').trim().split(/\s+/).slice(1);
    if (args.length < 1) {
      await ctx.reply(
        `*Deposit Funds (Paper Trade)*\n\n` +
        `Usage: \`/deposit AMOUNT\` or \`/deposit AMOUNT TOKEN\`\n\n` +
        `Examples:\n` +
        `\`/deposit 1000\` - Add $1000 USDC to reserve\n` +
        `\`/deposit 500 USDC\` - Same\n` +
        `\`/deposit 100 BTC\` - Add $100 worth BTC\n\n` +
        `Tokens: ${User.SWAP_TOKENS.join(', ')}\n` +
        `_Paper trade only - no real funds moved._`,
        { parse_mode: 'Markdown' }
      );
      return;
    }
    const amount = parseFloat(args[0]);
    const token = (args[1] || 'USDC').toUpperCase();
    if (!amount || amount <= 0) {
      await ctx.reply('Invalid amount. Use a positive number.');
      return;
    }
    const result = await User.addDeposit(id, amount, token);
    if (!result.ok) {
      await ctx.reply(`❌ ${result.error}`);
      return;
    }
    let attestationLink = '';
    const hypercertResult = await hypercert.mintDepositAttestation({ amount: result.amount, token: result.token });
    if (hypercertResult?.hyperscanUrl) {
      attestationLink = `\n\n📜 [View attestation](${hypercertResult.hyperscanUrl})`;
    } else if (hypercertResult?.error) {
      console.warn('[Telegram] Deposit attestation:', hypercertResult.error);
    }
    await ctx.reply(
      `✅ Deposited $${result.amount} ${result.token}\n\n` +
      `Use /portfolio to see your balance.` +
      attestationLink,
      { parse_mode: 'Markdown' }
    );
  });

  // /status
  b.command('status', async (ctx) => {
    const id = String(ctx.from.id);
    const user = await User.findByTelegramId(id);
    if (!user) {
      await ctx.reply('Use /start to create your account.');
      return;
    }

    const recent = await TradeLog.getRecentForUser(id, 5);
    let msg = `*SMAF Status*\n`;
    msg += `Account: ${user.status}\n`;
    msg += `Strategy: ${user.preferences?.strategy || 'N/A'}\n`;
    msg += `Max drawdown: ${user.preferences?.maxDrawdown || 12}%\n\n`;
    msg += `*Recent signals:*\n`;
    if (recent.length === 0) msg += `No signals yet.\n`;
    else {
      for (const t of recent) {
        const d = new Date(t.timestamp).toLocaleString();
        let line = `${d}: ${t.action} ${t.amount ? '$' + t.amount : ''} ${t.token || ''} (${t.confidence}%)`;
        if (t.priceUsd != null && t.quantity != null) {
          const q = Number(t.quantity);
          const qs = Number.isFinite(q) ? q.toFixed(8).replace(/\.?0+$/, '') : '';
          line += ` • ${qs} @ $${Number(t.priceUsd).toFixed(2)}`;
        }
        if (t.hypercertUri) {
          const url = hypercert.hyperscanUrlFromAtUri(t.hypercertUri);
          line += ` [📜](${url})`;
        }
        msg += line + '\n';
      }
    }
    await ctx.reply(msg, { parse_mode: 'Markdown' });
  });

  // /address - Show user's public key (wallet address)
  b.command('address', async (ctx) => {
    const id = String(ctx.from.id);
    let user = await User.findByTelegramId(id);
    if (!user) {
      await ctx.reply('Use /start to create your account.');
      return;
    }
    let addr = getPublicAddressForDisplay(user);
    if (!addr) {
      try {
        const { address, privateKey } = walletGenerator.createWallet();
        await User.setWallet(id, { address, privateKey });
        addr = address;
        console.log('[Telegram] Wallet generated on-demand for user', id);
      } catch (e) {
        console.error('[Telegram] Wallet generation failed:', e.message);
        await ctx.reply('Could not generate wallet. Please complete /start onboarding.');
        return;
      }
    }
    await ctx.reply(
      `*Your Wallet Address*\n\n\`${addr}\`\n\n` +
        `_This is your public key. Use it to receive funds._`,
      { parse_mode: 'Markdown' }
    );
  });

  // /portfolio - Holdings with qty, live price (CoinGecko), P&L %
  b.command('portfolio', async (ctx) => {
    const id = String(ctx.from.id);
    const user = await User.findByTelegramId(id);
    if (!user) {
      await ctx.reply('Use /start to create your account.');
      return;
    }
    let summary;
    try {
      summary = await User.getLivePortfolioSummary(user);
    } catch (e) {
      console.error('[Telegram] /portfolio:', e.message);
      await ctx.reply('Could not load live prices. Try again shortly.');
      return;
    }
    const r = summary.reserveUsd;
    let msg = `*Your Portfolio*\n\n`;
    if (summary.lines.length === 0) {
      msg += `_No token positions yet._\n\n`;
    }
    for (const row of summary.lines) {
      const pnlStr = row.pnlPct >= 0 ? `+${row.pnlPct.toFixed(2)}` : row.pnlPct.toFixed(2);
      const qtyStr =
        row.qty != null && Number.isFinite(row.qty)
          ? row.qty.toFixed(8).replace(/\.?0+$/, '')
          : '—';
      const priceStr = row.priceUsd != null ? `$${row.priceUsd.toFixed(2)}` : 'N/A (no live price)';
      const legacyNote = row.legacy ? ' _(book value)_' : '';
      msg +=
        `*${row.symbol}*${legacyNote}\n` +
        `  Qty: \`${qtyStr}\`\n` +
        `  Price: ${priceStr}\n` +
        `  Value: $${row.valueUsd.toFixed(2)} (cost $${row.costUsd.toFixed(2)})\n` +
        `  P&L: ${pnlStr}%\n\n`;
    }
    msg += `Reserve (USDC): $${r.toFixed(2)}\n\n`;
    const pnlTotal = summary.totalPnlPct >= 0 ? `+${summary.totalPnlPct.toFixed(2)}` : summary.totalPnlPct.toFixed(2);
    msg += `*Total value*: $${summary.totalValueUsd.toFixed(2)}\n`;
    msg += `*Total cost basis*: $${summary.totalCostUsd.toFixed(2)}\n`;
    msg += `*Portfolio P&L*: ${pnlTotal}%\n\n`;
    msg += `_Live USD via CoinGecko • Paper trade • /deposit to add funds_`;
    await ctx.reply(msg, { parse_mode: 'Markdown' });
  });

  // /swap - Manually swap funds: /swap AMOUNT FROM TO (e.g. /swap 100 USDC BTC)
  b.command('swap', async (ctx) => {
    const id = String(ctx.from.id);
    const user = await User.findByTelegramId(id);
    if (!user) {
      await ctx.reply('Use /start to create your account.');
      return;
    }
    const args = (ctx.message.text || '').trim().split(/\s+/).slice(1);
    if (args.length < 3) {
      await ctx.reply(
        `*Manual Swap*\n\n` +
        `Usage: \`/swap AMOUNT FROM TO\`\n\n` +
        `Example: \`/swap 100 USDC BTC\`\n` +
        `Example: \`/swap 50 BTC ETH\`\n\n` +
        `Tokens: ${User.SWAP_TOKENS.join(', ')}\n` +
        `Reserve = USDC • pricing via CoinGecko`,
        { parse_mode: 'Markdown' }
      );
      return;
    }
    const [amountStr, fromToken, toToken] = args;
    const amount = parseFloat(amountStr);
    if (!amount || amount <= 0) {
      await ctx.reply('Invalid amount. Use a positive number.');
      return;
    }
    const result = await User.applySwap(id, fromToken, amount, toToken);
    if (!result.ok) {
      await ctx.reply(`❌ ${result.error}`);
      return;
    }
    await ctx.reply(
      `✅ Swapped $${result.amount} ${result.from} → ${result.to}\n\n` +
      `Use /portfolio to see updated balance.`,
      { parse_mode: 'Markdown' }
    );
  });

  // /settings
  b.command('settings', async (ctx) => {
    const id = String(ctx.from.id);
    const user = await User.findByTelegramId(id);
    if (!user) {
      await ctx.reply('Use /start to create your account.');
      return;
    }
    const p = user.preferences || {};
    let msg = `*Settings*\n`;
    msg += `Risk: ${p.riskLevel}\n`;
    msg += `Max drawdown: ${p.maxDrawdown}%\n`;
    msg += `Tokens: ${(p.favoriteAssets || []).join(', ')}\n`;
    const primaryAddr = getPublicAddressForDisplay(user);
    msg += `Wallet: ${primaryAddr ? primaryAddr.slice(0, 10) + '...' + primaryAddr.slice(-6) : 'none'}\n`;
    msg += `Lit PKP: ${user.litWallet ? (user.litWallet.placeholder ? 'placeholder' : 'active') : 'none'}\n`;
    await ctx.reply(msg, { parse_mode: 'Markdown' });
  });

  sendNotificationFn = async (telegramId, text) => {
    try {
      await b.telegram.sendMessage(telegramId, text, { parse_mode: 'Markdown' });
    } catch (e) {
      console.error('[Telegram] Notify failed:', e.message);
    }
  };

  return b;
}

async function sendNotification(telegramId, text) {
  if (sendNotificationFn) return sendNotificationFn(telegramId, text);
  if (bot) {
    try {
      await bot.telegram.sendMessage(telegramId, text, { parse_mode: 'Markdown' });
    } catch (e) {
      console.error('[Telegram] Notify failed:', e.message);
    }
  }
}

async function launch() {
  const b = initBot();
  if (!b) {
    if (!config.TELEGRAM_BOT_TOKEN) console.warn('[Telegram] No TELEGRAM_BOT_TOKEN');
    else if (!getDb()) console.warn('[Telegram] DB not connected - bot will show error on /start');
    return null;
  }
  try {
    await b.telegram.deleteWebhook({ drop_pending_updates: true });
    console.log('[Telegram] Webhook cleared - using long polling');
  } catch (e) {
    console.warn('[Telegram] deleteWebhook:', e.message);
  }
  await b.launch();
  console.log('[Telegram] Bot launched - send /start to create account');
  return b;
}

function stop() {
  if (bot) {
    bot.stop('SIGINT');
    bot = null;
  }
}

module.exports = {
  getBot,
  initBot,
  launch,
  stop,
  sendNotification,
};
