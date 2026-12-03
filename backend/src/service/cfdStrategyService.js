/**
 * cfdStrategyService.js
 * Pure financial math, Exness MT5 CFD specs, technical indicators,
 * Support/Resistance + Price Action detection, and 4 CFD strategies
 * with transparent BUY/SELL/HOLD checklists for chart visualization.
 */

const CFD_INSTRUMENTS = Object.freeze({
  XAUUSD: {
    symbol: 'XAUUSD',
    name: 'Vàng / USD',
    category: 'Kim loại quý',
    yahooTicker: 'GC=F',
    contractSize: 100, // 1 lot = 100 oz -> 0.01 lot = 1 oz ($1 / $1 move)
    spread: 0.25, // ~2.5 pips (25 points) Exness Standard Gold
    decimals: 2,
    pipSize: 0.1,
    minSlDist: 2.5,
    maxSlDist: 10.0, // cap SL risk <= $10 at 0.01 lot
    quoteInJpy: false,
    note: '0.01 Lot = 1 oz vàng (giá chạy $1 = ±$1.00)'
  },
  EURUSD: {
    symbol: 'EURUSD',
    name: 'Euro / USD',
    category: 'Forex chính',
    yahooTicker: 'EURUSD=X',
    contractSize: 100000, // 0.01 lot = 1,000 EUR ($0.10 / pip)
    spread: 0.00012, // ~1.2 pips Exness Standard
    decimals: 5,
    pipSize: 0.0001,
    minSlDist: 0.0012,
    maxSlDist: 0.006,
    quoteInJpy: false,
    note: '0.01 Lot = 1,000 EUR (10 pips = ±$1.00)'
  },
  GBPUSD: {
    symbol: 'GBPUSD',
    name: 'Bảng Anh / USD',
    category: 'Forex chính',
    yahooTicker: 'GBPUSD=X',
    contractSize: 100000,
    spread: 0.00015, // ~1.5 pips
    decimals: 5,
    pipSize: 0.0001,
    minSlDist: 0.0015,
    maxSlDist: 0.007,
    quoteInJpy: false,
    note: '0.01 Lot = 1,000 GBP (10 pips = ±$1.00)'
  },
  USDJPY: {
    symbol: 'USDJPY',
    name: 'USD / Yên Nhật',
    category: 'Forex chính',
    yahooTicker: 'JPY=X',
    contractSize: 100000,
    spread: 0.015, // ~1.5 pips
    decimals: 3,
    pipSize: 0.01,
    minSlDist: 0.15,
    maxSlDist: 0.9,
    quoteInJpy: true,
    note: '0.01 Lot = 1,000 USD (10 pips ≈ ±$0.62)'
  },
  USOIL: {
    symbol: 'USOIL',
    name: 'Dầu thô WTI',
    category: 'Năng lượng',
    yahooTicker: 'CL=F',
    contractSize: 1000, // 0.01 lot = 10 barrels ($1 move = $10)
    spread: 0.03,
    decimals: 2,
    pipSize: 0.01,
    minSlDist: 0.25,
    maxSlDist: 0.9,
    quoteInJpy: false,
    note: '0.01 Lot = 10 thùng dầu (giá chạy $0.10 = ±$1.00)'
  },
  US500: {
    symbol: 'US500',
    name: 'Chỉ số S&P 500',
    category: 'Chỉ số Mỹ',
    yahooTicker: 'ES=F',
    contractSize: 10, // 0.01 lot = 0.1 contract ($10 move = $1)
    spread: 0.5,
    decimals: 2,
    pipSize: 1.0,
    minSlDist: 10.0,
    maxSlDist: 60.0,
    quoteInJpy: false,
    note: '0.01 Lot = 0.1 hợp đồng (chạy 10 điểm = ±$1.00)'
  },
  USTEC: {
    symbol: 'USTEC',
    name: 'Chỉ số Nasdaq 100',
    category: 'Chỉ số Mỹ',
    yahooTicker: 'NQ=F',
    contractSize: 5, // scaled safe mini contract for $200 demo
    spread: 1.5,
    decimals: 2,
    pipSize: 1.0,
    minSlDist: 30.0,
    maxSlDist: 160.0,
    quoteInJpy: false,
    note: '0.01 Lot = 0.05 hợp đồng (chạy 20 điểm = ±$1.00)'
  },
  US30: {
    symbol: 'US30',
    name: 'Chỉ số Dow Jones',
    category: 'Chỉ số Mỹ',
    yahooTicker: 'YM=F',
    contractSize: 5,
    spread: 2.0,
    decimals: 1,
    pipSize: 1.0,
    minSlDist: 40.0,
    maxSlDist: 180.0,
    quoteInJpy: false,
    note: '0.01 Lot = 0.05 hợp đồng (chạy 20 điểm = ±$1.00)'
  },
  XAGUSD: {
    symbol: 'XAGUSD',
    name: 'Bạc / USD',
    category: 'Kim loại quý',
    yahooTicker: 'SI=F',
    contractSize: 1000, // safe mini silver: 0.01 lot = 10 oz ($0.10 move = $1)
    spread: 0.025,
    decimals: 3,
    pipSize: 0.01,
    minSlDist: 0.15,
    maxSlDist: 0.8,
    quoteInJpy: false,
    note: '0.01 Lot = 10 oz bạc (giá chạy $0.10 = ±$1.00)'
  },
  AUDUSD: {
    symbol: 'AUDUSD',
    name: 'Đô Úc / USD',
    category: 'Forex chính',
    yahooTicker: 'AUDUSD=X',
    contractSize: 100000,
    spread: 0.00014,
    decimals: 5,
    pipSize: 0.0001,
    minSlDist: 0.0012,
    maxSlDist: 0.006,
    quoteInJpy: false,
    note: '0.01 Lot = 1,000 AUD (10 pips = ±$1.00)'
  },
  USDCAD: {
    symbol: 'USDCAD',
    name: 'USD / Đô Canada',
    category: 'Forex chính',
    yahooTicker: 'CAD=X',
    contractSize: 100000,
    spread: 0.00018,
    decimals: 5,
    pipSize: 0.0001,
    minSlDist: 0.0015,
    maxSlDist: 0.007,
    quoteInJpy: false,
    note: '0.01 Lot = 1,000 USD (10 pips ≈ ±$0.72)'
  },
  USDCHF: {
    symbol: 'USDCHF',
    name: 'USD / Franc Thụy Sĩ',
    category: 'Forex chính',
    yahooTicker: 'CHF=X',
    contractSize: 100000,
    spread: 0.00016,
    decimals: 5,
    pipSize: 0.0001,
    minSlDist: 0.0012,
    maxSlDist: 0.006,
    quoteInJpy: false,
    note: '0.01 Lot = 1,000 USD (10 pips ≈ ±$1.10)'
  },
  EURJPY: {
    symbol: 'EURJPY',
    name: 'Euro / Yên Nhật',
    category: 'Forex chéo',
    yahooTicker: 'EURJPY=X',
    contractSize: 100000,
    spread: 0.02,
    decimals: 3,
    pipSize: 0.01,
    minSlDist: 0.2,
    maxSlDist: 1.0,
    quoteInJpy: true,
    note: '0.01 Lot = 1,000 EUR (10 pips ≈ ±$0.62)'
  },
  GBPJPY: {
    symbol: 'GBPJPY',
    name: 'Bảng Anh / Yên Nhật',
    category: 'Forex chéo',
    yahooTicker: 'GBPJPY=X',
    contractSize: 100000,
    spread: 0.025,
    decimals: 3,
    pipSize: 0.01,
    minSlDist: 0.25,
    maxSlDist: 1.2,
    quoteInJpy: true,
    note: '0.01 Lot = 1,000 GBP (biến động mạnh)'
  },
  BTCUSD: {
    symbol: 'BTCUSD',
    name: 'Bitcoin / USD (CFD)',
    category: 'Crypto 24/7',
    yahooTicker: 'BTC-USD',
    contractSize: 1, // 0.01 lot = 0.01 BTC ($100 move = $1)
    spread: 18.0,
    decimals: 2,
    pipSize: 1.0,
    minSlDist: 250.0,
    maxSlDist: 900.0,
    quoteInJpy: false,
    note: '0.01 Lot = 0.01 BTC (giá chạy $100 = ±$1.00)'
  },
  ETHUSD: {
    symbol: 'ETHUSD',
    name: 'Ethereum / USD (CFD)',
    category: 'Crypto 24/7',
    yahooTicker: 'ETH-USD',
    contractSize: 10, // 0.01 lot = 0.1 ETH ($10 move = $1)
    spread: 1.2,
    decimals: 2,
    pipSize: 0.1,
    minSlDist: 15.0,
    maxSlDist: 80.0,
    quoteInJpy: false,
    note: '0.01 Lot = 0.1 ETH (giá chạy $10 = ±$1.00)'
  },
  NVDA: {
    symbol: 'NVDA',
    name: 'Cổ phiếu NVIDIA',
    category: 'Cổ phiếu Mỹ',
    yahooTicker: 'NVDA',
    contractSize: 100, // 0.01 lot = 1 cổ phiếu ($1 move = $1)
    spread: 0.1,
    decimals: 2,
    pipSize: 0.01,
    minSlDist: 1.5,
    maxSlDist: 8.0,
    quoteInJpy: false,
    note: '0.01 Lot = 1 cổ phiếu NVDA (chạy $1 = ±$1.00)'
  },
  AAPL: {
    symbol: 'AAPL',
    name: 'Cổ phiếu Apple',
    category: 'Cổ phiếu Mỹ',
    yahooTicker: 'AAPL',
    contractSize: 100,
    spread: 0.08,
    decimals: 2,
    pipSize: 0.01,
    minSlDist: 1.5,
    maxSlDist: 8.0,
    quoteInJpy: false,
    note: '0.01 Lot = 1 cổ phiếu AAPL (chạy $1 = ±$1.00)'
  },
  TSLA: {
    symbol: 'TSLA',
    name: 'Cổ phiếu Tesla',
    category: 'Cổ phiếu Mỹ',
    yahooTicker: 'TSLA',
    contractSize: 100,
    spread: 0.15,
    decimals: 2,
    pipSize: 0.01,
    minSlDist: 2.5,
    maxSlDist: 9.5,
    quoteInJpy: false,
    note: '0.01 Lot = 1 cổ phiếu TSLA (chạy $1 = ±$1.00)'
  }
});

