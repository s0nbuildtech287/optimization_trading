const assert = require('assert');
const tvAlert = require('../src/service/tradingViewAlertService');

function testTrendEmaBuyAndSell() {
  // Uptrend pullback bounce on XAUUSD
  const buySnap = {
    tvTicker: 'OANDA:XAUUSD',
    close: 3732.0,
    open15: 3728.0,
    high15: 3733.0,
    low15: 3726.0,
    close15: 3732.0,
    ema20_15: 3727.0,
    ema50_15: 3715.0,
    ema200_15: 3680.0,
    sma20_15: 3726.5,
    ema20_60: 3720.0,
    ema50_60: 3700.0,
    rsi15: 55.4,
    macd15: 2.1,
    macdSignal15: 1.8,
    adx15: 30.0,
    atr15: 6.0,
    bbUpper15: 3745.0,
    bbLower15: 3705.0,
    high240: 3740.0,
    low240: 3700.0,
    close240: 3730.0,
    rec15: 0.45,
    rec60: 0.6
  };

  const resBuy = tvAlert.evaluateTvSnapshot('XAUUSD', buySnap, null, 0.01);
  assert.ok(resBuy, 'Result should not be null');
  assert.strictEqual(resBuy.trendM15, 'TĂNG');
  assert.strictEqual(resBuy.trendH1, 'TĂNG');

  const trendSig = resBuy.signals.find((s) => s.strategyKey === 'CFD_TREND_PULLBACK');
  assert.ok(trendSig, 'Should emit Trend EMA BUY signal');
  assert.strictEqual(trendSig.side, 'BUY');
  assert.strictEqual(trendSig.entry, 3732.0);
  // slDist = 6.0 * 1.5 = 9.0 -> SL = 3723.0, TP = 3750.0 (1:2 R:R)
  assert.strictEqual(trendSig.sl, 3723.0);
  assert.strictEqual(trendSig.tp, 3750.0);
  assert.strictEqual(trendSig.riskUsd, 9);
  assert.strictEqual(trendSig.rewardUsd, 18);

  // Downtrend pullback rejection on XAUUSD
  const sellSnap = {
    ...buySnap,
    close: 3705.0,
    open15: 3709.0,
    high15: 3711.0,
    low15: 3704.0,
    close15: 3705.0,
    ema20_15: 3710.0,
    ema50_15: 3725.0,
    ema200_15: 3750.0,
    ema20_60: 3712.0,
    ema50_60: 3730.0,
    rsi15: 44.0,
    rec15: -0.45,
    rec60: -0.55
  };

  const resSell = tvAlert.evaluateTvSnapshot('XAUUSD', sellSnap, null, 0.01);
  const sellSig = resSell.signals.find((s) => s.strategyKey === 'CFD_TREND_PULLBACK');
  assert.ok(sellSig, 'Should emit Trend EMA SELL signal');
  assert.strictEqual(sellSig.side, 'SELL');
  assert.ok(sellSig.sl > sellSig.entry, 'SELL SL must be above entry');
  assert.ok(sellSig.tp < sellSig.entry, 'SELL TP must be below entry');
}

function testSrPriceActionPinBar() {
  // H4 Pivot = (3740 + 3700 + 3720) / 3 = 3720
  // Support S1 = 2 * 3720 - 3740 = 3700
  // Resistance R1 = 2 * 3720 - 3700 = 3740
  const bullPinSnap = {
    tvTicker: 'OANDA:XAUUSD',
    close: 3703.5,
    open15: 3703.0,
    high15: 3704.0,
    low15: 3698.0, // range = 6.0, lowerWick = 5.0 (83% >= 52%), body = 0.5 (8% <= 38%)
    close15: 3703.5,
    ema20_15: 3715.0,
    ema50_15: 3720.0,
    ema200_15: 3730.0,
    sma20_15: 3715.0,
    ema20_60: 3715.0,
    ema50_60: 3720.0,
    rsi15: 38.0,
    macd15: -1.0,
    macdSignal15: -0.5,
    adx15: 28.0,
    atr15: 5.0,
    bbUpper15: 3735.0,
    bbLower15: 3695.0,
    high240: 3740.0,
    low240: 3700.0,
    close240: 3720.0,
    rec15: 0.05,
    rec60: 0.15
  };

  const resBull = tvAlert.evaluateTvSnapshot('XAUUSD', bullPinSnap, null, 0.01);
  assert.strictEqual(resBull.support, 3700);
  assert.strictEqual(resBull.resistance, 3740);
  const srSig = resBull.signals.find((s) => s.strategyKey === 'CFD_SR_PRICE_ACTION');
  assert.ok(srSig, 'Should emit S/R + Price Action BUY Pin Bar');
  assert.strictEqual(srSig.side, 'BUY');

  // Bearish Pin Bar at H4 Resistance 3740
  const bearPinSnap = {
    ...bullPinSnap,
    close: 3736.5,
    open15: 3737.0,
    high15: 3742.0, // range = 6.0, upperWick = 5.0 (83%), body = 0.5
    low15: 3736.0,
    close15: 3736.5,
    rsi15: 62.0
  };
  const resBear = tvAlert.evaluateTvSnapshot('XAUUSD', bearPinSnap, null, 0.01);
  const srSell = resBear.signals.find((s) => s.strategyKey === 'CFD_SR_PRICE_ACTION');
  assert.ok(srSell, 'Should emit S/R + Price Action SELL Pin Bar');
  assert.strictEqual(srSell.side, 'SELL');
}

