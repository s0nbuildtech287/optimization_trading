const assert = require('assert');
const cfd = require('../src/service/cfdStrategyService');

function testPnlAndMarginMath() {
  // 1. XAUUSD: 0.01 lot = 1 oz -> +$5 move = +$5.00
  assert.strictEqual(cfd.calculateCfdPnlUsd('XAUUSD', 'BUY', 3650.0, 3655.0, 0.01), 5);
  assert.strictEqual(cfd.calculateCfdPnlUsd('XAUUSD', 'SELL', 3650.0, 3645.0, 0.01), 5);
  assert.strictEqual(cfd.calculateCfdPnlUsd('XAUUSD', 'BUY', 3650.0, 3644.0, 0.01), -6);

  // Margin XAUUSD @ 3650, 0.01 lot, 1:200 => 3650 * 100 * 0.01 / 200 = $18.25
  assert.strictEqual(cfd.calculateCfdMarginUsd('XAUUSD', 3650.0, 0.01, 200), 18.25);

  // 2. EURUSD: 0.01 lot = 1000 EUR -> +0.0020 (20 pips) = +$2.00
  assert.strictEqual(cfd.calculateCfdPnlUsd('EURUSD', 'BUY', 1.0800, 1.0820, 0.01), 2);
  assert.strictEqual(cfd.calculateCfdMarginUsd('EURUSD', 1.0800, 0.01, 200), 5.4);

  // 3. USDJPY: 0.01 lot = $1,000 -> +0.50 JPY @ 160.00 => (0.50 * 1000) / 160 = $3.125
  assert.strictEqual(cfd.calculateCfdPnlUsd('USDJPY', 'BUY', 159.5, 160.0, 0.01), 3.125);
  assert.strictEqual(cfd.calculateCfdMarginUsd('USDJPY', 160.0, 0.01, 200), 5);

  // 4. USOIL: 0.01 lot = 10 barrels -> +$0.50 = +$5.00
  assert.strictEqual(cfd.calculateCfdPnlUsd('USOIL', 'BUY', 85.0, 85.5, 0.01), 5);

  // 5. US500: 0.01 lot = 0.1 contract -> +20 pts = +$2.00
  assert.strictEqual(cfd.calculateCfdPnlUsd('US500', 'SELL', 7400.0, 7380.0, 0.01), 2);

  // 6. Spread cost XAUUSD (0.25 * 100 * 0.01 = $0.25)
  assert.strictEqual(cfd.calculateCfdSpreadCostUsd('XAUUSD', 3650.0, 0.01), 0.25);
}

function generateSyntheticUptrendPullbackCandles() {
  const candles = [];
  let price = 3500;
  const startTs = 1764000000;
  // 90 oscillating uptrend candles
  for (let i = 0; i < 90; i++) {
    const delta = i % 3 === 0 ? -0.8 : 1.8;
    const open = price;
    const close = price + delta;
    candles.push({
      time: startTs + i * 900,
      open: Number(open.toFixed(2)),
      high: Number((Math.max(open, close) + 1.0).toFixed(2)),
      low: Number((Math.min(open, close) - 1.0).toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: 1000
    });
    price = close;
  }
  // 5 pullback candles toward EMA21
  for (let i = 90; i < 95; i++) {
    const open = price;
    const close = price - 2.5;
    candles.push({
      time: startTs + i * 900,
      open: Number(open.toFixed(2)),
      high: Number((open + 0.5).toFixed(2)),
      low: Number((close - 0.8).toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: 900
    });
    price = close;
  }
  // Bullish bounce candle off EMA21
  const open = price;
  const close = price + 3.5;
  candles.push({
    time: startTs + 95 * 900,
    open: Number(open.toFixed(2)),
    high: Number((close + 0.5).toFixed(2)),
    low: Number((open - 2.0).toFixed(2)),
    close: Number(close.toFixed(2)),
    volume: 1500
  });
  return candles;
}

function testStrategiesAndIndicators() {
  const candles = generateSyntheticUptrendPullbackCandles();
  const { indicators, evaluations } = cfd.evaluateAllStrategies('XAUUSD', candles, 0.01);

  assert.strictEqual(evaluations.length, 4, 'Must evaluate all 4 CFD strategies');
  assert.ok(indicators.latest.ema21 > indicators.latest.ema50, 'EMA21 should be above EMA50 in uptrend');
  assert.ok(indicators.latest.nearestSupport !== null, 'Support level should be detected');
  assert.ok(indicators.latest.nearestResistance !== null, 'Resistance level should be detected');

  const trendEval = evaluations.find((e) => e.strategyKey === 'CFD_TREND_PULLBACK');
  assert.ok(trendEval, 'CFD_TREND_PULLBACK evaluation present');
  assert.strictEqual(trendEval.action, 'BUY', 'Trend pullback bounce should produce BUY signal');
  assert.ok(trendEval.stopLoss < trendEval.entryPrice, 'BUY SL must be below entry');
  assert.ok(trendEval.takeProfit > trendEval.entryPrice, 'BUY TP must be above entry');
  assert.ok(trendEval.checklist.length >= 3, 'Checklist must explain entry reasons');

  // Historical signal scanner must return valid markers array
  const markers = cfd.scanHistoricalSignals('XAUUSD', candles, 'ALL', 0.01);
  assert.ok(Array.isArray(markers), 'Historical markers should be an array');
}

testPnlAndMarginMath();
testStrategiesAndIndicators();
console.log('ALL CFD STRATEGY UNIT TESTS PASSED!');