const CFD_STRATEGIES = Object.freeze([
  {
    key: 'CFD_TREND_PULLBACK',
    name: 'Trend Following & Pullback',
    shortName: 'Trend EMA',
    style: 'Day / Swing',
    tools: 'EMA 21 / 50 / 200 + RSI 14',
    desc: 'Thuận xu hướng lớn EMA 21/50/200, chờ giá hồi về vùng EMA 21 rồi vào lệnh khi nến xác nhận tiếp diễn xu hướng (R:R = 1:2).'
  },
  {
    key: 'CFD_SR_PRICE_ACTION',
    name: 'Hỗ trợ / Kháng cự + Price Action',
    shortName: 'S/R + Price Action',
    style: 'Day / Swing',
    tools: 'Swing S/R + Pin Bar / Engulfing',
    desc: 'Tự động xác định vùng Hỗ trợ & Kháng cự quan trọng, vào lệnh khi xuất hiện nến đảo chiều Pin Bar hoặc Engulfing tại đúng vùng cản (R:R = 1:2).'
  },
  {
    key: 'CFD_RSI_MACD',
    name: 'RSI 14 + MACD (12, 26, 9)',
    shortName: 'RSI + MACD',
    style: 'Day Trading',
    tools: 'MACD Cross + RSI 50 + EMA 50',
    desc: 'Bắt nhịp chuyển động lượng khi đường MACD cắt đường Signal đồng thuận với RSI vượt mốc 50 và giá nằm đúng phía EMA 50 (R:R = 1:2).'
  },
  {
    key: 'CFD_BB_REVERSION',
    name: 'Mean Reversion (Bollinger Bands)',
    shortName: 'BB Reversion',
    style: 'Scalping / Sideway',
    tools: 'Bollinger Bands (20,2) + RSI + ADX',
    desc: 'Đánh hồi quy về đường trung bình SMA 20 khi thị trường đi ngang (ADX < 25), giá chạm biên dải Bollinger kèm RSI quá mua/quá bán.'
  }
]);

function getInstrumentSpec(symbol) {
  const upper = String(symbol || 'XAUUSD').toUpperCase().trim();
  if (CFD_INSTRUMENTS[upper]) return CFD_INSTRUMENTS[upper];
  // Dynamic fallback for custom US stock tickers (e.g. AMZN, META, MSFT, GOOGL)
  return {
    symbol: upper,
    name: `Tài sản ${upper}`,
    category: 'Tùy chỉnh',
    yahooTicker: upper,
    contractSize: 100,
    spread: 0.1,
    decimals: 2,
    pipSize: 0.01,
    minSlDist: 1.5,
    maxSlDist: 9.0,
    quoteInJpy: false,
    note: `0.01 Lot = 1 đơn vị ${upper} (chạy $1 = ±$1.00)`
  };
}

function roundPrice(price, symbol) {
  const spec = getInstrumentSpec(symbol);
  return Number(Number(price).toFixed(spec.decimals));
}

