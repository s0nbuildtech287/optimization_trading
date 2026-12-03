import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Box,
  Card,
  Typography,
  Button,
  Chip,
  Switch,
  FormControlLabel,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  CircularProgress,
  Alert,
  IconButton,
  Tooltip,
  Divider,
  Stack,
  Grid,
  Tabs,
  Tab,
  ButtonGroup,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Snackbar,
  useTheme,
  alpha
} from '@mui/material';
import {
  ReloadOutlined,
  RiseOutlined,
  FallOutlined,
  ThunderboltOutlined,
  DollarCircleOutlined,
  SafetyCertificateOutlined,
  TrophyOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  LineChartOutlined,
  DeleteOutlined,
  InfoCircleOutlined
} from '@ant-design/icons';
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  CrosshairMode,
  LineStyle,
  createSeriesMarkers
} from 'lightweight-charts';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as ReTooltip,
  CartesianGrid
} from 'recharts';

import MainCard from 'components/MainCard';
import {
  getCfdDashboard,
  getCfdChart,
  toggleCfdBot,
  updateCfdSettings,
  openCfdManualOrder,
  closeCfdPosition,
  resetCfdAccount
} from 'api/cfdTrade';

function fmtPrice(val, decimals = 2) {
  if (val === null || val === undefined || isNaN(Number(val))) return '—';
  return Number(val).toFixed(decimals);
}

function fmtUsd(val, showSign = true) {
  const num = Number(val || 0);
  const sign = showSign && num > 0 ? '+' : '';
  return `${sign}$${num.toFixed(2)}`;
}

function fmtTimeVN(ts) {
  if (!ts) return '—';
  const d = typeof ts === 'number' ? new Date(ts * 1000) : new Date(ts);
  return d.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit'
  });
}

