const axios = require('axios');
const cfdPaperDao = require('../dao/cfdPaperDao');
const cfdStrategyService = require('./cfdStrategyService');
const telegramService = require('./telegramService');

const TV_SCANNER_MAP = Object.freeze({
  XAUUSD: { market: 'cfd', ticker: 'OANDA:XAUUSD' },
  XAGUSD: { market: 'global', ticker: 'TVC:SILVER' },
  USOIL: { market: 'cfd', ticker: 'FX:USOIL' },
  US500: { market: 'cfd', ticker: 'SP:SPX' },
  USTEC: { market: 'global', ticker: 'NASDAQ:NDX' },
  US30: { market: 'cfd', ticker: 'OANDA:US30USD' },
  EURUSD: { market: 'forex', ticker: 'OANDA:EURUSD' },
  GBPUSD: { market: 'forex', ticker: 'OANDA:GBPUSD' },
  USDJPY: { market: 'forex', ticker: 'OANDA:USDJPY' },
  AUDUSD: { market: 'forex', ticker: 'OANDA:AUDUSD' },
  USDCAD: { market: 'forex', ticker: 'OANDA:USDCAD' },
  USDCHF: { market: 'forex', ticker: 'OANDA:USDCHF' },
  EURJPY: { market: 'forex', ticker: 'OANDA:EURJPY' },
  GBPJPY: { market: 'forex', ticker: 'OANDA:GBPJPY' },
  BTCUSD: { market: 'crypto', ticker: 'BINANCE:BTCUSDT' },
  ETHUSD: { market: 'crypto', ticker: 'BINANCE:ETHUSDT' },
  NVDA: { market: 'america', ticker: 'NASDAQ:NVDA' },
  AAPL: { market: 'america', ticker: 'NASDAQ:AAPL' },
  TSLA: { market: 'america', ticker: 'NASDAQ:TSLA' },
  MSFT: { market: 'america', ticker: 'NASDAQ:MSFT' }
});

const TV_COLUMNS = [
  'close',
  'open|15',
  'high|15',
  'low|15',
  'close|15',
  'EMA20|15',
  'EMA50|15',
  'EMA200|15',
  'SMA20|15',
  'EMA20|60',
  'EMA50|60',
  'RSI|15',
  'MACD.macd|15',
  'MACD.signal|15',
  'ADX|15',
  'ATR|15',
  'BB.upper|15',
  'BB.lower|15',
  'high|240',
  'low|240',
  'close|240',
  'Recommend.All|15',
  'Recommend.All|60'
];

const ALERT_COOLDOWN_MS = 60 * 60 * 1000; // 60 minutes per symbol+side to avoid Telegram spam

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function tvRatingLabel(score) {
  if (score === null || score === undefined || !Number.isFinite(Number(score))) return 'Trung tính';
  const s = Number(score);
  if (s >= 0.5) return 'Mua mạnh';
  if (s >= 0.1) return 'Mua';
  if (s <= -0.5) return 'Bán mạnh';
  if (s <= -0.1) return 'Bán';
  return 'Trung tính';
}

function clampSlDist(symbol, rawDist) {
  const spec = cfdStrategyService.getInstrumentSpec(symbol);
  return Math.min(spec.maxSlDist, Math.max(spec.minSlDist, rawDist));
}

/**
 * Pure 4-strategy evaluator on exact TradingView Scanner snapshot.
 * Returns { symbol, tvTicker, price, trendM15, trendH1, rsi15, adx15, atr15, signals: [...] }
 */