function calculateCfdPnlUsd(symbol, side, entryPrice, exitPrice, lotSize = 0.01) {
  const spec = getInstrumentSpec(symbol);
  const entry = Number(entryPrice);
  const exit = Number(exitPrice);
  const lot = Number(lotSize);
  if (!Number.isFinite(entry) || !Number.isFinite(exit) || !Number.isFinite(lot) || exit <= 0) {
    return 0;
  }
  const diff = side === 'BUY' ? exit - entry : entry - exit;
  const raw = diff * spec.contractSize * lot;
  const pnlUsd = spec.quoteInJpy ? raw / exit : raw;
  return Number(pnlUsd.toFixed(4));
}

function calculateCfdSpreadCostUsd(symbol, price, lotSize = 0.01) {
  const spec = getInstrumentSpec(symbol);
  const px = Number(price);
  if (!Number.isFinite(px) || px <= 0) return 0;
  const raw = spec.spread * spec.contractSize * Number(lotSize);
  return Number((spec.quoteInJpy ? raw / px : raw).toFixed(4));
}

function calculateCfdMarginUsd(symbol, price, lotSize = 0.01, leverage = 200) {
  const spec = getInstrumentSpec(symbol);
  const px = Number(price);
  const lev = Math.max(1, Number(leverage) || 200);
  if (!Number.isFinite(px) || px <= 0) return 0;
  const notionalUsd = spec.quoteInJpy ? spec.contractSize * Number(lotSize) : px * spec.contractSize * Number(lotSize);
  return Number((notionalUsd / lev).toFixed(4));
}

// ==========================================
// INDICATOR SERIES (aligned with candles[])
// ==========================================

function computeEMASeries(values, period) {
  const out = new Array(values.length).fill(null);
  if (!values || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function computeBollingerSeries(closes, period = 20, mult = 2.0) {
  const upper = new Array(closes.length).fill(null);
  const middle = new Array(closes.length).fill(null);
  const lower = new Array(closes.length).fill(null);
  if (!closes || closes.length < period) return { upper, middle, lower };

  for (let i = period - 1; i < closes.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += closes[j];
    const sma = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) sq += (closes[j] - sma) ** 2;
    const std = Math.sqrt(sq / period);
    middle[i] = sma;
    upper[i] = sma + mult * std;
    lower[i] = sma - mult * std;
  }
  return { upper, middle, lower };
}

function computeRSISeries(closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  if (!closes || closes.length <= period) return out;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gains += d;
    else losses -= d;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function computeMACDSeries(closes, fast = 12, slow = 26, signal = 9) {
  const emaFast = computeEMASeries(closes, fast);
  const emaSlow = computeEMASeries(closes, slow);
  const macdLine = new Array(closes.length).fill(null);
  const validMacd = [];
  const validIndices = [];

  for (let i = 0; i < closes.length; i++) {
    if (emaFast[i] !== null && emaSlow[i] !== null) {
      macdLine[i] = emaFast[i] - emaSlow[i];
      validMacd.push(macdLine[i]);
      validIndices.push(i);
    }
  }

  const signalCompact = computeEMASeries(validMacd, signal);
  const signalLine = new Array(closes.length).fill(null);
  const histogram = new Array(closes.length).fill(null);

  for (let j = 0; j < validIndices.length; j++) {
    const idx = validIndices[j];
    if (signalCompact[j] !== null) {
      signalLine[idx] = signalCompact[j];
      histogram[idx] = macdLine[idx] - signalCompact[j];
    }
  }

  return { macdLine, signalLine, histogram };
}

function computeATRSeries(candles, period = 14) {
  const out = new Array(candles.length).fill(null);
  if (!candles || candles.length <= period) return out;
  const tr = new Array(candles.length).fill(0);
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    tr[i] = Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close));
  }
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr[i];
  let atr = sum / period;
  out[period] = atr;
  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }
  return out;
}

function computeADXLatest(candles, period = 14) {
  if (!candles || candles.length < period * 2 + 2) return 20;
  let trSum = 0;
  let plusDmSum = 0;
  let minusDmSum = 0;
  const dxList = [];

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1];
    const tr = Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
    const up = c.high - p.high;
    const dn = p.low - c.low;
    const plusDm = up > dn && up > 0 ? up : 0;
    const minusDm = dn > up && dn > 0 ? dn : 0;

    if (i <= period) {
      trSum += tr;
      plusDmSum += plusDm;
      minusDmSum += minusDm;
      if (i === period && trSum > 0) {
        const pDi = (plusDmSum / trSum) * 100;
        const mDi = (minusDmSum / trSum) * 100;
        const s = pDi + mDi;
        dxList.push(s === 0 ? 0 : (Math.abs(pDi - mDi) / s) * 100);
      }
    } else {
      trSum = trSum - trSum / period + tr;
      plusDmSum = plusDmSum - plusDmSum / period + plusDm;
      minusDmSum = minusDmSum - minusDmSum / period + minusDm;
      if (trSum > 0) {
        const pDi = (plusDmSum / trSum) * 100;
        const mDi = (minusDmSum / trSum) * 100;
        const s = pDi + mDi;
        dxList.push(s === 0 ? 0 : (Math.abs(pDi - mDi) / s) * 100);
      }
    }
  }
  if (dxList.length < period) return 20;
  let adx = dxList.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < dxList.length; i++) {
    adx = (adx * (period - 1) + dxList[i]) / period;
  }
  return Number(adx.toFixed(1));
}

function detectSupportResistance(candles, lookback = 80, pivotRadius = 3) {
  if (!candles || candles.length < 20) {
    return { supportLevels: [], resistanceLevels: [], nearestSupport: null, nearestResistance: null };
  }
  const slice = candles.slice(-Math.min(lookback, candles.length));
  const lastClose = slice[slice.length - 1].close;
  const swingHighs = [];
  const swingLows = [];

  for (let i = pivotRadius; i < slice.length - pivotRadius; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - pivotRadius; j <= i + pivotRadius; j++) {
      if (j === i) continue;
      if (slice[j].high >= slice[i].high) isHigh = false;
      if (slice[j].low <= slice[i].low) isLow = false;
    }
    if (isHigh) swingHighs.push(slice[i].high);
    if (isLow) swingLows.push(slice[i].low);
  }

  // Fallback to recent min/max if too few pivots
  if (swingHighs.length === 0) swingHighs.push(Math.max(...slice.slice(0, -1).map((c) => c.high)));
  if (swingLows.length === 0) swingLows.push(Math.min(...slice.slice(0, -1).map((c) => c.low)));

  const clusterLevels = (levels, tolerancePct = 0.0025) => {
    const sorted = [...levels].sort((a, b) => a - b);
    const groups = [];
    for (const lv of sorted) {
      const last = groups[groups.length - 1];
      if (last && Math.abs(lv - last.avg) / last.avg <= tolerancePct) {
        last.vals.push(lv);
        last.avg = last.vals.reduce((a, b) => a + b, 0) / last.vals.length;
      } else {
        groups.push({ vals: [lv], avg: lv });
      }
    }
    return groups.map((g) => ({ price: g.avg, touches: g.vals.length }));
  };

  const allRes = clusterLevels(swingHighs)
    .filter((g) => g.price >= lastClose * 0.998)
    .sort((a, b) => a.price - b.price)
    .slice(0, 2);

  const allSup = clusterLevels(swingLows)
    .filter((g) => g.price <= lastClose * 1.002)
    .sort((a, b) => b.price - a.price)
    .slice(0, 2);

  return {
    supportLevels: allSup.map((s) => s.price),
    resistanceLevels: allRes.map((r) => r.price),
    nearestSupport: allSup[0]?.price || Math.min(...slice.slice(-30, -1).map((c) => c.low)),
    nearestResistance: allRes[0]?.price || Math.max(...slice.slice(-30, -1).map((c) => c.high))
  };
}