function testRsiMacdFreshCross() {
  const prevSnap = { macd15: -0.1, macdSignal15: 0.0 };
  const currSnap = {
    tvTicker: 'OANDA:EURUSD',
    close: 1.0850,
    open15: 1.0842,
    high15: 1.0852,
    low15: 1.0840,
    close15: 1.0850,
    ema20_15: 1.0830,
    ema50_15: 1.0820,
    ema200_15: 1.0800,
    sma20_15: 1.0830,
    ema20_60: 1.0830,
    ema50_60: 1.0810,
    rsi15: 58.2,
    macd15: 0.05,
    macdSignal15: 0.01,
    adx15: 25.0,
    atr15: 0.0012,
    bbUpper15: 1.0870,
    bbLower15: 1.0810,
    high240: 1.0880,
    low240: 1.0800,
    close240: 1.0840,
    rec15: 0.35,
    rec60: 0.4
  };

  const res = tvAlert.evaluateTvSnapshot('EURUSD', currSnap, prevSnap, 0.01);
  const macdSig = res.signals.find((s) => s.strategyKey === 'CFD_RSI_MACD');
  assert.ok(macdSig, 'Should emit RSI + MACD BUY signal on fresh cross');
  assert.strictEqual(macdSig.side, 'BUY');
  assert.ok(macdSig.sl < macdSig.entry && macdSig.tp > macdSig.entry);
}

function testBbReversionSideway() {
  const bbBuySnap = {
    tvTicker: 'BINANCE:BTCUSDT',
    close: 95200,
    open15: 95050,
    high15: 95250,
    low15: 94980,
    close15: 95200,
    ema20_15: 95600,
    ema50_15: 95700,
    ema200_15: 95500,
    sma20_15: 95600,
    ema20_60: 95600,
    ema50_60: 95650,
    rsi15: 31.0,
    macd15: -120,
    macdSignal15: -100,
    adx15: 19.5, // Sideway <= 26
    atr15: 300,
    bbUpper15: 96200,
    bbLower15: 95020, // low 94980 <= 95020 * 1.0008
    high240: 96500,
    low240: 94500,
    close240: 95500,
    rec15: -0.2,
    rec60: 0.0
  };

  const res = tvAlert.evaluateTvSnapshot('BTCUSD', bbBuySnap, null, 0.01);
  const bbSig = res.signals.find((s) => s.strategyKey === 'CFD_BB_REVERSION');
  assert.ok(bbSig, 'Should emit BB Reversion BUY signal in sideway market');
  assert.strictEqual(bbSig.side, 'BUY');
  assert.strictEqual(bbSig.rr, 1.5);
}

function testHtmlEscapingInTelegramAlert() {
  const evalRes = { symbol: 'XAUUSD', tvTicker: 'OANDA:XAUUSD' };
  const sig = {
    side: 'BUY',
    shortName: 'Trend EMA',
    entry: 3730.0,
    sl: 3721.0,
    tp: 3748.0,
    rr: 2.0,
    riskUsd: 9.0,
    rewardUsd: 18.0,
    reasons: ['EMA20=3728 > EMA50=3715 & ADX <= 26']
  };

  const html = tvAlert.formatSingleAlertMessage(evalRes, sig);
  assert.ok(html.includes('EMA20=3728 &gt; EMA50=3715 &amp; ADX &lt;= 26'), 'Must escape <, >, & for Telegram HTML mode');
  assert.ok(html.includes('THAM KHẢO'), 'Must include reference disclaimer');

  // Batch with 1 item uses single layout
  const singleBatch = tvAlert.formatBatchAlertMessage([{ evalRes, sig }]);
  assert.strictEqual(singleBatch, html, '1-item batch must match single alert layout');

  // Batch with 2 items bundles into 1 message with divider & single disclaimer
  const evalRes2 = { symbol: 'EURUSD', tvTicker: 'OANDA:EURUSD' };
  const sig2 = {
    side: 'SELL',
    shortName: 'RSI + MACD',
    entry: 1.084,
    sl: 1.0858,
    tp: 1.0804,
    rr: 2.0,
    riskUsd: 1.8,
    rewardUsd: 3.6,
    reasons: ['MACD < Signal trên M15']
  };
  const multiBatch = tvAlert.formatBatchAlertMessage([
    { evalRes, sig },
    { evalRes: evalRes2, sig: sig2 }
  ]);
  assert.ok(multiBatch.includes('TỔNG HỢP 2 TÍN HIỆU TRADINGVIEW'), 'Multi-item batch must include summary header');
  assert.ok(multiBatch.includes('1. 🟢 <b>BUY XAUUSD</b>'), 'Must include item 1');
  assert.ok(multiBatch.includes('2. 🔴 <b>SELL EURUSD</b>'), 'Must include item 2');
  assert.ok(multiBatch.includes('MACD &lt; Signal'), 'Must escape HTML inside bundled items');
  assert.strictEqual(multiBatch.split('Lưu ý:').length - 1, 1, 'Disclaimer should appear only once at footer');
}

testTrendEmaBuyAndSell();
testSrPriceActionPinBar();
testRsiMacdFreshCross();
testBbReversionSideway();
testHtmlEscapingInTelegramAlert();
console.log('ALL TRADINGVIEW ALERT SERVICE UNIT TESTS PASSED!');