function evaluateTvSnapshot(symbol, snap, prevSnap = null, lotSize = 0.01) {
  const spec = cfdStrategyService.getInstrumentSpec(symbol);
  const price = Number(snap.close ?? snap.close15);
  if (!Number.isFinite(price) || price <= 0) return null;

  const open = Number(snap.open15 ?? price);
  const high = Number(snap.high15 ?? price);
  const low = Number(snap.low15 ?? price);
  const close = Number(snap.close15 ?? price);
  const ema20 = Number(snap.ema20_15);
  const ema50 = Number(snap.ema50_15);
  const ema200 = Number(snap.ema200_15);
  const sma20 = Number(snap.sma20_15);
  const ema20H1 = Number(snap.ema20_60);
  const ema50H1 = Number(snap.ema50_60);
  const rsi = Number(snap.rsi15);
  const macd = Number(snap.macd15);
  const macdSignal = Number(snap.macdSignal15);
  const adx = Number(snap.adx15);
  const atr = Number(snap.atr15) || price * 0.003;
  const bbUpper = Number(snap.bbUpper15);
  const bbLower = Number(snap.bbLower15);
  const rec15 = Number(snap.rec15 ?? 0);
  const rec60 = Number(snap.rec60 ?? 0);

  // H4 intraday Pivot Support / Resistance
  const h4High = Number(snap.high240);
  const h4Low = Number(snap.low240);
  const h4Close = Number(snap.close240);
  let support = null;
  let resistance = null;
  if (Number.isFinite(h4High) && Number.isFinite(h4Low) && Number.isFinite(h4Close) && h4High > 0) {
    const pivot = (h4High + h4Low + h4Close) / 3;
    support = cfdStrategyService.roundPrice(2 * pivot - h4High, symbol);
    resistance = cfdStrategyService.roundPrice(2 * pivot - h4Low, symbol);
  }

  const trendM15 = Number.isFinite(ema20) && Number.isFinite(ema50) ? (ema20 > ema50 ? 'TĂNG' : 'GIẢM') : 'ĐI NGANG';
  const trendH1 = Number.isFinite(ema20H1) && Number.isFinite(ema50H1) ? (ema20H1 > ema50H1 ? 'TĂNG' : 'GIẢM') : 'ĐI NGANG';

  const signals = [];
  const makeSetup = (strategyKey, shortName, side, slRaw, rr, reasons, priority) => {
    const slDist = clampSlDist(symbol, slRaw);
    const entry = cfdStrategyService.roundPrice(price, symbol);
    const sl = cfdStrategyService.roundPrice(side === 'BUY' ? entry - slDist : entry + slDist, symbol);
    const tp = cfdStrategyService.roundPrice(side === 'BUY' ? entry + slDist * rr : entry - slDist * rr, symbol);
    const riskUsd = Math.abs(cfdStrategyService.calculateCfdPnlUsd(symbol, side, entry, sl, lotSize));
    const rewardUsd = Math.abs(cfdStrategyService.calculateCfdPnlUsd(symbol, side, entry, tp, lotSize));
    return {
      strategyKey,
      shortName,
      side,
      entry,
      sl,
      tp,
      rr,
      riskUsd: Number(riskUsd.toFixed(2)),
      rewardUsd: Number(rewardUsd.toFixed(2)),
      reasons,
      priority
    };
  };

  // 1. TREND EMA (EMA 20/50/200 M15 + thuận chiều H1 + Pullback sát EMA20 + RSI khỏe)
  if (Number.isFinite(ema20) && Number.isFinite(ema50) && Number.isFinite(rsi)) {
    const macroOkBuy = !Number.isFinite(ema200) || close >= ema200 * 0.999;
    const macroOkSell = !Number.isFinite(ema200) || close <= ema200 * 1.001;
    const h1Buy = !Number.isFinite(ema20H1) || !Number.isFinite(ema50H1) || ema20H1 >= ema50H1 * 0.9995;
    const h1Sell = !Number.isFinite(ema20H1) || !Number.isFinite(ema50H1) || ema20H1 <= ema50H1 * 1.0005;

    if (ema20 > ema50 && macroOkBuy && h1Buy && low <= ema20 + atr * 0.85 && close >= ema20 - atr * 0.2 && close > open && rsi >= 42 && rsi <= 65) {
      signals.push(
        makeSetup(
          'CFD_TREND_PULLBACK',
          'Trend EMA',
          'BUY',
          atr * 1.5,
          2.0,
          [
            `Xu hướng TĂNG đồng thuận M15 & H1 (EMA20=${cfdStrategyService.roundPrice(ema20, symbol)} > EMA50=${cfdStrategyService.roundPrice(ema50, symbol)})`,
            `Giá vừa hồi test vùng EMA20 và bật nến xanh`,
            `RSI(14) = ${rsi.toFixed(1)} ở vùng khỏe, TradingView M15: ${tvRatingLabel(rec15)}`
          ],
          90
        )
      );
    } else if (ema20 < ema50 && macroOkSell && h1Sell && high >= ema20 - atr * 0.85 && close <= ema20 + atr * 0.2 && close < open && rsi >= 35 && rsi <= 58) {
      signals.push(
        makeSetup(
          'CFD_TREND_PULLBACK',
          'Trend EMA',
          'SELL',
          atr * 1.5,
          2.0,
          [
            `Xu hướng GIẢM đồng thuận M15 & H1 (EMA20=${cfdStrategyService.roundPrice(ema20, symbol)} < EMA50=${cfdStrategyService.roundPrice(ema50, symbol)})`,
            `Giá hồi lên vùng EMA20 rồi bị đạp nến đỏ`,
            `RSI(14) = ${rsi.toFixed(1)} thuận chiều giảm, TradingView M15: ${tvRatingLabel(rec15)}`
          ],
          90
        )
      );
    }
  }

  // 2. S/R + PRICE ACTION (Pin Bar tại vùng Hỗ trợ / Kháng cự H4 Pivot)
  const range = high - low;
  const body = Math.abs(close - open);
  const lowerWick = Math.min(open, close) - low;
  const upperWick = high - Math.max(open, close);
  const isBullPin = range > 0 && lowerWick >= range * 0.52 && body <= range * 0.38;
  const isBearPin = range > 0 && upperWick >= range * 0.52 && body <= range * 0.38;

  if (support && isBullPin && low <= support + atr * 0.9 && close >= support - atr * 0.3) {
    signals.push(
      makeSetup(
        'CFD_SR_PRICE_ACTION',
        'S/R + Price Action',
        'BUY',
        atr * 1.4,
        2.0,
        [
          `Giá chạm vùng Hỗ trợ H4 (${support}) và rút chân dưới mạnh (Bullish Pin Bar)`,
          `RSI(14) = ${Number.isFinite(rsi) ? rsi.toFixed(1) : '—'} | Rating TV H1: ${tvRatingLabel(rec60)}`
        ],
        92
      )
    );
  } else if (resistance && isBearPin && high >= resistance - atr * 0.9 && close <= resistance + atr * 0.3) {
    signals.push(
      makeSetup(
        'CFD_SR_PRICE_ACTION',
        'S/R + Price Action',
        'SELL',
        atr * 1.4,
        2.0,
        [
          `Giá chạm vùng Kháng cự H4 (${resistance}) và rút râu trên mạnh (Bearish Pin Bar)`,
          `RSI(14) = ${Number.isFinite(rsi) ? rsi.toFixed(1) : '—'} | Rating TV H1: ${tvRatingLabel(rec60)}`
        ],
        92
      )
    );
  }

  // 3. RSI + MACD (Giao cắt MACD/Signal mới hoặc động lượng đảo chiều đồng thuận EMA50 & Rating TV)
  if (Number.isFinite(macd) && Number.isFinite(macdSignal) && Number.isFinite(rsi) && Number.isFinite(ema50)) {
    const prevMacd = prevSnap ? Number(prevSnap.macd15) : null;
    const prevSig = prevSnap ? Number(prevSnap.macdSignal15) : null;
    const freshBullCross = prevMacd !== null && prevSig !== null && prevMacd <= prevSig && macd > macdSignal;
    const freshBearCross = prevMacd !== null && prevSig !== null && prevMacd >= prevSig && macd < macdSignal;

    if (freshBullCross && rsi >= 50 && rsi <= 68 && close > ema50 && rec15 >= 0.1) {
      signals.push(
        makeSetup(
          'CFD_RSI_MACD',
          'RSI + MACD',
          'BUY',
          atr * 1.5,
          2.0,
          [
            `MACD vừa cắt lên trên Signal trên TradingView M15`,
            `RSI(14) = ${rsi.toFixed(1)} trên mốc 50 và giá đứng vững trên EMA50 (${cfdStrategyService.roundPrice(ema50, symbol)})`,
            `Đánh giá TradingView: M15 ${tvRatingLabel(rec15)} / H1 ${tvRatingLabel(rec60)}`
          ],
          85
        )
      );
    } else if (freshBearCross && rsi <= 50 && rsi >= 32 && close < ema50 && rec15 <= -0.1) {
      signals.push(
        makeSetup(
          'CFD_RSI_MACD',
          'RSI + MACD',
          'SELL',
          atr * 1.5,
          2.0,
          [
            `MACD vừa cắt xuống dưới Signal trên TradingView M15`,
            `RSI(14) = ${rsi.toFixed(1)} dưới mốc 50 và giá nằm dưới EMA50 (${cfdStrategyService.roundPrice(ema50, symbol)})`,
            `Đánh giá TradingView: M15 ${tvRatingLabel(rec15)} / H1 ${tvRatingLabel(rec60)}`
          ],
          85
        )
      );
    }
  }

  // 4. BB REVERSION (Sideway ADX <= 26 + chạm biên Bollinger + RSI quá mua/quá bán)
  if (Number.isFinite(adx) && Number.isFinite(bbLower) && Number.isFinite(bbUpper) && Number.isFinite(rsi)) {
    if (adx <= 26 && low <= bbLower * 1.0008 && rsi <= 34 && close > open) {
      signals.push(
        makeSetup(
          'CFD_BB_REVERSION',
          'BB Reversion',
          'BUY',
          atr * 1.3,
          1.5,
          [
            `Thị trường đi ngang (ADX = ${adx.toFixed(1)} <= 26), giá chạm biên dưới Bollinger (${cfdStrategyService.roundPrice(bbLower, symbol)})`,
            `RSI(14) quá bán (${rsi.toFixed(1)}) và xuất hiện nến xanh bật hồi về SMA20 (${cfdStrategyService.roundPrice(sma20 || price, symbol)})`
          ],
          80
        )
      );
    } else if (adx <= 26 && high >= bbUpper * 0.9992 && rsi >= 66 && close < open) {
      signals.push(
        makeSetup(
          'CFD_BB_REVERSION',
          'BB Reversion',
          'SELL',
          atr * 1.3,
          1.5,
          [
            `Thị trường đi ngang (ADX = ${adx.toFixed(1)} <= 26), giá chạm biên trên Bollinger (${cfdStrategyService.roundPrice(bbUpper, symbol)})`,
            `RSI(14) quá mua (${rsi.toFixed(1)}) và xuất hiện nến đỏ quay đầu về SMA20 (${cfdStrategyService.roundPrice(sma20 || price, symbol)})`
          ],
          80
        )
      );
    }
  }

  signals.sort((a, b) => b.priority - a.priority);

  return {
    symbol,
    name: spec.name,
    decimals: spec.decimals,
    tvTicker: snap.tvTicker || TV_SCANNER_MAP[symbol]?.ticker || symbol,
    price: cfdStrategyService.roundPrice(price, symbol),
    trendM15,
    trendH1,
    rsi15: Number.isFinite(rsi) ? Number(rsi.toFixed(1)) : null,
    adx15: Number.isFinite(adx) ? Number(adx.toFixed(1)) : null,
    atr15: Number.isFinite(atr) ? cfdStrategyService.roundPrice(atr, symbol) : null,
    support,
    resistance,
    rec15,
    rec60,
    rec15Label: tvRatingLabel(rec15),
    rec60Label: tvRatingLabel(rec60),
    signals
  };
}