function detectPriceActionPattern(candles) {
  if (!candles || candles.length < 2) {
    return { pattern: 'NONE', direction: 'NEUTRAL', label: 'Chưa có mẫu hình nến đảo chiều rõ ràng' };
  }
  const curr = candles[candles.length - 1];
  const prev = candles[candles.length - 2];

  const range = curr.high - curr.low;
  const body = Math.abs(curr.close - curr.open);
  const upperWick = curr.high - Math.max(curr.open, curr.close);
  const lowerWick = Math.min(curr.open, curr.close) - curr.low;
  const prevBody = Math.abs(prev.close - prev.open);

  if (range > 0) {
    // Bullish Pin Bar (long lower wick >= 55% range, small body <= 35% range)
    if (lowerWick >= range * 0.55 && body <= range * 0.35 && upperWick <= range * 0.25) {
      return { pattern: 'BULLISH_PIN_BAR', direction: 'BUY', label: 'Bullish Pin Bar (rút chân dưới mạnh)' };
    }
    // Bearish Pin Bar (long upper wick >= 55% range)
    if (upperWick >= range * 0.55 && body <= range * 0.35 && lowerWick <= range * 0.25) {
      return { pattern: 'BEARISH_PIN_BAR', direction: 'SELL', label: 'Bearish Pin Bar (từ chối đỉnh mạnh)' };
    }
  }

  // Bullish Engulfing
  if (
    prev.close < prev.open &&
    curr.close > curr.open &&
    curr.open <= prev.close * 1.0005 &&
    curr.close >= prev.open &&
    body >= prevBody * 0.9
  ) {
    return { pattern: 'BULLISH_ENGULFING', direction: 'BUY', label: 'Bullish Engulfing (nến xanh nhấn chìm tăng)' };
  }

  // Bearish Engulfing
  if (
    prev.close > prev.open &&
    curr.close < curr.open &&
    curr.open >= prev.close * 0.9995 &&
    curr.close <= prev.open &&
    body >= prevBody * 0.9
  ) {
    return { pattern: 'BEARISH_ENGULFING', direction: 'SELL', label: 'Bearish Engulfing (nến đỏ nhấn chìm giảm)' };
  }

  return { pattern: 'NONE', direction: 'NEUTRAL', label: 'Nến thường (chưa có Pin Bar / Engulfing)' };
}

function clampSlDistance(symbol, rawSlDist) {
  const spec = getInstrumentSpec(symbol);
  return Math.min(spec.maxSlDist, Math.max(spec.minSlDist, rawSlDist));
}

function computeAllIndicators(symbol, candles) {
  const closes = candles.map((c) => c.close);
  const ema21 = computeEMASeries(closes, 21);
  const ema50 = computeEMASeries(closes, 50);
  const ema200 = computeEMASeries(closes, 200);
  const bb = computeBollingerSeries(closes, 20, 2.0);
  const rsi = computeRSISeries(closes, 14);
  const macd = computeMACDSeries(closes, 12, 26, 9);
  const atr = computeATRSeries(candles, 14);
  const adx = computeADXLatest(candles, 14);
  const sr = detectSupportResistance(candles, 80, 3);
  const pa = detectPriceActionPattern(candles);

  const lastIdx = candles.length - 1;
  return {
    series: { ema21, ema50, ema200, bb, rsi, macd, atr },
    latest: {
      close: candles[lastIdx]?.close || 0,
      open: candles[lastIdx]?.open || 0,
      high: candles[lastIdx]?.high || 0,
      low: candles[lastIdx]?.low || 0,
      ema21: ema21[lastIdx],
      ema50: ema50[lastIdx],
      ema200: ema200[lastIdx] || computeEMASeries(closes, 100)[lastIdx],
      bbUpper: bb.upper[lastIdx],
      bbMiddle: bb.middle[lastIdx],
      bbLower: bb.lower[lastIdx],
      rsi: rsi[lastIdx],
      prevRsi: lastIdx > 0 ? rsi[lastIdx - 1] : null,
      macd: macd.macdLine[lastIdx],
      macdSignal: macd.signalLine[lastIdx],
      macdHist: macd.histogram[lastIdx],
      prevMacd: lastIdx > 0 ? macd.macdLine[lastIdx - 1] : null,
      prevMacdSignal: lastIdx > 0 ? macd.signalLine[lastIdx - 1] : null,
      prevMacdHist: lastIdx > 0 ? macd.histogram[lastIdx - 1] : null,
      atr: atr[lastIdx],
      adx,
      supportLevels: sr.supportLevels.map((lv) => roundPrice(lv, symbol)),
      resistanceLevels: sr.resistanceLevels.map((lv) => roundPrice(lv, symbol)),
      nearestSupport: sr.nearestSupport ? roundPrice(sr.nearestSupport, symbol) : null,
      nearestResistance: sr.nearestResistance ? roundPrice(sr.nearestResistance, symbol) : null,
      priceAction: pa
    }
  };
}

// ==========================================
// 4 CFD STRATEGIES WITH FULL CHECKLISTS
// ==========================================

