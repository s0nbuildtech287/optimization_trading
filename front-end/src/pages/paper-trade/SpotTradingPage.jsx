import React, { useState, useEffect, useRef } from 'react';
import {
  Box,
  Card,
  Typography,
  Button,
  Chip,
  Switch,
  FormControlLabel,
  Tabs,
  Tab,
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
  Stack,
  useTheme,
  alpha,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  InputAdornment,
  Snackbar
} from '@mui/material';
import {
  ReloadOutlined,
  RiseOutlined,
  FallOutlined,
  DollarCircleOutlined,
  SettingOutlined,
  ShoppingOutlined,
  PlusOutlined,
  CloseOutlined,
  ThunderboltOutlined,
  FundOutlined,
  ExperimentOutlined,
  WalletOutlined
} from '@ant-design/icons';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
  CartesianGrid
} from 'recharts';

import MainCard from 'components/MainCard';
import SpotDcaBacktestTab from './SpotDcaBacktestTab';
import {
  getPaperTradeDashboard,
  togglePaperTradeBot,
  sellSpotHolding,
  buySpotHolding,
  resetPaperTradeAccount,
  addPaperTradeSymbol,
  removePaperTradeSymbol,
  runSpotDcaCycleNow,
  updateSpotDcaConfig,
  depositSpotUsdt
} from 'api/paperTrade';

const TOP_10_SYMBOLS = [
  'BTCUSDT',
  'ETHUSDT',
  'BNBUSDT',
  'SOLUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'DOGEUSDT',
  'TRXUSDT',
  'LINKUSDT',
  'AVAXUSDT'
];
const TOP_5_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT'];

const FREQ_LABELS = {
  DAILY: 'Hàng ngày (8:00 VN)',
  WEEKLY: 'Hàng tuần (7 ngày)',
  MONTHLY: 'Hàng tháng (đầu tháng)'
};

