const axios = require('axios');

const BINANCE_REST_BASES = [
  'https://api4.binance.com',
  'https://api3.binance.com',
  'https://api.binance.com',
  'https://data-api.binance.vision'
];

// Top 10 Global Crypto Bluechips (excluding stablecoins & wrapped/staked tokens), all liquid USDT pairs on Binance
const TOP_10_CRYPTO_BASKET = Object.freeze([
  { symbol: 'BTCUSDT', coin: 'BTC', name: 'Bitcoin', category: 'Store of Value', rank: 1 },
  { symbol: 'ETHUSDT', coin: 'ETH', name: 'Ethereum', category: 'Smart Contract L1', rank: 2 },
  { symbol: 'BNBUSDT', coin: 'BNB', name: 'BNB', category: 'Exchange / L1', rank: 3 },
  { symbol: 'SOLUSDT', coin: 'SOL', name: 'Solana', category: 'High-Speed L1', rank: 4 },
  { symbol: 'XRPUSDT', coin: 'XRP', name: 'XRP', category: 'Payments', rank: 5 },
  { symbol: 'ADAUSDT', coin: 'ADA', name: 'Cardano', category: 'Smart Contract L1', rank: 6 },
  { symbol: 'DOGEUSDT', coin: 'DOGE', name: 'Dogecoin', category: 'Community / Payment', rank: 7 },
  { symbol: 'TRXUSDT', coin: 'TRX', name: 'TRON', category: 'Stablecoin Network', rank: 8 },
  { symbol: 'LINKUSDT', coin: 'LINK', name: 'Chainlink', category: 'Oracle Infrastructure', rank: 9 },
  { symbol: 'AVAXUSDT', coin: 'AVAX', name: 'Avalanche', category: 'Modular L1', rank: 10 }
]);

const TOP_10_SYMBOLS = Object.freeze(TOP_10_CRYPTO_BASKET.map((c) => c.symbol));
const TOP_5_SYMBOLS = Object.freeze(['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT']);
const CORE_2_SYMBOLS = Object.freeze(['BTCUSDT', 'ETHUSDT']);

const DAILY_CACHE = new Map(); // key -> { fetchedAt, candles }
const CACHE_TTL_MS = 30 * 60 * 1000;

function formatDateIso(tsMs) {
  return new Date(tsMs).toISOString().slice(0, 10);
}

/**
 * Fetch 1d Binance klines for a symbol between startMs and endMs (with automatic 1000-candle pagination).
 */
async function fetchDailyCandlesRange(symbol, startMs, endMs) {
  const sym = String(symbol || '').toUpperCase().trim();
  const safeStart = Math.max(Date.UTC(2017, 7, 17), Number(startMs));
  const safeEnd = Math.min(Date.now(), Number(endMs) || Date.now());
  const cacheKey = `${sym}_${formatDateIso(safeStart)}_${formatDateIso(safeEnd)}`;

  const cached = DAILY_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.candles;
  }

  const allCandles = [];
  let cursor = safeStart;
  const maxLoops = 6; // up to ~6,000 days (~16 years)

  for (let loop = 0; loop < maxLoops && cursor <= safeEnd; loop++) {
    let data = null;
    for (const base of BINANCE_REST_BASES) {
      try {
        const res = await axios.get(`${base}/api/v3/klines`, {
          params: {
            symbol: sym,
            interval: '1d',
            startTime: cursor,
            endTime: safeEnd,
            limit: 1000
          },
          timeout: 8000
        });
        if (Array.isArray(res.data)) {
          data = res.data;
          break;
        }
      } catch (e) {
        // try next mirror
      }
    }

    if (!data || data.length === 0) break;

    for (const k of data) {
      const openTime = Number(k[0]);
      const close = parseFloat(k[4]);
      if (!Number.isFinite(openTime) || !Number.isFinite(close) || close <= 0) continue;
      allCandles.push({
        time: openTime,
        date: formatDateIso(openTime),
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close
      });
    }

    const lastOpenTime = Number(data[data.length - 1][0]);
    if (data.length < 1000 || lastOpenTime <= cursor) break;
    cursor = lastOpenTime + 24 * 60 * 60 * 1000;
  }

  // Deduplicate by date and sort ascending
  const byDate = new Map();
  for (const c of allCandles) {
    byDate.set(c.date, c);
  }
  const deduped = Array.from(byDate.values()).sort((a, b) => a.time - b.time);

  DAILY_CACHE.set(cacheKey, { fetchedAt: Date.now(), candles: deduped });
  return deduped;
}

