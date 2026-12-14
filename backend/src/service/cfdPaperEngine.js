const axios = require('axios');
const WebSocket = require('ws');
const cfdPaperDao = require('../dao/cfdPaperDao');
const cfdStrategyService = require('./cfdStrategyService');
const binanceWsService = require('./binanceWsService');

const MAX_OPEN_POSITIONS = 4;
const SL_COOLDOWN_MS = 60 * 60 * 1000; // 60 minutes cooldown after SL
const MAX_SINGLE_SL_USD = 12.0; // Max $12 risk per 0.01 lot trade on $200 account
const MIN_FREE_MARGIN_USD = 30.0;

const YAHOO_TO_SYMBOL = {};
for (const inst of Object.values(cfdStrategyService.CFD_INSTRUMENTS)) {
  YAHOO_TO_SYMBOL[inst.yahooTicker] = inst.symbol;
}

function decodeYahooTick(base64Str) {
  try {
    const buf = Buffer.from(base64Str, 'base64');
    let pos = 0;
    const out = {};
    const readVarint = () => {
      let res = 0n;
      let shift = 0n;
      while (pos < buf.length) {
        const b = BigInt(buf[pos++]);
        res |= (b & 0x7fn) << shift;
        if ((b & 0x80n) === 0n) break;
        shift += 7n;
      }
      return res;
    };
    while (pos < buf.length) {
      const tag = Number(readVarint());
      const field = tag >> 3;
      const wire = tag & 7;
      if (wire === 0) {
        const v = readVarint();
        if (field === 3) out.time = Number((v >> 1n) ^ -(v & 1n));
      } else if (wire === 1) {
        pos += 8;
      } else if (wire === 2) {
        const len = Number(readVarint());
        const str = buf.slice(pos, pos + len).toString('utf8');
        if (field === 1) out.id = str;
        pos += len;
      } else if (wire === 5) {
        const f = buf.readFloatLE(pos);
        if (field === 2) out.price = f;
        if (field === 8) out.changePercent = f;
        pos += 4;
      } else {
        break;
      }
    }
    return out;
  } catch (e) {
    return {};
  }
}

class CfdPaperEngine {
  constructor() {
    this.accountId = cfdPaperDao.DEFAULT_ACCOUNT_ID;
    this.candleCache = {}; // { `${symbol}_${tf}`: { candles, fetchedAt, prevClose } }
    this.latestPrices = {}; // { symbol: { price, bid, ask, spotBid, spotAsk, changePct, updatedAt, source } }
    this.lastProcessedCandleTime = {}; // { `${symbol}_${tf}`: unixSeconds }
    this.slCooldowns = {}; // { symbol: expireMs }
    this.pollTimer = null;
    this.fastTickTimer = null;
    this.snapshotTimer = null;
    this.yahooWs = null;
    this.wsReconnectTimer = null;
    this.xauBasis = null; // Live offset between Yahoo GC=F candles and Swissquote Spot XAU/USD
    this.isPolling = false;
    this.isRiskUpdating = false;
  }

  async init() {
    console.log('[CfdEngine] Initializing Exness MT5 CFD Paper Trading Engine ($200, 0.01 Lot)...');
    await cfdPaperDao.initCfdPaperTables();

    // Warm up initial 15m & 1h candles in background so server startup isn't blocked
    this.pollMarketAndRun().catch((err) => {
      console.warn('[CfdEngine] Initial poll warning:', err.message);
    });

    // Real-time tick stream via Yahoo Finance WebSocket
    this.connectYahooWs();

    // Fast real-time BBO & crypto/gold pip streaming every 2 seconds (Swissquote + Binance WS)
    this.fastTickTimer = setInterval(() => {
      this.pollFastRealTimeQuotes().catch(() => {});
    }, 2000);
    if (this.fastTickTimer.unref) this.fastTickTimer.unref();

    // Full candle & strategy poll every 30 seconds
    this.pollTimer = setInterval(() => {
      this.pollMarketAndRun().catch((err) => {
        console.warn('[CfdEngine] Poll error:', err.message);
      });
    }, 30 * 1000);
    if (this.pollTimer.unref) this.pollTimer.unref();

    // Save equity snapshot every 15 minutes
    this.snapshotTimer = setInterval(() => {
      this.recordEquitySnapshot().catch(() => {});
    }, 15 * 60 * 1000);
    if (this.snapshotTimer.unref) this.snapshotTimer.unref();

    console.log('[CfdEngine] Exness CFD Paper Engine started (Real-time WS + Swissquote BBO).');
  }

  connectYahooWs() {
    try {
      if (this.yahooWs) {
        try { this.yahooWs.terminate(); } catch (e) {}
      }
      const ws = new WebSocket('wss://streamer.finance.yahoo.com/');
      this.yahooWs = ws;

      ws.on('open', async () => {
        console.log('[CfdEngine] Yahoo Real-time WebSocket connected.');
        const acc = await cfdPaperDao.getAccount(this.accountId).catch(() => null);
        const syms = acc?.tracked_symbols || cfdPaperDao.DEFAULT_SYMBOLS;
        const tickers = syms.map((s) => {
          const spec = cfdStrategyService.getInstrumentSpec(s);
          YAHOO_TO_SYMBOL[spec.yahooTicker] = spec.symbol;
          return spec.yahooTicker;
        });
        ws.send(JSON.stringify({ subscribe: tickers }));
      });

      ws.on('message', (raw) => {
        const tick = decodeYahooTick(raw.toString());
        if (!tick.id || !Number.isFinite(tick.price) || tick.price <= 0) return;
        const sym = YAHOO_TO_SYMBOL[tick.id] || tick.id;
        this.applyLiveTick(sym, tick.price, tick.changePercent, 'YAHOO_WS');
      });

      ws.on('close', () => {
        if (this.wsReconnectTimer) clearTimeout(this.wsReconnectTimer);
        this.wsReconnectTimer = setTimeout(() => this.connectYahooWs(), 5000);
        if (this.wsReconnectTimer.unref) this.wsReconnectTimer.unref();
      });

      ws.on('error', () => {
        // handled on close
      });
    } catch (err) {
      console.warn('[CfdEngine] Yahoo WS init error:', err.message);
    }
  }

