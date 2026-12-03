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
  Tooltip,
  Divider,
  Stack,
  Grid,
  Tabs,
  Tab,
  ButtonGroup,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  IconButton,
  Snackbar,
  useTheme,
  alpha
} from '@mui/material';
import {
  RiseOutlined,
  FallOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  LineChartOutlined,
  BookOutlined,
  HistoryOutlined,
  DeleteOutlined,
  DownOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  CloseOutlined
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
import CfdAcademyTab from './CfdAcademyTab';
import {
  getCfdDashboard,
  getCfdChart,
  getCfdTicks,
  toggleCfdBot,
  updateCfdSettings,
  openCfdManualOrder,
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

/**
 * Plain-Vietnamese interactive candle translator for beginners hovering any bar
 */
function describeCandleForBeginner(bar) {
  if (!bar) return null;
  const { open, high, low, close } = bar;
  const range = high - low;
  const body = Math.abs(close - open);
  const upperWick = high - Math.max(open, close);
  const lowerWick = Math.min(open, close) - low;
  const isGreen = close >= open;

  if (range <= 0) return 'Nến phẳng (biến động rất nhỏ).';
  const bodyRatio = body / range;
  if (bodyRatio < 0.15) {
    return 'Nến Doji (Giằng co) — Phe mua và phe bán cân bằng, thị trường đang do dự chọn hướng.';
  }
  if (lowerWick >= range * 0.52 && bodyRatio <= 0.35) {
    return 'Nến Rút chân dưới (Pin Bar tăng) — Giá từng bị đạp mạnh xuống dưới nhưng lực mua kéo bật lên lại.';
  }
  if (upperWick >= range * 0.52 && bodyRatio <= 0.35) {
    return 'Nến Rút râu trên (Pin Bar giảm) — Giá cố đẩy lên cao nhưng bị phe bán xả ngược xuống.';
  }
  if (bodyRatio >= 0.65) {
    return isGreen
      ? 'Nến Xanh thân đặc (Tăng mạnh) — Phe mua áp đảo rõ rệt trong cây nến này.'
      : 'Nến Đỏ thân đặc (Giảm mạnh) — Phe bán áp đảo rõ rệt trong cây nến này.';
  }
  return isGreen
    ? 'Nến Tăng vừa — Phe mua nhỉnh hơn một chút.'
    : 'Nến Giảm vừa — Phe bán nhỉnh hơn một chút.';
}

export default function CfdTradingPage() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  // 3 clean top-level tabs: 0 = Practice Chart, 1 = Academy (From Zero), 2 = Journal & Stats
  const [mainTab, setMainTab] = useState(0);

  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [livePrices, setLivePrices] = useState({});
  const [selectedSymbol, setSelectedSymbol] = useState('XAUUSD');
  const [chartTimeframe, setChartTimeframe] = useState('15m');
  const [chartData, setChartData] = useState(null);
  const [chartLoading, setChartLoading] = useState(false);

  // Simple 3 visual toggles for beginners
  const [showEma, setShowEma] = useState(true);
  const [showSR, setShowSR] = useState(true);
  const [showMarkers, setShowMarkers] = useState(true);

  const [selectedMarker, setSelectedMarker] = useState(null);
  const [hoveredCandle, setHoveredCandle] = useState(null);

  // Action states
  const [toggling, setToggling] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [closingId, setClosingId] = useState(null);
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

  const fetchChartData = useCallback(async (sym, tf, silent = false) => {
    try {
      if (!silent) setChartLoading(true);
      const res = await getCfdChart(sym, tf, 'ALL');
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

  // Initial & slow full refresh (every 30s)
  useEffect(() => {
    fetchDashboard(true);
    const timer = setInterval(() => fetchDashboard(false), 30000);
    return () => clearInterval(timer);
  }, [fetchDashboard]);

  // Chart candles & indicators fetch when symbol/timeframe changes
  useEffect(() => {
    fetchChartData(selectedSymbol, chartTimeframe, false);
    const chartTimer = setInterval(() => {
      fetchChartData(selectedSymbol, chartTimeframe, true);
    }, 30000);
    return () => clearInterval(chartTimer);
  }, [selectedSymbol, chartTimeframe, fetchChartData]);

  // REAL-TIME 2.5s tick stream: updates live price pills, live open PnL, AND live last candle on chart!
  useEffect(() => {
    const tickTimer = setInterval(async () => {
      try {
        const res = await getCfdTicks(selectedSymbol, chartTimeframe);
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
          } catch (e) {
            // ignore out-of-order candle edge case
          }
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
      } catch (e) {
        // ignore transient tick error
      }
    }, 2500);
    return () => clearInterval(tickTimer);
  }, [selectedSymbol, chartTimeframe]);

  // Destroy chart cleanly when switching away from Tab 0 so it mounts fresh on return
  useEffect(() => {
    if (mainTab !== 0 && chartRef.current) {
      chartRef.current._ro?.disconnect();
      chartRef.current.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      markersPluginRef.current = null;
    }
  }, [mainTab]);

  // Render & update lightweight-charts when on Tab 0
  useEffect(() => {
    if (mainTab !== 0) return;
    if (!chartContainerRef.current || !chartData || !chartData.candles || chartData.candles.length === 0) return;

    const bgColor = isDark ? '#0f141c' : '#ffffff';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? '#1e293b' : '#f1f5f9';
    const upColor = '#10b981';
    const downColor = '#ef4444';
    const decimals = chartData.spec?.decimals ?? 2;

    if (!chartRef.current) {
      const chart = createChart(chartContainerRef.current, {
        width: chartContainerRef.current.clientWidth || 720,
        height: 440,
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

      chartRef.current = chart;
      candleSeriesRef.current = candleSeries;
      overlayRefs.current = { ema21, ema50 };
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
            desc: describeCandleForBeginner(bar)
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

    // Clear old price lines
    for (const pl of priceLineRefs.current) {
      try {
        candleSeries.removePriceLine(pl);
      } catch (e) {}
    }
    priceLineRefs.current = [];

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

    // Draw open position Entry/SL/TP or selected marker preview
    const activePos = chartData.openPosition;
    if (activePos) {
      priceLineRefs.current.push(
        candleSeries.createPriceLine({
          price: parseFloat(activePos.entry_price),
          color: '#3b82f6',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `VÀO ${activePos.side}`
        }),
        candleSeries.createPriceLine({
          price: parseFloat(activePos.stop_loss),
          color: '#ef4444',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'Cắt lỗ (SL)'
        }),
        candleSeries.createPriceLine({
          price: parseFloat(activePos.take_profit),
          color: '#22c55e',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: 'Chốt lời (TP)'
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

    // Markers: ALWAYS show active/closed trade entry arrows; toggle strategy hints via showMarkers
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

      (chartData.tradeMarkers || []).forEach((t) => {
        const pnlStr = `${t.realizedPnl >= 0 ? '+' : ''}$${Number(t.realizedPnl || 0).toFixed(1)}`;
        markers.push({
          time: t.time,
          position: t.side === 'BUY' ? 'belowBar' : 'aboveBar',
          color: '#f59e0b',
          shape: t.side === 'BUY' ? 'arrowUp' : 'arrowDown',
          size: 1.5,
          text: `ĐÃ ${t.side} (${pnlStr})`
        });
      });

      if (activePos && activePos.opened_at && chartData.candles.length > 0) {
        const openTs = Math.floor(new Date(activePos.opened_at).getTime() / 1000);
        let snappedTime = chartData.candles[chartData.candles.length - 1].time;
        for (let i = chartData.candles.length - 1; i >= 0; i--) {
          if (chartData.candles[i].time <= openTs) {
            snappedTime = chartData.candles[i].time;
            break;
          }
        }
        markers.push({
          time: snappedTime,
          position: activePos.side === 'BUY' ? 'belowBar' : 'aboveBar',
          color: '#38bdf8',
          shape: activePos.side === 'BUY' ? 'arrowUp' : 'arrowDown',
          size: 2,
          text: `ĐÃ VÀO ${activePos.side}`
        });
      }

      markers.sort((a, b) => a.time - b.time);
      markersPluginRef.current.setMarkers(markers);
    }

    chart.timeScale().fitContent();
  }, [mainTab, chartData, isDark, showEma, showSR, showMarkers, selectedMarker]);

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
        message: next ? 'Đã BẬT Bot tự động đánh mẫu (0.01 Lot).' : 'Đã TẮT Bot — anh hoàn toàn tự bấm tập tay.',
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
      setSnackbar({ open: true, message: 'Đã lưu chiến lược cho Bot.', severity: 'success' });
      await fetchDashboard(false);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    }
  };

  const handleManualOrder = async (side) => {
    try {
      setOrdering(true);
      const matched = (chartData?.evaluations || []).find((e) => e.action === side);
      const reason = matched
        ? `[Tập tay theo ${matched.shortName}] ${matched.summary}`
        : `Tự bấm tập tay ${side} 0.01 Lot khung ${chartTimeframe.toUpperCase()} (SL/TP tự động tỷ lệ 1:2).`;
      await openCfdManualOrder({
        symbol: selectedSymbol,
        side,
        timeframe: chartTimeframe,
        strategyKey: matched ? matched.strategyKey : 'MANUAL_DEMO',
        entryReason: reason
      });
      setSnackbar({ open: true, message: `Đã vào lệnh tập ${side} 0.01 Lot ${selectedSymbol}!`, severity: 'success' });
      await Promise.all([
        fetchDashboard(false),
        fetchChartData(selectedSymbol, chartTimeframe, true)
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
      title: `Đóng lệnh ${pos.side} ${pos.symbol}?`,
      content: `Chốt lệnh 0.01 Lot tại giá hiện tại với lãi/lỗ tạm tính ${fmtUsd(pos.unrealized_pnl)}.`,
      onConfirm: async () => {
        try {
          setClosingId(pos.id);
          await closeCfdPosition(pos.id);
          setSnackbar({ open: true, message: `Đã đóng lệnh ${pos.symbol}.`, severity: 'success' });
          await Promise.all([
            fetchDashboard(false),
            fetchChartData(selectedSymbol, chartTimeframe, true)
          ]);
        } catch (err) {
          setSnackbar({ open: true, message: err.message, severity: 'error' });
        } finally {
          setClosingId(null);
        }
      }
    });
  };

  const handleAddSymbol = async (sym) => {
    const target = String(sym || customSymbolInput).trim().toUpperCase();
    if (!target) return;
    try {
      setAddingSym(true);
      await addCfdSymbol(target);
      setCustomSymbolInput('');
      setAddModalOpen(false);
      setSelectedSymbol(target);
      setSnackbar({ open: true, message: `Đã thêm tài sản ${target} vào danh sách!`, severity: 'success' });
      await fetchDashboard(false);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    } finally {
      setAddingSym(false);
    }
  };

  const handleRemoveSymbol = async (sym) => {
    try {
      await removeCfdSymbol(sym);
      setSnackbar({ open: true, message: `Đã gỡ ${sym} khỏi thanh tài sản.`, severity: 'info' });
      if (selectedSymbol === sym) {
        const nextSym = (dashboard?.markets || []).find((m) => m.symbol !== sym)?.symbol || 'XAUUSD';
        setSelectedSymbol(nextSym);
      }
      await fetchDashboard(false);
    } catch (err) {
      setSnackbar({ open: true, message: err.message, severity: 'error' });
    }
  };

  const handleReset = () => {
    setConfirmDialog({
      open: true,
      title: 'Reset tài khoản Demo về $200.00?',
      content: 'Xóa sạch các lệnh Demo hiện tại trên tab này để bắt đầu lại từ mốc $200.00 (0.01 Lot).',
      onConfirm: async () => {
        try {
          await resetCfdAccount(200.0, 0.01, 200);
          setSnackbar({ open: true, message: 'Đã reset tài khoản Demo về $200.00!', severity: 'success' });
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
  const equityHistory = (dashboard?.equityHistory || []).map((pt) => ({
    time: fmtTimeVN(pt.timestamp),
    equity: Number(pt.equity)
  }));

  const winrate = acc.total_trades > 0 ? ((acc.winning_trades / acc.total_trades) * 100).toFixed(1) : '0.0';
  const netUsd = Number(acc.equity || 200) - Number(acc.initial_balance || 200);
  const enabledStrategies = acc.enabled_strategies || [];
  const latestInd = chartData?.latestIndicators || {};
  const decimals = chartData?.spec?.decimals ?? 2;

  const liveSymTick = livePrices[selectedSymbol];
  const displayPrice = liveSymTick?.price ?? latestInd.close;

  // Build plain-Vietnamese Mentor Summary (no jargon!)
  const evaluations = chartData?.evaluations || [];
  const activeSignal = evaluations.find((e) => e.action !== 'HOLD');
  const trendState =
    latestInd.ema21 && latestInd.ema50
      ? latestInd.ema21 > latestInd.ema50
        ? { label: 'Xu hướng TĂNG', color: 'success.main', hint: 'Giá đang đi lên (ưu tiên canh BUY khi giá chỉnh nhẹ, hạn chế chặn đầu bán ngược sóng).' }
        : { label: 'Xu hướng GIẢM', color: 'error.main', hint: 'Giá đang đi xuống (ưu tiên canh SELL khi giá hồi nhẹ, hạn chế bắt đáy).' }
      : { label: 'Đang đi ngang', color: 'text.secondary', hint: 'Chưa rõ hướng tăng/giảm, cần kiên nhẫn quan sát.' };

  const primaryPreview = activeSignal || evaluations[0];
  const estRisk = primaryPreview?.riskUsd || 0;
  const estReward = primaryPreview?.rewardUsd || 0;

  return (
    <Box sx={{ pb: 4 }}>
      {/* CLEAN COMPACT TOP HEADER + 3 MAIN TABS */}
      <MainCard content={false} sx={{ px: 2.5, pt: 2, pb: 0, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={1.5} sx={{ pb: 1.5 }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <Typography variant="h4" fontWeight={700}>
                Học & Luyện Demo CFD (MT5 / Exness)
              </Typography>
              <Chip label="Giá Real-time" color="success" size="small" variant="outlined" />
            </Stack>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            <Box sx={{ px: 1.5, py: 0.6, borderRadius: 1.5, border: `1px solid ${theme.palette.divider}` }}>
              <Typography variant="caption" color="text.secondary">Vốn Demo: </Typography>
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
            <Chip label="0.01 Lot cố định" size="small" color="primary" variant="outlined" />
            <Button size="small" color="error" variant="text" startIcon={<DeleteOutlined />} onClick={handleReset}>
              Reset $200
            </Button>
          </Stack>
        </Stack>

        <Tabs value={mainTab} onChange={(_, v) => setMainTab(v)}>
          <Tab icon={<LineChartOutlined />} iconPosition="start" label="1. Biểu đồ & Thực hành Demo" />
          <Tab icon={<BookOutlined />} iconPosition="start" label="2. Học từ số 0 (6 bài nhập môn)" />
          <Tab icon={<HistoryOutlined />} iconPosition="start" label={`3. Nhật ký lệnh (${orders.length})`} />
        </Tabs>
      </MainCard>

      {/* ================================================= */}
      {/* TAB 1: CLEAN PRACTICE CHART + MENTOR ASSISTANT    */}
      {/* ================================================= */}
      {mainTab === 0 && (
        <Box>
          {/* BALANCED FULL-WIDTH ASSET GRID + ADD ASSET CARD */}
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
                    px: 1.6,
                    py: 1.2,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    borderColor: selected ? theme.palette.primary.main : 'divider',
                    borderWidth: selected ? 2 : 1,
                    bgcolor: selected ? alpha(theme.palette.primary.main, isDark ? 0.14 : 0.05) : 'background.paper',
                    transition: 'all 0.15s',
                    '&:hover': { borderColor: theme.palette.primary.main },
                    '&:hover .cfd-remove-btn': { opacity: 1 }
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={0.5}>
                    <Typography variant="subtitle2" fontWeight={700} noWrap>{m.symbol}</Typography>
                    <Stack direction="row" spacing={0.4} alignItems="center">
                      {m.hasOpenPosition && (
                        <Chip
                          label={m.openSide}
                          size="small"
                          color={m.openSide === 'BUY' ? 'success' : 'error'}
                          sx={{ height: 18, fontSize: 10 }}
                        />
                      )}
                      {canRemove && (
                        <Tooltip title={`Gỡ ${m.symbol}`}>
                          <IconButton
                            className="cfd-remove-btn"
                            size="small"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveSymbol(m.symbol);
                            }}
                            sx={{
                              p: 0.25,
                              opacity: 0,
                              transition: 'opacity 0.15s',
                              color: 'text.secondary',
                              '&:hover': { color: 'error.main' }
                            }}
                          >
                            <CloseOutlined style={{ fontSize: 11 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Stack>
                  </Stack>

                  <Typography variant="caption" color="text.secondary" noWrap sx={{ fontSize: 11 }}>
                    {m.name}
                  </Typography>

                  <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={0.5} sx={{ mt: 0.5 }}>
                    <Typography variant="body2" fontWeight={700}>
                      {fmtPrice(livePx, m.decimals)}
                    </Typography>
                    <Typography variant="caption" fontWeight={600} color={up ? 'success.main' : 'error.main'}>
                      {up ? '+' : ''}{Number(chg).toFixed(2)}%
                    </Typography>
                  </Stack>
                </Card>
              );
            })}

            {/* + ADD NEW ASSET CARD */}
            {markets.length < 12 && (
              <Card
                variant="outlined"
                onClick={() => setAddModalOpen(true)}
                sx={{
                  px: 1.5,
                  py: 1.2,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderStyle: 'dashed',
                  borderColor: alpha(theme.palette.primary.main, 0.45),
                  bgcolor: alpha(theme.palette.primary.main, isDark ? 0.05 : 0.02),
                  color: 'primary.main',
                  transition: 'all 0.15s',
                  '&:hover': {
                    borderColor: theme.palette.primary.main,
                    bgcolor: alpha(theme.palette.primary.main, isDark ? 0.12 : 0.06)
                  }
                }}
              >
                <PlusOutlined style={{ fontSize: 18, marginBottom: 4 }} />
                <Typography variant="caption" fontWeight={700} textAlign="center">
                  Thêm tài sản
                </Typography>
              </Card>
            )}
          </Box>

          {/* MAIN 2-COLUMN WORKSPACE */}
          <Grid container spacing={2} sx={{ mb: 2 }}>
            {/* LEFT: CLEAN CANDLESTICK CHART */}
            <Grid size={{ xs: 12, lg: 8 }}>
              <MainCard content={false} sx={{ p: 2 }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1} sx={{ mb: 1.5 }}>
                  <Box>
                    <Stack direction="row" spacing={1.2} alignItems="baseline" flexWrap="wrap">
                      <Typography variant="h4" fontWeight={700}>
                        {selectedSymbol}
                      </Typography>
                      <Typography variant="h5" fontWeight={700} color="primary.main">
                        {fmtPrice(displayPrice, decimals)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        ({chartData?.spec?.name})
                      </Typography>
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {chartData?.spec?.note}
                      {selectedSymbol === 'XAUUSD' && liveSymTick?.spotBid
                        ? ` • Giá Vàng Spot Exness tham chiếu: ${liveSymTick.spotBid} / ${liveSymTick.spotAsk}`
                        : liveSymTick?.bid
                          ? ` • Bid: ${liveSymTick.bid} / Ask: ${liveSymTick.ask}`
                          : ''}
                    </Typography>
                  </Box>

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

                {/* ONLY 3 SIMPLE BEGINNER TOGGLES */}
                <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mb: 1.5, gap: 0.8 }}>
                  <Chip
                    size="small"
                    label="Đường xu hướng (EMA 21/50)"
                    color={showEma ? 'warning' : 'default'}
                    variant={showEma ? 'filled' : 'outlined'}
                    onClick={() => setShowEma(!showEma)}
                  />
                  <Chip
                    size="small"
                    label="Vùng cản (Sàn / Trần)"
                    color={showSR ? 'success' : 'default'}
                    variant={showSR ? 'filled' : 'outlined'}
                    onClick={() => setShowSR(!showSR)}
                  />
                  <Chip
                    size="small"
                    label="Mũi tên gợi ý BUY / SELL"
                    color={showMarkers ? 'primary' : 'default'}
                    variant={showMarkers ? 'filled' : 'outlined'}
                    onClick={() => setShowMarkers(!showMarkers)}
                  />
                </Stack>

                {/* CANDLESTICK CHART */}
                <Box sx={{ position: 'relative', width: '100%', height: 440, borderRadius: 1.5, overflow: 'hidden', border: `1px solid ${theme.palette.divider}` }}>
                  {chartLoading && (
                    <Box sx={{ position: 'absolute', inset: 0, zIndex: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: alpha(theme.palette.background.paper, 0.55) }}>
                      <CircularProgress size={30} />
                    </Box>
                  )}
                  <Box ref={chartContainerRef} sx={{ width: '100%', height: '100%' }} />
                </Box>

                {/* INTERACTIVE CANDLE TEACHER BAR */}
                <Box sx={{ mt: 1.5, p: 1.3, borderRadius: 1.5, bgcolor: alpha(theme.palette.primary.main, isDark ? 0.08 : 0.04), border: `1px solid ${theme.palette.divider}` }}>
                  {hoveredCandle ? (
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700}>
                        Đang xem nến lúc {hoveredCandle.time}: {hoveredCandle.desc}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Mở cửa: {fmtPrice(hoveredCandle.open, decimals)} • Cao nhất: {fmtPrice(hoveredCandle.high, decimals)} • Thấp nhất: {fmtPrice(hoveredCandle.low, decimals)} • Đóng cửa: {fmtPrice(hoveredCandle.close, decimals)}
                      </Typography>
                    </Box>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      Mẹo học đọc nến: Di chuột vào bất kỳ cây nến nào trên biểu đồ để hệ thống giải thích ý nghĩa cây nến đó bằng tiếng Việt.
                    </Typography>
                  )}
                </Box>

                {/* RECENT HISTORICAL SIGNAL PILLS (OPTIONAL CLICK TO STUDY) */}
                {(chartData?.historicalMarkers || []).length > 0 && (
                  <Box sx={{ mt: 1.5 }}>
                    <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 0.8 }}>
                      BẤM VÀO CÁC ĐIỂM MŨI TÊN GẦN ĐÂY ĐỂ XEM VÌ SAO ĐÓ LÀ ĐIỂM BUY / SELL:
                    </Typography>
                    <Stack direction="row" spacing={0.8} flexWrap="wrap" sx={{ gap: 0.8 }}>
                      {(chartData.historicalMarkers || []).slice(-6).reverse().map((m, i) => {
                        const active = selectedMarker && selectedMarker.time === m.time && selectedMarker.strategyKey === m.strategyKey;
                        return (
                          <Chip
                            key={`${m.time}_${m.strategyKey}_${i}`}
                            size="small"
                            icon={m.side === 'BUY' ? <RiseOutlined /> : <FallOutlined />}
                            label={`${m.side} @ ${fmtPrice(m.price, decimals)} (${fmtTimeVN(m.time)})`}
                            color={m.side === 'BUY' ? 'success' : 'error'}
                            variant={active ? 'filled' : 'outlined'}
                            onClick={() => setSelectedMarker(active ? null : m)}
                          />
                        );
                      })}
                    </Stack>
                    {selectedMarker && (
                      <Alert severity={selectedMarker.side === 'BUY' ? 'success' : 'error'} sx={{ mt: 1.2 }}>
                        <Typography variant="subtitle2" fontWeight={700}>
                          Lý do {selectedMarker.side} ({selectedMarker.shortName}) tại {fmtPrice(selectedMarker.price, decimals)}:
                        </Typography>
                        <Typography variant="body2">{selectedMarker.reason}</Typography>
                        <Typography variant="caption" display="block" sx={{ mt: 0.4 }}>
                          SL gợi ý: {fmtPrice(selectedMarker.stopLoss, decimals)} • TP gợi ý: {fmtPrice(selectedMarker.takeProfit, decimals)} (đã vẽ trên biểu đồ)
                        </Typography>
                      </Alert>
                    )}
                  </Box>
                )}
              </MainCard>
            </Grid>

            {/* RIGHT: CLEAN MENTOR SUMMARY + 0.01 LOT PRACTICE */}
            <Grid size={{ xs: 12, lg: 4 }}>
              <MainCard content={false} sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Box>
                  <Typography variant="h5" fontWeight={700}>
                    Góc nhìn Mentor ({selectedSymbol})
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Tóm tắt dễ hiểu trước khi anh quyết định tập bấm lệnh
                  </Typography>
                </Box>

                {/* 3-POINT PLAIN-VIETNAMESE DIAGNOSIS */}
                <Stack spacing={1.2}>
                  <Box sx={{ p: 1.4, borderRadius: 1.5, border: `1px solid ${theme.palette.divider}` }}>
                    <Typography variant="caption" color="text.secondary">1. XU HƯỚNG CHÍNH</Typography>
                    <Typography variant="subtitle1" fontWeight={700} color={trendState.color}>
                      {trendState.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {trendState.hint}
                    </Typography>
                  </Box>

                  <Box sx={{ p: 1.4, borderRadius: 1.5, border: `1px solid ${theme.palette.divider}` }}>
                    <Typography variant="caption" color="text.secondary">2. HAI MỐC CẢN QUAN TRỌNG</Typography>
                    <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.5 }}>
                      <Box>
                        <Typography variant="caption" color="text.secondary" display="block">Sàn Hỗ trợ (dễ bật lên)</Typography>
                        <Typography variant="subtitle2" fontWeight={700} color="success.main">
                          {fmtPrice(latestInd.nearestSupport, decimals)}
                        </Typography>
                      </Box>
                      <Box textAlign="right">
                        <Typography variant="caption" color="text.secondary" display="block">Trần Kháng cự (dễ quay đầu)</Typography>
                        <Typography variant="subtitle2" fontWeight={700} color="error.main">
                          {fmtPrice(latestInd.nearestResistance, decimals)}
                        </Typography>
                      </Box>
                    </Stack>
                  </Box>

                  <Box
                    sx={{
                      p: 1.5,
                      borderRadius: 1.5,
                      border: `1px solid ${activeSignal ? (activeSignal.action === 'BUY' ? '#10b981' : '#ef4444') : theme.palette.divider}`,
                      bgcolor: activeSignal ? alpha(activeSignal.action === 'BUY' ? '#10b981' : '#ef4444', isDark ? 0.1 : 0.05) : 'transparent'
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="caption" color="text.secondary">3. TÍN HIỆU TỪ 4 CHIẾN LƯỢC</Typography>
                      <Chip
                        size="small"
                        label={activeSignal ? `GỢI Ý ${activeSignal.action}` : 'NÊN CHỜ THÊM'}
                        color={activeSignal ? (activeSignal.action === 'BUY' ? 'success' : 'error') : 'default'}
                        sx={{ fontWeight: 700 }}
                      />
                    </Stack>
                    <Typography variant="body2" sx={{ mt: 0.8, lineHeight: 1.5 }}>
                      {activeSignal
                        ? `[${activeSignal.shortName}] ${activeSignal.summary}`
                        : 'Hiện chưa có chiến lược nào hội tụ đủ điều kiện đẹp. Khi chưa rõ điểm vào, đứng ngoài quan sát cũng là một kỹ năng giữ tiền quan trọng.'}
                    </Typography>
                  </Box>
                </Stack>

                {/* OPTIONAL EXPANDABLE ACCORDION FOR DEEP CHECKLIST (KEEPS UI CLEAN!) */}
                <Accordion variant="outlined" disableGutters sx={{ bgcolor: 'transparent', '&:before': { display: 'none' } }}>
                  <AccordionSummary expandIcon={<DownOutlined />}>
                    <Typography variant="caption" fontWeight={700}>
                      Xem chi tiết checklist 4 chiến lược ({evaluations.length})
                    </Typography>
                  </AccordionSummary>
                  <AccordionDetails sx={{ pt: 0 }}>
                    <Stack spacing={1.2}>
                      {evaluations.map((ev) => (
                        <Box key={ev.strategyKey} sx={{ p: 1, borderRadius: 1, border: `1px solid ${theme.palette.divider}` }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center">
                            <Typography variant="caption" fontWeight={700}>{ev.shortName}</Typography>
                            <Chip
                              size="small"
                              label={ev.action === 'HOLD' ? 'CHỜ' : ev.action}
                              color={ev.action === 'BUY' ? 'success' : ev.action === 'SELL' ? 'error' : 'default'}
                              sx={{ height: 18, fontSize: 10 }}
                            />
                          </Stack>
                          <Stack spacing={0.3} sx={{ mt: 0.5 }}>
                            {(ev.checklist || []).map((c, idx) => (
                              <Stack key={idx} direction="row" spacing={0.6} alignItems="flex-start">
                                {c.passed ? (
                                  <CheckCircleOutlined style={{ color: '#10b981', fontSize: 12, marginTop: 2 }} />
                                ) : (
                                  <CloseCircleOutlined style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }} />
                                )}
                                <Typography variant="caption" color={c.passed ? 'text.primary' : 'text.secondary'}>
                                  {c.label}
                                </Typography>
                              </Stack>
                            ))}
                          </Stack>
                        </Box>
                      ))}
                    </Stack>
                  </AccordionDetails>
                </Accordion>

                {/* PRACTICE ORDER BOX (0.01 LOT FIXED) */}
                <Box sx={{ mt: 'auto', p: 1.6, borderRadius: 1.5, bgcolor: alpha(theme.palette.primary.main, isDark ? 0.1 : 0.05), border: `1px solid ${theme.palette.divider}` }}>
                  <Typography variant="subtitle2" fontWeight={700}>
                    Tập vào lệnh Demo (0.01 Lot)
                  </Typography>
                  {estRisk > 0 && (
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.3, mb: 1.2 }}>
                      Tự cài sẵn SL/TP tỷ lệ 1 ăn 2: Nếu sai mất khoảng <b style={{ color: '#ef4444' }}>-${estRisk.toFixed(2)}</b> • Nếu đúng lời khoảng <b style={{ color: '#10b981' }}>+${estReward.toFixed(2)}</b>
                    </Typography>
                  )}
                  <Stack direction="row" spacing={1}>
                    <Button
                      fullWidth
                      variant="contained"
                      color="success"
                      startIcon={<RiseOutlined />}
                      disabled={ordering}
                      onClick={() => handleManualOrder('BUY')}
                    >
                      MUA (BUY)
                    </Button>
                    <Button
                      fullWidth
                      variant="contained"
                      color="error"
                      startIcon={<FallOutlined />}
                      disabled={ordering}
                      onClick={() => handleManualOrder('SELL')}
                    >
                      BÁN (SELL)
                    </Button>
                  </Stack>

                  <Divider sx={{ my: 1.2 }} />
                  <FormControlLabel
                    sx={{ m: 0 }}
                    control={<Switch size="small" checked={Boolean(acc.is_bot_active)} onChange={handleToggleBot} disabled={toggling} color="success" />}
                    label={
                      <Typography variant="caption" color="text.secondary">
                        {acc.is_bot_active ? 'Bot đang tự đánh mẫu (0.01 Lot) để anh học theo' : 'Đang tắt Bot (chỉ tự bấm tay luyện tập)'}
                      </Typography>
                    }
                  />
                </Box>
              </MainCard>
            </Grid>
          </Grid>

          {/* OPEN POSITIONS (CLEAN & ONLY EXPANDED WHEN ACTIVE) */}
          <MainCard title={`Lệnh Demo đang mở (${positions.length}/4)`} sx={{ mb: 2 }}>
            {positions.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
                Chưa có lệnh nào đang chạy. Anh có thể đọc nhanh Tab 2 (Học từ số 0) hoặc thử bấm MUA/BÁN 0.01 Lot để cảm nhận giá chạy thực tế.
              </Typography>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Tài sản</TableCell>
                      <TableCell>Chiều / Lot</TableCell>
                      <TableCell align="right">Giá vào → Hiện tại</TableCell>
                      <TableCell align="right">Cắt lỗ (SL) / Chốt lời (TP)</TableCell>
                      <TableCell align="right">Lãi/Lỗ ($)</TableCell>
                      <TableCell>Lý do vào lệnh</TableCell>
                      <TableCell align="center">Đóng</TableCell>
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
                            <Typography variant="caption" color="error.main" display="block">SL: {fmtPrice(p.stop_loss, dec)}</Typography>
                            <Typography variant="caption" color="success.main" display="block">TP: {fmtPrice(p.take_profit, dec)}</Typography>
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
                            <Button size="small" variant="outlined" color="error" disabled={closingId === p.id} onClick={() => handleClosePosition(p)}>
                              Chốt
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

          <Alert severity="info" icon={<InfoCircleOutlined />}>
            Môi trường Demo học tập dùng giá trực tiếp từ thị trường và phí Spread ước tính theo Exness Standard (chưa bao gồm trượt giá giờ tin Mỹ). Mọi tín hiệu chỉ mang tính minh họa kiến thức, không phải lời khuyên đầu tư.
          </Alert>
        </Box>
      )}

      {/* ================================================= */}
      {/* TAB 2: ACADEMY — LEARN FROM ZERO (6 LESSONS)      */}
      {/* ================================================= */}
      {mainTab === 1 && (
        <CfdAcademyTab
          strategies={dashboard?.strategies || []}
          enabledStrategies={enabledStrategies}
          onToggleStrategy={handleToggleStrategy}
          onPracticeOnChart={({ showEma: e, showSR: sr, showMarkers: mk }) => {
            setShowEma(Boolean(e));
            setShowSR(Boolean(sr));
            setShowMarkers(Boolean(mk));
            setMainTab(0);
          }}
        />
      )}

      {/* ================================================= */}
      {/* TAB 3: TRADING JOURNAL & DEMO STATISTICS          */}
      {/* ================================================= */}
      {mainTab === 2 && (
        <Stack spacing={2}>
          <Grid container spacing={2}>
            {[
              ['Vốn hiện tại (Equity)', `$${Number(acc.equity || 200).toFixed(2)}`, `Vốn gốc $${Number(acc.initial_balance || 200).toFixed(0)}`],
              ['Lãi/Lỗ đã chốt', fmtUsd(acc.realized_pnl || 0), `Đang thả nổi: ${fmtUsd(acc.unrealized_pnl || 0)}`],
              ['Tỷ lệ thắng (Win Rate)', `${winrate}%`, `${acc.winning_trades || 0} thắng / ${acc.losing_trades || 0} thua`],
              ['Sụt giảm tối đa (Max DD)', `${Number(acc.max_drawdown_pct || 0).toFixed(2)}%`, 'Nên giữ dưới 15% để an toàn']
            ].map(([title, val, sub]) => (
              <Grid key={title} size={{ xs: 6, md: 3 }}>
                <Card variant="outlined" sx={{ p: 2 }}>
                  <Typography variant="caption" color="text.secondary">{title}</Typography>
                  <Typography variant="h4" fontWeight={700} sx={{ mt: 0.4 }}>{val}</Typography>
                  <Typography variant="caption" color="text.secondary">{sub}</Typography>
                </Card>
              </Grid>
            ))}
          </Grid>

          <MainCard title="Đường cong vốn Demo ($200)">
            <Box sx={{ width: '100%', height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={equityHistory}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="time" tick={{ fontSize: 11 }} />
                  <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
                  <ReTooltip />
                  <Area type="monotone" dataKey="equity" name="Vốn ($)" stroke="#10b981" fill="#10b98133" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </Box>
          </MainCard>

          <MainCard title={`Nhật ký các lệnh đã đóng (${orders.length}) — Bấm vào lệnh để xem lại biểu đồ`}>
            {orders.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
                Chưa có lệnh nào đã đóng. Khi các lệnh Demo đóng (chạm SL/TP hoặc đóng tay), lịch sử sẽ được ghi lại tại đây để anh rút kinh nghiệm.
              </Typography>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Thời gian</TableCell>
                      <TableCell>Tài sản</TableCell>
                      <TableCell>Chiều / Lot</TableCell>
                      <TableCell align="right">Giá vào → Đóng</TableCell>
                      <TableCell align="right">Kết quả ($)</TableCell>
                      <TableCell>Trạng thái</TableCell>
                      <TableCell>Bài học / Lý do vào lệnh</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {orders.map((o) => {
                      const dec = markets.find((m) => m.symbol === o.symbol)?.decimals ?? 2;
                      const pnl = parseFloat(o.realized_pnl || 0);
                      return (
                        <TableRow
                          key={o.id}
                          hover
                          sx={{ cursor: 'pointer' }}
                          onClick={() => {
                            setSelectedSymbol(o.symbol);
                            setMainTab(0);
                          }}
                        >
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
                              label={o.exit_reason === 'TAKE_PROFIT' ? 'Chốt lời' : o.exit_reason === 'STOP_LOSS' ? 'Cắt lỗ' : o.exit_reason}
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
            )}
          </MainCard>
        </Stack>
      )}

      {/* ADD ASSET MODAL */}
      <Dialog open={addModalOpen} onClose={() => !addingSym && setAddModalOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Thêm tài sản CFD / Cổ phiếu Mỹ (tối đa 12 mã)</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Box>
              <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 1 }}>
                CHỌN NHANH CÁC TÀI SẢN PHỔ BIẾN TRÊN EXNESS MT5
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
                  <Box key={cat} sx={{ mb: 1.5 }}>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.6 }}>
                      {cat}
                    </Typography>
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
                HOẶC NHẬP MÃ CỔ PHIẾU MỸ BẤT KỲ (VD: AMZN, META, GOOGL, MSFT, AMD)
              </Typography>
              <Stack direction="row" spacing={1}>
                <TextField
                  size="small"
                  fullWidth
                  placeholder="Nhập mã (vd: AMZN)..."
                  value={customSymbolInput}
                  onChange={(e) => setCustomSymbolInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddSymbol();
                  }}
                />
                <Button
                  variant="contained"
                  disabled={!customSymbolInput.trim() || addingSym}
                  onClick={() => handleAddSymbol()}
                >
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
