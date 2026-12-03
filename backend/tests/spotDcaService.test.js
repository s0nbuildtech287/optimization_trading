const assert = require('assert');
const spotDca = require('../src/service/spotDcaService');

function buildSyntheticCandles(prices, startDate = '2025-01-01') {
  const startMs = new Date(`${startDate}T00:00:00Z`).getTime();
  return prices.map((p, i) => {
    const t = startMs + i * 24 * 60 * 60 * 1000;
    return {
      time: t,
      date: new Date(t).toISOString().slice(0, 10),
      open: p,
      high: p,
      low: p,
      close: p
    };
  });
}

function testDailyDcaExactMathWithFee() {
  // 2 coins, 4 days, $2/coin/day, 0.1% fee
  // BTC prices: [100, 200, 100, 200] -> buys at 100, 200, 100, 200 (net $1.998/day)
  // Qty = 1.998*(1/100 + 1/200 + 1/100 + 1/200) = 1.998 * 0.03 = 0.05994 BTC
  // Value @ 200 = 0.05994 * 200 = $11.988, Invested = $8.00, PnL = +$3.988 (+49.85%)
  const btc = buildSyntheticCandles([100, 200, 100, 200]);
  const eth = buildSyntheticCandles([10, 10, 10, 10]); // flat: qty = 4 * 1.998 / 10 = 0.7992, value = 7.992

  const res = spotDca.simulateSpotDcaPortfolio({
    symbolCandles: { BTCUSDT: btc, ETHUSDT: eth },
    symbols: ['BTCUSDT', 'ETHUSDT'],
    amountPerSymbol: 2,
    frequency: 'DAILY',
    feeRatePct: 0.1
  });

  assert.strictEqual(res.summary.symbolsCount, 2);
  assert.strictEqual(res.summary.buyEvents, 4);
  assert.strictEqual(res.summary.totalInvested, 16);
  assert.strictEqual(res.summary.totalFeeUsd, 0.02); // 0.016 rounded to 2 decimals
  // Final value = 11.988 + 7.992 = 19.98
  assert.strictEqual(res.summary.finalValue, 19.98);
  assert.strictEqual(res.summary.totalPnlUsd, 3.98);

  const btcRow = res.perCoin.find((c) => c.symbol === 'BTCUSDT');
  assert.strictEqual(btcRow.buysCount, 4);
  assert.strictEqual(btcRow.totalInvested, 8);
  assert.strictEqual(btcRow.currentValue, 11.99);
  assert.strictEqual(btcRow.pnlUsd, 3.99);
}

function testWeeklyAndMonthlyFrequencies() {
  // 62 days starting 2025-01-01 (covers Jan, Feb, Mar 2025 -> 3 months, 9 weekly events)
  const prices = Array.from({ length: 62 }, (_, i) => 100 + i);
  const btc = buildSyntheticCandles(prices, '2025-01-01');

  const resWeekly = spotDca.simulateSpotDcaPortfolio({
    symbolCandles: { BTCUSDT: btc },
    symbols: ['BTCUSDT'],
    amountPerSymbol: 14,
    frequency: 'WEEKLY',
    feeRatePct: 0
  });
  // day indices 0, 7, 14, 21, 28, 35, 42, 49, 56 -> 9 buys
  assert.strictEqual(resWeekly.summary.buyEvents, 9);
  assert.strictEqual(resWeekly.summary.totalInvested, 9 * 14);
  assert.ok(resWeekly.summary.totalPnlUsd > 0, 'Rising market should yield positive PnL');

  const resMonthly = spotDca.simulateSpotDcaPortfolio({
    symbolCandles: { BTCUSDT: btc },
    symbols: ['BTCUSDT'],
    amountPerSymbol: 60,
    frequency: 'MONTHLY',
    feeRatePct: 0
  });
  // Jan 1, Feb 1, Mar 1 -> 3 buys
  assert.strictEqual(resMonthly.summary.buyEvents, 3);
  assert.strictEqual(resMonthly.summary.totalInvested, 180);
}

function testDrawdownAndLaterListingPointInTime() {
  // Coin A exists all 5 days; Coin B starts on day 3 (point-in-time: should only buy from day 3!)
  const coinA = buildSyntheticCandles([100, 100, 50, 50, 50], '2025-01-01');
  const coinB = buildSyntheticCandles([20, 20, 40], '2025-01-03');

  const res = spotDca.simulateSpotDcaPortfolio({
    symbolCandles: { BTCUSDT: coinA, SOLUSDT: coinB },
    symbols: ['BTCUSDT', 'SOLUSDT'],
    amountPerSymbol: 2,
    frequency: 'DAILY',
    feeRatePct: 0
  });

  const solRow = res.perCoin.find((c) => c.symbol === 'SOLUSDT');
  assert.strictEqual(solRow.buysCount, 3, 'SOLUSDT must only buy on days it actually existed');
  assert.strictEqual(solRow.firstBuyDate, '2025-01-03');
  assert.ok(res.summary.maxDrawdownPct > 0, '50% drop on day 3 must register positive drawdown');
}

function testTop10CatalogIntegrity() {
  assert.strictEqual(spotDca.TOP_10_CRYPTO_BASKET.length, 10);
  assert.strictEqual(spotDca.TOP_10_SYMBOLS.length, 10);
  assert.ok(spotDca.TOP_10_SYMBOLS.includes('BTCUSDT'));
  assert.ok(spotDca.TOP_10_SYMBOLS.includes('ETHUSDT'));
}

testDailyDcaExactMathWithFee();
testWeeklyAndMonthlyFrequencies();
testDrawdownAndLaterListingPointInTime();
testTop10CatalogIntegrity();
console.log('ALL SPOT DCA UNIT TESTS PASSED!');