  applyLiveTick(symbol, rawPrice, changePct = null, source = 'LIVE', bid = null, ask = null) {
    const spec = cfdStrategyService.getInstrumentSpec(symbol);
    const price = cfdStrategyService.roundPrice(rawPrice, symbol);
    const prev = this.latestPrices[symbol] || {};
    const computedBid = bid !== null ? cfdStrategyService.roundPrice(bid, symbol) : cfdStrategyService.roundPrice(price - spec.spread / 2, symbol);
    const computedAsk = ask !== null ? cfdStrategyService.roundPrice(ask, symbol) : cfdStrategyService.roundPrice(price + spec.spread / 2, symbol);

    this.latestPrices[symbol] = {
      ...prev,
      price,
      bid: computedBid,
      ask: computedAsk,
      changePct: Number.isFinite(Number(changePct)) ? Number(Number(changePct).toFixed(2)) : (prev.changePct ?? 0),
      updatedAt: new Date().toISOString(),
      source
    };

    // Update the latest candle bar in cache so charts breathe live
    for (const tf of ['5m', '15m', '1h', '4h']) {
      const cached = this.candleCache[`${symbol}_${tf}`];
      if (cached && cached.candles && cached.candles.length > 0) {
        const last = cached.candles[cached.candles.length - 1];
        last.close = price;
        if (price > last.high) last.high = price;
        if (price < last.low) last.low = price;
      }
    }
  }

  resolveAccountId(accountId = null) {
    if (accountId === cfdPaperDao.MANUAL_ACCOUNT_ID) return cfdPaperDao.MANUAL_ACCOUNT_ID;
    return this.accountId;
  }

  async pollFastRealTimeQuotes() {
    // 1. Swissquote interbank live Bid/Ask for FX pairs + XAU Spot pip-by-pip streaming
    const pairs = [
      ['EURUSD', 'EUR', 'USD', false],
      ['GBPUSD', 'GBP', 'USD', false],
      ['USDJPY', 'USD', 'JPY', false],
      ['XAUUSD', 'XAU', 'USD', true]
    ];
    await Promise.all(
      pairs.map(async ([sym, b, q, isXauSpot]) => {
        try {
          const r = await axios.get(
            `https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/${b}/${q}`,
            { timeout: 2000 }
          );
          const top = r.data?.[0]?.spreadProfilePrices?.[0];
          if (top && Number.isFinite(Number(top.bid)) && Number.isFinite(Number(top.ask))) {
            const bid = Number(top.bid);
            const ask = Number(top.ask);
            const mid = (bid + ask) / 2;
            if (isXauSpot) {
              const prev = this.latestPrices[sym] || {};
              if (this.xauBasis === null && Number.isFinite(Number(prev.price))) {
                this.xauBasis = Number(prev.price) - mid;
              }
              this.latestPrices[sym] = {
                ...prev,
                spotBid: cfdStrategyService.roundPrice(bid, sym),
                spotAsk: cfdStrategyService.roundPrice(ask, sym)
              };
              if (this.xauBasis !== null) {
                const syncedPrice = mid + this.xauBasis;
                this.applyLiveTick(sym, syncedPrice, null, 'SWISSQUOTE_XAU', bid + this.xauBasis, ask + this.xauBasis);
              }
            } else {
              this.applyLiveTick(sym, mid, null, 'SWISSQUOTE', bid, ask);
            }
          }
        } catch (e) {
          // ignore transient blip
        }
      })
    );

    // 1b. Tap Binance WebSocket real-time prices for BTCUSD / ETHUSD (zero extra network calls!)
    const btcPx = binanceWsService.getPrice ? binanceWsService.getPrice('BTCUSDT') : null;
    if (Number.isFinite(Number(btcPx)) && Number(btcPx) > 0) {
      this.applyLiveTick('BTCUSD', Number(btcPx), null, 'BINANCE_WS');
    }
    const ethPx = binanceWsService.getPrice ? binanceWsService.getPrice('ETHUSDT') : null;
    if (Number.isFinite(Number(ethPx)) && Number(ethPx) > 0) {
      this.applyLiveTick('ETHUSD', Number(ethPx), null, 'BINANCE_WS');
    }

    // 2. Live PnL & SL/TP check on BOTH Auto Bot account and Manual Chart Practice account
    if (!this.isRiskUpdating) {
      this.isRiskUpdating = true;
      try {
        for (const accId of [this.accountId, cfdPaperDao.MANUAL_ACCOUNT_ID]) {
          const account = await cfdPaperDao.getAccount(accId);
          if (account) {
            const openPos = await cfdPaperDao.getOpenPositions(accId);
            if (openPos.length > 0) {
              await this.updateOpenPositionsAndRisk(account);
            }
          }
        }
      } finally {
        this.isRiskUpdating = false;
      }
    }
  }