class TradingViewAlertService {
  constructor() {
    this.timer = null;
    this.prevSnapshots = {}; // { symbol: snap }
    this.lastAlertTime = {}; // { `${symbol}_${side}`: timestampMs }
    this.isScanning = false;
  }

  init() {
    // Run every 5 minutes to catch fresh TradingView signals cleanly
    this.timer = setInterval(() => {
      this.scanAndNotify().catch((err) => {
        console.warn('[TvAlert] Scan error:', err.message);
      });
    }, 5 * 60 * 1000);
    if (this.timer.unref) this.timer.unref();

    // Warm up previous snapshots once after 10 seconds (without spamming alerts on boot)
    setTimeout(() => {
      this.fetchTrackedSnapshots()
        .then((snaps) => {
          for (const [sym, snap] of Object.entries(snaps)) {
            this.prevSnapshots[sym] = snap;
          }
          console.log(`[TvAlert] TradingView Scanner initialized (${Object.keys(snaps).length} symbols).`);
        })
        .catch(() => {});
    }, 10000);
  }

  async getActiveSymbols() {
    try {
      const [autoAcc, manualAcc] = await Promise.all([
        cfdPaperDao.getAccount(cfdPaperDao.DEFAULT_ACCOUNT_ID),
        cfdPaperDao.getAccount(cfdPaperDao.MANUAL_ACCOUNT_ID)
      ]);
      const set = new Set();
      (manualAcc?.tracked_symbols || []).forEach((s) => set.add(s));
      (autoAcc?.tracked_symbols || []).forEach((s) => set.add(s));
      if (set.size > 0) return Array.from(set);
    } catch (e) {}
    return cfdPaperDao.DEFAULT_SYMBOLS;
  }