/**
 * Determine if day index `dayIdx` (0-based) with ISO date `dateStr` is a scheduled DCA buy day.
 * - DAILY: every day
 * - WEEKLY: every 7th calendar day starting from day 0
 * - MONTHLY: day 0 and the first available trading day of each new YYYY-MM month
 */
function shouldBuyOnDate(frequency, dayIdx, dateStr, prevMonth) {
  const freq = String(frequency || 'DAILY').toUpperCase();
  if (freq === 'DAILY') return true;
  if (freq === 'WEEKLY') return dayIdx % 7 === 0;
  if (freq === 'MONTHLY') {
    const curMonth = dateStr.slice(0, 7);
    return dayIdx === 0 || curMonth !== prevMonth;
  }
  return true;
}

/**
 * Pure portfolio DCA simulation on point-in-time daily close prices.
 * No look-ahead bias: on date `d`, only uses close price on date `d`.
 */
function simulateSpotDcaPortfolio({
  symbolCandles = {},
  symbols = [],
  amountPerSymbol = 2,
  frequency = 'DAILY',
  feeRatePct = 0.1
}) {
  const validAmount = Math.max(0.1, Number(amountPerSymbol) || 2);
  const feeRate = Math.max(0, Number(feeRatePct) || 0) / 100;
  const freq = String(frequency || 'DAILY').toUpperCase();

  // Build union of all available dates across selected symbols
  const dateSet = new Set();
  const priceMaps = {};
  const activeSymbols = [];

  for (const sym of symbols) {
    const list = symbolCandles[sym];
    if (!Array.isArray(list) || list.length === 0) continue;
    activeSymbols.push(sym);
    const map = new Map();
    for (const c of list) {
      map.set(c.date, c.close);
      dateSet.add(c.date);
    }
    priceMaps[sym] = map;
  }

  const allDates = Array.from(dateSet).sort();
  if (allDates.length === 0 || activeSymbols.length === 0) {
    return {
      summary: {
        symbolsCount: 0,
        activeDays: 0,
        buyEvents: 0,
        totalInvested: 0,
        totalFeeUsd: 0,
        finalValue: 0,
        totalPnlUsd: 0,
        totalPnlPct: 0,
        maxDrawdownPct: 0,
        startDate: null,
        endDate: null,
        frequency: freq,
        amountPerSymbol: validAmount,
        feeRatePct: Number((feeRate * 100).toFixed(3))
      },
      perCoin: [],
      equityCurve: []
    };
  }

  // Per-coin accumulators
  const state = {};
  for (const sym of activeSymbols) {
    state[sym] = {
      symbol: sym,
      coin: sym.replace('USDT', ''),
      buysCount: 0,
      totalInvested: 0,
      totalFee: 0,
      totalQty: 0,
      lastKnownPrice: 0,
      firstBuyDate: null,
      lastBuyDate: null
    };
  }

  let totalInvested = 0;
  let totalFeeUsd = 0;
  let buyEvents = 0;
  let peakPnlRatio = 0; // tracks peak (value / invested) or peak equity relative to invested
  let peakEquity = 0;
  let maxDrawdownPct = 0;
  let prevMonth = null;
  const rawCurve = [];

  for (let i = 0; i < allDates.length; i++) {
    const dateStr = allDates[i];
    const isBuyDay = shouldBuyOnDate(freq, i, dateStr, prevMonth);
    prevMonth = dateStr.slice(0, 7);

    let dayBoughtAny = false;
    let portfolioValue = 0;

    for (const sym of activeSymbols) {
      const st = state[sym];
      const dayPrice = priceMaps[sym].get(dateStr);
      if (dayPrice && dayPrice > 0) {
        st.lastKnownPrice = dayPrice;
        if (isBuyDay) {
          const fee = validAmount * feeRate;
          const netUsdt = validAmount - fee;
          const qty = netUsdt / dayPrice;
          st.totalQty += qty;
          st.totalInvested += validAmount;
          st.totalFee += fee;
          st.buysCount += 1;
          if (!st.firstBuyDate) st.firstBuyDate = dateStr;
          st.lastBuyDate = dateStr;

          totalInvested += validAmount;
          totalFeeUsd += fee;
          dayBoughtAny = true;
        }
      }
      if (st.totalQty > 0 && st.lastKnownPrice > 0) {
        portfolioValue += st.totalQty * st.lastKnownPrice;
      }
    }

    if (dayBoughtAny) buyEvents += 1;

    // Drawdown measured on capital-normalized multiple (value / invested) so new DCA cash inflows don't mask real drawdowns
    const curMultiple = totalInvested > 0 ? portfolioValue / totalInvested : 1;
    if (curMultiple > peakPnlRatio) {
      peakPnlRatio = curMultiple;
    }
    const ddPct = peakPnlRatio > 0 ? Math.max(0, ((peakPnlRatio - curMultiple) / peakPnlRatio) * 100) : 0;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    const pnlUsd = portfolioValue - totalInvested;
    const pnlPct = totalInvested > 0 ? (pnlUsd / totalInvested) * 100 : 0;

    rawCurve.push({
      date: dateStr,
      invested: Number(totalInvested.toFixed(2)),
      value: Number(portfolioValue.toFixed(2)),
      pnlUsd: Number(pnlUsd.toFixed(2)),
      pnlPct: Number(pnlPct.toFixed(2)),
      drawdownPct: Number(ddPct.toFixed(2))
    });
  }

  const finalPoint = rawCurve[rawCurve.length - 1];
  const finalValue = finalPoint ? finalPoint.value : 0;
  const totalPnlUsd = finalValue - totalInvested;
  const totalPnlPct = totalInvested > 0 ? (totalPnlUsd / totalInvested) * 100 : 0;

  const metaBySym = new Map(TOP_10_CRYPTO_BASKET.map((c) => [c.symbol, c]));
  const perCoin = activeSymbols.map((sym) => {
    const st = state[sym];
    const meta = metaBySym.get(sym);
    const avgBuyPrice = st.totalQty > 0 ? st.totalInvested / st.totalQty : 0;
    const currentValue = st.totalQty * st.lastKnownPrice;
    const pnlUsd = currentValue - st.totalInvested;
    const pnlPct = st.totalInvested > 0 ? (pnlUsd / st.totalInvested) * 100 : 0;
    const weightPct = finalValue > 0 ? (currentValue / finalValue) * 100 : 0;

    return {
      symbol: sym,
      coin: st.coin,
      name: meta?.name || st.coin,
      category: meta?.category || 'Crypto',
      buysCount: st.buysCount,
      totalInvested: Number(st.totalInvested.toFixed(2)),
      totalFee: Number(st.totalFee.toFixed(3)),
      totalQty: Number(st.totalQty.toFixed(6)),
      avgBuyPrice: Number(avgBuyPrice.toFixed(avgBuyPrice >= 100 ? 2 : avgBuyPrice >= 1 ? 4 : 5)),
      latestPrice: Number(st.lastKnownPrice.toFixed(st.lastKnownPrice >= 100 ? 2 : st.lastKnownPrice >= 1 ? 4 : 5)),
      currentValue: Number(currentValue.toFixed(2)),
      pnlUsd: Number(pnlUsd.toFixed(2)),
      pnlPct: Number(pnlPct.toFixed(2)),
      weightPct: Number(weightPct.toFixed(1)),
      firstBuyDate: st.firstBuyDate,
      lastBuyDate: st.lastBuyDate
    };
  });

  // Sort perCoin by ROI descending for easy inspection
  const sortedByRoi = [...perCoin].sort((a, b) => b.pnlPct - a.pnlPct);

  // Downsample equityCurve gently if > 365 points (keeping first and last exact)
  let equityCurve = rawCurve;
  if (rawCurve.length > 365) {
    const step = Math.ceil(rawCurve.length / 300);
    equityCurve = rawCurve.filter((_, idx) => idx % step === 0 || idx === rawCurve.length - 1);
  }

  return {
    summary: {
      symbolsCount: activeSymbols.length,
      activeDays: allDates.length,
      buyEvents,
      totalInvested: Number(totalInvested.toFixed(2)),
      totalFeeUsd: Number(totalFeeUsd.toFixed(2)),
      finalValue: Number(finalValue.toFixed(2)),
      totalPnlUsd: Number(totalPnlUsd.toFixed(2)),
      totalPnlPct: Number(totalPnlPct.toFixed(2)),
      maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
      startDate: allDates[0],
      endDate: allDates[allDates.length - 1],
      frequency: freq,
      amountPerSymbol: validAmount,
      perCycleTotalUsd: Number((validAmount * activeSymbols.length).toFixed(2)),
      feeRatePct: Number((feeRate * 100).toFixed(3)),
      bestCoin: sortedByRoi[0] ? { coin: sortedByRoi[0].coin, pnlPct: sortedByRoi[0].pnlPct, pnlUsd: sortedByRoi[0].pnlUsd } : null,
      worstCoin:
        sortedByRoi[sortedByRoi.length - 1]
          ? {
              coin: sortedByRoi[sortedByRoi.length - 1].coin,
              pnlPct: sortedByRoi[sortedByRoi.length - 1].pnlPct,
              pnlUsd: sortedByRoi[sortedByRoi.length - 1].pnlUsd
            }
          : null
    },
    perCoin,
    equityCurve
  };
}