function evaluateTrendPullbackCfd(symbol, candles, ind, lotSize = 0.01) {
  const L = ind.latest;
  const spec = getInstrumentSpec(symbol);
  if (!L.ema21 || !L.ema50 || !L.atr || !L.rsi) {
    return buildHoldResult('CFD_TREND_PULLBACK', symbol, 'Chưa đủ dữ liệu nến để tính EMA 21/50 và ATR.');
  }

  const macroEma = L.ema200 || L.ema50;
  const isUpTrend = L.ema21 > L.ema50 && L.close >= macroEma * 0.999;
  const isDownTrend = L.ema21 < L.ema50 && L.close <= macroEma * 1.001;

  const pullTolerance = L.atr * 0.85;
  const nearEma21Bull = L.low <= L.ema21 + pullTolerance && L.close >= L.ema21 - L.atr * 0.2;
  const nearEma21Bear = L.high >= L.ema21 - pullTolerance && L.close <= L.ema21 + L.atr * 0.2;

  const bullishCandle = L.close > L.open;
  const bearishCandle = L.close < L.open;
  const rsiBuyOk = L.rsi >= 40 && L.rsi <= 62;
  const rsiSellOk = L.rsi >= 38 && L.rsi <= 60;

  const slDist = clampSlDistance(symbol, L.atr * 1.5);
  const tpDist = slDist * 2.0;

  if (isUpTrend && nearEma21Bull && rsiBuyOk && bullishCandle) {
    const entry = roundPrice(L.close, symbol);
    const sl = roundPrice(entry - slDist, symbol);
    const tp = roundPrice(entry + tpDist, symbol);
    return buildTradeResult({
      strategyKey: 'CFD_TREND_PULLBACK',
      symbol,
      action: 'BUY',
      confidence: 84,
      entry,
      sl,
      tp,
      lotSize,
      summary: `Xu hướng tăng rõ (EMA21 ${roundPrice(L.ema21, symbol)} > EMA50 ${roundPrice(L.ema50, symbol)}), giá vừa hồi test vùng EMA21 và đóng nến xanh bật lên kèm RSI=${L.rsi.toFixed(1)} còn dư địa tăng.`,
      checklist: [
        { label: 'Cấu trúc xu hướng tăng (EMA21 > EMA50 & giá > EMA200)', passed: true, detail: `EMA21=${roundPrice(L.ema21, symbol)} > EMA50=${roundPrice(L.ema50, symbol)}` },
        { label: 'Nhịp hồi (Pullback) chạm vùng EMA21', passed: true, detail: `Low=${roundPrice(L.low, symbol)} sát EMA21=${roundPrice(L.ema21, symbol)}` },
        { label: 'RSI(14) ở vùng khỏe (40 - 62)', passed: true, detail: `RSI=${L.rsi.toFixed(1)}` },
        { label: 'Nến xanh xác nhận lực mua quay lại', passed: true, detail: `Close ${entry} > Open ${roundPrice(L.open, symbol)}` }
      ]
    });
  }

  if (isDownTrend && nearEma21Bear && rsiSellOk && bearishCandle) {
    const entry = roundPrice(L.close, symbol);
    const sl = roundPrice(entry + slDist, symbol);
    const tp = roundPrice(entry - tpDist, symbol);
    return buildTradeResult({
      strategyKey: 'CFD_TREND_PULLBACK',
      symbol,
      action: 'SELL',
      confidence: 84,
      entry,
      sl,
      tp,
      lotSize,
      summary: `Xu hướng giảm rõ (EMA21 ${roundPrice(L.ema21, symbol)} < EMA50 ${roundPrice(L.ema50, symbol)}), giá hồi lên test EMA21 rồi bị đạp xuống bằng nến đỏ kèm RSI=${L.rsi.toFixed(1)}.`,
      checklist: [
        { label: 'Cấu trúc xu hướng giảm (EMA21 < EMA50 & giá < EMA200)', passed: true, detail: `EMA21=${roundPrice(L.ema21, symbol)} < EMA50=${roundPrice(L.ema50, symbol)}` },
        { label: 'Nhịp hồi (Pullback) chạm vùng EMA21', passed: true, detail: `High=${roundPrice(L.high, symbol)} sát EMA21=${roundPrice(L.ema21, symbol)}` },
        { label: 'RSI(14) ở vùng khỏe cho chiều bán (38 - 60)', passed: true, detail: `RSI=${L.rsi.toFixed(1)}` },
        { label: 'Nến đỏ xác nhận lực bán quay lại', passed: true, detail: `Close ${entry} < Open ${roundPrice(L.open, symbol)}` }
      ]
    });
  }

  const trendDir = isUpTrend ? 'TĂNG' : isDownTrend ? 'GIẢM' : 'CHƯA RÕ';
  const checklist = [
    {
      label: `Xu hướng chính EMA 21/50/200 (${trendDir})`,
      passed: isUpTrend || isDownTrend,
      detail: `EMA21=${roundPrice(L.ema21, symbol)}, EMA50=${roundPrice(L.ema50, symbol)}, EMA200=${roundPrice(macroEma, symbol)}`
    },
    {
      label: 'Giá hồi sát vùng EMA21 (chờ Pullback đẹp)',
      passed: isUpTrend ? nearEma21Bull : isDownTrend ? nearEma21Bear : false,
      detail: `Giá=${roundPrice(L.close, symbol)} vs EMA21=${roundPrice(L.ema21, symbol)} (biên ±${(pullTolerance).toFixed(spec.decimals)})`
    },
    {
      label: 'Động lượng RSI(14) không bị quá mua/quá bán',
      passed: isUpTrend ? rsiBuyOk : isDownTrend ? rsiSellOk : false,
      detail: `RSI=${L.rsi.toFixed(1)}`
    },
    {
      label: 'Nến xác nhận thuận chiều xu hướng',
      passed: isUpTrend ? bullishCandle : isDownTrend ? bearishCandle : false,
      detail: bullishCandle ? 'Nến xanh' : bearishCandle ? 'Nến đỏ' : 'Nến Doji'
    }
  ];

  return buildHoldResult(
    'CFD_TREND_PULLBACK',
    symbol,
    isUpTrend
      ? 'Đang trong xu hướng TĂNG, chờ giá hồi chạm vùng EMA21 kèm nến xanh xác nhận để vào BUY.'
      : isDownTrend
        ? 'Đang trong xu hướng GIẢM, chờ giá hồi lên chạm vùng EMA21 kèm nến đỏ xác nhận để vào SELL.'
        : 'Các đường EMA 21/50/200 đang đan xen chưa rõ xu hướng, đứng ngoài tránh bị quét 2 đầu.',
    checklist,
    {
      suggestedSide: isUpTrend ? 'BUY' : isDownTrend ? 'SELL' : null,
      entry: roundPrice(L.close, symbol),
      sl: roundPrice(isDownTrend ? L.close + slDist : L.close - slDist, symbol),
      tp: roundPrice(isDownTrend ? L.close - tpDist : L.close + tpDist, symbol),
      lotSize
    }
  );
}

