const cfdPaperEngine = require('../service/cfdPaperEngine');

async function getDashboard(req, res) {
  try {
    const data = await cfdPaperEngine.getDashboardData();
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

async function getChart(req, res) {
  try {
    const { symbol = 'XAUUSD', timeframe = '15m', strategy = 'ALL' } = req.query;
    const data = await cfdPaperEngine.getChartAnalysis(symbol, timeframe, strategy);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

async function toggleBot(req, res) {
  try {
    const { isActive } = req.body;
    const data = await cfdPaperEngine.toggleBot(Boolean(isActive));
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

async function updateSettings(req, res) {
  try {
    const { enabledStrategies, activeTimeframe, lotSize, leverage, balance } = req.body;
    const data = await cfdPaperEngine.updateSettings({
      enabledStrategies,
      activeTimeframe,
      lotSize,
      leverage,
      balance
    });
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

async function openManualOrder(req, res) {
  try {
    const { symbol, side, timeframe = '15m', strategyKey = 'MANUAL_DEMO', entryReason = '' } = req.body;
    const data = await cfdPaperEngine.placeManualOrder({ symbol, side, timeframe, strategyKey, entryReason });
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
}

async function closePosition(req, res) {
  try {
    const { positionId } = req.params;
    const data = await cfdPaperEngine.closePositionManually(positionId);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
}

async function resetAccount(req, res) {
  try {
    const { initialBalance = 200.0, lotSize = 0.01, leverage = 200 } = req.body;
    const data = await cfdPaperEngine.resetAccount(Number(initialBalance), Number(lotSize), Number(leverage));
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

async function getTicks(req, res) {
  try {
    const { symbol = 'XAUUSD', timeframe = '15m' } = req.query;
    const data = await cfdPaperEngine.getLiveTicks(symbol, timeframe);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

async function addSymbol(req, res) {
  try {
    const { symbol } = req.body;
    const data = await cfdPaperEngine.addTrackedSymbol(symbol);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
}

async function removeSymbol(req, res) {
  try {
    const { symbol } = req.body;
    const data = await cfdPaperEngine.removeTrackedSymbol(symbol);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
}

module.exports = {
  getDashboard,
  getChart,
  getTicks,
  toggleBot,
  updateSettings,
  openManualOrder,
  closePosition,
  resetAccount,
  addSymbol,
  removeSymbol
};