function formatUsd(val) {
  const num = Number(val || 0);
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatPrice(val) {
  const num = Number(val || 0);
  if (!num) return '—';
  if (num >= 100) return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (num >= 1) return `$${num.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 4 })}`;
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 5 })}`;
}

export default function SpotTradingPage() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [activeTab, setActiveTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [toggling, setToggling] = useState(false);
  const [runningCycle, setRunningCycle] = useState(false);
  const [actionSymbol, setActionSymbol] = useState(null);
  const pollTimerRef = useRef(null);

  // Modal Cấu hình DCA
  const [configOpen, setConfigOpen] = useState(false);
  const [cfgAmount, setCfgAmount] = useState('2');
  const [cfgFreq, setCfgFreq] = useState('DAILY');
  const [cfgAutoFund, setCfgAutoFund] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  // Modal Nạp USDT
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositAmount, setDepositAmount] = useState('100');
  const [depositing, setDepositing] = useState(false);

  // Modal Thêm coin
  const [addSymbolOpen, setAddSymbolOpen] = useState(false);
  const [inputSymbol, setInputSymbol] = useState('');
  const [addingSymbol, setAddingSymbol] = useState(false);

  // Confirm Dialog & Snackbar
  const [confirmDialog, setConfirmDialog] = useState({
    open: false,
    title: '',
    content: '',
    confirmText: 'Xác nhận',
    confirmColor: 'primary',
    onConfirm: null
  });
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'info' });

  const fetchData = async (isInitial = false) => {
    try {
      if (isInitial) setLoading(true);
      const res = await getPaperTradeDashboard('spot');
      if (res.success && res.data) {
        setData(res.data);
        setErrorMsg('');
      }
    } catch (err) {
      if (isInitial) setErrorMsg(err.message);
    } finally {
      if (isInitial) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(true);
    pollTimerRef.current = setInterval(() => fetchData(false), 3000);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const showToast = (message, severity = 'info') => {
    setSnackbar({ open: true, message, severity });
  };

  const handleToggleBot = async () => {
    if (!data?.account) return;
    try {
      setToggling(true);
      const nextState = !data.account.is_bot_active;
      await togglePaperTradeBot(nextState, 'spot');
      showToast(nextState ? 'Đã BẬT lịch tích sản Auto DCA!' : 'Đã TẮT lịch tích sản tự động.', nextState ? 'success' : 'info');
      await fetchData(false);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setToggling(false);
    }
  };

  const handleOpenConfig = () => {
    const dca = data?.dcaConfig || {};
    setCfgAmount(String(dca.amountPerCoin ?? 2));
    setCfgFreq(dca.frequency || 'DAILY');
    setCfgAutoFund(dca.autoFund !== false);
    setConfigOpen(true);
  };

  const handleSaveConfig = async () => {
    try {
      setSavingConfig(true);
      await updateSpotDcaConfig({
        amountPerCoin: Number(cfgAmount) || 2,
        frequency: cfgFreq,
        autoFund: cfgAutoFund
      });
      setConfigOpen(false);
      showToast('Đã lưu cấu hình tích sản Spot DCA!', 'success');
      await fetchData(false);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApplyBasket = (symbols, label) => {
    setConfirmDialog({
      open: true,
      title: `Áp dụng rổ ${label}?`,
      content: `Danh sách tích sản tự động sẽ được cập nhật thành ${symbols.length} tài sản (${symbols.map((s) => s.replace('USDT', '')).join(', ')}). Các coin anh đang nắm giữ sẵn vẫn được giữ nguyên.`,
      confirmText: 'Áp dụng ngay',
      confirmColor: 'primary',
      onConfirm: async () => {
        try {
          await updateSpotDcaConfig({ symbols });
          showToast(`Đã cập nhật rổ ${label} (${symbols.length} mã)!`, 'success');
          await fetchData(false);
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });
  };

  const handleRunCycleNow = () => {
    const amt = Number(data?.dcaConfig?.amountPerCoin || 2);
    const count = (data?.trackedSymbols || []).length;
    const total = amt * count;
    setConfirmDialog({
      open: true,
      title: `Chạy 1 kỳ mua tích sản ngay?`,
      content: `Hệ thống sẽ mua ngay $${amt.toFixed(2)} cho mỗi tài sản trong ${count} mã đang theo dõi (tổng $${total.toFixed(2)}) theo giá thị trường Binance Spot hiện tại (phí 0.1%).`,
      confirmText: `Mua ngay ($${total.toFixed(2)})`,
      confirmColor: 'primary',
      onConfirm: async () => {
        try {
          setRunningCycle(true);
          const res = await runSpotDcaCycleNow();
          showToast(res.message || 'Đã hoàn tất kỳ mua tích sản!', 'success');
          await fetchData(false);
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          setRunningCycle(false);
        }
      }
    });
  };

  const handleBuySingle = (symbol) => {
    const amt = Number(data?.dcaConfig?.amountPerCoin || 2);
    setConfirmDialog({
      open: true,
      title: `Mua thêm ${symbol}?`,
      content: `Mua thêm $${amt.toFixed(2)} cặp ${symbol} theo giá thị trường hiện tại (phí Spot 0.1%)?`,
      confirmText: `Mua $${amt.toFixed(2)}`,
      confirmColor: 'primary',
      onConfirm: async () => {
        try {
          setActionSymbol(symbol);
          await buySpotHolding(symbol, amt);
          showToast(`Đã mua tích sản $${amt.toFixed(2)} ${symbol}!`, 'success');
          await fetchData(false);
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          setActionSymbol(null);
        }
      }
    });
  };

  const handleSellSingle = (symbol) => {
    setConfirmDialog({
      open: true,
      title: `Bán chốt toàn bộ ${symbol}?`,
      content: `Bán toàn bộ số lượng ${symbol} đang tích lũy về ví USDT ngay lập tức theo giá thị trường?`,
      confirmText: 'Bán chốt ngay',
      confirmColor: 'error',
      onConfirm: async () => {
        try {
          setActionSymbol(symbol);
          await sellSpotHolding(symbol);
          showToast(`Đã bán chốt ${symbol} thành công!`, 'success');
          await fetchData(false);
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          setActionSymbol(null);
        }
      }
    });
  };

  const handleRemoveSymbol = (sym) => {
    setConfirmDialog({
      open: true,
      title: `Bỏ ${sym} khỏi lịch DCA?`,
      content: `Ngừng mua định kỳ cho mã ${sym}? (Nếu anh đang nắm giữ coin này thì số lượng cũ vẫn hiển thị để theo dõi).`,
      confirmText: 'Bỏ khỏi lịch',
      confirmColor: 'warning',
      onConfirm: async () => {
        try {
          await removePaperTradeSymbol(sym, 'spot');
          showToast(`Đã bỏ ${sym} khỏi lịch DCA`, 'info');
          await fetchData(false);
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });
  };

  const handleAddSymbol = async () => {
    const sym = inputSymbol.toUpperCase().trim();
    if (!sym) return;
    try {
      setAddingSymbol(true);
      await addPaperTradeSymbol(sym, 'spot');
      setInputSymbol('');
      setAddSymbolOpen(false);
      showToast(`Đã thêm ${sym} vào rổ tích sản!`, 'success');
      await fetchData(false);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setAddingSymbol(false);
    }
  };

  const handleDeposit = async () => {
    try {
      setDepositing(true);
      await depositSpotUsdt(Number(depositAmount));
      setDepositOpen(false);
      showToast(`Đã nạp $${Number(depositAmount).toFixed(2)} USDT vào quỹ tích sản!`, 'success');
      await fetchData(false);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setDepositing(false);
    }
  };

  const handleResetFresh = () => {
    setConfirmDialog({
      open: true,
      title: 'Khởi động lại quỹ Tích sản Top 10 từ $0?',
      content:
        'Xóa lịch sử Spot cũ và đặt lại tài khoản tích sản Top 10 mới tinh (bắt đầu từ $0, mức mua $2/tài sản/ngày, tự nạp vốn mỗi kỳ). Thao tác không ảnh hưởng tới các Bot Futures hay Exness CFD.',
      confirmText: 'Reset quỹ Spot',
      confirmColor: 'warning',
      onConfirm: async () => {
        try {
          await resetPaperTradeAccount(0, 2, 1, 'spot');
          await updateSpotDcaConfig({
            amountPerCoin: 2,
            frequency: 'DAILY',
            autoFund: true,
            symbols: TOP_10_SYMBOLS
          });
          showToast('Đã khởi tạo lại quỹ Tích sản Top 10 ($2/mã/ngày)!', 'success');
          await fetchData(false);
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });
  };

  const account = data?.account;
  const dcaConfig = data?.dcaConfig || { amountPerCoin: 2, frequency: 'DAILY', autoFund: true };
  const trackedSymbols = data?.trackedSymbols || TOP_10_SYMBOLS;
  const holdings = data?.holdings || [];
  const orders = data?.orders || [];
  const logs = data?.logs || [];
  const livePrices = data?.livePrices || {};
  const catalogMap = Object.fromEntries((data?.catalog || []).map((c) => [c.symbol, c]));
  const holdingMap = Object.fromEntries(holdings.map((h) => [h.symbol, h]));

  // Danh sách hiển thị hợp nhất: toàn bộ mã đang theo dõi + bất kỳ mã nào vẫn còn số dư
  const displaySymbols = Array.from(new Set([...trackedSymbols, ...holdings.map((h) => h.symbol)]));

  const totalContributed = parseFloat(account?.initial_balance || 0);
  const currentEquity = parseFloat(account?.equity || 0);
  const usdtCash = parseFloat(account?.balance || 0);
  const netPnl = currentEquity - totalContributed;
  const netPnlPct = totalContributed > 0 ? (netPnl / totalContributed) * 100 : 0;
  const isProfit = netPnl >= 0;
  const perCycleBudget = Number(dcaConfig.amountPerCoin || 2) * trackedSymbols.length;

  const chartData = (data?.equitySnapshots || []).map((s) => ({
    time: new Date(s.timestamp).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) +
      ' ' +
      new Date(s.timestamp).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    equity: Number(s.equity || 0)
  }));

  return (
    <Box>
      {/* Header + 2 Tabs */}
      <MainCard sx={{ mb: 2.5 }} contentSX={{ pb: '12px !important' }}>
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={1.5}>
          <Box>
            <Typography variant="h4" sx={{ fontWeight: 800 }}>
              Spot Crypto — Tích Sản Top 10 (Auto DCA)
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Thay thế lướt sóng ngắn bằng chiến lược tích sản dài hạn rổ Top 10 Crypto vốn hóa lớn nhất + bộ mô phỏng Backtest lịch sử theo Ngày / Tuần / Tháng.
            </Typography>
          </Box>
          <Tabs
            value={activeTab}
            onChange={(_, v) => setActiveTab(v)}
            textColor="primary"
            indicatorColor="primary"
          >
            <Tab icon={<FundOutlined />} iconPosition="start" label="Quỹ Tích sản Live (Top 10)" />
            <Tab icon={<ExperimentOutlined />} iconPosition="start" label="Mô phỏng Backtest DCA" />
          </Tabs>
        </Stack>
      </MainCard>

      {activeTab === 1 ? (
        <SpotDcaBacktestTab catalog={data?.catalog} />
      ) : loading ? (
        <Box sx={{ py: 8, textAlign: 'center' }}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          {errorMsg && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {errorMsg}
            </Alert>
          )}

          {/* Thanh điều khiển kế hoạch Auto DCA */}
          <MainCard
            sx={{
              mb: 2.5,
              border: `1px solid ${alpha(theme.palette.primary.main, 0.25)}`,
              bgcolor: isDark ? alpha('#0f172a', 0.7) : alpha(theme.palette.primary.lighter || '#eff6ff', 0.45)
            }}
          >
            <Stack
              direction={{ xs: 'column', lg: 'row' }}
              justifyContent="space-between"
              alignItems={{ lg: 'center' }}
              spacing={2}
            >
              <Box>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.75, mb: 0.75 }}>
                  <Chip
                    size="small"
                    color={account?.is_bot_active ? 'success' : 'default'}
                    label={account?.is_bot_active ? 'Auto DCA: ĐANG BẬT' : 'Auto DCA: TẠM DỪNG'}
                    sx={{ fontWeight: 700 }}
                  />
                  <Chip size="small" variant="outlined" label={`$${Number(dcaConfig.amountPerCoin).toFixed(2)} / tài sản`} />
                  <Chip size="small" variant="outlined" label={FREQ_LABELS[dcaConfig.frequency] || dcaConfig.frequency} />
                  <Chip
                    size="small"
                    color="info"
                    variant="outlined"
                    label={dcaConfig.autoFund ? 'Tự nạp vốn mỗi kỳ' : 'Trừ ví USDT sẵn có'}
                  />
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  Không tự cắt lỗ hay chốt non 4.5% như chế độ lướt sóng cũ — gom đều đặn {trackedSymbols.length} mã ({formatUsd(perCycleBudget)}/kỳ) và chỉ bán chốt khi anh tự bấm.
                  {dcaConfig.lastRunAt &&
                    ` • Kỳ mua gần nhất: ${new Date(dcaConfig.lastRunAt).toLocaleString('vi-VN')}`}
                </Typography>
              </Box>

              <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
                <FormControlLabel
                  sx={{ mr: 0.5 }}
                  control={
                    <Switch
                      checked={Boolean(account?.is_bot_active)}
                      disabled={toggling}
                      onChange={handleToggleBot}
                      color="success"
                    />
                  }
                  label={<Typography variant="body2" sx={{ fontWeight: 700 }}>Auto DCA</Typography>}
                />
                <Button
                  variant="contained"
                  startIcon={runningCycle ? <CircularProgress size={15} color="inherit" /> : <ThunderboltOutlined />}
                  disabled={runningCycle}
                  onClick={handleRunCycleNow}
                >
                  Chạy 1 kỳ ngay ({formatUsd(perCycleBudget)})
                </Button>
                <Button variant="outlined" startIcon={<SettingOutlined />} onClick={handleOpenConfig}>
                  Cấu hình DCA
                </Button>
                <Button variant="outlined" startIcon={<WalletOutlined />} onClick={() => setDepositOpen(true)}>
                  Nạp USDT
                </Button>
                <Button variant="outlined" color="warning" startIcon={<ReloadOutlined />} onClick={handleResetFresh}>
                  Reset quỹ
                </Button>
              </Stack>
            </Stack>
          </MainCard>

          {/* 4 Thẻ KPI Tổng quan */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' },
              gap: 2,
              mb: 2.5
            }}
          >
            <Card variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                  TỔNG VỐN ĐÃ GÓP
                </Typography>
                <DollarCircleOutlined style={{ color: theme.palette.primary.main, fontSize: 18 }} />
              </Stack>
              <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5 }}>
                {formatUsd(totalContributed)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Vốn đang mua coin: {formatUsd(account?.total_coin_cost || 0)} • Ví USDT: {formatUsd(usdtCash)}
              </Typography>
            </Card>

            <Card variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                  GIÁ TRỊ DANH MỤC HIỆN TẠI
                </Typography>
                <FundOutlined style={{ color: theme.palette.info.main, fontSize: 18 }} />
              </Stack>
              <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5 }}>
                {formatUsd(currentEquity)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Giá trị Coin hiện tại: {formatUsd(account?.total_coin_value || 0)} ({holdings.length} mã đang giữ)
              </Typography>
            </Card>

            <Card
              variant="outlined"
              sx={{
                p: 2,
                borderRadius: 2,
                borderColor: alpha(isProfit ? theme.palette.success.main : theme.palette.error.main, 0.45),
                bgcolor: alpha(isProfit ? theme.palette.success.main : theme.palette.error.main, 0.06)
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                  LỜI / LỖ TỔNG RÒNG
                </Typography>
                {isProfit ? (
                  <RiseOutlined style={{ color: theme.palette.success.main, fontSize: 18 }} />
                ) : (
                  <FallOutlined style={{ color: theme.palette.error.main, fontSize: 18 }} />
                )}
              </Stack>
              <Typography
                variant="h4"
                sx={{ fontWeight: 800, mt: 0.5, color: isProfit ? 'success.main' : 'error.main' }}
              >
                {isProfit ? '+' : ''}
                {formatUsd(netPnl)} ({isProfit ? '+' : ''}
                {netPnlPct.toFixed(2)}%)
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Chưa chốt: {Number(account?.unrealized_pnl || 0) >= 0 ? '+' : ''}
                {formatUsd(account?.unrealized_pnl || 0)} • Đã chốt: {Number(account?.realized_pnl || 0) >= 0 ? '+' : ''}
                {formatUsd(account?.realized_pnl || 0)}
              </Typography>
            </Card>

            <Card variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                  NGÂN SÁCH MỖI KỲ DCA
                </Typography>
                <ShoppingOutlined style={{ color: theme.palette.warning.main, fontSize: 18 }} />
              </Stack>
              <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5 }}>
                {formatUsd(perCycleBudget)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {trackedSymbols.length} tài sản × ${Number(dcaConfig.amountPerCoin).toFixed(2)}/mã • ≈ {formatUsd(perCycleBudget * 30)}/tháng (nếu mua ngày)
              </Typography>
            </Card>
          </Box>

          {/* Bảng danh mục Rổ Top 10 & Tài sản đang tích lũy */}
          <MainCard
            title={`Danh mục Tích sản Spot (${trackedSymbols.length} mã theo lịch DCA)`}
            secondary={
              <Stack direction="row" spacing={1}>
                {trackedSymbols.length < 10 && (
                  <Button
                    size="small"
                    variant="contained"
                    color="success"
                    onClick={() => handleApplyBasket(TOP_10_SYMBOLS, 'Top 10 Crypto')}
                  >
                    Nạp đủ Top 10
                  </Button>
                )}
                <Button size="small" variant="outlined" onClick={() => handleApplyBasket(TOP_5_SYMBOLS, 'Top 5 Core')}>
                  Rổ Top 5
                </Button>
                <Button size="small" variant="outlined" startIcon={<PlusOutlined />} onClick={() => setAddSymbolOpen(true)}>
                  Thêm coin
                </Button>
              </Stack>
            }
            sx={{ mb: 2.5 }}
          >
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Tài sản</TableCell>
                    <TableCell align="right">Giá trực tiếp</TableCell>
                    <TableCell align="right">Số lượng đang giữ</TableCell>
                    <TableCell align="right">Giá TB mua</TableCell>
                    <TableCell align="right">Tổng vốn mua</TableCell>
                    <TableCell align="right">Giá trị hiện tại</TableCell>
                    <TableCell align="right">Lời / Lỗ</TableCell>
                    <TableCell align="right">Thao tác</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {displaySymbols.map((sym) => {
                    const meta = catalogMap[sym];
                    const h = holdingMap[sym];
                    const liveP = livePrices[sym] || (h ? parseFloat(h.current_price || h.avg_buy_price) : 0);
                    const qty = h ? parseFloat(h.quantity) : 0;
                    const avgP = h ? parseFloat(h.avg_buy_price) : 0;
                    const cost = h ? parseFloat(h.total_cost) : 0;
                    const curVal = qty > 0 ? qty * (liveP || avgP) : 0;
                    const pnl = curVal - cost;
                    const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
                    const inSchedule = trackedSymbols.includes(sym);
                    const busy = actionSymbol === sym;

                    return (
                      <TableRow key={sym} hover>
                        <TableCell>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Box>
                              <Stack direction="row" spacing={0.75} alignItems="center">
                                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                                  {sym.replace('USDT', '')}
                                </Typography>
                                {meta?.rank && (
                                  <Chip size="small" label={`#${meta.rank}`} sx={{ height: 18, fontSize: 10 }} />
                                )}
                                {!inSchedule && (
                                  <Chip size="small" label="Ngoài lịch" color="default" sx={{ height: 18, fontSize: 10 }} />
                                )}
                              </Stack>
                              <Typography variant="caption" color="text.secondary">
                                {meta ? `${meta.name} • ${meta.category}` : sym}
                              </Typography>
                            </Box>
                          </Stack>
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>
                          {formatPrice(liveP)}
                        </TableCell>
                        <TableCell align="right">{qty > 0 ? qty.toFixed(6) : '0'}</TableCell>
                        <TableCell align="right">{avgP > 0 ? formatPrice(avgP) : '—'}</TableCell>
                        <TableCell align="right">{cost > 0 ? formatUsd(cost) : '—'}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>
                          {curVal > 0 ? formatUsd(curVal) : '—'}
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            fontWeight: 700,
                            color: cost === 0 ? 'text.secondary' : pnl >= 0 ? 'success.main' : 'error.main'
                          }}
                        >
                          {cost === 0
                            ? 'Chưa mua'
                            : `${pnl >= 0 ? '+' : ''}${formatUsd(pnl)} (${pnl >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`}
                        </TableCell>
                        <TableCell align="right">
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
                            <Button
                              size="small"
                              variant="outlined"
                              disabled={busy}
                              onClick={() => handleBuySingle(sym)}
                              sx={{ minWidth: 74, py: 0.25 }}
                            >
                              Mua ${Number(dcaConfig.amountPerCoin).toFixed(0)}
                            </Button>
                            {qty > 0 && (
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                disabled={busy}
                                onClick={() => handleSellSingle(sym)}
                                sx={{ minWidth: 58, py: 0.25 }}
                              >
                                Bán
                              </Button>
                            )}
                            {inSchedule && (
                              <Tooltip title="Bỏ khỏi lịch DCA">
                                <IconButton size="small" onClick={() => handleRemoveSymbol(sym)}>
                                  <CloseOutlined style={{ fontSize: 12 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Stack>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </MainCard>

          {/* Biểu đồ Equity Curve Live */}
          {chartData.length > 1 && (
            <MainCard title="Biến động Giá trị Tài sản Spot theo thời gian" sx={{ mb: 2.5 }}>
              <Box sx={{ width: '100%', height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="spotLiveEq" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={theme.palette.primary.main} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={theme.palette.primary.main} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={alpha(theme.palette.divider, 0.5)} />
                    <XAxis dataKey="time" tick={{ fontSize: 11 }} minTickGap={40} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} width={60} />
                    <ChartTooltip formatter={(v) => [formatUsd(v), 'Tổng tài sản']} />
                    <Area
                      type="monotone"
                      dataKey="equity"
                      stroke={theme.palette.primary.main}
                      strokeWidth={2}
                      fill="url(#spotLiveEq)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </Box>
            </MainCard>
          )}

          {/* Lịch sử lệnh DCA & Nhật ký hệ thống */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', lg: '1.2fr 1fr' },
              gap: 2.5
            }}
          >
            <MainCard title={`Lịch sử giao dịch tích sản (${orders.length} lệnh gần nhất)`}>
              <TableContainer sx={{ maxHeight: 320 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Thời gian</TableCell>
                      <TableCell>Mã</TableCell>
                      <TableCell>Loại</TableCell>
                      <TableCell align="right">Giá khớp</TableCell>
                      <TableCell align="right">Giá trị</TableCell>
                      <TableCell>Lý do</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {orders.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                          Chưa có lệnh tích sản nào. Anh có thể bấm "Chạy 1 kỳ ngay" ở trên để bắt đầu gom kỳ đầu tiên.
                        </TableCell>
                      </TableRow>
                    ) : (
                      orders.slice(0, 30).map((o) => (
                        <TableRow key={o.id} hover>
                          <TableCell sx={{ fontSize: 12 }}>
                            {new Date(o.closed_at || o.opened_at).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>{o.symbol.replace('USDT', '')}</TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={o.side}
                              color={o.side === 'BUY' ? 'success' : 'error'}
                              sx={{ height: 20, fontSize: 11 }}
                            />
                          </TableCell>
                          <TableCell align="right">{formatPrice(o.entry_price)}</TableCell>
                          <TableCell align="right">{formatUsd(o.margin)}</TableCell>
                          <TableCell sx={{ fontSize: 11, color: 'text.secondary' }}>{o.exit_reason}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </MainCard>

            <MainCard title="Nhật ký vận hành quỹ Tích sản">
              <Stack spacing={1} sx={{ maxHeight: 320, overflowY: 'auto' }}>
                {logs.length === 0 ? (
                  <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                    Chưa có nhật ký hoạt động.
                  </Typography>
                ) : (
                  logs.map((l) => (
                    <Box
                      key={l.id}
                      sx={{
                        p: 1.25,
                        borderRadius: 1.5,
                        bgcolor: isDark ? alpha('#1e293b', 0.6) : alpha('#f1f5f9', 0.8),
                        borderLeft: `3px solid ${
                          l.level === 'WARN' ? theme.palette.warning.main : theme.palette.primary.main
                        }`
                      }}
                    >
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {new Date(l.created_at).toLocaleString('vi-VN')} • {l.symbol || 'SPOT'}
                      </Typography>
                      <Typography variant="body2">{l.message}</Typography>
                    </Box>
                  ))
                )}
              </Stack>
            </MainCard>
          </Box>
        </>
      )}

      {/* Modal Cấu hình Auto DCA */}
      <Dialog open={configOpen} onClose={() => setConfigOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Cấu hình Tích sản Auto DCA</DialogTitle>
        <DialogContent>
          <Stack spacing={2.25} sx={{ mt: 1 }}>
            <Box>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, display: 'block', mb: 0.75 }}>
                Số tiền mua mỗi tài sản / kỳ (USD)
              </Typography>
              <TextField
                fullWidth
                size="small"
                type="number"
                value={cfgAmount}
                onChange={(e) => setCfgAmount(e.target.value)}
                InputProps={{
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                  inputProps: { min: 0.5, step: 0.5 }
                }}
              />
              <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                {['1', '2', '5', '10'].map((v) => (
                  <Chip
                    key={v}
                    label={`$${v}/mã`}
                    clickable
                    color={String(cfgAmount) === v ? 'primary' : 'default'}
                    onClick={() => setCfgAmount(v)}
                  />
                ))}
              </Stack>
            </Box>

            <Box>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, display: 'block', mb: 0.75 }}>
                Chu kỳ tự động mua
              </Typography>
              <Stack direction="row" spacing={1}>
                {[
                  { key: 'DAILY', label: 'Hàng ngày' },
                  { key: 'WEEKLY', label: 'Hàng tuần' },
                  { key: 'MONTHLY', label: 'Hàng tháng' }
                ].map((f) => (
                  <Button
                    key={f.key}
                    fullWidth
                    size="small"
                    variant={cfgFreq === f.key ? 'contained' : 'outlined'}
                    onClick={() => setCfgFreq(f.key)}
                  >
                    {f.label}
                  </Button>
                ))}
              </Stack>
            </Box>

            <FormControlLabel
              control={<Switch checked={cfgAutoFund} onChange={(e) => setCfgAutoFund(e.target.checked)} />}
              label={
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    Tự động nạp vốn mỗi kỳ (Auto-Fund)
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Mô phỏng ngoài đời thật: đến kỳ tự trích tiền góp thêm vào tổng vốn để mua đều không bị đứt quãng. Tắt đi nếu chỉ muốn trừ dần ví USDT có sẵn.
                  </Typography>
                </Box>
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfigOpen(false)}>Hủy</Button>
          <Button variant="contained" disabled={savingConfig} onClick={handleSaveConfig}>
            {savingConfig ? 'Đang lưu...' : 'Lưu cấu hình'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal Nạp USDT */}
      <Dialog open={depositOpen} onClose={() => setDepositOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Nạp thêm USDT vào quỹ Spot</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Số tiền USDT nạp thêm"
            type="number"
            value={depositAmount}
            onChange={(e) => setDepositAmount(e.target.value)}
            InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
          />
          <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
            {['20', '50', '100', '500'].map((v) => (
              <Chip key={v} label={`+$${v}`} clickable onClick={() => setDepositAmount(v)} />
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDepositOpen(false)}>Hủy</Button>
          <Button variant="contained" disabled={depositing} onClick={handleDeposit}>
            Nạp ngay
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal Thêm coin */}
      <Dialog open={addSymbolOpen} onClose={() => setAddSymbolOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Thêm tài sản vào rổ tích sản</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Mã coin trên Binance (VD: SUI, TON, PAXG, ARB)"
            value={inputSymbol}
            onChange={(e) => setInputSymbol(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddSymbol();
            }}
          />
          <Stack direction="row" spacing={0.75} sx={{ mt: 1.5, flexWrap: 'wrap', gap: 0.75 }}>
            {['SUIUSDT', 'TONUSDT', 'PAXGUSDT', 'NEARUSDT', 'DOTUSDT'].map((sym) => (
              <Chip
                key={sym}
                size="small"
                label={sym.replace('USDT', '')}
                clickable
                onClick={() => setInputSymbol(sym)}
              />
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddSymbolOpen(false)}>Hủy</Button>
          <Button variant="contained" disabled={addingSymbol} onClick={handleAddSymbol}>
            Thêm mã
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog Xác nhận */}
      <Dialog open={confirmDialog.open} onClose={() => setConfirmDialog((p) => ({ ...p, open: false }))} maxWidth="xs" fullWidth>
        <DialogTitle>{confirmDialog.title}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{confirmDialog.content}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDialog((p) => ({ ...p, open: false }))}>Hủy</Button>
          <Button
            variant="contained"
            color={confirmDialog.confirmColor || 'primary'}
            onClick={async () => {
              const fn = confirmDialog.onConfirm;
              setConfirmDialog((p) => ({ ...p, open: false }));
              if (fn) await fn();
            }}
          >
            {confirmDialog.confirmText}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Snackbar thông báo */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar((p) => ({ ...p, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          severity={snackbar.severity}
          variant="filled"
          onClose={() => setSnackbar((p) => ({ ...p, open: false }))}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