  async fetchTrackedSnapshots(symbolsOverride = null) {
    const symbols = symbolsOverride || (await this.getActiveSymbols());
    const byMarket = {};
    const tickerToSymbol = {};

    for (const sym of symbols) {
      const entry = TV_SCANNER_MAP[sym] || { market: 'america', ticker: `NASDAQ:${sym}` };
      if (!byMarket[entry.market]) byMarket[entry.market] = [];
      byMarket[entry.market].push(entry.ticker);
      tickerToSymbol[entry.ticker] = sym;
    }

    const snapshots = {};
    await Promise.all(
      Object.entries(byMarket).map(async ([market, tickers]) => {
        try {
          const res = await axios.post(
            `https://scanner.tradingview.com/${market}/scan`,
            { symbols: { tickers }, columns: TV_COLUMNS },
            { timeout: 6000 }
          );
          for (const row of res.data?.data || []) {
            const sym = tickerToSymbol[row.s];
            if (!sym || !Array.isArray(row.d)) continue;
            const d = row.d;
            snapshots[sym] = {
              tvTicker: row.s,
              close: d[0],
              open15: d[1],
              high15: d[2],
              low15: d[3],
              close15: d[4],
              ema20_15: d[5],
              ema50_15: d[6],
              ema200_15: d[7],
              sma20_15: d[8],
              ema20_60: d[9],
              ema50_60: d[10],
              rsi15: d[11],
              macd15: d[12],
              macdSignal15: d[13],
              adx15: d[14],
              atr15: d[15],
              bbUpper15: d[16],
              bbLower15: d[17],
              high240: d[18],
              low240: d[19],
              close240: d[20],
              rec15: d[21],
              rec60: d[22]
            };
          }
        } catch (err) {
          console.warn(`[TvAlert] Scanner (${market}) error:`, err.message);
        }
      })
    );

    return snapshots;
  }