/**
 * Full async backtest runner: fetches historical 1d candles from Binance & runs simulation + Daily/Weekly/Monthly comparison.
 */
async function runSpotDcaBacktest({
  symbols = TOP_10_SYMBOLS,
  amountPerSymbol = 2,
  frequency = 'DAILY',
  startDate = null,
  endDate = null,
  includeFee = true
} = {}) {
  const cleanSymbols = Array.isArray(symbols) && symbols.length > 0
    ? [...new Set(symbols.map((s) => String(s).toUpperCase().trim()).filter(Boolean))].slice(0, 20)
    : [...TOP_10_SYMBOLS];

  const endMs = endDate ? new Date(`${endDate}T23:59:59Z`).getTime() : Date.now();
  const defaultStartMs = endMs - 365 * 24 * 60 * 60 * 1000;
  const startMs = startDate ? new Date(`${startDate}T00:00:00Z`).getTime() : defaultStartMs;

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
    throw new Error('Khoảng thời gian backtest không hợp lệ (Ngày bắt đầu phải nhỏ hơn Ngày kết thúc).');
  }

  const feeRatePct = includeFee ? 0.1 : 0;
  const freq = String(frequency || 'DAILY').toUpperCase();
  const amt = Math.max(0.5, Number(amountPerSymbol) || 2);

  // Fetch all daily candles in parallel
  const entries = await Promise.all(
    cleanSymbols.map(async (sym) => {
      const candles = await fetchDailyCandlesRange(sym, startMs, endMs);
      return [sym, candles];
    })
  );

  const symbolCandles = {};
  for (const [sym, candles] of entries) {
    if (candles.length > 0) symbolCandles[sym] = candles;
  }

  // Primary simulation
  const result = simulateSpotDcaPortfolio({
    symbolCandles,
    symbols: cleanSymbols,
    amountPerSymbol: amt,
    frequency: freq,
    feeRatePct
  });

  // Normalized daily-equivalent budget for fair comparison across Daily / Weekly / Monthly
  const dailyEquiv = freq === 'DAILY' ? amt : freq === 'WEEKLY' ? amt / 7 : amt / 30;
  const cmpDaily = simulateSpotDcaPortfolio({
    symbolCandles,
    symbols: cleanSymbols,
    amountPerSymbol: Number(dailyEquiv.toFixed(4)),
    frequency: 'DAILY',
    feeRatePct
  }).summary;

  const cmpWeekly = simulateSpotDcaPortfolio({
    symbolCandles,
    symbols: cleanSymbols,
    amountPerSymbol: Number((dailyEquiv * 7).toFixed(2)),
    frequency: 'WEEKLY',
    feeRatePct
  }).summary;

  const cmpMonthly = simulateSpotDcaPortfolio({
    symbolCandles,
    symbols: cleanSymbols,
    amountPerSymbol: Number((dailyEquiv * 30).toFixed(2)),
    frequency: 'MONTHLY',
    feeRatePct
  }).summary;

  return {
    ...result,
    catalog: TOP_10_CRYPTO_BASKET,
    frequencyComparison: [
      { key: 'DAILY', label: 'Hàng ngày (Daily)', ...cmpDaily },
      { key: 'WEEKLY', label: 'Hàng tuần (Weekly)', ...cmpWeekly },
      { key: 'MONTHLY', label: 'Hàng tháng (Monthly)', ...cmpMonthly }
    ]
  };
}

module.exports = {
  TOP_10_CRYPTO_BASKET,
  TOP_10_SYMBOLS,
  TOP_5_SYMBOLS,
  CORE_2_SYMBOLS,
  fetchDailyCandlesRange,
  simulateSpotDcaPortfolio,
  runSpotDcaBacktest
};