  async fetchYahooCandles(symbol, timeframe = '15m') {
    const spec = cfdStrategyService.getInstrumentSpec(symbol);
    const cacheKey = `${symbol}_${timeframe}`;
    const cached = this.candleCache[cacheKey];
    const ttlMs = timeframe === '5m' ? 20 * 1000 : timeframe === '15m' ? 35 * 1000 : 4 * 60 * 1000;

    if (cached && Date.now() - cached.fetchedAt < ttlMs && cached.candles.length > 0) {
      return cached.candles;
    }

    // For BTCUSD / ETHUSD, fetch directly from Binance REST so candles match Binance WS ticks 100%
    if (symbol === 'BTCUSD' || symbol === 'ETHUSD') {
      const binSym = symbol === 'BTCUSD' ? 'BTCUSDT' : 'ETHUSDT';
      const binInt = ['5m', '15m', '1h', '4h'].includes(timeframe) ? timeframe : '15m';
      try {
        const res = await axios.get(`https://api4.binance.com/api/v3/klines?symbol=${binSym}&interval=${binInt}&limit=250`, { timeout: 6000 });
        if (Array.isArray(res.data) && res.data.length > 0) {
          const finalCandles = res.data.map((k) => ({
            time: Math.floor(Number(k[0]) / 1000),
            open: cfdStrategyService.roundPrice(parseFloat(k[1]), symbol),
            high: cfdStrategyService.roundPrice(parseFloat(k[2]), symbol),
            low: cfdStrategyService.roundPrice(parseFloat(k[3]), symbol),
            close: cfdStrategyService.roundPrice(parseFloat(k[4]), symbol),
            volume: parseFloat(k[5]) || 0
          }));
          const latestPrice = finalCandles[finalCandles.length - 1].close;
          const prevClose = finalCandles[0].open;
          const changePct = prevClose > 0 ? Number((((latestPrice - prevClose) / prevClose) * 100).toFixed(2)) : 0;
          this.candleCache[cacheKey] = { candles: finalCandles, fetchedAt: Date.now(), prevClose };
          if (timeframe === '15m' || !this.latestPrices[symbol]) {
            const prev = this.latestPrices[symbol] || {};
            this.latestPrices[symbol] = {
              ...prev,
              price: prev.source === 'BINANCE_WS' && prev.price ? prev.price : latestPrice,
              changePct,
              updatedAt: new Date().toISOString()
            };
          }
          return finalCandles;
        }
      } catch (err) {
        // fallback to Yahoo below
      }
    }

    const yahooInterval = timeframe === '5m' ? '5m' : timeframe === '15m' ? '15m' : '1h';
    const yahooRange = timeframe === '5m' ? '2d' : timeframe === '15m' ? '5d' : '1mo';
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(spec.yahooTicker)}?interval=${yahooInterval}&range=${yahooRange}`;

    try {
      const res = await axios.get(url, {
        timeout: 8000,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      const result = res.data?.chart?.result?.[0];
      const meta = result?.meta || {};
      const timestamps = result?.timestamp || [];
      const quote = result?.indicators?.quote?.[0] || {};

      const seen = new Set();
      const rawCandles = [];
      for (let i = 0; i < timestamps.length; i++) {
        const t = Number(timestamps[i]);
        const o = Number(quote.open?.[i]);
        const h = Number(quote.high?.[i]);
        const l = Number(quote.low?.[i]);
        const c = Number(quote.close?.[i]);
        const v = Number(quote.volume?.[i] || 0);
        if (!Number.isFinite(t) || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) {
          continue;
        }
        if (o <= 0 || h <= 0 || l <= 0 || c <= 0) continue;
        if (seen.has(t)) continue;
        seen.add(t);
        rawCandles.push({
          time: t,
          open: cfdStrategyService.roundPrice(o, symbol),
          high: cfdStrategyService.roundPrice(h, symbol),
          low: cfdStrategyService.roundPrice(l, symbol),
          close: cfdStrategyService.roundPrice(c, symbol),
          volume: Number.isFinite(v) ? v : 0
        });
      }

      rawCandles.sort((a, b) => a.time - b.time);

      const finalCandles = timeframe === '4h' ? this.aggregateTo4h(rawCandles, symbol) : rawCandles;
      if (finalCandles.length > 0) {
        const latestPrice = Number.isFinite(Number(meta.regularMarketPrice))
          ? cfdStrategyService.roundPrice(meta.regularMarketPrice, symbol)
          : finalCandles[finalCandles.length - 1].close;
        const prevClose = Number(meta.previousClose || meta.chartPreviousClose || finalCandles[0].open);
        const changePct = prevClose > 0 ? Number((((latestPrice - prevClose) / prevClose) * 100).toFixed(2)) : 0;

        this.candleCache[cacheKey] = {
          candles: finalCandles,
          fetchedAt: Date.now(),
          prevClose
        };

        if (timeframe === '15m' || !this.latestPrices[symbol]) {
          const prev = this.latestPrices[symbol] || {};
          if (symbol === 'XAUUSD' && Number.isFinite(Number(prev.spotBid)) && Number.isFinite(Number(prev.spotAsk))) {
            const spotMid = (Number(prev.spotBid) + Number(prev.spotAsk)) / 2;
            this.xauBasis = latestPrice - spotMid;
          }
          // For Binance-streamed Crypto & Swissquote-live XAU/FX, preserve fresher live price if already ticking
          const hasFreshLive = prev.source && ['BINANCE_WS', 'SWISSQUOTE_XAU', 'SWISSQUOTE', 'YAHOO_WS'].includes(prev.source) && Number.isFinite(Number(prev.price));
          this.latestPrices[symbol] = {
            ...prev,
            price: hasFreshLive ? prev.price : latestPrice,
            changePct,
            updatedAt: new Date().toISOString()
          };
        }
        return finalCandles;
      }
    } catch (err) {
      if (cached && cached.candles.length > 0) {
        return cached.candles;
      }
      console.warn(`[CfdEngine] Fetch ${symbol} (${timeframe}) failed: ${err.message}`);
    }

    return cached?.candles || [];
  }

  aggregateTo4h(hourlyCandles, symbol) {
    if (!hourlyCandles || hourlyCandles.length === 0) return [];
    const buckets = new Map();
    const FOUR_HOURS = 4 * 3600;
    for (const c of hourlyCandles) {
      const bucketTime = Math.floor(c.time / FOUR_HOURS) * FOUR_HOURS;
      const existing = buckets.get(bucketTime);
      if (!existing) {
        buckets.set(bucketTime, {
          time: bucketTime,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: c.volume
        });
      } else {
        existing.high = cfdStrategyService.roundPrice(Math.max(existing.high, c.high), symbol);
        existing.low = cfdStrategyService.roundPrice(Math.min(existing.low, c.low), symbol);
        existing.close = c.close;
        existing.volume += c.volume;
      }
    }
    return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
  }

  async pollMarketAndRun() {
    if (this.isPolling) return;
    this.isPolling = true;
    try {
      const account = await cfdPaperDao.getAccount(this.accountId);
      if (!account) return;

      const symbols = account.tracked_symbols || cfdPaperDao.DEFAULT_SYMBOLS;
      const activeTf = account.active_timeframe || '15m';

      // 1. Fetch 15m candles (always needed for live prices & SL/TP)
      await Promise.all(symbols.map((sym) => this.fetchYahooCandles(sym, '15m')));
      if (activeTf !== '15m') {
        await Promise.all(symbols.map((sym) => this.fetchYahooCandles(sym, activeTf)));
      }

      // 2. Update open positions & check SL/TP/Breakeven
      await this.updateOpenPositionsAndRisk(account);

      // 3. Evaluate strategies on new closed candles if bot is active
      if (account.is_bot_active) {
        await this.scanAndExecuteSignals(account, symbols, activeTf);
      }
    } finally {
      this.isPolling = false;
    }
  }

  async updateOpenPositionsAndRisk(account) {
    const targetAccId = account?.id || this.accountId;
    const isManualAcc = targetAccId === cfdPaperDao.MANUAL_ACCOUNT_ID;
    const positions = await cfdPaperDao.getOpenPositions(targetAccId);
    let totalUnrealized = 0;

    for (const pos of positions) {
      const liveInfo = this.latestPrices[pos.symbol];
      if (!liveInfo || !liveInfo.price) {
        totalUnrealized += parseFloat(pos.unrealized_pnl || 0);
        continue;
      }

      const currentPrice = liveInfo.price;
      const entryPrice = parseFloat(pos.entry_price);
      const stopLoss = parseFloat(pos.stop_loss);
      const takeProfit = parseFloat(pos.take_profit);
      const lotSize = parseFloat(pos.lot_size || 0.01);
      const spreadCost = parseFloat(pos.spread_cost || 0);

      const grossPnl = cfdStrategyService.calculateCfdPnlUsd(pos.symbol, pos.side, entryPrice, currentPrice, lotSize);
      const netPnl = Number((grossPnl - spreadCost).toFixed(4));

      // Check SL / TP hit
      let exitReason = null;
      let exitPrice = currentPrice;
      if (pos.side === 'BUY') {
        if (currentPrice <= stopLoss) {
          exitReason = pos.is_breakeven_triggered ? 'BREAKEVEN' : 'STOP_LOSS';
          exitPrice = stopLoss;
        } else if (currentPrice >= takeProfit) {
          exitReason = 'TAKE_PROFIT';
          exitPrice = takeProfit;
        }
      } else {
        if (currentPrice >= stopLoss) {
          exitReason = pos.is_breakeven_triggered ? 'BREAKEVEN' : 'STOP_LOSS';
          exitPrice = stopLoss;
        } else if (currentPrice <= takeProfit) {
          exitReason = 'TAKE_PROFIT';
          exitPrice = takeProfit;
        }
      }

      if (exitReason) {
        await this.closePositionInternal(pos, exitPrice, exitReason);
        continue;
      }

      // Auto Breakeven trailing when profit reaches 1.2R (for Auto Bot only; manual practice lets user control BE)
      const riskUsd = Math.abs(cfdStrategyService.calculateCfdPnlUsd(pos.symbol, pos.side, entryPrice, stopLoss, lotSize));
      let updatedSl = stopLoss;
      let beTriggered = Boolean(pos.is_breakeven_triggered);
      if (!isManualAcc && !beTriggered && riskUsd > 0 && grossPnl >= riskUsd * 1.2) {
        const spec = cfdStrategyService.getInstrumentSpec(pos.symbol);
        const beOffset = spec.spread * 1.2;
        updatedSl = cfdStrategyService.roundPrice(pos.side === 'BUY' ? entryPrice + beOffset : entryPrice - beOffset, pos.symbol);
        beTriggered = true;
        await cfdPaperDao.createLog(
          targetAccId,
          pos.symbol,
          pos.strategy_key,
          'INFO',
          `Kéo SL về hòa vốn (Breakeven) lệnh ${pos.side} ${pos.symbol} tại ${updatedSl} sau khi lời +$${netPnl.toFixed(2)}.`
        );
      }

      await cfdPaperDao.updatePosition(pos.id, {
        current_price: currentPrice,
        stop_loss: updatedSl,
        unrealized_pnl: netPnl,
        is_breakeven_triggered: beTriggered
      });

      totalUnrealized += netPnl;
    }

    const freshAcc = await cfdPaperDao.getAccount(targetAccId);
    if (freshAcc) {
      const balance = parseFloat(freshAcc.balance);
      const equity = Number((balance + totalUnrealized).toFixed(2));
      const peakEquity = Math.max(parseFloat(freshAcc.peak_equity || balance), equity);
      const currentDd = peakEquity > 0 ? Number((((peakEquity - equity) / peakEquity) * 100).toFixed(2)) : 0;
      const maxDrawdownPct = Math.max(parseFloat(freshAcc.max_drawdown_pct || 0), currentDd);

      await cfdPaperDao.updateAccount(targetAccId, {
        equity,
        unrealized_pnl: Number(totalUnrealized.toFixed(2)),
        peak_equity: peakEquity,
        max_drawdown_pct: maxDrawdownPct
      });
    }
  }

  async scanAndExecuteSignals(account, symbols, activeTf) {
    const enabledStrategies = account.enabled_strategies || cfdPaperDao.DEFAULT_STRATEGIES;
    if (enabledStrategies.length === 0) return;

    // Circuit Breaker: only pause if actual net equity falls >= 35% below initial balance (never deadlock on historical max_drawdown_pct)
    const initialBal = parseFloat(account.initial_balance || 200);
    const currentEq = parseFloat(account.equity || account.balance || 0);
    const netCapitalLossPct = initialBal > 0 ? ((initialBal - currentEq) / initialBal) * 100 : 0;
    if (netCapitalLossPct >= 35.0 || currentEq < 40.0) {
      return;
    }

    const openPositions = await cfdPaperDao.getOpenPositions(this.accountId);
    if (openPositions.length >= MAX_OPEN_POSITIONS) return;

    const usedMargin = openPositions.reduce((s, p) => s + parseFloat(p.margin || 0), 0);
    const equity = parseFloat(account.equity || account.balance);
    if (equity - usedMargin < MIN_FREE_MARGIN_USD) return;

    const lotSize = parseFloat(account.lot_size || 0.01);
    const leverage = parseInt(account.leverage || 200, 10);

    for (const sym of symbols) {
      if (openPositions.some((p) => p.symbol === sym)) continue;

      const candles = this.candleCache[`${sym}_${activeTf}`]?.candles || [];
      if (candles.length < 55) continue;

      // Use the last COMPLETED candle (candles.length - 2) to avoid repainting
      const closedCandles = candles.slice(0, -1);
      if (closedCandles.length < 55) continue;

      const lastClosedTime = closedCandles[closedCandles.length - 1].time;
      const procKey = `${sym}_${activeTf}`;
      if (this.lastProcessedCandleTime[procKey] === lastClosedTime) continue;
      this.lastProcessedCandleTime[procKey] = lastClosedTime;

      // Check 60-minute Cooldown after SL (RAM + DB)
      const now = Date.now();
      let cdExpire = this.slCooldowns[sym];
      if (!cdExpire) {
        const lastSl = await cfdPaperDao.getLastSlTime(this.accountId, sym);
        if (lastSl && now - lastSl < SL_COOLDOWN_MS) {
          cdExpire = lastSl + SL_COOLDOWN_MS;
          this.slCooldowns[sym] = cdExpire;
        }
      }
      if (cdExpire && now < cdExpire) continue;

      const { evaluations } = cfdStrategyService.evaluateAllStrategies(sym, closedCandles, lotSize);
      const triggered = evaluations
        .filter((ev) => ev.action !== 'HOLD' && enabledStrategies.includes(ev.strategyKey))
        .sort((a, b) => b.confidence - a.confidence);

      if (triggered.length === 0) continue;

      const best = triggered[0];
      if (best.riskUsd > MAX_SINGLE_SL_USD) {
        await cfdPaperDao.createLog(
          this.accountId,
          sym,
          best.strategyKey,
          'WARN',
          `Bỏ qua ${best.action} ${sym}: rủi ro SL tại ${lotSize} lot ($${best.riskUsd}) vượt trần an toàn $${MAX_SINGLE_SL_USD}.`
        );
        continue;
      }

      const livePrice = this.latestPrices[sym]?.price || best.entryPrice;
      const slOffset = Math.abs(best.entryPrice - best.stopLoss);
      const tpOffset = Math.abs(best.takeProfit - best.entryPrice);
      const entry = cfdStrategyService.roundPrice(livePrice, sym);
      const sl = cfdStrategyService.roundPrice(best.action === 'BUY' ? entry - slOffset : entry + slOffset, sym);
      const tp = cfdStrategyService.roundPrice(best.action === 'BUY' ? entry + tpOffset : entry - tpOffset, sym);

      await this.openPositionInternal({
        symbol: sym,
        strategyKey: best.strategyKey,
        timeframe: activeTf,
        side: best.action,
        lotSize,
        leverage,
        entryPrice: entry,
        stopLoss: sl,
        takeProfit: tp,
        entryReason: `[${best.shortName} • ${activeTf}] ${best.summary}`
      });

      openPositions.push({ symbol: sym });
      if (openPositions.length >= MAX_OPEN_POSITIONS) break;
    }
  }

  async openPositionInternal({ accountId = null, symbol, strategyKey, timeframe, side, lotSize, leverage, entryPrice, stopLoss, takeProfit, entryReason }) {
    const targetAccId = this.resolveAccountId(accountId);
    const spec = cfdStrategyService.getInstrumentSpec(symbol);
    const margin = cfdStrategyService.calculateCfdMarginUsd(symbol, entryPrice, lotSize, leverage);
    const spreadCost = cfdStrategyService.calculateCfdSpreadCostUsd(symbol, entryPrice, lotSize);

    const pos = await cfdPaperDao.createPosition({
      accountId: targetAccId,
      symbol,
      strategyKey,
      timeframe,
      side,
      lotSize,
      contractSize: spec.contractSize,
      entryPrice,
      currentPrice: entryPrice,
      stopLoss,
      takeProfit,
      spreadCost,
      margin,
      unrealizedPnl: -spreadCost,
      entryReason
    });

    await cfdPaperDao.createLog(
      targetAccId,
      symbol,
      strategyKey,
      'TRADE',
      `Mở lệnh ${side} ${symbol} (${lotSize} Lot) @ ${entryPrice} | SL: ${stopLoss} | TP: ${takeProfit} | Lý do: ${entryReason}`
    );

    return pos;
  }

  async closePositionInternal(pos, exitPrice, exitReason) {
    const entryPrice = parseFloat(pos.entry_price);
    const lotSize = parseFloat(pos.lot_size || 0.01);
    const spreadCost = parseFloat(pos.spread_cost || 0);

    const grossPnl = cfdStrategyService.calculateCfdPnlUsd(pos.symbol, pos.side, entryPrice, exitPrice, lotSize);
    const netPnl = Number((grossPnl - spreadCost).toFixed(4));

    const order = await cfdPaperDao.createOrder({
      accountId: pos.account_id,
      symbol: pos.symbol,
      strategyKey: pos.strategy_key,
      timeframe: pos.timeframe,
      side: pos.side,
      lotSize,
      contractSize: parseFloat(pos.contract_size),
      entryPrice,
      exitPrice,
      stopLoss: parseFloat(pos.stop_loss),
      takeProfit: parseFloat(pos.take_profit),
      spreadCost,
      realizedPnl: netPnl,
      entryReason: pos.entry_reason,
      exitReason,
      openedAt: pos.opened_at
    });

    await cfdPaperDao.deletePosition(pos.id);

    if (exitReason === 'STOP_LOSS') {
      this.slCooldowns[pos.symbol] = Date.now() + SL_COOLDOWN_MS;
    } else if (netPnl > 0) {
      delete this.slCooldowns[pos.symbol];
    }

    const account = await cfdPaperDao.getAccount(pos.account_id);
    if (account) {
      const newBalance = Number((parseFloat(account.balance) + netPnl).toFixed(2));
      const newRealized = Number((parseFloat(account.realized_pnl) + netPnl).toFixed(2));
      const totalTrades = account.total_trades + 1;
      const winningTrades = netPnl > 0 ? account.winning_trades + 1 : account.winning_trades;
      const losingTrades = netPnl <= 0 ? account.losing_trades + 1 : account.losing_trades;
      const remainingPositions = await cfdPaperDao.getOpenPositions(pos.account_id);
      const remUnrealized = remainingPositions.reduce((s, p) => s + parseFloat(p.unrealized_pnl || 0), 0);
      const newEquity = Number((newBalance + remUnrealized).toFixed(2));
      const peakEquity = Math.max(parseFloat(account.peak_equity || newBalance), newEquity);
      const dd = peakEquity > 0 ? Number((((peakEquity - newEquity) / peakEquity) * 100).toFixed(2)) : 0;

      await cfdPaperDao.updateAccount(pos.account_id, {
        balance: newBalance,
        equity: newEquity,
        realized_pnl: newRealized,
        unrealized_pnl: Number(remUnrealized.toFixed(2)),
        total_trades: totalTrades,
        winning_trades: winningTrades,
        losing_trades: losingTrades,
        peak_equity: peakEquity,
        max_drawdown_pct: Math.max(parseFloat(account.max_drawdown_pct || 0), dd)
      });

      await cfdPaperDao.createEquitySnapshot(pos.account_id, newBalance, newEquity, dd);
    }

    await cfdPaperDao.createLog(
      pos.account_id,
      pos.symbol,
      pos.strategy_key,
      netPnl >= 0 ? 'SUCCESS' : 'WARN',
      `Đóng lệnh ${pos.side} ${pos.symbol} (${exitReason}) @ ${exitPrice} | PnL: ${netPnl >= 0 ? '+' : ''}$${netPnl.toFixed(2)}`
    );

    return order;
  }

  async recordEquitySnapshot() {
    const account = await cfdPaperDao.getAccount(this.accountId);
    if (!account) return;
    const balance = parseFloat(account.balance);
    const equity = parseFloat(account.equity);
    const peak = parseFloat(account.peak_equity || balance);
    const dd = peak > 0 ? Number((((peak - equity) / peak) * 100).toFixed(2)) : 0;
    await cfdPaperDao.createEquitySnapshot(this.accountId, balance, equity, dd);
  }

  // ==========================================
  // PUBLIC API METHODS
  // ==========================================

  async getDashboardData(accountId = null) {
    const targetAccId = this.resolveAccountId(accountId);
    let account = await cfdPaperDao.getAccount(targetAccId);
    if (!account) {
      await cfdPaperDao.initCfdPaperTables();
      account = await cfdPaperDao.getAccount(targetAccId);
    }

    const symbols = account.tracked_symbols || cfdPaperDao.DEFAULT_SYMBOLS;
    const activeTf = account.active_timeframe || '15m';
    const lotSize = parseFloat(account.lot_size || 0.01);

    // Ensure at least initial cache is loaded
    if (Object.keys(this.latestPrices).length === 0) {
      await Promise.all(symbols.map((s) => this.fetchYahooCandles(s, '15m')));
    }

    const [positions, orders, equityHistory, logs] = await Promise.all([
      cfdPaperDao.getOpenPositions(targetAccId),
      cfdPaperDao.getOrderHistory(targetAccId, 50),
      cfdPaperDao.getEquityHistory(targetAccId, 200),
      cfdPaperDao.getLogs(targetAccId, 40)
    ]);

    const usedMargin = positions.reduce((s, p) => s + parseFloat(p.margin || 0), 0);
    const equity = parseFloat(account.equity || account.balance);

    // Build market overview cards with quick signal summary
    const markets = symbols.map((sym) => {
      const spec = cfdStrategyService.getInstrumentSpec(sym);
      const live = this.latestPrices[sym];
      const candles = this.candleCache[`${sym}_${activeTf}`]?.candles || this.candleCache[`${sym}_15m`]?.candles || [];
      let topSignal = 'HOLD';
      let topStrategy = null;
      if (candles.length >= 55) {
        const { evaluations } = cfdStrategyService.evaluateAllStrategies(sym, candles, lotSize);
        const hit = evaluations.find((e) => e.action !== 'HOLD' && (account.enabled_strategies || []).includes(e.strategyKey));
        if (hit) {
          topSignal = hit.action;
          topStrategy = hit.shortName;
        }
      }
      const openPos = positions.find((p) => p.symbol === sym);
      return {
        ...spec,
        price: live?.price || (candles.length ? candles[candles.length - 1].close : null),
        changePct: live?.changePct ?? 0,
        updatedAt: live?.updatedAt || null,
        topSignal,
        topStrategy,
        hasOpenPosition: Boolean(openPos),
        openSide: openPos?.side || null
      };
    });

    return {
      account: {
        ...account,
        used_margin: Number(usedMargin.toFixed(2)),
        free_margin: Number(Math.max(0, equity - usedMargin).toFixed(2))
      },
      markets,
      catalog: Object.values(cfdStrategyService.CFD_INSTRUMENTS),
      strategies: cfdStrategyService.CFD_STRATEGIES,
      positions,
      orders,
      equityHistory,
      logs
    };
  }

  async getChartAnalysis(symbol = 'XAUUSD', timeframe = '15m', strategyFilter = 'ALL', accountId = null) {
    const targetAccId = this.resolveAccountId(accountId);
    const cleanSym = String(symbol || 'XAUUSD').toUpperCase().trim();
    const cleanTf = ['5m', '15m', '1h', '4h'].includes(timeframe) ? timeframe : '15m';

    const account = await cfdPaperDao.getAccount(targetAccId);
    const lotSize = parseFloat(account?.lot_size || 0.01);

    const candles = await this.fetchYahooCandles(cleanSym, cleanTf);
    const spec = cfdStrategyService.getInstrumentSpec(cleanSym);

    if (!candles || candles.length === 0) {
      return {
        symbol: cleanSym,
        timeframe: cleanTf,
        spec,
        candles: [],
        overlays: {},
        latestIndicators: {},
        evaluations: [],
        historicalMarkers: [],
        tradeMarkers: [],
        openPosition: null
      };
    }

    const { indicators, evaluations } = cfdStrategyService.evaluateAllStrategies(cleanSym, candles, lotSize);
    const historicalMarkers = cfdStrategyService.scanHistoricalSignals(cleanSym, candles, strategyFilter, lotSize);

    const buildLineSeries = (arr) => {
      const res = [];
      for (let i = 0; i < candles.length; i++) {
        if (arr[i] !== null && arr[i] !== undefined && Number.isFinite(arr[i])) {
          res.push({ time: candles[i].time, value: cfdStrategyService.roundPrice(arr[i], cleanSym) });
        }
      }
      return res;
    };

    const [openPositions, recentOrders] = await Promise.all([
      cfdPaperDao.getOpenPositions(targetAccId),
      cfdPaperDao.getOrderHistory(targetAccId, 30, cleanSym)
    ]);

    const openPosition = openPositions.find((p) => p.symbol === cleanSym) || null;
    const minCandleTime = candles[0].time;
    const tradeMarkers = recentOrders
      .filter((o) => Math.floor(new Date(o.opened_at).getTime() / 1000) >= minCandleTime)
      .map((o) => {
        const openTs = Math.floor(new Date(o.opened_at).getTime() / 1000);
        // Snap to nearest candle timestamp
        let snapped = candles[candles.length - 1].time;
        for (let i = candles.length - 1; i >= 0; i--) {
          if (candles[i].time <= openTs) {
            snapped = candles[i].time;
            break;
          }
        }
        return {
          time: snapped,
          side: o.side,
          price: parseFloat(o.entry_price),
          realizedPnl: parseFloat(o.realized_pnl),
          strategyKey: o.strategy_key,
          reason: o.entry_reason,
          exitReason: o.exit_reason
        };
      });

    return {
      symbol: cleanSym,
      timeframe: cleanTf,
      spec,
      candles,
      overlays: {
        ema21: buildLineSeries(indicators.series.ema21),
        ema50: buildLineSeries(indicators.series.ema50),
        ema200: buildLineSeries(indicators.series.ema200),
        bbUpper: buildLineSeries(indicators.series.bb.upper),
        bbMiddle: buildLineSeries(indicators.series.bb.middle),
        bbLower: buildLineSeries(indicators.series.bb.lower),
        supportLevels: indicators.latest.supportLevels,
        resistanceLevels: indicators.latest.resistanceLevels
      },
      latestIndicators: {
        close: indicators.latest.close,
        ema21: indicators.latest.ema21 ? cfdStrategyService.roundPrice(indicators.latest.ema21, cleanSym) : null,
        ema50: indicators.latest.ema50 ? cfdStrategyService.roundPrice(indicators.latest.ema50, cleanSym) : null,
        ema200: indicators.latest.ema200 ? cfdStrategyService.roundPrice(indicators.latest.ema200, cleanSym) : null,
        rsi: indicators.latest.rsi ? Number(indicators.latest.rsi.toFixed(1)) : null,
        macd: indicators.latest.macd !== null ? Number(indicators.latest.macd.toFixed(4)) : null,
        macdSignal: indicators.latest.macdSignal !== null ? Number(indicators.latest.macdSignal.toFixed(4)) : null,
        macdHist: indicators.latest.macdHist !== null ? Number(indicators.latest.macdHist.toFixed(4)) : null,
        adx: indicators.latest.adx,
        atr: indicators.latest.atr ? cfdStrategyService.roundPrice(indicators.latest.atr, cleanSym) : null,
        nearestSupport: indicators.latest.nearestSupport,
        nearestResistance: indicators.latest.nearestResistance,
        priceAction: indicators.latest.priceAction
      },
      evaluations,
      historicalMarkers,
      tradeMarkers,
      openPosition
    };
  }

  async toggleBot(isActive) {
    const account = await cfdPaperDao.updateAccount(this.accountId, { is_bot_active: Boolean(isActive) });
    await cfdPaperDao.createLog(
      this.accountId,
      'SYSTEM',
      'SYSTEM',
      'INFO',
      `Exness CFD Auto Bot đã được ${isActive ? 'BẬT' : 'TẮT'}.`
    );
    return account;
  }

  async updateSettings({ enabledStrategies, activeTimeframe, lotSize, leverage, balance }) {
    const updates = {};
    if (Array.isArray(enabledStrategies)) {
      const validKeys = new Set(cfdStrategyService.CFD_STRATEGIES.map((s) => s.key));
      updates.enabled_strategies = enabledStrategies.filter((k) => validKeys.has(k));
    }
    if (activeTimeframe && ['15m', '1h', '4h'].includes(activeTimeframe)) {
      updates.active_timeframe = activeTimeframe;
    }
    if (lotSize !== undefined && !isNaN(parseFloat(lotSize))) {
      // Cap safe lot size between 0.01 and 0.05 to keep $200 account protected
      updates.lot_size = Math.min(0.05, Math.max(0.01, Number(parseFloat(lotSize).toFixed(2))));
    }
    if (leverage !== undefined && !isNaN(parseInt(leverage, 10))) {
      updates.leverage = Math.min(500, Math.max(50, parseInt(leverage, 10)));
    }
    if (balance !== undefined && !isNaN(parseFloat(balance))) {
      const newBal = Math.max(50, parseFloat(balance));
      updates.balance = newBal;
      updates.equity = newBal;
      updates.initial_balance = newBal;
      updates.peak_equity = newBal;
    }

    const account = await cfdPaperDao.updateAccount(this.accountId, updates);
    await cfdPaperDao.createLog(
      this.accountId,
      'SYSTEM',
      'SYSTEM',
      'INFO',
      `Cập nhật cấu hình CFD: Khung ${account.active_timeframe} | ${account.lot_size} Lot | 1:${account.leverage} | ${(account.enabled_strategies || []).length} chiến lược bật.`
    );
    return account;
  }

  async placeManualOrder({
    accountId = null,
    symbol,
    side,
    timeframe = '15m',
    lotSize: customLot = null,
    stopLoss: customSl = null,
    takeProfit: customTp = null,
    strategyKey = 'MANUAL_DEMO',
    entryReason = ''
  }) {
    const targetAccId = this.resolveAccountId(accountId);
    const cleanSym = String(symbol || '').toUpperCase().trim();
    if (!cleanSym) throw new Error('Tài sản CFD không hợp lệ');
    const cleanSide = side === 'SELL' ? 'SELL' : 'BUY';

    const account = await cfdPaperDao.getAccount(targetAccId);
    const openPositions = await cfdPaperDao.getOpenPositions(targetAccId);
    if (openPositions.some((p) => p.symbol === cleanSym)) {
      throw new Error(`Đang có vị thế mở trên ${cleanSym}. Hãy đóng lệnh cũ trước khi vào thêm.`);
    }
    if (openPositions.length >= MAX_OPEN_POSITIONS) {
      throw new Error(`Đã đạt giới hạn tối đa ${MAX_OPEN_POSITIONS} lệnh mở đồng thời để bảo vệ tài khoản $200.`);
    }

    const candles = await this.fetchYahooCandles(cleanSym, timeframe);
    if (!candles || candles.length < 20) {
      throw new Error('Không lấy được dữ liệu giá trực tiếp cho ' + cleanSym);
    }

    const lotSize = customLot !== null && !isNaN(parseFloat(customLot))
      ? Math.min(0.05, Math.max(0.01, Number(parseFloat(customLot).toFixed(2))))
      : parseFloat(account.lot_size || 0.01);
    const leverage = parseInt(account.leverage || 200, 10);
    const { indicators } = cfdStrategyService.evaluateAllStrategies(cleanSym, candles, lotSize);
    const livePrice = this.latestPrices[cleanSym]?.price || candles[candles.length - 1].close;
    const entry = cfdStrategyService.roundPrice(livePrice, cleanSym);
    const rawSl = (indicators.latest.atr || entry * 0.004) * 1.5;
    const spec = cfdStrategyService.getInstrumentSpec(cleanSym);
    const slDist = Math.min(spec.maxSlDist, Math.max(spec.minSlDist, rawSl));

    let sl = cfdStrategyService.roundPrice(cleanSide === 'BUY' ? entry - slDist : entry + slDist, cleanSym);
    let tp = cfdStrategyService.roundPrice(cleanSide === 'BUY' ? entry + slDist * 2.0 : entry - slDist * 2.0, cleanSym);

    if (customSl !== null && customSl !== '' && Number.isFinite(Number(customSl))) {
      const parsedSl = cfdStrategyService.roundPrice(Number(customSl), cleanSym);
      if (cleanSide === 'BUY' && parsedSl >= entry) {
        throw new Error(`Với lệnh BUY, mức Cắt lỗ (SL: ${parsedSl}) phải NHỎ HƠN giá vào hiện tại (${entry}).`);
      }
      if (cleanSide === 'SELL' && parsedSl <= entry) {
        throw new Error(`Với lệnh SELL, mức Cắt lỗ (SL: ${parsedSl}) phải LỚN HƠN giá vào hiện tại (${entry}).`);
      }
      sl = parsedSl;
    }

    if (customTp !== null && customTp !== '' && Number.isFinite(Number(customTp))) {
      const parsedTp = cfdStrategyService.roundPrice(Number(customTp), cleanSym);
      if (cleanSide === 'BUY' && parsedTp <= entry) {
        throw new Error(`Với lệnh BUY, mức Chốt lời (TP: ${parsedTp}) phải LỚN HƠN giá vào hiện tại (${entry}).`);
      }
      if (cleanSide === 'SELL' && parsedTp >= entry) {
        throw new Error(`Với lệnh SELL, mức Chốt lời (TP: ${parsedTp}) phải NHỎ HƠN giá vào hiện tại (${entry}).`);
      }
      tp = parsedTp;
    }

    const pos = await this.openPositionInternal({
      accountId: targetAccId,
      symbol: cleanSym,
      strategyKey,
      timeframe,
      side: cleanSide,
      lotSize,
      leverage,
      entryPrice: entry,
      stopLoss: sl,
      takeProfit: tp,
      entryReason: entryReason || `Lệnh tập tay ${cleanSide} ${lotSize} Lot khung ${timeframe.toUpperCase()}`
    });

    await this.updateOpenPositionsAndRisk(account);
    return pos;
  }

  async movePositionToBreakeven(positionId) {
    const pos = await cfdPaperDao.getPositionById(positionId);
    if (!pos) throw new Error('Không tìm thấy vị thế cần dời hòa vốn');
    const entryPrice = parseFloat(pos.entry_price);
    const currentPrice = this.latestPrices[pos.symbol]?.price || parseFloat(pos.current_price);
    const spec = cfdStrategyService.getInstrumentSpec(pos.symbol);
    const beOffset = spec.spread * 1.1;

    if (pos.side === 'BUY' && currentPrice <= entryPrice + beOffset) {
      throw new Error('Lệnh BUY chưa có lãi đủ để dời SL về hòa vốn (giá hiện tại phải cao hơn giá vào + spread).');
    }
    if (pos.side === 'SELL' && currentPrice >= entryPrice - beOffset) {
      throw new Error('Lệnh SELL chưa có lãi đủ để dời SL về hòa vốn (giá hiện tại phải thấp hơn giá vào - spread).');
    }

    const newSl = cfdStrategyService.roundPrice(pos.side === 'BUY' ? entryPrice + beOffset : entryPrice - beOffset, pos.symbol);
    const updated = await cfdPaperDao.updatePosition(pos.id, {
      stop_loss: newSl,
      is_breakeven_triggered: true
    });
    await cfdPaperDao.createLog(
      pos.account_id,
      pos.symbol,
      pos.strategy_key,
      'INFO',
      `Đã dời SL về hòa vốn (Breakeven) lệnh ${pos.side} ${pos.symbol} tại ${newSl}.`
    );
    return updated;
  }

  async closePositionManually(positionId) {
    const pos = await cfdPaperDao.getPositionById(positionId);
    if (!pos) throw new Error('Không tìm thấy vị thế CFD cần đóng');
    const livePrice = this.latestPrices[pos.symbol]?.price || parseFloat(pos.current_price);
    return this.closePositionInternal(pos, livePrice, 'MANUAL_CLOSE');
  }

  async resetAccount(initialBalance = 200.0, lotSize = 0.01, leverage = 200, accountId = null) {
    const targetAccId = this.resolveAccountId(accountId);
    if (targetAccId === this.accountId) {
      this.slCooldowns = {};
      this.lastProcessedCandleTime = {};
    }
    return cfdPaperDao.resetAccount(targetAccId, initialBalance, lotSize, leverage);
  }

  async getLiveTicks(symbol = 'XAUUSD', timeframe = '15m', accountId = null) {
    const targetAccId = this.resolveAccountId(accountId);
    const cleanSym = String(symbol || 'XAUUSD').toUpperCase().trim();
    const cleanTf = ['5m', '15m', '1h', '4h'].includes(timeframe) ? timeframe : '15m';
    const cached = this.candleCache[`${cleanSym}_${cleanTf}`];
    const lastBar = cached?.candles?.length ? cached.candles[cached.candles.length - 1] : null;
    const [account, positions] = await Promise.all([
      cfdPaperDao.getAccount(targetAccId),
      cfdPaperDao.getOpenPositions(targetAccId)
    ]);
    return {
      prices: this.latestPrices,
      lastBar,
      account: account
        ? {
            balance: account.balance,
            equity: account.equity,
            unrealized_pnl: account.unrealized_pnl,
            realized_pnl: account.realized_pnl
          }
        : null,
      positions
    };
  }

  async addTrackedSymbol(rawSymbol, accountId = null) {
    const targetAccId = this.resolveAccountId(accountId);
    const cleanSym = String(rawSymbol || '').toUpperCase().trim().replace(/[^A-Z0-9=.-]/g, '');
    if (!cleanSym || cleanSym.length > 15) {
      throw new Error('Mã tài sản không hợp lệ');
    }
    const account = await cfdPaperDao.getAccount(targetAccId);
    const current = account?.tracked_symbols || cfdPaperDao.DEFAULT_SYMBOLS;
    if (current.includes(cleanSym)) {
      throw new Error(`Tài sản ${cleanSym} đã có trong danh sách theo dõi.`);
    }
    if (current.length >= 12) {
      throw new Error('Tối đa 12 tài sản cùng lúc để giao diện gọn đẹp và mượt.');
    }

    // Validate by fetching live candles from Yahoo Finance
    const candles = await this.fetchYahooCandles(cleanSym, '15m');
    if (!candles || candles.length < 10) {
      throw new Error(`Không tìm thấy dữ liệu biểu đồ cho mã "${cleanSym}". Hãy chọn trong danh mục gợi ý hoặc nhập đúng mã cổ phiếu Mỹ (vd: AMZN, META, GOOGL).`);
    }

    const updated = [...current, cleanSym];
    const spec = cfdStrategyService.getInstrumentSpec(cleanSym);
    YAHOO_TO_SYMBOL[spec.yahooTicker] = spec.symbol;

    if (this.yahooWs && this.yahooWs.readyState === WebSocket.OPEN) {
      this.yahooWs.send(JSON.stringify({ subscribe: [spec.yahooTicker] }));
    }

    const saved = await cfdPaperDao.updateAccount(targetAccId, { tracked_symbols: updated });
    await cfdPaperDao.createLog(targetAccId, cleanSym, 'SYSTEM', 'INFO', `Đã thêm tài sản ${cleanSym} (${spec.name}) vào danh sách thực hành.`);
    return saved;
  }

  async removeTrackedSymbol(rawSymbol, accountId = null) {
    const targetAccId = this.resolveAccountId(accountId);
    const cleanSym = String(rawSymbol || '').toUpperCase().trim();
    const account = await cfdPaperDao.getAccount(targetAccId);
    const current = account?.tracked_symbols || cfdPaperDao.DEFAULT_SYMBOLS;
    if (!current.includes(cleanSym)) return account;
    if (current.length <= 1) {
      throw new Error('Cần giữ lại ít nhất 1 tài sản trên màn hình.');
    }
    const openPositions = await cfdPaperDao.getOpenPositions(targetAccId);
    if (openPositions.some((p) => p.symbol === cleanSym)) {
      throw new Error(`Đang có lệnh mở trên ${cleanSym}. Hãy đóng lệnh trước khi gỡ tài sản.`);
    }
    const updated = current.filter((s) => s !== cleanSym);
    const saved = await cfdPaperDao.updateAccount(targetAccId, { tracked_symbols: updated });
    await cfdPaperDao.createLog(targetAccId, cleanSym, 'SYSTEM', 'INFO', `Đã gỡ tài sản ${cleanSym} khỏi danh sách hiển thị.`);
    return saved;
  }
}

module.exports = new CfdPaperEngine();