  formatSingleAlertMessage(evalRes, sig) {
    const icon = sig.side === 'BUY' ? '🟢' : '🔴';
    const reasonsText = sig.reasons.map((r) => `  • ${escapeHtml(r)}`).join('\n');
    return (
      `${icon} <b>TÍN HIỆU TRADINGVIEW (THAM KHẢO): ${sig.side} ${evalRes.symbol}</b>\n` +
      `📌 Nguồn chuẩn: <code>${escapeHtml(evalRes.tvTicker)}</code> (M15)\n` +
      `🧭 Chiến lược: <b>${escapeHtml(sig.shortName)}</b>\n\n` +
      `💵 Giá hiện tại: <b>${sig.entry}</b>\n` +
      `🛑 Cắt lỗ (SL): <code>${sig.sl}</code> (≈ -$${sig.riskUsd.toFixed(2)} / 0.01 Lot)\n` +
      `🎯 Chốt lời (TP): <code>${sig.tp}</code> (≈ +$${sig.rewardUsd.toFixed(2)} • R:R 1:${sig.rr})\n\n` +
      `📝 <b>Lý do kỹ thuật:</b>\n${reasonsText}\n\n` +
      `⚠️ <i>Lưu ý: Tín hiệu tự động phục vụ học tập & đối chiếu trên biểu đồ TradingView, không phải lời khuyên đầu tư chắc thắng. Luôn kiểm tra tin tức Mỹ & quản trị rủi ro.</i>`
    );
  }

