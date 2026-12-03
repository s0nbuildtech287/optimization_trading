const express = require('express');
const router = express.Router();
const controller = require('../controller/cfdPaperController');

router.get('/dashboard', controller.getDashboard);
router.get('/chart', controller.getChart);
router.get('/ticks', controller.getTicks);
router.post('/toggle', controller.toggleBot);
router.post('/settings', controller.updateSettings);
router.post('/order', controller.openManualOrder);
router.post('/positions/:positionId/breakeven', controller.moveToBreakeven);
router.post('/positions/:positionId/close', controller.closePosition);
router.post('/reset', controller.resetAccount);
router.post('/symbols/add', controller.addSymbol);
router.post('/symbols/remove', controller.removeSymbol);

module.exports = router;