export default function CfdTradingPage() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [selectedSymbol, setSelectedSymbol] = useState('XAUUSD');
  const [chartTimeframe, setChartTimeframe] = useState('15m');
  const [strategyFilter, setStrategyFilter] = useState('ALL');
  const [chartData, setChartData] = useState(null);
  const [chartLoading, setChartLoading] = useState(false);

  // Indicator visibility toggles
  const [showEma, setShowEma] = useState(true);
  const [showBB, setShowBB] = useState(false);
  const [showSR, setShowSR] = useState(true);
  const [showMarkers, setShowMarkers] = useState(true);

  // Selected signal marker to inspect on chart
  const [selectedMarker, setSelectedMarker] = useState(null);
  const [crosshair, setCrosshair] = useState(null);
  const [bottomTab, setBottomTab] = useState(0);

  // Action states
  const [toggling, setToggling] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [closingId, setClosingId] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState({ open: false, title: '', content: '', onConfirm: null });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'info' });

  // lightweight-charts refs
  const chartContainerRef = useRef(null);
  const chartRef = useRef(null);
  const candleSeriesRef = useRef(null);
  const markersPluginRef = useRef(null);
  const overlayRefs = useRef({});
  const priceLineRefs = useRef([]);

  const fetchDashboard = useCallback(async (isInitial = false) => {
    try {
      if (isInitial) setLoading(true);
      const res = await getCfdDashboard();
      if (res.success && res.data) {
        setDashboard(res.data);
      }
    } catch (err) {
      if (isInitial) {
        setSnackbar({ open: true, message: err.message, severity: 'error' });
      }
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  const fetchChartData = useCallback(async (sym, tf, strat, silent = false) => {
    try {
      if (!silent) setChartLoading(true);
      const res = await getCfdChart(sym, tf, strat);
      if (res.success && res.data) {
        setChartData(res.data);
        setSelectedMarker(null);
      }
    } catch (err) {
      if (!silent) {
        setSnackbar({ open: true, message: err.message, severity: 'error' });
      }
    } finally {
      if (!silent) setChartLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard(true);
    const timer = setInterval(() => fetchDashboard(false), 15000);
    return () => clearInterval(timer);
  }, [fetchDashboard]);

  useEffect(() => {
    fetchChartData(selectedSymbol, chartTimeframe, strategyFilter, false);
    const chartTimer = setInterval(() => {
      fetchChartData(selectedSymbol, chartTimeframe, strategyFilter, true);
    }, 30000);
    return () => clearInterval(chartTimer);
  }, [selectedSymbol, chartTimeframe, strategyFilter, fetchChartData]);

  // Build & update interactive candlestick chart
  useEffect(() => {
    if (!chartContainerRef.current || !chartData || !chartData.candles || chartData.candles.length === 0) {
      return;
    }

    const bgColor = isDark ? '#0f141c' : '#ffffff';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? '#1e293b' : '#f1f5f9';
    const upColor = '#10b981';
    const downColor = '#ef4444';
    const decimals = chartData.spec?.decimals ?? 2;

    // Recreate cleanly if container exists without chart
    if (!chartRef.current) {
      const chart = createChart(chartContainerRef.current, {
        width: chartContainerRef.current.clientWidth || 720,
        height: 430,
        layout: { background: { color: bgColor }, textColor },
        grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
        crosshair: { mode: CrosshairMode.Normal },
        rightPriceScale: { borderColor: gridColor },
        timeScale: { borderColor: gridColor, timeVisible: true, secondsVisible: false },
        handleScroll: { mouseWheel: true, pressedMouseMove: true },
        handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true }
      });

      const candleSeries = chart.addSeries(CandlestickSeries, {
        upColor,
        downColor,
        borderUpColor: upColor,
        borderDownColor: downColor,
        wickUpColor: upColor,
        wickDownColor: downColor,
        priceFormat: { type: 'price', precision: decimals, minMove: Math.pow(10, -decimals) }
      });

      const ema21 = chart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
      const ema50 = chart.addSeries(LineSeries, { color: '#a855f7', lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
      const ema200 = chart.addSeries(LineSeries, { color: '#06b6d4', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      const bbUpper = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
      const bbMid = chart.addSeries(LineSeries, { color: '#60a5fa66', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      const bbLower = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });

      chartRef.current = chart;
      candleSeriesRef.current = candleSeries;
      overlayRefs.current = { ema21, ema50, ema200, bbUpper, bbMid, bbLower };
      markersPluginRef.current = createSeriesMarkers(candleSeries, []);

      chart.subscribeCrosshairMove((param) => {
        if (!param.time || !param.seriesData?.size) {
          setCrosshair(null);
          return;
        }
        const bar = param.seriesData.get(candleSeries);
        if (bar) {
          setCrosshair({
            time: fmtTimeVN(param.time),
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close
          });
        }
      });

      const ro = new ResizeObserver((entries) => {
        if (entries[0] && chartRef.current) {
          chartRef.current.applyOptions({ width: entries[0].contentRect.width });
        }
      });
      ro.observe(chartContainerRef.current);
      chartRef.current._ro = ro;
    }

    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const ov = overlayRefs.current;

    chart.applyOptions({
      layout: { background: { color: bgColor }, textColor },
      grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } }
    });
    candleSeries.applyOptions({
      priceFormat: { type: 'price', precision: decimals, minMove: Math.pow(10, -decimals) }
    });

    candleSeries.setData(chartData.candles);

    // Toggle indicator overlays
    ov.ema21.setData(showEma ? (chartData.overlays?.ema21 || []) : []);
    ov.ema50.setData(showEma ? (chartData.overlays?.ema50 || []) : []);
    ov.ema200.setData(showEma ? (chartData.overlays?.ema200 || []) : []);
    ov.bbUpper.setData(showBB ? (chartData.overlays?.bbUpper || []) : []);
    ov.bbMid.setData(showBB ? (chartData.overlays?.bbMiddle || []) : []);
    ov.bbLower.setData(showBB ? (chartData.overlays?.bbLower || []) : []);

    // Clear old price lines (S/R & Entry/SL/TP)
    for (const pl of priceLineRefs.current) {
      try {
        candleSeries.removePriceLine(pl);
      } catch (e) {
        // ignore
      }
    }
    priceLineRefs.current = [];

    // Draw Support / Resistance horizontal lines
    if (showSR) {
      (chartData.overlays?.supportLevels || []).forEach((lv, idx) => {
        const pl = candleSeries.createPriceLine({
          price: Number(lv),
          color: '#10b981',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `Hỗ trợ ${idx + 1}`
        });
        priceLineRefs.current.push(pl);
      });
      (chartData.overlays?.resistanceLevels || []).forEach((lv, idx) => {
        const pl = candleSeries.createPriceLine({
          price: Number(lv),
          color: '#ef4444',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `Kháng cự ${idx + 1}`
        });
        priceLineRefs.current.push(pl);
      });
    }

    // Draw open position Entry / SL / TP lines (or selected marker preview lines)
    const activePos = chartData.openPosition;
    if (activePos) {
      priceLineRefs.current.push(
        candleSeries.createPriceLine({
          price: parseFloat(activePos.entry_price),
          color: '#3b82f6',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `ENTRY ${activePos.side} (${activePos.lot_size}L)`
        }),
        candleSeries.createPriceLine({
          price: parseFloat(activePos.stop_loss),
          color: '#ef4444',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: activePos.is_breakeven_triggered ? 'SL (BE)' : 'STOP LOSS'
        }),
        candleSeries.createPriceLine({
          price: parseFloat(activePos.take_profit),
          color: '#22c55e',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'TAKE PROFIT'
        })
      );
    } else if (selectedMarker && selectedMarker.stopLoss && selectedMarker.takeProfit) {
      priceLineRefs.current.push(
        candleSeries.createPriceLine({
          price: Number(selectedMarker.price),
          color: '#3b82f6',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `Điểm ${selectedMarker.side}`
        }),
        candleSeries.createPriceLine({
          price: Number(selectedMarker.stopLoss),
          color: '#ef4444',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'SL gợi ý'
        }),
        candleSeries.createPriceLine({
          price: Number(selectedMarker.takeProfit),
          color: '#22c55e',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'TP gợi ý'
        })
      );
    }

    // Plot BUY / SELL markers on candlesticks
    if (markersPluginRef.current) {
      if (!showMarkers) {
        markersPluginRef.current.setMarkers([]);
      } else {
        const rawMarkers = [];
        (chartData.historicalMarkers || []).forEach((m) => {
          rawMarkers.push({
            time: m.time,
            position: m.side === 'BUY' ? 'belowBar' : 'aboveBar',
            color: m.side === 'BUY' ? '#10b981' : '#ef4444',
            shape: m.side === 'BUY' ? 'arrowUp' : 'arrowDown',
            text: `${m.side} (${m.shortName})`
          });
        });
        (chartData.tradeMarkers || []).forEach((t) => {
          rawMarkers.push({
            time: t.time,
            position: t.side === 'BUY' ? 'belowBar' : 'aboveBar',
            color: '#f59e0b',
            shape: 'circle',
            text: `BOT ${t.side} (${t.realizedPnl >= 0 ? '+' : ''}$${t.realizedPnl.toFixed(1)})`
          });
        });
        rawMarkers.sort((a, b) => a.time - b.time);
        markersPluginRef.current.setMarkers(rawMarkers);
      }
    }

    chart.timeScale().fitContent();
  }, [chartData, isDark, showEma, showBB, showSR, showMarkers, selectedMarker]);

  // Cleanup chart on unmount
  useEffect(() => {
    return () => {
      if (chartRef.current) {
        chartRef.current._ro?.disconnect();
        chartRef.current.remove();
        chartRef.current = null;
      }
    };
  }, []);

  // Handlers
  const handleToggleBot = async () => {
    if (!dashboard?.account) return;
    try {
      setToggling(true);
      const next = !dashboard.account.is_bot_active;
      await toggleCfdBot(next);
      setSnackbar({
        open: true,
        message: next ? 'Đã BẬT Exness CFD Auto Bot (0.01 Lot)!' : 'Đã TẮT Exness CFD Auto Bot.',
        severity: next ? 'success' : 'info'
      });
      await fetchDashboard(false);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    } finally {
      setToggling(false);
    }
  };

  const handleToggleStrategy = async (strategyKey) => {
    if (!dashboard?.account) return;
    const current = dashboard.account.enabled_strategies || [];
    const next = current.includes(strategyKey)
      ? current.filter((k) => k !== strategyKey)
      : [...current, strategyKey];
    try {
      await updateCfdSettings({ enabledStrategies: next });
      setSnackbar({ open: true, message: 'Đã cập nhật danh sách chiến lược tự động.', severity: 'success' });
      await fetchDashboard(false);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    }
  };

  const handleChangeAutoTf = async (tf) => {
    try {
      await updateCfdSettings({ activeTimeframe: tf });
      setChartTimeframe(tf);
      setSnackbar({ open: true, message: `Bot đã chuyển sang quét nến khung ${tf.toUpperCase()}.`, severity: 'success' });
      await fetchDashboard(false);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    }
  };

  const handleManualOrder = async (side) => {
    try {
      setOrdering(true);
      const matchedEval = (chartData?.evaluations || []).find((e) => e.action === side);
      const reason = matchedEval
        ? `[Thủ công theo ${matchedEval.shortName}] ${matchedEval.summary}`
        : `Vào lệnh luyện tập thủ công ${side} 0.01 Lot trên khung ${chartTimeframe.toUpperCase()} (SL/TP theo ATR 1:2).`;
      await openCfdManualOrder({
        symbol: selectedSymbol,
        side,
        timeframe: chartTimeframe,
        strategyKey: matchedEval ? matchedEval.strategyKey : 'MANUAL_DEMO',
        entryReason: reason
      });
      setSnackbar({ open: true, message: `Đã mở lệnh ${side} 0.01 Lot ${selectedSymbol}!`, severity: 'success' });
      await Promise.all([
        fetchDashboard(false),
        fetchChartData(selectedSymbol, chartTimeframe, strategyFilter, true)
      ]);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    } finally {
      setOrdering(false);
    }
  };

  const handleClosePosition = (pos) => {
    setConfirmDialog({
      open: true,
      title: `Đóng lệnh ${pos.side} ${pos.symbol} (${pos.lot_size} Lot)?`,
      content: `Tất toán vị thế tại giá thị trường hiện tại (${fmtPrice(pos.current_price, 5)}) với PnL ước tính ${fmtUsd(pos.unrealized_pnl)}.`,
      onConfirm: async () => {
        try {
          setClosingId(pos.id);
          await closeCfdPosition(pos.id);
          setSnackbar({ open: true, message: `Đã đóng vị thế ${pos.symbol}.`, severity: 'success' });
          await Promise.all([
            fetchDashboard(false),
            fetchChartData(selectedSymbol, chartTimeframe, strategyFilter, true)
          ]);
        } catch (err) {
          setSnackbar({ open: true, message: err.message, severity: 'error' });
        } finally {
          setClosingId(null);
        }
      }
    });
  };

  const handleReset = () => {
    setConfirmDialog({
      open: true,
      title: 'Reset tài khoản Exness CFD Demo về $200.00?',
      content: 'Toàn bộ lệnh đang mở, lịch sử giao dịch và log trên tab Exness CFD sẽ được xóa sạch về mốc $200.00 USD (0.01 Lot, 1:200). Không ảnh hưởng đến các bot Crypto.',
      onConfirm: async () => {
        try {
          await resetCfdAccount(200.0, 0.01, 200);
          setSnackbar({ open: true, message: 'Đã reset tài khoản Exness CFD về $200.00 USD!', severity: 'success' });
          await Promise.all([
            fetchDashboard(false),
            fetchChartData(selectedSymbol, chartTimeframe, strategyFilter, true)
          ]);
        } catch (err) {
          setSnackbar({ open: true, message: err.message, severity: 'error' });
        }
      }
    });
  };

  if (loading && !dashboard) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 360 }}>
        <CircularProgress />
      </Box>
    );
  }

  const acc = dashboard?.account || {};
  const markets = dashboard?.markets || [];
  const positions = dashboard?.positions || [];
  const orders = dashboard?.orders || [];
  const logs = dashboard?.logs || [];
  const equityHistory = (dashboard?.equityHistory || []).map((pt) => ({
    time: fmtTimeVN(pt.timestamp),
    equity: Number(pt.equity),
    balance: Number(pt.balance)
  }));

  const winrate = acc.total_trades > 0 ? ((acc.winning_trades / acc.total_trades) * 100).toFixed(1) : '0.0';
  const netReturnUsd = Number(acc.equity || 200) - Number(acc.initial_balance || 200);
  const netReturnPct = Number(acc.initial_balance || 200) > 0 ? ((netReturnUsd / Number(acc.initial_balance || 200)) * 100).toFixed(2) : '0.00';
  const enabledStrategies = acc.enabled_strategies || [];
  const latestInd = chartData?.latestIndicators || {};
  const decimals = chartData?.spec?.decimals ?? 2;

  return (
    <Box sx={{ pb: 4 }}>
      {/* HEADER BAR */}
      <MainCard sx={{ mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2}>
          <Box>
            <Stack direction="row" spacing={1.2} alignItems="center" flexWrap="wrap">
              <Typography variant="h4" fontWeight={700}>
                Exness CFD / MT5 Auto Trade
              </Typography>
              <Chip label="Demo $200" color="warning" size="small" />
              <Chip label={`${acc.lot_size || '0.01'} Lot cố định`} color="primary" variant="outlined" size="small" />
              <Chip label={`Đòn bẩy 1:${acc.leverage || 200}`} variant="outlined" size="small" />
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Mô phỏng giao dịch XAUUSD, Forex & Chỉ số chuẩn Exness MT5 — có biểu đồ nến + giải thích chi tiết từng điều kiện BUY/SELL
            </Typography>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            <FormControlLabel
              control={<Switch checked={Boolean(acc.is_bot_active)} onChange={handleToggleBot} disabled={toggling} color="success" />}
              label={
                <Typography variant="subtitle2" color={acc.is_bot_active ? 'success.main' : 'text.secondary'}>
                  {acc.is_bot_active ? 'Auto Bot: ĐANG CHẠY' : 'Auto Bot: TẠM DỪNG'}
                </Typography>
              }
            />
            <ButtonGroup size="small" variant="outlined">
              {['15m', '1h'].map((tf) => (
                <Button
                  key={tf}
                  variant={acc.active_timeframe === tf ? 'contained' : 'outlined'}
                  onClick={() => handleChangeAutoTf(tf)}
                >
                  Bot {tf.toUpperCase()}
                </Button>
              ))}
            </ButtonGroup>
            <Tooltip title="Làm mới dữ liệu">
              <IconButton onClick={() => { fetchDashboard(false); fetchChartData(selectedSymbol, chartTimeframe, strategyFilter, false); }}>
                <ReloadOutlined />
              </IconButton>
            </Tooltip>
            <Button size="small" variant="outlined" color="error" startIcon={<DeleteOutlined />} onClick={handleReset}>
              Reset $200
            </Button>
          </Stack>
        </Stack>
      </MainCard>

      {/* 4 KPI STAT CARDS */}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card variant="outlined" sx={{ p: 2, height: '100%' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="caption" color="text.secondary">VỐN THỰC TẾ (EQUITY)</Typography>
              <DollarCircleOutlined style={{ fontSize: 18, color: theme.palette.primary.main }} />
            </Stack>
            <Typography variant="h4" fontWeight={700} sx={{ mt: 0.5 }}>
              ${Number(acc.equity || 200).toFixed(2)}
            </Typography>
            <Typography variant="caption" color={netReturnUsd >= 0 ? 'success.main' : 'error.main'}>
              {fmtUsd(netReturnUsd)} ({netReturnUsd >= 0 ? '+' : ''}{netReturnPct}%) so với vốn gốc ${Number(acc.initial_balance || 200).toFixed(0)}
            </Typography>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card variant="outlined" sx={{ p: 2, height: '100%' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="caption" color="text.secondary">SỐ DƯ VÍ & LÃI THẢ NỔI</Typography>
              <ThunderboltOutlined style={{ fontSize: 18, color: '#f59e0b' }} />
            </Stack>
            <Typography variant="h4" fontWeight={700} sx={{ mt: 0.5 }}>
              ${Number(acc.balance || 200).toFixed(2)}
            </Typography>
            <Typography variant="caption" color={Number(acc.unrealized_pnl || 0) >= 0 ? 'success.main' : 'error.main'}>
              Thả nổi: {fmtUsd(acc.unrealized_pnl || 0)} • Đã chốt: {fmtUsd(acc.realized_pnl || 0)}
            </Typography>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card variant="outlined" sx={{ p: 2, height: '100%' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="caption" color="text.secondary">KÝ QUỸ (MARGIN 1:{acc.leverage || 200})</Typography>
              <SafetyCertificateOutlined style={{ fontSize: 18, color: '#10b981' }} />
            </Stack>
            <Typography variant="h4" fontWeight={700} sx={{ mt: 0.5 }}>
              ${Number(acc.free_margin ?? acc.equity ?? 200).toFixed(2)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Free Margin • Đang dùng: ${Number(acc.used_margin || 0).toFixed(2)} ({positions.length}/4 lệnh)
            </Typography>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card variant="outlined" sx={{ p: 2, height: '100%' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="caption" color="text.secondary">HIỆU SUẤT & DRAWDOWN</Typography>
              <TrophyOutlined style={{ fontSize: 18, color: '#a855f7' }} />
            </Stack>
            <Typography variant="h4" fontWeight={700} sx={{ mt: 0.5 }}>
              {winrate}%
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {acc.winning_trades || 0}W / {acc.losing_trades || 0}L ({acc.total_trades || 0} lệnh) • Max DD: {Number(acc.max_drawdown_pct || 0).toFixed(2)}%
            </Typography>
          </Card>
        </Grid>
      </Grid>

      {/* 6-ASSET MARKET WATCHLIST */}
      <Grid container spacing={1.5} sx={{ mb: 2 }}>
        {markets.map((m) => {
          const isSelected = m.symbol === selectedSymbol;
          const up = Number(m.changePct || 0) >= 0;
          return (
            <Grid key={m.symbol} size={{ xs: 6, sm: 4, md: 2 }}>
              <Card
                variant="outlined"
                onClick={() => setSelectedSymbol(m.symbol)}
                sx={{
                  p: 1.5,
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                  borderColor: isSelected ? theme.palette.primary.main : 'divider',
                  borderWidth: isSelected ? 2 : 1,
                  bgcolor: isSelected ? alpha(theme.palette.primary.main, isDark ? 0.12 : 0.05) : 'background.paper',
                  '&:hover': { borderColor: theme.palette.primary.main }
                }}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="subtitle2" fontWeight={700}>{m.symbol}</Typography>
                  {m.hasOpenPosition ? (
                    <Chip
                      label={m.openSide}
                      size="small"
                      color={m.openSide === 'BUY' ? 'success' : 'error'}
                      sx={{ height: 18, fontSize: 10 }}
                    />
                  ) : m.topSignal !== 'HOLD' ? (
                    <Chip
                      label={`Gợi ý ${m.topSignal}`}
                      size="small"
                      color={m.topSignal === 'BUY' ? 'success' : 'error'}
                      variant="outlined"
                      sx={{ height: 18, fontSize: 10 }}
                    />
                  ) : null}
                </Stack>
                <Typography variant="caption" color="text.secondary" noWrap display="block">
                  {m.name}
                </Typography>
                <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mt: 0.6 }}>
                  <Typography variant="subtitle1" fontWeight={700}>
                    {fmtPrice(m.price, m.decimals)}
                  </Typography>
                  <Typography variant="caption" color={up ? 'success.main' : 'error.main'} fontWeight={600}>
                    {up ? '+' : ''}{Number(m.changePct || 0).toFixed(2)}%
                  </Typography>
                </Stack>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      {/* MAIN SPLIT: INTERACTIVE CHART (LEFT) + LIVE SIGNAL REASONING (RIGHT) */}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {/* CHART COLUMN */}
        <Grid size={{ xs: 12, lg: 8 }}>
          <MainCard content={false} sx={{ p: 2 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1} sx={{ mb: 1.5 }}>
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <LineChartOutlined style={{ fontSize: 18, color: theme.palette.primary.main }} />
                  <Typography variant="h5" fontWeight={700}>
                    {selectedSymbol} — {chartData?.spec?.name || ''}
                  </Typography>
                  <Chip label={chartData?.spec?.category || 'CFD'} size="small" variant="outlined" />
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {chartData?.spec?.note} • Spread mô phỏng: {chartData?.spec?.spread}
                </Typography>
              </Box>

              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                <ButtonGroup size="small">
                  {['15m', '1h', '4h'].map((tf) => (
                    <Button
                      key={tf}
                      variant={chartTimeframe === tf ? 'contained' : 'outlined'}
                      onClick={() => setChartTimeframe(tf)}
                    >
                      {tf.toUpperCase()}
                    </Button>
                  ))}
                </ButtonGroup>
              </Stack>
            </Stack>

            {/* INDICATOR TOGGLE & LIVE READOUT STRIP */}
            <Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center" sx={{ mb: 1.2, gap: 0.8 }}>
              <Chip
                size="small"
                label="EMA 21/50/200"
                color={showEma ? 'warning' : 'default'}
                variant={showEma ? 'filled' : 'outlined'}
                onClick={() => setShowEma(!showEma)}
              />
              <Chip
                size="small"
                label="Bollinger Bands"
                color={showBB ? 'info' : 'default'}
                variant={showBB ? 'filled' : 'outlined'}
                onClick={() => setShowBB(!showBB)}
              />
              <Chip
                size="small"
                label="Hỗ trợ / Kháng cự"
                color={showSR ? 'success' : 'default'}
                variant={showSR ? 'filled' : 'outlined'}
                onClick={() => setShowSR(!showSR)}
              />
              <Chip
                size="small"
                label="Mũi tên BUY/SELL"
                color={showMarkers ? 'primary' : 'default'}
                variant={showMarkers ? 'filled' : 'outlined'}
                onClick={() => setShowMarkers(!showMarkers)}
              />
              <Divider orientation="vertical" flexItem />
              <Typography variant="caption" color="text.secondary">
                RSI(14): <b>{latestInd.rsi ?? '—'}</b> • ADX(14): <b>{latestInd.adx ?? '—'}</b> • ATR: <b>{latestInd.atr ?? '—'}</b> • Nến: <b>{latestInd.priceAction?.label || '—'}</b>
              </Typography>
            </Stack>

            {/* CROSSHAIR BAR */}
            <Box sx={{ minHeight: 22, mb: 0.5 }}>
              {crosshair ? (
                <Typography variant="caption" color="text.secondary">
                  {crosshair.time} | O: {fmtPrice(crosshair.open, decimals)} | H: {fmtPrice(crosshair.high, decimals)} | L: {fmtPrice(crosshair.low, decimals)} | C: {fmtPrice(crosshair.close, decimals)}
                </Typography>
              ) : (
                <Typography variant="caption" color="text.secondary">
                  Di chuột lên biểu đồ để xem chi tiết từng nến • Hỗ trợ gần nhất: {fmtPrice(latestInd.nearestSupport, decimals)} | Kháng cự gần nhất: {fmtPrice(latestInd.nearestResistance, decimals)}
                </Typography>
              )}
            </Box>

            {/* LIGHTWEIGHT CHARTS CONTAINER */}
            <Box sx={{ position: 'relative', width: '100%', height: 430, borderRadius: 1, overflow: 'hidden', border: `1px solid ${theme.palette.divider}` }}>
              {chartLoading && (
                <Box sx={{ position: 'absolute', inset: 0, zIndex: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: alpha(theme.palette.background.paper, 0.6) }}>
                  <CircularProgress size={32} />
                </Box>
              )}
              <Box ref={chartContainerRef} sx={{ width: '100%', height: '100%' }} />
            </Box>

            {/* RECENT SIGNAL MARKERS ON CHART — CLICK TO READ WHY */}
            <Box sx={{ mt: 1.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.8 }}>
                <Typography variant="subtitle2" fontWeight={700}>
                  Các điểm mũi tên BUY/SELL xuất hiện gần đây trên biểu đồ (bấm để xem lý do + vẽ SL/TP gợi ý):
                </Typography>
                {selectedMarker && (
                  <Button size="small" onClick={() => setSelectedMarker(null)}>Bỏ chọn</Button>
                )}
              </Stack>

              {(chartData?.historicalMarkers || []).length === 0 ? (
                <Typography variant="caption" color="text.secondary">
                  Chưa có điểm kích hoạt chiến lược nào trong 100 nến gần nhất của khung {chartTimeframe.toUpperCase()}.
                </Typography>
              ) : (
                <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ gap: 0.8 }}>
                  {(chartData.historicalMarkers || []).slice(-8).reverse().map((m, i) => {
                    const active = selectedMarker && selectedMarker.time === m.time && selectedMarker.strategyKey === m.strategyKey;
                    return (
                      <Chip
                        key={`${m.time}_${m.strategyKey}_${i}`}
                        size="small"
                        icon={m.side === 'BUY' ? <RiseOutlined /> : <FallOutlined />}
                        label={`${m.side} ${m.shortName} @ ${fmtPrice(m.price, decimals)} (${fmtTimeVN(m.time)})`}
                        color={m.side === 'BUY' ? 'success' : 'error'}
                        variant={active ? 'filled' : 'outlined'}
                        onClick={() => setSelectedMarker(active ? null : m)}
                      />
                    );
                  })}
                </Stack>
              )}

              {selectedMarker && (
                <Alert severity={selectedMarker.side === 'BUY' ? 'success' : 'error'} sx={{ mt: 1.2 }}>
                  <Typography variant="subtitle2" fontWeight={700}>
                    Điểm {selectedMarker.side} ({selectedMarker.shortName}) lúc {fmtTimeVN(selectedMarker.time)} tại {fmtPrice(selectedMarker.price, decimals)}
                  </Typography>
                  <Typography variant="body2" sx={{ mt: 0.3 }}>
                    Lý do: {selectedMarker.reason}
                  </Typography>
                  <Typography variant="caption" display="block" sx={{ mt: 0.4 }}>
                    SL gợi ý: {fmtPrice(selectedMarker.stopLoss, decimals)} • TP gợi ý: {fmtPrice(selectedMarker.takeProfit, decimals)} (đã vẽ đường đứt nét trên biểu đồ)
                  </Typography>
                </Alert>
              )}
            </Box>
          </MainCard>
        </Grid>

        {/* RIGHT COLUMN: KEY TECHNICAL LEVELS, QUICK STATUS & MANUAL 0.01 LOT */}
        <Grid size={{ xs: 12, lg: 4 }}>
          <MainCard content={false} sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box>
              <Typography variant="h5" fontWeight={700}>
                Bảng điều khiển {selectedSymbol} ({chartTimeframe.toUpperCase()})
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Thông số kỹ thuật trực tiếp & luyện tập vào lệnh 0.01 Lot
              </Typography>
            </Box>

            {/* KEY TECHNICAL SNAPSHOT */}
            <Box sx={{ p: 1.5, borderRadius: 1.5, border: `1px solid ${theme.palette.divider}`, bgcolor: alpha(theme.palette.background.default, isDark ? 0.45 : 0.6) }}>
              <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 1 }}>
                CẤU TRÚC GIÁ & CHỈ BÁO HIỆN TẠI
              </Typography>
              <Grid container spacing={1}>
                <Grid size={{ xs: 6 }}>
                  <Typography variant="caption" color="text.secondary" display="block">Kháng cự gần nhất</Typography>
                  <Typography variant="subtitle2" fontWeight={700} color="error.main">
                    {fmtPrice(latestInd.nearestResistance, decimals)}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 6 }}>
                  <Typography variant="caption" color="text.secondary" display="block">Hỗ trợ gần nhất</Typography>
                  <Typography variant="subtitle2" fontWeight={700} color="success.main">
                    {fmtPrice(latestInd.nearestSupport, decimals)}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 4 }}>
                  <Typography variant="caption" color="text.secondary" display="block">EMA 21</Typography>
                  <Typography variant="body2" fontWeight={600} sx={{ color: '#f59e0b' }}>
                    {fmtPrice(latestInd.ema21, decimals)}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 4 }}>
                  <Typography variant="caption" color="text.secondary" display="block">EMA 50</Typography>
                  <Typography variant="body2" fontWeight={600} sx={{ color: '#a855f7' }}>
                    {fmtPrice(latestInd.ema50, decimals)}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 4 }}>
                  <Typography variant="caption" color="text.secondary" display="block">EMA 200</Typography>
                  <Typography variant="body2" fontWeight={600} sx={{ color: '#06b6d4' }}>
                    {fmtPrice(latestInd.ema200, decimals)}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 4 }}>
                  <Typography variant="caption" color="text.secondary" display="block">RSI (14)</Typography>
                  <Typography variant="body2" fontWeight={700}>
                    {latestInd.rsi ?? '—'}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 4 }}>
                  <Typography variant="caption" color="text.secondary" display="block">ADX (14)</Typography>
                  <Typography variant="body2" fontWeight={700}>
                    {latestInd.adx ?? '—'}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 4 }}>
                  <Typography variant="caption" color="text.secondary" display="block">ATR (14)</Typography>
                  <Typography variant="body2" fontWeight={700}>
                    {fmtPrice(latestInd.atr, decimals)}
                  </Typography>
                </Grid>
              </Grid>
              <Divider sx={{ my: 1 }} />
              <Typography variant="caption" color="text.secondary">
                Hành động giá (Price Action): <b>{latestInd.priceAction?.label || '—'}</b>
              </Typography>
            </Box>

            {/* COMPACT 4-STRATEGY QUICK STATUS & FILTER */}
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="caption" fontWeight={700} color="text.secondary">
                  TRẠNG THÁI 4 CHIẾN LƯỢC (BẤM ĐỂ LỌC MŨI TÊN)
                </Typography>
                {strategyFilter !== 'ALL' && (
                  <Button size="small" sx={{ py: 0, minHeight: 20, fontSize: 11 }} onClick={() => setStrategyFilter('ALL')}>
                    Hiện tất cả
                  </Button>
                )}
              </Stack>
              <Stack spacing={0.8}>
                {(chartData?.evaluations || []).map((ev) => {
                  const isEnabled = enabledStrategies.includes(ev.strategyKey);
                  const isFiltered = strategyFilter === ev.strategyKey;
                  const passedCnt = (ev.checklist || []).filter((c) => c.passed).length;
                  const totalCnt = (ev.checklist || []).length;
                  const actionColor = ev.action === 'BUY' ? 'success' : ev.action === 'SELL' ? 'error' : 'default';
                  return (
                    <Box
                      key={ev.strategyKey}
                      onClick={() => setStrategyFilter(isFiltered ? 'ALL' : ev.strategyKey)}
                      sx={{
                        p: 1,
                        px: 1.2,
                        borderRadius: 1.2,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        border: `1px solid ${isFiltered ? theme.palette.primary.main : theme.palette.divider}`,
                        bgcolor: isFiltered ? alpha(theme.palette.primary.main, isDark ? 0.14 : 0.06) : 'transparent',
                        '&:hover': { borderColor: theme.palette.primary.main }
                      }}
                    >
                      <Box sx={{ minWidth: 0, pr: 1 }}>
                        <Typography variant="subtitle2" fontWeight={700} noWrap>
                          {ev.shortName}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Đạt {passedCnt}/{totalCnt} tiêu chí
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={0.8} alignItems="center" onClick={(e) => e.stopPropagation()}>
                        <Chip
                          size="small"
                          label={ev.action === 'HOLD' ? 'CHỜ' : ev.action}
                          color={actionColor}
                          sx={{ fontWeight: 700, height: 22, minWidth: 50 }}
                        />
                        <Tooltip title={isEnabled ? 'Auto Bot đang bật chiến lược này' : 'Đã tắt khỏi Auto Bot'}>
                          <Switch
                            size="small"
                            checked={isEnabled}
                            onChange={() => handleToggleStrategy(ev.strategyKey)}
                          />
                        </Tooltip>
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            </Box>

            {/* QUICK MANUAL PRACTICE BUTTONS (0.01 LOT) */}
            <Box sx={{ mt: 'auto', p: 1.5, borderRadius: 1.5, bgcolor: alpha(theme.palette.primary.main, isDark ? 0.1 : 0.05), border: `1px solid ${theme.palette.divider}` }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="caption" fontWeight={700}>
                  LUYỆN VÀO LỆNH THỦ CÔNG ({acc.lot_size || '0.01'} LOT)
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  SL/TP tự động 1:2
                </Typography>
              </Stack>
              <Stack direction="row" spacing={1}>
                <Button
                  fullWidth
                  variant="contained"
                  color="success"
                  startIcon={<RiseOutlined />}
                  disabled={ordering}
                  onClick={() => handleManualOrder('BUY')}
                >
                  BUY 0.01 Lot
                </Button>
                <Button
                  fullWidth
                  variant="contained"
                  color="error"
                  startIcon={<FallOutlined />}
                  disabled={ordering}
                  onClick={() => handleManualOrder('SELL')}
                >
                  SELL 0.01 Lot
                </Button>
              </Stack>
            </Box>
          </MainCard>
        </Grid>
      </Grid>

      {/* FULL-WIDTH 2x2 GRID: DETAILED BUY/SELL REASONING CARDS (ZERO CLIPPING) */}
      <MainCard
        title={`Phân tích chi tiết lý do BUY / SELL / CHỜ — ${selectedSymbol} (${chartTimeframe.toUpperCase()})`}
        secondary={
          <Typography variant="caption" color="text.secondary">
            Hiển thị đầy đủ điều kiện của từng trường phái để dễ so sánh
          </Typography>
        }
        sx={{ mb: 2 }}
      >
        <Grid container spacing={2}>
          {(chartData?.evaluations || []).map((ev) => {
            const isEnabled = enabledStrategies.includes(ev.strategyKey);
            const passedCnt = (ev.checklist || []).filter((c) => c.passed).length;
            const totalCnt = (ev.checklist || []).length;
            const actionColor = ev.action === 'BUY' ? 'success' : ev.action === 'SELL' ? 'error' : 'default';
            const borderAccent = ev.action === 'BUY' ? '#10b981' : ev.action === 'SELL' ? '#ef4444' : theme.palette.divider;

            return (
              <Grid key={ev.strategyKey} size={{ xs: 12, md: 6 }}>
                <Card
                  variant="outlined"
                  sx={{
                    p: 2,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    borderColor: borderAccent,
                    borderLeftWidth: ev.action !== 'HOLD' ? 4 : 1,
                    bgcolor: ev.action !== 'HOLD' ? alpha(borderAccent, isDark ? 0.08 : 0.04) : 'background.paper'
                  }}
                >
                  <Box>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                      <Box>
                        <Typography variant="h6" fontWeight={700}>
                          {ev.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {ev.tools} • Phong cách: {ev.style}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={0.8} alignItems="center">
                        <Chip
                          size="small"
                          label={`${passedCnt}/${totalCnt} đạt`}
                          variant="outlined"
                          color={passedCnt === totalCnt && totalCnt > 0 ? 'success' : 'default'}
                        />
                        <Chip
                          size="small"
                          label={ev.action === 'HOLD' ? 'ĐANG CHỜ' : ev.action}
                          color={actionColor}
                          sx={{ fontWeight: 700 }}
                        />
                        <Tooltip title={isEnabled ? 'Đang bật cho Auto Bot' : 'Đang tắt khỏi Auto Bot'}>
                          <Switch
                            size="small"
                            checked={isEnabled}
                            onChange={() => handleToggleStrategy(ev.strategyKey)}
                          />
                        </Tooltip>
                      </Stack>
                    </Stack>

                    <Box
                      sx={{
                        mt: 1.2,
                        p: 1.2,
                        borderRadius: 1,
                        bgcolor: alpha(theme.palette.text.primary, isDark ? 0.05 : 0.03)
                      }}
                    >
                      <Typography variant="body2" sx={{ lineHeight: 1.55 }}>
                        {ev.summary}
                      </Typography>
                    </Box>

                    {/* CONDITION CHECKLIST — SPACIOUS & UNCLIPPED */}
                    <Stack spacing={0.8} sx={{ mt: 1.4 }}>
                      {(ev.checklist || []).map((item, idx) => (
                        <Stack
                          key={idx}
                          direction="row"
                          spacing={1}
                          alignItems="flex-start"
                          sx={{
                            p: 0.75,
                            px: 1,
                            borderRadius: 1,
                            bgcolor: item.passed ? alpha('#10b981', isDark ? 0.09 : 0.06) : 'transparent',
                            border: `1px solid ${item.passed ? alpha('#10b981', 0.3) : theme.palette.divider}`
                          }}
                        >
                          {item.passed ? (
                            <CheckCircleOutlined style={{ color: '#10b981', marginTop: 3, fontSize: 15, flexShrink: 0 }} />
                          ) : (
                            <CloseCircleOutlined style={{ color: '#94a3b8', marginTop: 3, fontSize: 15, flexShrink: 0 }} />
                          )}
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="body2" fontWeight={item.passed ? 600 : 400} color={item.passed ? 'text.primary' : 'text.secondary'}>
                              {item.label}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" display="block">
                              {item.detail}
                            </Typography>
                          </Box>
                        </Stack>
                      ))}
                    </Stack>
                  </Box>

                  {/* RISK / REWARD FOOTER */}
                  {ev.riskUsd > 0 && (
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      flexWrap="wrap"
                      sx={{ mt: 1.5, pt: 1.2, borderTop: `1px dashed ${theme.palette.divider}`, gap: 1 }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        Tại {acc.lot_size || '0.01'} Lot: SL ≈ <b style={{ color: '#ef4444' }}>-${ev.riskUsd.toFixed(2)}</b> • TP ≈ <b style={{ color: '#10b981' }}>+${ev.rewardUsd.toFixed(2)}</b>
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        R:R 1:{ev.rrRatio} • Spread ≈ ${ev.spreadUsd.toFixed(2)}
                      </Typography>
                    </Stack>
                  )}
                </Card>
              </Grid>
            );
          })}
        </Grid>
      </MainCard>

      {/* OPEN POSITIONS TABLE */}
      <MainCard title={`Vị thế CFD đang mở (${positions.length}/4)`} sx={{ mb: 2 }}>
        {positions.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
            Chưa có vị thế CFD nào đang mở. Auto Bot đang theo dõi 6 tài sản và sẽ tự động vào 0.01 Lot khi nến đóng thỏa đủ điều kiện chiến lược.
          </Typography>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Tài sản</TableCell>
                  <TableCell>Chiều / Lot</TableCell>
                  <TableCell>Chiến lược</TableCell>
                  <TableCell align="right">Entry → Hiện tại</TableCell>
                  <TableCell align="right">SL / TP</TableCell>
                  <TableCell align="right">Margin</TableCell>
                  <TableCell align="right">Lãi/Lỗ ($)</TableCell>
                  <TableCell>Lý do vào lệnh</TableCell>
                  <TableCell align="center">Thao tác</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {positions.map((p) => {
                  const dec = markets.find((m) => m.symbol === p.symbol)?.decimals ?? 2;
                  const pnl = parseFloat(p.unrealized_pnl || 0);
                  return (
                    <TableRow
                      key={p.id}
                      hover
                      onClick={() => setSelectedSymbol(p.symbol)}
                      sx={{ cursor: 'pointer' }}
                    >
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={700}>{p.symbol}</Typography>
                        <Typography variant="caption" color="text.secondary">{fmtTimeVN(p.opened_at)}</Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={`${p.side} ${p.lot_size}L`}
                          color={p.side === 'BUY' ? 'success' : 'error'}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption">{p.strategy_key} ({p.timeframe})</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="caption" display="block">
                          {fmtPrice(p.entry_price, dec)} → <b>{fmtPrice(p.current_price, dec)}</b>
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="caption" color="error.main" display="block">
                          SL: {fmtPrice(p.stop_loss, dec)} {p.is_breakeven_triggered ? '(BE)' : ''}
                        </Typography>
                        <Typography variant="caption" color="success.main" display="block">
                          TP: {fmtPrice(p.take_profit, dec)}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">${Number(p.margin || 0).toFixed(2)}</TableCell>
                      <TableCell align="right">
                        <Typography variant="subtitle2" fontWeight={700} color={pnl >= 0 ? 'success.main' : 'error.main'}>
                          {fmtUsd(pnl)}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ maxWidth: 260 }}>
                        <Typography variant="caption" color="text.secondary">{p.entry_reason}</Typography>
                      </TableCell>
                      <TableCell align="center" onClick={(e) => e.stopPropagation()}>
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          disabled={closingId === p.id}
                          onClick={() => handleClosePosition(p)}
                        >
                          Đóng
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </MainCard>

      {/* BOTTOM TABS: ORDER HISTORY / EQUITY CURVE / BOT LOGS */}
      <MainCard content={false} sx={{ p: 2, mb: 2 }}>
        <Tabs value={bottomTab} onChange={(_, v) => setBottomTab(v)} sx={{ mb: 2, borderBottom: `1px solid ${theme.palette.divider}` }}>
          <Tab label={`Lịch sử lệnh đã đóng (${orders.length})`} />
          <Tab label="Biểu đồ đường vốn (Equity Curve)" />
          <Tab label={`Nhật ký hoạt động Bot (${logs.length})`} />
        </Tabs>

        {bottomTab === 0 && (
          orders.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
              Chưa có lệnh CFD nào đã đóng.
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Thời gian đóng</TableCell>
                    <TableCell>Tài sản</TableCell>
                    <TableCell>Chiều / Lot</TableCell>
                    <TableCell align="right">Entry → Exit</TableCell>
                    <TableCell align="right">Lãi/Lỗ ($)</TableCell>
                    <TableCell>Lý do đóng</TableCell>
                    <TableCell>Lý do vào lệnh</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {orders.map((o) => {
                    const dec = markets.find((m) => m.symbol === o.symbol)?.decimals ?? 2;
                    const pnl = parseFloat(o.realized_pnl || 0);
                    return (
                      <TableRow key={o.id} hover onClick={() => setSelectedSymbol(o.symbol)} sx={{ cursor: 'pointer' }}>
                        <TableCell><Typography variant="caption">{fmtTimeVN(o.closed_at)}</Typography></TableCell>
                        <TableCell><Typography variant="subtitle2" fontWeight={700}>{o.symbol}</Typography></TableCell>
                        <TableCell>
                          <Chip size="small" label={`${o.side} ${o.lot_size}L`} color={o.side === 'BUY' ? 'success' : 'error'} variant="outlined" />
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="caption">{fmtPrice(o.entry_price, dec)} → {fmtPrice(o.exit_price, dec)}</Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="subtitle2" fontWeight={700} color={pnl >= 0 ? 'success.main' : 'error.main'}>
                            {fmtUsd(pnl)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={o.exit_reason}
                            color={o.exit_reason === 'TAKE_PROFIT' ? 'success' : o.exit_reason === 'STOP_LOSS' ? 'error' : 'default'}
                          />
                        </TableCell>
                        <TableCell sx={{ maxWidth: 280 }}>
                          <Typography variant="caption" color="text.secondary">{o.entry_reason}</Typography>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )
        )}

        {bottomTab === 1 && (
          <Box sx={{ width: '100%', height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={equityHistory}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="time" tick={{ fontSize: 11 }} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
                <ReTooltip />
                <Area type="monotone" dataKey="equity" name="Equity ($)" stroke="#10b981" fill="#10b98133" strokeWidth={2} />
                <Area type="monotone" dataKey="balance" name="Balance ($)" stroke="#3b82f6" fill="transparent" strokeDasharray="4 4" />
              </AreaChart>
            </ResponsiveContainer>
          </Box>
        )}

        {bottomTab === 2 && (
          <Stack spacing={0.8} sx={{ maxHeight: 300, overflowY: 'auto' }}>
            {logs.map((lg) => (
              <Box key={lg.id} sx={{ p: 1, borderRadius: 1, bgcolor: alpha(theme.palette.text.primary, 0.03) }}>
                <Typography variant="caption" color="text.secondary">
                  [{fmtTimeVN(lg.created_at)}] [{lg.symbol || 'SYSTEM'}] {lg.message}
                </Typography>
              </Box>
            ))}
          </Stack>
        )}
      </MainCard>

      {/* RISK & ASSUMPTION DISCLAIMER */}
      <Alert severity="info" icon={<InfoCircleOutlined />}>
        Giả định mô phỏng Exness MT5 Demo: Dữ liệu nến lấy từ nguồn thị trường chuẩn (độ trễ nhẹ so với tick sàn thật), phí Spread ước tính theo mức Exness Standard (chưa bao gồm trượt giá giờ tin mạnh Mỹ như CPI/Non-Farm và phí qua đêm Swap). Tín hiệu trên biểu đồ phục vụ nghiên cứu chiến lược và kiểm thử kỷ luật quản trị rủi ro 0.01 Lot — không phải lời khuyên đầu tư tài chính.
      </Alert>

      {/* CONFIRM DIALOG */}
      <Dialog open={confirmDialog.open} onClose={() => setConfirmDialog((p) => ({ ...p, open: false }))}>
        <DialogTitle>{confirmDialog.title}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{confirmDialog.content}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDialog((p) => ({ ...p, open: false }))}>Hủy</Button>
          <Button
            variant="contained"
            color="error"
            onClick={async () => {
              const fn = confirmDialog.onConfirm;
              setConfirmDialog((p) => ({ ...p, open: false }));
              if (fn) await fn();
            }}
          >
            Xác nhận
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3500}
        onClose={() => setSnackbar((p) => ({ ...p, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} onClose={() => setSnackbar((p) => ({ ...p, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