  formatBatchAlertMessage(items) {
    if (!Array.isArray(items) || items.length === 0) return '';
    if (items.length === 1) {
      return this.formatSingleAlertMessage(items[0].evalRes, items[0].sig);
    }

    const nowStr = new Date().toLocaleTimeString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit'
    });

    const blocks = items.map(({ evalRes, sig }, idx) => {
      const icon = sig.side === 'BUY' ? '🟢' : '🔴';
      const reasonsText = sig.reasons.map((r) => `  • ${escapeHtml(r)}`).join('\n');
      return (
        `${idx + 1}. ${icon} <b>${sig.side} ${evalRes.symbol}</b> — <b>${escapeHtml(sig.shortName)}</b>\n` +
        `📌 Nguồn: <code>${escapeHtml(evalRes.tvTicker)}</code> (M15)\n` +
        `💵 Giá hiện tại: <b>${sig.entry}</b>\n` +
        `🛑 SL: <code>${sig.sl}</code> (-$${sig.riskUsd.toFixed(2)}) | 🎯 TP: <code>${sig.tp}</code> (+$${sig.rewardUsd.toFixed(2)} • R:R 1:${sig.rr})\n` +
        `📝 Lý do:\n${reasonsText}`
      );
    });

    return (
      `🚨 <b>TỔNG HỢP ${items.length} TÍN HIỆU TRADINGVIEW (${nowStr} VN)</b>\n` +
      `<i>Các mã cùng đạt điều kiện trong nhịp quét M15 (ước tính 0.01 Lot)</i>\n\n` +
      blocks.join('\n\n────────────────────\n\n') +
      `\n\n⚠️ <i>Lưu ý: Tín hiệu tự động phục vụ học tập & đối chiếu trên biểu đồ TradingView, không phải lời khuyên đầu tư chắc thắng. Luôn kiểm tra tin tức Mỹ & quản trị rủi ro.</i>`
    );
  }

  async scanAndNotify() {
    if (this.isScanning) return;
    this.isScanning = true;
    try {
      const snapshots = await this.fetchTrackedSnapshots();
      const now = Date.now();
      const matchedItems = [];

      for (const [sym, snap] of Object.entries(snapshots)) {
        const prev = this.prevSnapshots[sym] || null;
        const evalRes = evaluateTvSnapshot(sym, snap, prev, 0.01);
        this.prevSnapshots[sym] = snap;

        if (!evalRes || evalRes.signals.length === 0) continue;

        const best = evalRes.signals[0];
        const cdKey = `${sym}_${best.side}`;
        if (this.lastAlertTime[cdKey] && now - this.lastAlertTime[cdKey] < ALERT_COOLDOWN_MS) {
          continue;
        }

        this.lastAlertTime[cdKey] = now;
        matchedItems.push({ evalRes, sig: best });
      }

      if (matchedItems.length > 0) {
        const msg = this.formatBatchAlertMessage(matchedItems);
        await telegramService.sendMessage(null, msg);
        const summary = matchedItems.map((it) => `${it.sig.side} ${it.evalRes.symbol}@${it.sig.entry}`).join(', ');
        console.log(`[TvAlert] Sent bundled Telegram alert (${matchedItems.length}): ${summary}`);
      }
    } finally {
      this.isScanning = false;
    }
  }

  async buildOnDemandSummaryText() {
    const symbols = await this.getActiveSymbols();
    const snapshots = await this.fetchTrackedSnapshots(symbols);
    const lines = [];
    const nowStr = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });

    lines.push(`📡 <b>QUÉT TRADINGVIEW TRỰC TIẾP (${nowStr} VN)</b>`);
    lines.push(`<i>Chuẩn giá OANDA / Binance — áp dụng 4 chiến lược M15</i>\n`);

    for (const sym of symbols) {
      const snap = snapshots[sym];
      if (!snap) continue;
      const ev = evaluateTvSnapshot(sym, snap, this.prevSnapshots[sym] || null, 0.01);
      if (!ev) continue;

      if (ev.signals.length > 0) {
        const s = ev.signals[0];
        const icon = s.side === 'BUY' ? '🟢' : '🔴';
        lines.push(
          `${icon} <b>${ev.symbol}</b>: <b>${ev.price}</b> → <b>${s.side} (${escapeHtml(s.shortName)})</b>\n` +
          `   SL: <code>${s.sl}</code> (-$${s.riskUsd}) | TP: <code>${s.tp}</code> (+$${s.rewardUsd})\n` +
          `   Lý do: ${escapeHtml(s.reasons[0])}`
        );
      } else {
        const trendIcon = ev.trendM15 === 'TĂNG' ? '📈' : '📉';
        lines.push(
          `⚪ <b>${ev.symbol}</b>: <b>${ev.price}</b> (${trendIcon} M15 ${ev.trendM15} | H1 ${ev.trendH1} | RSI ${ev.rsi15 ?? '—'})\n` +
          `   Trạng thái: <b>CHỜ</b> • TV M15: ${ev.rec15Label} / H1: ${ev.rec60Label}`
        );
      }
    }

    lines.push(`\n⚠️ <i>Tín hiệu tham khảo học tập theo bộ 4 chiến lược kỹ thuật (0.01 Lot), anh tự kiểm tra biểu đồ trước khi vào lệnh tay.</i>`);
    return lines.join('\n');
  }
}

const instance = new TradingViewAlertService();
instance.evaluateTvSnapshot = evaluateTvSnapshot;
module.exports = instance;