function evaluateSrPriceActionCfd(symbol, candles, ind, lotSize = 0.01) {
  const L = ind.latest;
  if (!L.atr || !L.nearestSupport || !L.nearestResistance) {
    return buildHoldResult('CFD_SR_PRICE_ACTION', symbol, 'Chưa đủ nến để xác định vùng Hỗ trợ / Kháng cự.');
  }

  const zoneBuffer = L.atr * 0.7;
  const nearSupport = L.low <= L.nearestSupport + zoneBuffer && L.close >= L.nearestSupport - L.atr * 0.35;
  const nearResistance = L.high >= L.nearestResistance - zoneBuffer && L.close <= L.nearestResistance + L.atr * 0.35;
  const pa = L.priceAction;

  const slDist = clampSlDistance(symbol, L.atr * 1.4);
  const tpDist = slDist * 2.0;

  if (nearSupport && pa.direction === 'BUY') {
    const entry = roundPrice(L.close, symbol);
    const sl = roundPrice(Math.min(L.low - L.atr * 0.25, entry - slDist), symbol);
    const actualSlDist = clampSlDistance(symbol, Math.abs(entry - sl));
    const finalSl = roundPrice(entry - actualSlDist, symbol);
    const finalTp = roundPrice(entry + actualSlDist * 2.0, symbol);
    return buildTradeResult({
      strategyKey: 'CFD_SR_PRICE_ACTION',
      symbol,
      action: 'BUY',
      confidence: 86,
      entry,
      sl: finalSl,
      tp: finalTp,
      lotSize,
      summary: `Giá chạm vùng Hỗ trợ ${L.nearestSupport} và xuất hiện mẫu hình ${pa.label} — tín hiệu lực cầu đỡ giá mạnh.`,
      checklist: [
        { label: `Giá về vùng Hỗ trợ (${L.nearestSupport})`, passed: true, detail: `Low=${roundPrice(L.low, symbol)} chạm vùng hỗ trợ` },
        { label: 'Xuất hiện nến Price Action đảo chiều tăng', passed: true, detail: pa.label },
        { label: 'Biên độ chốt lời R:R = 1:2 an toàn', passed: true, detail: `SL=${finalSl} / TP=${finalTp}` }
      ]
    });
  }

  if (nearResistance && pa.direction === 'SELL') {
    const entry = roundPrice(L.close, symbol);
    const sl = roundPrice(Math.max(L.high + L.atr * 0.25, entry + slDist), symbol);
    const actualSlDist = clampSlDistance(symbol, Math.abs(sl - entry));
    const finalSl = roundPrice(entry + actualSlDist, symbol);
    const finalTp = roundPrice(entry - actualSlDist * 2.0, symbol);
    return buildTradeResult({
      strategyKey: 'CFD_SR_PRICE_ACTION',
      symbol,
      action: 'SELL',
      confidence: 86,
      entry,
      sl: finalSl,
      tp: finalTp,
      lotSize,
      summary: `Giá chạm vùng Kháng cự ${L.nearestResistance} và xuất hiện mẫu hình ${pa.label} — tín hiệu phe bán xả hàng rõ rệt.`,
      checklist: [
        { label: `Giá lên vùng Kháng cự (${L.nearestResistance})`, passed: true, detail: `High=${roundPrice(L.high, symbol)} chạm vùng kháng cự` },
        { label: 'Xuất hiện nến Price Action đảo chiều giảm', passed: true, detail: pa.label },
        { label: 'Biên độ chốt lời R:R = 1:2 an toàn', passed: true, detail: `SL=${finalSl} / TP=${finalTp}` }
      ]
    });
  }

  const checklist = [
    {
      label: `Tiếp cận Hỗ trợ (${L.nearestSupport}) hoặc Kháng cự (${L.nearestResistance})`,
      passed: nearSupport || nearResistance,
      detail: nearSupport ? 'Đang test Hỗ trợ' : nearResistance ? 'Đang test Kháng cự' : `Giá (${roundPrice(L.close, symbol)}) đang ở vùng giữa 2 cản`
    },
    {
      label: 'Mẫu hình nến đảo chiều (Pin Bar / Engulfing)',
      passed: pa.direction !== 'NEUTRAL',
      detail: pa.label
    }
  ];

  return buildHoldResult(
    'CFD_SR_PRICE_ACTION',
    symbol,
    nearSupport
      ? `Giá đã sát vùng Hỗ trợ ${L.nearestSupport}, đang chờ 1 cây Pin Bar rút chân hoặc Engulfing xanh để vào BUY.`
      : nearResistance
        ? `Giá đã sát vùng Kháng cự ${L.nearestResistance}, đang chờ 1 cây Pin Bar râu trên hoặc Engulfing đỏ để vào SELL.`
        : `Giá đang nằm lơ lửng giữa Hỗ trợ (${L.nearestSupport}) và Kháng cự (${L.nearestResistance}), chưa phải vùng vào lệnh đẹp.`,
    checklist,
    {
      suggestedSide: nearSupport ? 'BUY' : nearResistance ? 'SELL' : null,
      entry: roundPrice(L.close, symbol),
      sl: roundPrice(nearResistance ? L.close + slDist : L.close - slDist, symbol),
      tp: roundPrice(nearResistance ? L.close - tpDist : L.close + tpDist, symbol),
      lotSize
    }
  );
}

