import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Box,
  Card,
  Typography,
  Button,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  CircularProgress,
  Alert,
  Tooltip,
  Divider,
  Stack,
  Grid,
  Tabs,
  Tab,
  ButtonGroup,
  TextField,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Snackbar,
  useTheme,
  alpha
} from '@mui/material';
import {
  RiseOutlined,
  FallOutlined,
  CheckCircleOutlined,
  LineChartOutlined,
  DeleteOutlined,
  PlusOutlined,
  CloseOutlined,
  SafetyCertificateOutlined,
  BulbOutlined,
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

import MainCard from 'components/MainCard';
import TradingViewWidget, { resolveTradingViewSymbol } from 'components/TradingViewWidget';
import {
  MANUAL_CHART_ACCOUNT_ID,
  getCfdDashboard,
  getCfdChart,
  getCfdTicks,
  openCfdManualOrder,
  moveCfdPositionBreakeven,
  closeCfdPosition,
  resetCfdAccount,
  addCfdSymbol,
  removeCfdSymbol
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

function estimateUsdImpact(spec, side, entry, target, lot) {
  if (!spec || !Number.isFinite(entry) || !Number.isFinite(target) || entry <= 0 || target <= 0) return 0;
  const diff = side === 'BUY' ? target - entry : entry - target;
  const raw = diff * (spec.contractSize || 100) * Number(lot || 0.01);
  return spec.quoteInJpy ? raw / target : raw;
}

function describeCandle(bar) {
  if (!bar) return null;
  const { open, high, low, close } = bar;
  const range = high - low;
  const body = Math.abs(close - open);
  const upperWick = high - Math.max(open, close);
  const lowerWick = Math.min(open, close) - low;
  const isGreen = close >= open;
  if (range <= 0) return 'Nến phẳng (biến động rất nhỏ).';
  const bodyRatio = body / range;
  if (bodyRatio < 0.15) return 'Nến Doji (Giằng co) — Phe mua và phe bán cân bằng, đang chờ hướng bứt phá.';
  if (lowerWick >= range * 0.52 && bodyRatio <= 0.35) return 'Pin Bar rút chân dưới — Giá bị đạp xuống nhưng lực mua kéo bật lên mạnh (dấu hiệu đỡ giá).';
  if (upperWick >= range * 0.52 && bodyRatio <= 0.35) return 'Pin Bar rút râu trên — Giá đẩy lên cao nhưng bị phe bán xả ngược xuống (dấu hiệu từ chối đỉnh).';
  if (bodyRatio >= 0.65) {
    return isGreen
      ? 'Nến Xanh thân đặc — Lực mua áp đảo hoàn toàn trong cây nến này.'
      : 'Nến Đỏ thân đặc — Lực bán áp đảo hoàn toàn trong cây nến này.';
  }
  return isGreen ? 'Nến Tăng nhẹ — Phe mua nhỉnh hơn.' : 'Nến Giảm nhẹ — Phe bán nhỉnh hơn.';
}

export default function ChartPracticePage() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [livePrices, setLivePrices] = useState({});
  const [selectedSymbol, setSelectedSymbol] = useState('XAUUSD');
  const [chartTimeframe, setChartTimeframe] = useState('15m');
  const [chartData, setChartData] = useState(null);
  const [chartLoading, setChartLoading] = useState(false);

  // Chart mode: 'tradingview' (official TradingView widget) | 'system' (lightweight-charts with SL/TP & arrows)
  const [chartEngine, setChartEngine] = useState('tradingview');

  // Indicator toggles
  const [showEma, setShowEma] = useState(true);
  const [showBB, setShowBB] = useState(false);
  const [showRsi, setShowRsi] = useState(false);
  const [showMacd, setShowMacd] = useState(false);
  const [showSR, setShowSR] = useState(true);
  const [showMarkers, setShowMarkers] = useState(true);
  const [showPreviewLines, setShowPreviewLines] = useState(true);

  // Interactive hover & marker inspection
  const [hoveredCandle, setHoveredCandle] = useState(null);
  const [selectedMarker, setSelectedMarker] = useState(null);

  // Manual Order Ticket state
  const [orderSide, setOrderSide] = useState('BUY');
  const [orderLot, setOrderLot] = useState(0.01);
  const [slInput, setSlInput] = useState('');
  const [tpInput, setTpInput] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyPosId, setBusyPosId] = useState(null);

  // Bottom tabs & Modals
  const [bottomTab, setBottomTab] = useState(0);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [customSymbolInput, setCustomSymbolInput] = useState('');
  const [addingSym, setAddingSym] = useState(false);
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
      const res = await getCfdDashboard(MANUAL_CHART_ACCOUNT_ID);
      if (res.success && res.data) {
        setDashboard(res.data);
      }
    } catch (err) {
      if (isInitial) setSnackbar({ open: true, message: err.message, severity: 'error' });
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  const fetchChartData = useCallback(async (sym, tf, silent = false) => {
    try {
      if (!silent) setChartLoading(true);
      const res = await getCfdChart(sym, tf, 'ALL', MANUAL_CHART_ACCOUNT_ID);
      if (res.success && res.data) {
        setChartData(res.data);
        if (!silent) setSelectedMarker(null);
      }
    } catch (err) {
      if (!silent) setSnackbar({ open: true, message: err.message, severity: 'error' });
    } finally {
      if (!silent) setChartLoading(false);
    }
  }, []);

  // Helper to auto-calculate clean SL & TP for any side and R:R ratio
  const applyAutoSlTp = useCallback((side, rr = 2.0, dataOverride = null) => {
    const cd = dataOverride || chartData;
    if (!cd || !cd.spec) return;
    const spec = cd.spec;
    const dec = spec.decimals ?? 2;
    const livePx = livePrices[cd.symbol]?.price ?? cd.latestIndicators?.close;
    if (!livePx) return;
    const atr = cd.latestIndicators?.atr || livePx * 0.004;
    const rawDist = atr * 1.5;
    const slDist = Math.min(spec.maxSlDist || rawDist, Math.max(spec.minSlDist || rawDist, rawDist));
    const sl = side === 'BUY' ? livePx - slDist : livePx + slDist;
    const tp = side === 'BUY' ? livePx + slDist * rr : livePx - slDist * rr;
    setSlInput(sl.toFixed(dec));
    setTpInput(tp.toFixed(dec));
  }, [chartData, livePrices]);

  useEffect(() => {
    fetchDashboard(true);
    const timer = setInterval(() => fetchDashboard(false), 30000);
    return () => clearInterval(timer);
  }, [fetchDashboard]);

  useEffect(() => {
    fetchChartData(selectedSymbol, chartTimeframe, false);
    const timer = setInterval(() => fetchChartData(selectedSymbol, chartTimeframe, true), 30000);
    return () => clearInterval(timer);
  }, [selectedSymbol, chartTimeframe, fetchChartData]);

  // Auto-populate suggested SL/TP whenever symbol or timeframe loads freshly
  useEffect(() => {
    if (chartData && chartData.symbol === selectedSymbol) {
      applyAutoSlTp(orderSide, 2.0, chartData);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartData?.symbol, chartData?.timeframe]);

  // Real-time 2s tick polling (updates last candle + live PnL of manual trades)
  useEffect(() => {
    const tickTimer = setInterval(async () => {
      try {
        const res = await getCfdTicks(selectedSymbol, chartTimeframe, MANUAL_CHART_ACCOUNT_ID);
        if (!res.success || !res.data) return;
        const { prices, lastBar, account, positions } = res.data;
        if (prices) setLivePrices(prices);
        if (lastBar && candleSeriesRef.current) {
          try {
            candleSeriesRef.current.update({
              time: lastBar.time,
              open: lastBar.open,
              high: lastBar.high,
              low: lastBar.low,
              close: lastBar.close
            });
          } catch (e) {}
        }
        if (account || positions) {
          setDashboard((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              account: account ? { ...prev.account, ...account } : prev.account,
              positions: positions || prev.positions
            };
          });
        }
      } catch (e) {}
    }, 2000);
    return () => clearInterval(tickTimer);
  }, [selectedSymbol, chartTimeframe]);

  // Cleanly destroy lightweight-charts when switching to TradingView mode
  useEffect(() => {
    if (chartEngine !== 'system' && chartRef.current) {
      chartRef.current._ro?.disconnect();
      chartRef.current.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      markersPluginRef.current = null;
    }
  }, [chartEngine]);

  // Build & update lightweight-charts
  useEffect(() => {
    if (chartEngine !== 'system') return;
    if (!chartContainerRef.current || !chartData || !chartData.candles || chartData.candles.length === 0) return;

    const bgColor = isDark ? '#0f141c' : '#ffffff';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? '#1e293b' : '#f1f5f9';
    const upColor = '#10b981';
    const downColor = '#ef4444';
    const decimals = chartData.spec?.decimals ?? 2;

    if (!chartRef.current) {
      const chart = createChart(chartContainerRef.current, {
        width: chartContainerRef.current.clientWidth || 760,
        height: 500,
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

      const ema21 = chart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      const ema50 = chart.addSeries(LineSeries, { color: '#a855f7', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      const ema200 = chart.addSeries(LineSeries, { color: '#06b6d4', lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
      const bbUpper = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
      const bbLower = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });

      chartRef.current = chart;
      candleSeriesRef.current = candleSeries;
      overlayRefs.current = { ema21, ema50, ema200, bbUpper, bbLower };
      markersPluginRef.current = createSeriesMarkers(candleSeries, []);

      chart.subscribeCrosshairMove((param) => {
        if (!param.time || !param.seriesData?.size) {
          setHoveredCandle(null);
          return;
        }
        const bar = param.seriesData.get(candleSeries);
        if (bar) {
          setHoveredCandle({
            time: fmtTimeVN(param.time),
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            desc: describeCandle(bar)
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
    ov.ema21.setData(showEma ? (chartData.overlays?.ema21 || []) : []);
    ov.ema50.setData(showEma ? (chartData.overlays?.ema50 || []) : []);
    ov.ema200.setData(showEma ? (chartData.overlays?.ema200 || []) : []);
    ov.bbUpper.setData(showBB ? (chartData.overlays?.bbUpper || []) : []);
    ov.bbLower.setData(showBB ? (chartData.overlays?.bbLower || []) : []);

    // Clear old price lines
    for (const pl of priceLineRefs.current) {
      try { candleSeries.removePriceLine(pl); } catch (e) {}
    }
    priceLineRefs.current = [];

    // Support / Resistance lines
    if (showSR) {
      const sup = chartData.overlays?.supportLevels?.[0];
      const res = chartData.overlays?.resistanceLevels?.[0];
      if (sup) {
        priceLineRefs.current.push(
          candleSeries.createPriceLine({
            price: Number(sup),
            color: '#10b981',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'Hỗ trợ (Sàn)'
          })
        );
      }
      if (res) {
        priceLineRefs.current.push(
          candleSeries.createPriceLine({
            price: Number(res),
            color: '#ef4444',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'Kháng cự (Trần)'
          })
        );
      }
    }

    // Active manual open position lines OR Planned SL/TP live preview lines
    const openPos = chartData.openPosition;
    if (openPos) {
      priceLineRefs.current.push(
        candleSeries.createPriceLine({
          price: parseFloat(openPos.entry_price),
          color: '#3b82f6',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `LỆNH ${openPos.side} (${openPos.lot_size}L)`
        }),
        candleSeries.createPriceLine({
          price: parseFloat(openPos.stop_loss),
          color: '#ef4444',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: openPos.is_breakeven_triggered ? 'SL (Hòa vốn)' : 'Cắt lỗ (SL)'
        }),
        candleSeries.createPriceLine({
          price: parseFloat(openPos.take_profit),
          color: '#22c55e',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'Chốt lời (TP)'
        })
      );
    } else if (showPreviewLines) {
      const parsedSl = parseFloat(slInput);
      const parsedTp = parseFloat(tpInput);
      if (Number.isFinite(parsedSl) && parsedSl > 0) {
        priceLineRefs.current.push(
          candleSeries.createPriceLine({
            price: parsedSl,
            color: '#f87171',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `Dự kiến SL (${orderSide})`
          })
        );
      }
      if (Number.isFinite(parsedTp) && parsedTp > 0) {
        priceLineRefs.current.push(
          candleSeries.createPriceLine({
            price: parsedTp,
            color: '#4ade80',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `Dự kiến TP (${orderSide})`
          })
        );
      }
    }

    // Markers: ALWAYS show user's own open/closed entry arrows; toggle strategy hint arrows via showMarkers
    if (markersPluginRef.current) {
      const markers = [];

      if (showMarkers) {
        (chartData.historicalMarkers || []).forEach((m) => {
          markers.push({
            time: m.time,
            position: m.side === 'BUY' ? 'belowBar' : 'aboveBar',
            color: m.side === 'BUY' ? '#10b981' : '#ef4444',
            shape: m.side === 'BUY' ? 'arrowUp' : 'arrowDown',
            text: m.side
          });
        });
      }

      // Closed manual trades on this symbol
      (chartData.tradeMarkers || []).forEach((t) => {
        const pnlStr = `${t.realizedPnl >= 0 ? '+' : ''}$${Number(t.realizedPnl || 0).toFixed(1)}`;
        markers.push({
          time: t.time,
          position: t.side === 'BUY' ? 'belowBar' : 'aboveBar',
          color: '#f59e0b',
          shape: t.side === 'BUY' ? 'arrowUp' : 'arrowDown',
          size: 1.5,
          text: `TAY ${t.side} (${pnlStr})`
        });
      });

      // Currently open manual trade entry arrow on exact entry candle
      if (openPos && openPos.opened_at && chartData.candles.length > 0) {
        const openTs = Math.floor(new Date(openPos.opened_at).getTime() / 1000);
        let snappedTime = chartData.candles[chartData.candles.length - 1].time;
        for (let i = chartData.candles.length - 1; i >= 0; i--) {
          if (chartData.candles[i].time <= openTs) {
            snappedTime = chartData.candles[i].time;
            break;
          }
        }
        markers.push({
          time: snappedTime,
          position: openPos.side === 'BUY' ? 'belowBar' : 'aboveBar',
          color: '#38bdf8',
          shape: openPos.side === 'BUY' ? 'arrowUp' : 'arrowDown',
          size: 2,
          text: `ĐÃ VÀO ${openPos.side}`
        });
      }

      markers.sort((a, b) => a.time - b.time);
      markersPluginRef.current.setMarkers(markers);
    }

    chart.timeScale().fitContent();
  }, [chartEngine, chartData, isDark, showEma, showBB, showSR, showMarkers, showPreviewLines, slInput, tpInput, orderSide]);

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
  const handleSwitchSide = (nextSide) => {
    setOrderSide(nextSide);
    applyAutoSlTp(nextSide, 2.0);
  };

  const handleApplySuggestion = (evalObj) => {
    if (!evalObj) return;
    const dec = chartData?.spec?.decimals ?? 2;
    const suggestedSide = evalObj.action === 'SELL' ? 'SELL' : 'BUY';
    setOrderSide(suggestedSide);
    if (evalObj.stopLoss) setSlInput(Number(evalObj.stopLoss).toFixed(dec));
    if (evalObj.takeProfit) setTpInput(Number(evalObj.takeProfit).toFixed(dec));
    setOrderNote(`Theo gợi ý ${evalObj.shortName}: ${evalObj.summary}`);
    setSnackbar({ open: true, message: `Đã điền sẵn chiều ${suggestedSide} + SL/TP gợi ý lên biểu đồ!`, severity: 'info' });
  };

  const handlePlaceOrder = async () => {
    try {
      setSubmitting(true);
      await openCfdManualOrder({
        accountId: MANUAL_CHART_ACCOUNT_ID,
        symbol: selectedSymbol,
        side: orderSide,
        timeframe: chartTimeframe,
        lotSize: orderLot,
        stopLoss: slInput ? Number(slInput) : null,
        takeProfit: tpInput ? Number(tpInput) : null,
        strategyKey: 'MANUAL_CHART',
        entryReason: orderNote.trim() || `Tự phân tích vào ${orderSide} ${orderLot} Lot (${chartTimeframe.toUpperCase()})`
      });
      setOrderNote('');
      setSnackbar({ open: true, message: `Đã khớp lệnh tay ${orderSide} ${orderLot} Lot ${selectedSymbol}!`, severity: 'success' });
      await Promise.all([
        fetchDashboard(false),
        fetchChartData(selectedSymbol, chartTimeframe, true)
      ]);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleMoveBe = async (pos) => {
    try {
      setBusyPosId(pos.id);
      await moveCfdPositionBreakeven(pos.id);
      setSnackbar({ open: true, message: `Đã dời SL lệnh ${pos.symbol} về hòa vốn an toàn!`, severity: 'success' });
      await Promise.all([
        fetchDashboard(false),
        fetchChartData(selectedSymbol, chartTimeframe, true)
      ]);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'warning' });
    } finally {
      setBusyPosId(null);
    }
  };

  const handleClosePosition = (pos) => {
    setConfirmDialog({
      open: true,
      title: `Chốt lệnh tay ${pos.side} ${pos.symbol}?`,
      content: `Đóng lệnh ${pos.lot_size} Lot tại giá thị trường với lãi/lỗ tạm tính ${fmtUsd(pos.unrealized_pnl)}.`,
      onConfirm: async () => {
        try {
          setBusyPosId(pos.id);
          await closeCfdPosition(pos.id);
          setSnackbar({ open: true, message: `Đã chốt lệnh ${pos.symbol}.`, severity: 'success' });
          await Promise.all([
            fetchDashboard(false),
            fetchChartData(selectedSymbol, chartTimeframe, true)
          ]);
        } catch (err) {
          setSnackbar({ open: true, message: err.message, severity: 'error' });
        } finally {
          setBusyPosId(null);
        }
      }
    });
  };

  const handleAddSymbol = async (sym) => {
    const target = String(sym || customSymbolInput).trim().toUpperCase();
    if (!target) return;
    try {
      setAddingSym(true);
      await addCfdSymbol(target, MANUAL_CHART_ACCOUNT_ID);
      setCustomSymbolInput('');
      setAddModalOpen(false);
      setSelectedSymbol(target);
      setSnackbar({ open: true, message: `Đã thêm ${target} vào phòng tập Chart!`, severity: 'success' });
      await fetchDashboard(false);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    } finally {
      setAddingSym(false);
    }
  };

  const handleRemoveSymbol = async (sym) => {
    try {
      await removeCfdSymbol(sym, MANUAL_CHART_ACCOUNT_ID);
      if (selectedSymbol === sym) {
        const nextSym = (dashboard?.markets || []).find((m) => m.symbol !== sym)?.symbol || 'XAUUSD';
        setSelectedSymbol(nextSym);
      }
      setSnackbar({ open: true, message: `Đã gỡ ${sym}.`, severity: 'info' });
      await fetchDashboard(false);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    }
  };

  const handleReset = () => {
    setConfirmDialog({
      open: true,
      title: 'Reset tài khoản Chart Tập Tay về $200.00?',
      content: 'Chỉ xóa lệnh & lịch sử trên tài khoản Tập Tay này, hoàn toàn không ảnh hưởng đến Bot Auto Trade bên tab Exness CFD hay Crypto.',
      onConfirm: async () => {
        try {
          await resetCfdAccount(200.0, 0.01, 200, MANUAL_CHART_ACCOUNT_ID);
          setSnackbar({ open: true, message: 'Đã reset tài khoản Tập Tay về $200.00!', severity: 'success' });
          await Promise.all([
            fetchDashboard(false),
            fetchChartData(selectedSymbol, chartTimeframe, true)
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
  const winrate = acc.total_trades > 0 ? ((acc.winning_trades / acc.total_trades) * 100).toFixed(1) : '0.0';
  const netUsd = Number(acc.equity || 200) - Number(acc.initial_balance || 200);

  const spec = chartData?.spec;
  const decimals = spec?.decimals ?? 2;
  const latestInd = chartData?.latestIndicators || {};
  const liveSymTick = livePrices[selectedSymbol];
  const currentPx = liveSymTick?.price ?? latestInd.close ?? 0;

  // Live preview Risk / Reward calculation for manual order ticket
  const parsedSl = parseFloat(slInput);
  const parsedTp = parseFloat(tpInput);
  const previewRiskUsd = Number.isFinite(parsedSl) && currentPx > 0
    ? Math.abs(estimateUsdImpact(spec, orderSide, currentPx, parsedSl, orderLot))
    : 0;
  const previewRewardUsd = Number.isFinite(parsedTp) && currentPx > 0
    ? Math.abs(estimateUsdImpact(spec, orderSide, currentPx, parsedTp, orderLot))
    : 0;
  const previewRR = previewRiskUsd > 0 ? (previewRewardUsd / previewRiskUsd).toFixed(2) : '—';

  // Smart mentor suggestion for current symbol & timeframe
  const evaluations = chartData?.evaluations || [];
  const hitSignal = evaluations.find((e) => e.action !== 'HOLD');
  const trendDir =
    latestInd.ema21 && latestInd.ema50
      ? latestInd.ema21 > latestInd.ema50
        ? 'TĂNG'
        : 'GIẢM'
      : 'ĐI NGANG';

  return (
    <Box sx={{ pb: 4 }}>
      {/* HEADER BAR */}
      <MainCard content={false} sx={{ px: 2.5, py: 1.8, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={1.5}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <LineChartOutlined style={{ fontSize: 20, color: theme.palette.primary.main }} />
              <Typography variant="h4" fontWeight={700}>
                Chart — Quan sát, Học tập & Tập vào lệnh tay
              </Typography>
              <Chip label="100% Tự đánh tay • Không Bot" color="info" size="small" variant="outlined" />
              <Chip label="Real-time" color="success" size="small" />
            </Stack>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.4 }}>
              Tài khoản luyện tay riêng biệt $200.00 (tách hoàn toàn khỏi Bot) — xem trước đường SL/TP ngay trên nến trước khi bấm lệnh
            </Typography>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            <Box sx={{ px: 1.5, py: 0.6, borderRadius: 1.5, border: `1px solid ${theme.palette.divider}` }}>
              <Typography variant="caption" color="text.secondary">Vốn tập tay: </Typography>
              <Typography variant="subtitle2" component="span" fontWeight={700}>
                ${Number(acc.equity || 200).toFixed(2)}
              </Typography>
              <Typography
                variant="caption"
                component="span"
                fontWeight={700}
                color={netUsd >= 0 ? 'success.main' : 'error.main'}
                sx={{ ml: 0.8 }}
              >
                ({fmtUsd(netUsd)})
              </Typography>
            </Box>
            <Chip label={`Winrate: ${winrate}% (${acc.total_trades || 0} lệnh)`} size="small" variant="outlined" />
            <Button size="small" color="error" variant="text" startIcon={<DeleteOutlined />} onClick={handleReset}>
              Reset $200
            </Button>
          </Stack>
        </Stack>
      </MainCard>

      {/* BALANCED FULL-WIDTH ASSET STRIP + ADD ASSET */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(2, 1fr)',
            sm: 'repeat(3, 1fr)',
            md: `repeat(${Math.min(markets.length + 1, 7)}, 1fr)`
          },
          gap: 1.5,
          mb: 2
        }}
      >
        {markets.map((m) => {
          const selected = m.symbol === selectedSymbol;
          const livePx = livePrices[m.symbol]?.price ?? m.price;
          const chg = livePrices[m.symbol]?.changePct ?? m.changePct ?? 0;
          const up = Number(chg) >= 0;
          const canRemove = markets.length > 1 && !m.hasOpenPosition;
          return (
            <Card
              key={m.symbol}
              variant="outlined"
              onClick={() => setSelectedSymbol(m.symbol)}
              sx={{
                position: 'relative',
                px: 1.5,
                py: 1.1,
                cursor: 'pointer',
                borderColor: selected ? theme.palette.primary.main : 'divider',
                borderWidth: selected ? 2 : 1,
                bgcolor: selected ? alpha(theme.palette.primary.main, isDark ? 0.14 : 0.05) : 'background.paper',
                transition: 'all 0.15s',
                '&:hover': { borderColor: theme.palette.primary.main },
                '&:hover .chart-rm-btn': { opacity: 1 }
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="subtitle2" fontWeight={700}>{m.symbol}</Typography>
                <Stack direction="row" spacing={0.4} alignItems="center">
                  {m.hasOpenPosition && (
                    <Chip label={m.openSide} size="small" color={m.openSide === 'BUY' ? 'success' : 'error'} sx={{ height: 18, fontSize: 10 }} />
                  )}
                  {canRemove && (
                    <IconButton
                      className="chart-rm-btn"
                      size="small"
                      onClick={(e) => { e.stopPropagation(); handleRemoveSymbol(m.symbol); }}
                      sx={{ p: 0.2, opacity: 0, transition: 'opacity 0.15s', color: 'text.secondary', '&:hover': { color: 'error.main' } }}
                    >
                      <CloseOutlined style={{ fontSize: 11 }} />
                    </IconButton>
                  )}
                </Stack>
              </Stack>
              <Typography variant="caption" color="text.secondary" noWrap display="block" sx={{ fontSize: 11 }}>{m.name}</Typography>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mt: 0.4 }}>
                <Typography variant="body2" fontWeight={700}>{fmtPrice(livePx, m.decimals)}</Typography>
                <Typography variant="caption" fontWeight={600} color={up ? 'success.main' : 'error.main'}>
                  {up ? '+' : ''}{Number(chg).toFixed(2)}%
                </Typography>
              </Stack>
            </Card>
          );
        })}

        {markets.length < 12 && (
          <Card
            variant="outlined"
            onClick={() => setAddModalOpen(true)}
            sx={{
              px: 1.5,
              py: 1.1,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              borderStyle: 'dashed',
              borderColor: alpha(theme.palette.primary.main, 0.45),
              color: 'primary.main',
              '&:hover': { borderColor: theme.palette.primary.main, bgcolor: alpha(theme.palette.primary.main, 0.08) }
            }}
          >
            <PlusOutlined style={{ fontSize: 18, marginBottom: 4 }} />
            <Typography variant="caption" fontWeight={700}>Thêm tài sản</Typography>
          </Card>
        )}
      </Box>

      {/* MAIN STUDIO: BIG CHART (LEFT 8.5 COLS -> 8) + SMART SUGGESTION & ORDER TICKET (RIGHT 4) */}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {/* BIG CHART AREA */}
        <Grid size={{ xs: 12, lg: 8 }}>
          <MainCard content={false} sx={{ p: 2 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1} sx={{ mb: 1.2 }}>
              <Box>
                <Stack direction="row" spacing={1.2} alignItems="baseline" flexWrap="wrap">
                  <Typography variant="h4" fontWeight={700}>{selectedSymbol}</Typography>
                  <Typography variant="h4" fontWeight={700} color="primary.main">
                    {fmtPrice(currentPx, decimals)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">({spec?.name})</Typography>
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {spec?.note}
                  {selectedSymbol === 'XAUUSD' && liveSymTick?.spotBid
                    ? ` • Spot Exness: ${liveSymTick.spotBid} / ${liveSymTick.spotAsk}`
                    : liveSymTick?.bid
                      ? ` • Bid: ${liveSymTick.bid} / Ask: ${liveSymTick.ask}`
                      : ''}
                </Typography>
              </Box>

              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                <ButtonGroup size="small">
                  <Button
                    variant={chartEngine === 'tradingview' ? 'contained' : 'outlined'}
                    color="primary"
                    onClick={() => setChartEngine('tradingview')}
                  >
                    TradingView (Chuẩn giá + Kẻ vẽ)
                  </Button>
                  <Button
                    variant={chartEngine === 'system' ? 'contained' : 'outlined'}
                    color="secondary"
                    onClick={() => setChartEngine('system')}
                  >
                    Chart Hệ thống (SL/TP + Mũi tên)
                  </Button>
                </ButtonGroup>

                {/* FULL 4 TIMEFRAMES: 5M, 15M, 1H, 4H */}
                <ButtonGroup size="small">
                  {['5m', '15m', '1h', '4h'].map((tf) => (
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

            {/* STUDY OVERLAY TOGGLES (works on BOTH TradingView & System Chart!) */}
            {chartEngine === 'system' ? (
              <Stack direction="row" spacing={0.8} flexWrap="wrap" alignItems="center" sx={{ mb: 1.2, gap: 0.8 }}>
                <Chip size="small" label="EMA 21 / 50 / 200" color={showEma ? 'warning' : 'default'} variant={showEma ? 'filled' : 'outlined'} onClick={() => setShowEma(!showEma)} />
                <Chip size="small" label="Dải Bollinger" color={showBB ? 'info' : 'default'} variant={showBB ? 'filled' : 'outlined'} onClick={() => setShowBB(!showBB)} />
                <Chip size="small" label="Hỗ trợ (Sàn) / Kháng cự (Trần)" color={showSR ? 'success' : 'default'} variant={showSR ? 'filled' : 'outlined'} onClick={() => setShowSR(!showSR)} />
                <Chip size="small" label="Mũi tên gợi ý" color={showMarkers ? 'primary' : 'default'} variant={showMarkers ? 'filled' : 'outlined'} onClick={() => setShowMarkers(!showMarkers)} />
                <Chip size="small" label="Xem trước SL/TP" color={showPreviewLines ? 'secondary' : 'default'} variant={showPreviewLines ? 'filled' : 'outlined'} onClick={() => setShowPreviewLines(!showPreviewLines)} />
              </Stack>
            ) : (
              <Stack direction="row" spacing={0.8} flexWrap="wrap" alignItems="center" justifyContent="space-between" sx={{ mb: 1.2, gap: 0.8 }}>
                <Stack direction="row" spacing={0.8} flexWrap="wrap" alignItems="center" sx={{ gap: 0.8 }}>
                  <Chip size="small" label="EMA21 (Vàng) • SMA50 (Tím) • WMA200 (Xanh ngọc)" color={showEma ? 'warning' : 'default'} variant={showEma ? 'filled' : 'outlined'} onClick={() => setShowEma(!showEma)} />
                  <Chip size="small" label="Bollinger Bands" color={showBB ? 'info' : 'default'} variant={showBB ? 'filled' : 'outlined'} onClick={() => setShowBB(!showBB)} />
                  <Chip size="small" label="RSI 14" color={showRsi ? 'success' : 'default'} variant={showRsi ? 'filled' : 'outlined'} onClick={() => setShowRsi(!showRsi)} />
                  <Chip size="small" label="MACD" color={showMacd ? 'secondary' : 'default'} variant={showMacd ? 'filled' : 'outlined'} onClick={() => setShowMacd(!showMacd)} />
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  Mã TV: <b>{resolveTradingViewSymbol(selectedSymbol)}</b>
                </Typography>
              </Stack>
            )}

            {/* LARGE 520PX CHART CANVAS */}
            <Box sx={{ position: 'relative', width: '100%', height: 520, borderRadius: 1.5, overflow: 'hidden', border: `1px solid ${theme.palette.divider}` }}>
              {chartEngine === 'tradingview' ? (
                <TradingViewWidget
                  symbol={selectedSymbol}
                  timeframe={chartTimeframe}
                  isDark={isDark}
                  height={520}
                  showEma={showEma}
                  showBB={showBB}
                  showRsi={showRsi}
                  showMacd={showMacd}
                />
              ) : (
                <>
                  {chartLoading && (
                    <Box sx={{ position: 'absolute', inset: 0, zIndex: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: alpha(theme.palette.background.paper, 0.55) }}>
                      <CircularProgress size={30} />
                    </Box>
                  )}
                  <Box ref={chartContainerRef} sx={{ width: '100%', height: '100%' }} />
                </>
              )}
            </Box>

            {/* INTERACTIVE CANDLE READER BAR */}
            <Box sx={{ mt: 1.3, p: 1.3, borderRadius: 1.5, bgcolor: alpha(theme.palette.primary.main, isDark ? 0.08 : 0.04), border: `1px solid ${theme.palette.divider}` }}>
              {hoveredCandle ? (
                <Box>
                  <Typography variant="subtitle2" fontWeight={700}>
                    Nến {hoveredCandle.time}: {hoveredCandle.desc}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Mở: {fmtPrice(hoveredCandle.open, decimals)} • Cao nhất: {fmtPrice(hoveredCandle.high, decimals)} • Thấp nhất: {fmtPrice(hoveredCandle.low, decimals)} • Đóng: {fmtPrice(hoveredCandle.close, decimals)}
                  </Typography>
                </Box>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Di chuột lên bất kỳ cây nến nào để đọc ý nghĩa cây nến đó • RSI(14): <b>{latestInd.rsi ?? '—'}</b> • ADX(14): <b>{latestInd.adx ?? '—'}</b> • Nến mới nhất: <b>{latestInd.priceAction?.label || '—'}</b>
                </Typography>
              )}
            </Box>

            {/* HISTORICAL SIGNAL STUDY PILLS */}
            {(chartData?.historicalMarkers || []).length > 0 && (
              <Box sx={{ mt: 1.3 }}>
                <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 0.7 }}>
                  CÁC ĐIỂM MŨI TÊN GỢI Ý GẦN ĐÂY (BẤM ĐỂ ĐỌC LÝ DO VÀO LỆNH):
                </Typography>
                <Stack direction="row" spacing={0.8} flexWrap="wrap" sx={{ gap: 0.8 }}>
                  {(chartData.historicalMarkers || []).slice(-6).reverse().map((m, i) => {
                    const active = selectedMarker && selectedMarker.time === m.time && selectedMarker.strategyKey === m.strategyKey;
                    return (
                      <Chip
                        key={`${m.time}_${m.strategyKey}_${i}`}
                        size="small"
                        icon={m.side === 'BUY' ? <RiseOutlined /> : <FallOutlined />}
                        label={`${m.side} (${m.shortName}) @ ${fmtPrice(m.price, decimals)} • ${fmtTimeVN(m.time)}`}
                        color={m.side === 'BUY' ? 'success' : 'error'}
                        variant={active ? 'filled' : 'outlined'}
                        onClick={() => setSelectedMarker(active ? null : m)}
                      />
                    );
                  })}
                </Stack>
                {selectedMarker && (
                  <Alert severity={selectedMarker.side === 'BUY' ? 'success' : 'error'} sx={{ mt: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700}>
                      Lý do {selectedMarker.side} ({selectedMarker.shortName}) lúc {fmtTimeVN(selectedMarker.time)}:
                    </Typography>
                    <Typography variant="body2">{selectedMarker.reason}</Typography>
                  </Alert>
                )}
              </Box>
            )}
          </MainCard>
        </Grid>

        {/* RIGHT PANEL: SMART SUGGESTION + MT5-STYLE MANUAL ORDER TICKET */}
        <Grid size={{ xs: 12, lg: 4 }}>
          <Stack spacing={2} sx={{ height: '100%' }}>
            {/* 1. SMART SUGGESTION CARD */}
            <MainCard content={false} sx={{ p: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Stack direction="row" spacing={0.8} alignItems="center">
                  <BulbOutlined style={{ fontSize: 18, color: '#f59e0b' }} />
                  <Typography variant="h5" fontWeight={700}>Gợi ý cho anh ({chartTimeframe.toUpperCase()})</Typography>
                </Stack>
                <Chip
                  size="small"
                  label={hitSignal ? `GỢI Ý ${hitSignal.action}` : 'NÊN CHỜ'}
                  color={hitSignal ? (hitSignal.action === 'BUY' ? 'success' : 'error') : 'default'}
                  sx={{ fontWeight: 700 }}
                />
              </Stack>

              <Stack spacing={0.7} sx={{ mb: 1.2 }}>
                <Typography variant="caption" color="text.secondary">
                  • Xu hướng EMA: <b style={{ color: trendDir === 'TĂNG' ? '#10b981' : trendDir === 'GIẢM' ? '#ef4444' : 'inherit' }}>{trendDir}</b> • RSI(14): <b>{latestInd.rsi ?? '—'}</b>
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  • Sàn (Hỗ trợ): <b style={{ color: '#10b981' }}>{fmtPrice(latestInd.nearestSupport, decimals)}</b> | Trần (Kháng cự): <b style={{ color: '#ef4444' }}>{fmtPrice(latestInd.nearestResistance, decimals)}</b>
                </Typography>
              </Stack>

              <Box sx={{ p: 1.2, borderRadius: 1.2, bgcolor: alpha(theme.palette.text.primary, isDark ? 0.05 : 0.03), mb: 1.2 }}>
                <Typography variant="body2" sx={{ lineHeight: 1.5 }}>
                  {hitSignal
                    ? `[${hitSignal.shortName}] ${hitSignal.summary}`
                    : trendDir === 'TĂNG'
                      ? `Xu hướng đang TĂNG nhưng chưa có điểm hồi đẹp. Gợi ý: chờ giá chỉnh về gần Sàn ${fmtPrice(latestInd.nearestSupport, decimals)} hoặc EMA21 (${fmtPrice(latestInd.ema21, decimals)}) rồi mới canh BUY.`
                      : trendDir === 'GIẢM'
                        ? `Xu hướng đang GIẢM nhưng chưa có điểm hồi đẹp. Gợi ý: chờ giá hồi lên gần Trần ${fmtPrice(latestInd.nearestResistance, decimals)} hoặc EMA21 (${fmtPrice(latestInd.ema21, decimals)}) rồi mới canh SELL.`
                        : 'Giá đang lơ lửng đi ngang ở khoảng giữa Sàn và Trần, kiên nhẫn chờ chạm cản hãy vào.'}
                </Typography>
              </Box>

              <Button
                fullWidth
                size="small"
                variant="outlined"
                color={hitSignal ? (hitSignal.action === 'BUY' ? 'success' : 'error') : 'primary'}
                onClick={() => {
                  if (hitSignal) {
                    handleApplySuggestion(hitSignal);
                  } else {
                    const preferred = trendDir === 'GIẢM' ? 'SELL' : 'BUY';
                    setOrderSide(preferred);
                    applyAutoSlTp(preferred, 2.0);
                    setOrderNote(`Luyện tập theo xu hướng ${trendDir} khung ${chartTimeframe.toUpperCase()} (SL/TP chuẩn 1:2)`);
                  }
                }}
              >
                {hitSignal ? `Điền sẵn kèo ${hitSignal.action} gợi ý vào phiếu lệnh` : `Điền sẵn SL/TP gợi ý theo xu hướng ${trendDir}`}
              </Button>
            </MainCard>

            {/* 2. MT5-STYLE MANUAL ORDER TICKET */}
            <MainCard content={false} sx={{ p: 2, flex: 1 }}>
              <Typography variant="h5" fontWeight={700} sx={{ mb: 1.5 }}>
                Phiếu đặt lệnh tay — {selectedSymbol}
              </Typography>

              {/* BUY / SELL SELECTOR */}
              <Grid container spacing={1} sx={{ mb: 1.5 }}>
                <Grid size={{ xs: 6 }}>
                  <Button
                    fullWidth
                    variant={orderSide === 'BUY' ? 'contained' : 'outlined'}
                    color="success"
                    startIcon={<RiseOutlined />}
                    onClick={() => handleSwitchSide('BUY')}
                  >
                    BUY (Mua lên)
                  </Button>
                </Grid>
                <Grid size={{ xs: 6 }}>
                  <Button
                    fullWidth
                    variant={orderSide === 'SELL' ? 'contained' : 'outlined'}
                    color="error"
                    startIcon={<FallOutlined />}
                    onClick={() => handleSwitchSide('SELL')}
                  >
                    SELL (Bán xuống)
                  </Button>
                </Grid>
              </Grid>

              {/* LOT SIZE SELECTOR */}
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                <Typography variant="caption" fontWeight={700} color="text.secondary">KHỐI LƯỢNG (LOT):</Typography>
                <ButtonGroup size="small">
                  {[0.01, 0.02, 0.05].map((l) => (
                    <Button
                      key={l}
                      variant={orderLot === l ? 'contained' : 'outlined'}
                      onClick={() => setOrderLot(l)}
                    >
                      {l} {l === 0.01 ? '(Chuẩn)' : ''}
                    </Button>
                  ))}
                </ButtonGroup>
              </Stack>

              {/* QUICK R:R AUTO-FILL BUTTONS */}
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.2 }}>
                <Typography variant="caption" fontWeight={700} color="text.secondary">GỢI Ý SL/TP TỶ LỆ:</Typography>
                <Stack direction="row" spacing={0.6}>
                  {[1.5, 2.0, 3.0].map((rr) => (
                    <Chip
                      key={rr}
                      size="small"
                      label={`1:${rr}`}
                      variant="outlined"
                      color="primary"
                      onClick={() => applyAutoSlTp(orderSide, rr)}
                    />
                  ))}
                </Stack>
              </Stack>

              {/* EDITABLE SL / TP INPUTS WITH LIVE CHART PREVIEW */}
              <Grid container spacing={1.2} sx={{ mb: 1.5 }}>
                <Grid size={{ xs: 6 }}>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    label="Cắt lỗ (Stop Loss)"
                    value={slInput}
                    onChange={(e) => setSlInput(e.target.value)}
                    helperText={previewRiskUsd > 0 ? `Mất ≈ -$${previewRiskUsd.toFixed(2)}` : 'Đỏ đứt nét trên chart'}
                    FormHelperTextProps={{ sx: { color: 'error.main', fontWeight: 600, mx: 0 } }}
                  />
                </Grid>
                <Grid size={{ xs: 6 }}>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    label="Chốt lời (Take Profit)"
                    value={tpInput}
                    onChange={(e) => setTpInput(e.target.value)}
                    helperText={previewRewardUsd > 0 ? `Lời ≈ +$${previewRewardUsd.toFixed(2)} (1:${previewRR})` : 'Xanh đứt nét trên chart'}
                    FormHelperTextProps={{ sx: { color: 'success.main', fontWeight: 600, mx: 0 } }}
                  />
                </Grid>
              </Grid>

              {/* PERSONAL NOTE FOR SELF-LEARNING JOURNAL */}
              <TextField
                fullWidth
                size="small"
                multiline
                minRows={2}
                label="Ghi chú lý do anh vào lệnh (lưu vào nhật ký)"
                placeholder="Vd: Giá chạm sàn 3681 + nến xanh rút chân..."
                value={orderNote}
                onChange={(e) => setOrderNote(e.target.value)}
                sx={{ mb: 1.8 }}
              />

              {/* EXECUTE MANUAL ORDER BUTTON */}
              <Button
                fullWidth
                size="large"
                variant="contained"
                color={orderSide === 'BUY' ? 'success' : 'error'}
                disabled={submitting}
                onClick={handlePlaceOrder}
                sx={{ py: 1.2, fontWeight: 700 }}
              >
                {submitting
                  ? 'Đang khớp lệnh...'
                  : `VÀO LỆNH ${orderSide} ${orderLot} LOT @ ${fmtPrice(currentPx, decimals)}`}
              </Button>
            </MainCard>
          </Stack>
        </Grid>
      </Grid>

      {/* BOTTOM SECTION: OPEN MANUAL TRADES & PERSONAL JOURNAL */}
      <MainCard content={false} sx={{ p: 2, mb: 2 }}>
        <Tabs value={bottomTab} onChange={(_, v) => setBottomTab(v)} sx={{ mb: 2, borderBottom: `1px solid ${theme.palette.divider}` }}>
          <Tab label={`Lệnh tập tay đang chạy (${positions.length}/4)`} />
          <Tab label={`Nhật ký tập tay của anh (${orders.length})`} />
        </Tabs>

        {bottomTab === 0 && (
          positions.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
              Chưa có lệnh tập tay nào đang mở. Anh có thể chỉnh SL/TP xem đường nét đứt trên biểu đồ rồi bấm VÀO LỆNH để tập quản lý lệnh nhé!
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Tài sản</TableCell>
                    <TableCell>Chiều / Lot</TableCell>
                    <TableCell align="right">Giá vào → Hiện tại</TableCell>
                    <TableCell align="right">SL / TP</TableCell>
                    <TableCell align="right">Lãi/Lỗ ($)</TableCell>
                    <TableCell>Ghi chú của anh</TableCell>
                    <TableCell align="center">Quản lý lệnh</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {positions.map((p) => {
                    const dec = markets.find((m) => m.symbol === p.symbol)?.decimals ?? 2;
                    const pnl = parseFloat(p.unrealized_pnl || 0);
                    return (
                      <TableRow key={p.id} hover onClick={() => setSelectedSymbol(p.symbol)} sx={{ cursor: 'pointer' }}>
                        <TableCell>
                          <Typography variant="subtitle2" fontWeight={700}>{p.symbol}</Typography>
                          <Typography variant="caption" color="text.secondary">{fmtTimeVN(p.opened_at)}</Typography>
                        </TableCell>
                        <TableCell>
                          <Chip size="small" label={`${p.side} ${p.lot_size}L`} color={p.side === 'BUY' ? 'success' : 'error'} />
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="caption">{fmtPrice(p.entry_price, dec)} → <b>{fmtPrice(p.current_price, dec)}</b></Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="caption" color="error.main" display="block">
                            SL: {fmtPrice(p.stop_loss, dec)} {p.is_breakeven_triggered ? '(BE)' : ''}
                          </Typography>
                          <Typography variant="caption" color="success.main" display="block">
                            TP: {fmtPrice(p.take_profit, dec)}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="subtitle2" fontWeight={700} color={pnl >= 0 ? 'success.main' : 'error.main'}>
                            {fmtUsd(pnl)}
                          </Typography>
                        </TableCell>
                        <TableCell sx={{ maxWidth: 260 }}>
                          <Typography variant="caption" color="text.secondary">{p.entry_reason}</Typography>
                        </TableCell>
                        <TableCell align="center" onClick={(e) => e.stopPropagation()}>
                          <Stack direction="row" spacing={0.8} justifyContent="center">
                            {!p.is_breakeven_triggered && (
                              <Tooltip title="Dời Cắt lỗ về điểm hòa vốn (chỉ bật khi lệnh đang có lãi)">
                                <span>
                                  <Button
                                    size="small"
                                    variant="outlined"
                                    color="info"
                                    disabled={busyPosId === p.id || pnl <= 0}
                                    startIcon={<SafetyCertificateOutlined />}
                                    onClick={() => handleMoveBe(p)}
                                  >
                                    Dời BE
                                  </Button>
                                </span>
                              </Tooltip>
                            )}
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              disabled={busyPosId === p.id}
                              onClick={() => handleClosePosition(p)}
                            >
                              Chốt tay
                            </Button>
                          </Stack>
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
          orders.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
              Chưa có lệnh tập tay nào đã đóng. Mọi lệnh chạm SL, chạm TP hoặc chốt tay đều sẽ được lưu vĩnh viễn tại đây để anh tự đánh giá tiến bộ.
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Thời gian đóng</TableCell>
                    <TableCell>Tài sản</TableCell>
                    <TableCell>Chiều / Lot</TableCell>
                    <TableCell align="right">Giá vào → Đóng</TableCell>
                    <TableCell align="right">Kết quả ($)</TableCell>
                    <TableCell>Lý do đóng</TableCell>
                    <TableCell>Ghi chú lúc vào lệnh</TableCell>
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
                            label={o.exit_reason === 'TAKE_PROFIT' ? 'Chốt lời (TP)' : o.exit_reason === 'STOP_LOSS' ? 'Cắt lỗ (SL)' : o.exit_reason === 'BREAKEVEN' ? 'Hòa vốn (BE)' : 'Chốt tay'}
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
      </MainCard>

      <Alert severity="info" icon={<InfoCircleOutlined />}>
        Phòng tập Chart dùng tiền giả lập Demo ($200) tách biệt hoàn toàn với Bot để anh thoải mái rèn mắt đọc nến, thử đặt SL/TP và tập dời hòa vốn (BE). Các gợi ý kỹ thuật chỉ mang tính học tập, không phải lời khuyên đầu tư.
      </Alert>

      {/* ADD ASSET MODAL */}
      <Dialog open={addModalOpen} onClose={() => !addingSym && setAddModalOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Thêm tài sản vào phòng tập Chart</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Box>
              <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 1 }}>
                CHỌN NHANH CÁC TÀI SẢN EXNESS MT5
              </Typography>
              {(() => {
                const trackedSet = new Set(markets.map((m) => m.symbol));
                const catalog = dashboard?.catalog || [];
                const grouped = {};
                catalog.forEach((item) => {
                  if (!grouped[item.category]) grouped[item.category] = [];
                  grouped[item.category].push(item);
                });
                return Object.entries(grouped).map(([cat, items]) => (
                  <Box key={cat} sx={{ mb: 1.4 }}>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5 }}>{cat}</Typography>
                    <Stack direction="row" spacing={0.8} flexWrap="wrap" sx={{ gap: 0.8 }}>
                      {items.map((item) => {
                        const already = trackedSet.has(item.symbol);
                        return (
                          <Chip
                            key={item.symbol}
                            label={`${item.symbol} (${item.name})`}
                            size="small"
                            color={already ? 'default' : 'primary'}
                            variant={already ? 'filled' : 'outlined'}
                            disabled={already || addingSym}
                            icon={already ? <CheckCircleOutlined /> : <PlusOutlined />}
                            onClick={() => handleAddSymbol(item.symbol)}
                          />
                        );
                      })}
                    </Stack>
                  </Box>
                ));
              })()}
            </Box>
            <Divider />
            <Box>
              <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 0.8 }}>
                HOẶC NHẬP MÃ CỔ PHIẾU MỸ (VD: AMZN, META, GOOGL, MSFT)
              </Typography>
              <Stack direction="row" spacing={1}>
                <TextField
                  size="small"
                  fullWidth
                  placeholder="Nhập mã..."
                  value={customSymbolInput}
                  onChange={(e) => setCustomSymbolInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleAddSymbol(); }}
                />
                <Button variant="contained" disabled={!customSymbolInput.trim() || addingSym} onClick={() => handleAddSymbol()}>
                  {addingSym ? <CircularProgress size={18} color="inherit" /> : 'Thêm'}
                </Button>
              </Stack>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddModalOpen(false)} disabled={addingSym}>Đóng</Button>
        </DialogActions>
      </Dialog>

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