function evaluateRsiMacdCfd(symbol, candles, ind, lotSize = 0.01) {
  const L = ind.latest;
  if (L.macd === null || L.macdSignal === null || L.prevMacd === null || L.prevMacdSignal === null || !L.rsi || !L.ema50 || !L.atr) {
    return buildHoldResult('CFD_RSI_MACD', symbol, 'Chưa đủ dữ liệu nến để tính MACD (12, 26, 9) và RSI.');
  }

  const bullishCross = L.prevMacd <= L.prevMacdSignal && L.macd > L.macdSignal;
  const bearishCross = L.prevMacd >= L.prevMacdSignal && L.macd < L.macdSignal;
  const aboveEma50 = L.close > L.ema50;
  const belowEma50 = L.close < L.ema50;
  const rsiBuy = L.rsi >= 50 && L.rsi <= 70;
  const rsiSell = L.rsi <= 50 && L.rsi >= 30;

  const slDist = clampSlDistance(symbol, L.atr * 1.5);
  const tpDist = slDist * 2.0;

  if (bullishCross && rsiBuy && aboveEma50) {
    const entry = roundPrice(L.close, symbol);
    const sl = roundPrice(entry - slDist, symbol);
    const tp = roundPrice(entry + tpDist, symbol);
    return buildTradeResult({
      strategyKey: 'CFD_RSI_MACD',
      symbol,
      action: 'BUY',
      confidence: 82,
      entry,
      sl,
      tp,
      lotSize,
      summary: `MACD vừa cắt lên đường Signal (Histogram đảo dương), RSI=${L.rsi.toFixed(1)} nằm trên mốc 50 và giá đứng vững trên EMA50.`,
      checklist: [
        { label: 'MACD cắt lên Signal (Bullish Crossover)', passed: true, detail: `Hist=${L.macdHist.toFixed(4)} > 0` },
        { label: 'RSI(14) trong vùng tăng khỏe (50 - 70)', passed: true, detail: `RSI=${L.rsi.toFixed(1)}` },
        { label: 'Giá nằm trên đường EMA50', passed: true, detail: `Close=${entry} > EMA50=${roundPrice(L.ema50, symbol)}` }
      ]
    });
  }

  if (bearishCross && rsiSell && belowEma50) {
    const entry = roundPrice(L.close, symbol);
    const sl = roundPrice(entry + slDist, symbol);
    const tp = roundPrice(entry - tpDist, symbol);
    return buildTradeResult({
      strategyKey: 'CFD_RSI_MACD',
      symbol,
      action: 'SELL',
      confidence: 82,
      entry,
      sl,
      tp,
      lotSize,
      summary: `MACD vừa cắt xuống dưới Signal (Histogram đảo âm), RSI=${L.rsi.toFixed(1)} dưới mốc 50 và giá nằm dưới EMA50.`,
      checklist: [
        { label: 'MACD cắt xuống Signal (Bearish Crossover)', passed: true, detail: `Hist=${L.macdHist.toFixed(4)} < 0` },
        { label: 'RSI(14) trong vùng giảm khỏe (30 - 50)', passed: true, detail: `RSI=${L.rsi.toFixed(1)}` },
        { label: 'Giá nằm dưới đường EMA50', passed: true, detail: `Close=${entry} < EMA50=${roundPrice(L.ema50, symbol)}` }
      ]
    });
  }

  const macdAbove = L.macd > L.macdSignal;
  const checklist = [
    {
      label: 'Tín hiệu giao cắt mới giữa MACD và Signal',
      passed: bullishCross || bearishCross,
      detail: macdAbove ? `MACD > Signal (Hist=+${L.macdHist.toFixed(4)}, chưa cắt mới)` : `MACD < Signal (Hist=${L.macdHist.toFixed(4)}, chưa cắt mới)`
    },
    {
      label: 'RSI(14) xác nhận động lượng qua mốc 50',
      passed: macdAbove ? rsiBuy : rsiSell,
      detail: `RSI=${L.rsi.toFixed(1)}`
    },
    {
      label: 'Giá thuận chiều EMA50',
      passed: macdAbove ? aboveEma50 : belowEma50,
      detail: `Close=${roundPrice(L.close, symbol)} vs EMA50=${roundPrice(L.ema50, symbol)}`
    }
  ];

  return buildHoldResult(
    'CFD_RSI_MACD',
    symbol,
    'Chưa có điểm giao cắt MACD + Signal mới đồng thuận cùng RSI(50) và EMA50.',
    checklist,
    {
      suggestedSide: aboveEma50 ? 'BUY' : 'SELL',
      entry: roundPrice(L.close, symbol),
      sl: roundPrice(aboveEma50 ? L.close - slDist : L.close + slDist, symbol),
      tp: roundPrice(aboveEma50 ? L.close + tpDist : L.close - tpDist, symbol),
      lotSize
    }
  );
}

function evaluateBbReversionCfd(symbol, candles, ind, lotSize = 0.01) {
  const L = ind.latest;
  if (!L.bbUpper || !L.bbLower || !L.bbMiddle || !L.rsi || !L.atr) {
    return buildHoldResult('CFD_BB_REVERSION', symbol, 'Chưa đủ dữ liệu nến để tính Bollinger Bands.');
  }

  const isSideway = L.adx <= 26;
  const touchLower = L.low <= L.bbLower * 1.0005 && L.close >= L.bbLower * 0.998;
  const touchUpper = L.high >= L.bbUpper * 0.9995 && L.close <= L.bbUpper * 1.002;
  const oversold = L.rsi <= 35;
  const overbought = L.rsi >= 65;

  const slDist = clampSlDistance(symbol, L.atr * 1.3);

  if (isSideway && touchLower && oversold && L.close > L.open) {
    const entry = roundPrice(L.close, symbol);
    const sl = roundPrice(entry - slDist, symbol);
    const meanDist = Math.abs(L.bbMiddle - entry);
    const tp = roundPrice(meanDist >= slDist * 1.2 ? L.bbMiddle : entry + slDist * 1.5, symbol);
    return buildTradeResult({
      strategyKey: 'CFD_BB_REVERSION',
      symbol,
      action: 'BUY',
      confidence: 80,
      entry,
      sl,
      tp,
      lotSize,
      summary: `Thị trường đang đi ngang (ADX=${L.adx} <= 26), giá chạm biên dưới Bollinger (${roundPrice(L.bbLower, symbol)}) kèm RSI quá bán (${L.rsi.toFixed(1)}) và bật nến xanh hướng về đường giữa SMA20 (${roundPrice(L.bbMiddle, symbol)}).`,
      checklist: [
        { label: 'Thị trường đi ngang không có trend mạnh (ADX <= 26)', passed: true, detail: `ADX=${L.adx}` },
        { label: 'Giá chạm biên dưới Bollinger Band', passed: true, detail: `Low=${roundPrice(L.low, symbol)} <= BB Lower=${roundPrice(L.bbLower, symbol)}` },
        { label: 'RSI(14) quá bán (<= 35)', passed: true, detail: `RSI=${L.rsi.toFixed(1)}` },
        { label: 'Nến xanh rút chân bật hồi', passed: true, detail: `Close=${entry} > Open=${roundPrice(L.open, symbol)}` }
      ]
    });
  }

  if (isSideway && touchUpper && overbought && L.close < L.open) {
    const entry = roundPrice(L.close, symbol);
    const sl = roundPrice(entry + slDist, symbol);
    const meanDist = Math.abs(entry - L.bbMiddle);
    const tp = roundPrice(meanDist >= slDist * 1.2 ? L.bbMiddle : entry - slDist * 1.5, symbol);
    return buildTradeResult({
      strategyKey: 'CFD_BB_REVERSION',
      symbol,
      action: 'SELL',
      confidence: 80,
      entry,
      sl,
      tp,
      lotSize,
      summary: `Thị trường đi ngang (ADX=${L.adx} <= 26), giá chạm biên trên Bollinger (${roundPrice(L.bbUpper, symbol)}) kèm RSI quá mua (${L.rsi.toFixed(1)}) và đóng nến đỏ quay đầu về SMA20 (${roundPrice(L.bbMiddle, symbol)}).`,
      checklist: [
        { label: 'Thị trường đi ngang không có trend mạnh (ADX <= 26)', passed: true, detail: `ADX=${L.adx}` },
        { label: 'Giá chạm biên trên Bollinger Band', passed: true, detail: `High=${roundPrice(L.high, symbol)} >= BB Upper=${roundPrice(L.bbUpper, symbol)}` },
        { label: 'RSI(14) quá mua (>= 65)', passed: true, detail: `RSI=${L.rsi.toFixed(1)}` },
        { label: 'Nến đỏ từ chối biên trên', passed: true, detail: `Close=${entry} < Open=${roundPrice(L.open, symbol)}` }
      ]
    });
  }

  const checklist = [
    { label: 'Thị trường sideway (ADX <= 26) để tránh bắt dao rơi', passed: isSideway, detail: `ADX=${L.adx}` },
    {
      label: 'Giá chạm dải trên hoặc dải dưới Bollinger',
      passed: touchLower || touchUpper,
      detail: `Lower=${roundPrice(L.bbLower, symbol)} | Giá=${roundPrice(L.close, symbol)} | Upper=${roundPrice(L.bbUpper, symbol)}`
    },
    { label: 'RSI quá bán (<=35) hoặc quá mua (>=65)', passed: oversold || overbought, detail: `RSI=${L.rsi.toFixed(1)}` }
  ];

  return buildHoldResult(
    'CFD_BB_REVERSION',
    symbol,
    !isSideway
      ? `ADX=${L.adx} (> 26) cho thấy đang có sóng mạnh, tuyệt đối không bắt đỉnh/đáy ngược xu hướng.`
      : 'Giá vẫn nằm bên trong dải Bollinger, chưa chạm biên quá mua/quá bán.',
    checklist,
    {
      suggestedSide: null,
      entry: roundPrice(L.close, symbol),
      sl: roundPrice(L.close - slDist, symbol),
      tp: roundPrice(L.bbMiddle, symbol),
      lotSize
    }
  );
}

function buildTradeResult({ strategyKey, symbol, action, confidence, entry, sl, tp, lotSize, summary, checklist }) {
  const meta = CFD_STRATEGIES.find((s) => s.key === strategyKey) || { name: strategyKey, shortName: strategyKey, style: 'Day' };
  const slDist = Math.abs(entry - sl);
  const tpDist = Math.abs(tp - entry);
  const rrRatio = slDist > 0 ? Number((tpDist / slDist).toFixed(2)) : 0;
  const riskUsd = Math.abs(calculateCfdPnlUsd(symbol, action, entry, sl, lotSize));
  const rewardUsd = Math.abs(calculateCfdPnlUsd(symbol, action, entry, tp, lotSize));
  const spreadUsd = calculateCfdSpreadCostUsd(symbol, entry, lotSize);

  return {
    strategyKey,
    name: meta.name,
    shortName: meta.shortName,
    style: meta.style,
    tools: meta.tools,
    action,
    confidence,
    entryPrice: entry,
    stopLoss: sl,
    takeProfit: tp,
    rrRatio,
    riskUsd: Number(riskUsd.toFixed(2)),
    rewardUsd: Number(rewardUsd.toFixed(2)),
    spreadUsd: Number(spreadUsd.toFixed(2)),
    summary,
    checklist
  };
}

function buildHoldResult(strategyKey, symbol, summary, checklist = [], preview = null) {
  const meta = CFD_STRATEGIES.find((s) => s.key === strategyKey) || { name: strategyKey, shortName: strategyKey, style: 'Day' };
  const lotSize = preview?.lotSize || 0.01;
  const riskUsd = preview?.entry && preview?.sl
    ? Number(Math.abs(calculateCfdPnlUsd(symbol, preview.suggestedSide || 'BUY', preview.entry, preview.sl, lotSize)).toFixed(2))
    : 0;
  const rewardUsd = preview?.entry && preview?.tp
    ? Number(Math.abs(calculateCfdPnlUsd(symbol, preview.suggestedSide || 'BUY', preview.entry, preview.tp, lotSize)).toFixed(2))
    : 0;
  return {
    strategyKey,
    name: meta.name,
    shortName: meta.shortName,
    style: meta.style,
    tools: meta.tools,
    action: 'HOLD',
    confidence: 0,
    entryPrice: preview?.entry || null,
    stopLoss: preview?.sl || null,
    takeProfit: preview?.tp || null,
    rrRatio: riskUsd > 0 ? Number((rewardUsd / riskUsd).toFixed(2)) : 0,
    riskUsd,
    rewardUsd,
    spreadUsd: preview?.entry ? Number(calculateCfdSpreadCostUsd(symbol, preview.entry, lotSize).toFixed(2)) : 0,
    summary,
    checklist
  };
}

function evaluateAllStrategies(symbol, candles, lotSize = 0.01) {
  const ind = computeAllIndicators(symbol, candles);
  const evaluations = [
    evaluateTrendPullbackCfd(symbol, candles, ind, lotSize),
    evaluateSrPriceActionCfd(symbol, candles, ind, lotSize),
    evaluateRsiMacdCfd(symbol, candles, ind, lotSize),
    evaluateBbReversionCfd(symbol, candles, ind, lotSize)
  ];
  return { indicators: ind, evaluations };
}

/**
 * Scan the last N closed candles to plot historical BUY/SELL markers on the chart
 * so the user can visually study why entries appear at specific points.
 */
function scanHistoricalSignals(symbol, candles, strategyFilter = 'ALL', lotSize = 0.01) {
  const markers = [];
  if (!candles || candles.length < 60) return markers;

  const startIdx = Math.max(55, candles.length - 100);
  const lastMarkerByStrategy = {};

  for (let i = startIdx; i < candles.length; i++) {
    const sub = candles.slice(0, i + 1);
    const { evaluations } = evaluateAllStrategies(symbol, sub, lotSize);
    for (const ev of evaluations) {
      if (ev.action === 'HOLD') continue;
      if (strategyFilter !== 'ALL' && ev.strategyKey !== strategyFilter) continue;

      // Avoid cluttering markers on adjacent candles for the same strategy
      const prevIdx = lastMarkerByStrategy[ev.strategyKey];
      if (prevIdx !== undefined && i - prevIdx < 4) continue;

      lastMarkerByStrategy[ev.strategyKey] = i;
      markers.push({
        time: sub[i].time,
        side: ev.action,
        price: ev.entryPrice,
        stopLoss: ev.stopLoss,
        takeProfit: ev.takeProfit,
        strategyKey: ev.strategyKey,
        shortName: ev.shortName,
        reason: ev.summary
      });
    }
  }
  return markers;
}

module.exports = {
  CFD_INSTRUMENTS,
  CFD_STRATEGIES,
  getInstrumentSpec,
  roundPrice,
  calculateCfdPnlUsd,
  calculateCfdSpreadCostUsd,
  calculateCfdMarginUsd,
  computeAllIndicators,
  evaluateAllStrategies,
  scanHistoricalSignals
};
