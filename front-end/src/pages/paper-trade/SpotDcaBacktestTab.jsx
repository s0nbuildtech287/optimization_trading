import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Card,
  Typography,
  Button,
  Chip,
  Stack,
  TextField,
  InputAdornment,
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
  Divider,
  useTheme,
  alpha
} from '@mui/material';
import {
  PlayCircleOutlined,
  RiseOutlined,
  FallOutlined,
  CalendarOutlined,
  DollarCircleOutlined,
  FundOutlined,
  SafetyOutlined
} from '@ant-design/icons';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
  CartesianGrid,
  Legend
} from 'recharts';

import MainCard from 'components/MainCard';
import { runSpotDcaBacktest } from 'api/paperTrade';

const TOP_10_DEFAULT = [
  { symbol: 'BTCUSDT', coin: 'BTC', name: 'Bitcoin', rank: 1 },
  { symbol: 'ETHUSDT', coin: 'ETH', name: 'Ethereum', rank: 2 },
  { symbol: 'BNBUSDT', coin: 'BNB', name: 'BNB', rank: 3 },
  { symbol: 'SOLUSDT', coin: 'SOL', name: 'Solana', rank: 4 },
  { symbol: 'XRPUSDT', coin: 'XRP', name: 'XRP', rank: 5 },
  { symbol: 'ADAUSDT', coin: 'ADA', name: 'Cardano', rank: 6 },
  { symbol: 'DOGEUSDT', coin: 'DOGE', name: 'Dogecoin', rank: 7 },
  { symbol: 'TRXUSDT', coin: 'TRX', name: 'TRON', rank: 8 },
  { symbol: 'LINKUSDT', coin: 'LINK', name: 'Chainlink', rank: 9 },
  { symbol: 'AVAXUSDT', coin: 'AVAX', name: 'Avalanche', rank: 10 }
];

const TOP_5_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT'];
const CORE_2_SYMBOLS = ['BTCUSDT', 'ETHUSDT'];

function getIsoDateOffset(daysAgo) {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function formatUsd(val) {
  const num = Number(val || 0);
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function SpotDcaBacktestTab({ catalog = TOP_10_DEFAULT }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const coins = catalog && catalog.length > 0 ? catalog : TOP_10_DEFAULT;

  const [selectedSymbols, setSelectedSymbols] = useState(coins.map((c) => c.symbol));
  const [amountPerSymbol, setAmountPerSymbol] = useState('2');
  const [frequency, setFrequency] = useState('DAILY');
  const [startDate, setStartDate] = useState(getIsoDateOffset(365));
  const [endDate, setEndDate] = useState(getIsoDateOffset(0));
  const [activeRangePreset, setActiveRangePreset] = useState('1y');
  const [includeFee, setIncludeFee] = useState(true);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState(null);

  const executeBacktest = useCallback(
    async (overrides = {}) => {
      const syms = overrides.symbols || selectedSymbols;
      if (!syms || syms.length === 0) {
        setErrorMsg('Vui lòng chọn ít nhất 1 tài sản trong rổ để chạy mô phỏng.');
        return;
      }
      try {
        setLoading(true);
        setErrorMsg('');
        const data = await runSpotDcaBacktest({
          symbols: syms,
          amountPerSymbol: Number(overrides.amountPerSymbol ?? amountPerSymbol) || 2,
          frequency: overrides.frequency || frequency,
          startDate: overrides.startDate || startDate,
          endDate: overrides.endDate || endDate,
          includeFee: overrides.includeFee !== undefined ? overrides.includeFee : includeFee
        });
        setResult(data);
      } catch (err) {
        setErrorMsg(err.message || 'Lỗi khi chạy mô phỏng DCA');
      } finally {
        setLoading(false);
      }
    },
    [selectedSymbols, amountPerSymbol, frequency, startDate, endDate, includeFee]
  );

  // Tự chạy mô phỏng mặc định (Top 10, $2/mã/ngày, 1 năm) ngay khi mở tab
  useEffect(() => {
    executeBacktest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRangePreset = (presetKey, days) => {
    const newStart = getIsoDateOffset(days);
    const newEnd = getIsoDateOffset(0);
    setActiveRangePreset(presetKey);
    setStartDate(newStart);
    setEndDate(newEnd);
    executeBacktest({ startDate: newStart, endDate: newEnd });
  };

  const toggleSymbol = (sym) => {
    setSelectedSymbols((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]
    );
  };

  const amtNum = Math.max(0.5, Number(amountPerSymbol) || 2);
  const perCycleUsd = amtNum * selectedSymbols.length;

  const summary = result?.summary;
  const isProfit = (summary?.totalPnlUsd || 0) >= 0;

  return (
    <Box>
      {/* Khối điều khiển thông số Backtest */}
      <MainCard
        sx={{
          mb: 2.5,
          border: `1px solid ${alpha(theme.palette.primary.main, 0.2)}`,
          bgcolor: isDark ? alpha('#111827', 0.65) : '#ffffff'
        }}
      >
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={1.5} sx={{ mb: 2 }}>
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 700 }}>
              Mô phỏng Tích sản DCA Lịch sử (Dữ liệu thật Binance Spot)
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Kiểm chứng nếu kiên trì mua đều đặn mỗi ngày / mỗi tuần / mỗi tháng từ ngày chọn đến hiện tại thì tổng vốn và lời lỗ thực tế ra sao.
            </Typography>
          </Box>
          <Button
            variant="contained"
            size="large"
            startIcon={loading ? <CircularProgress size={16} color="inherit" /> : <PlayCircleOutlined />}
            disabled={loading}
            onClick={() => executeBacktest()}
            sx={{ minWidth: 190, fontWeight: 700 }}
          >
            {loading ? 'Đang tính toán...' : 'Chạy mô phỏng'}
          </Button>
        </Stack>

        {/* Hàng 1: Chu kỳ + Số tiền/mã + Phí sàn */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1.1fr 1.2fr 1.3fr' },
            gap: 2,
            mb: 2
          }}
        >
          {/* Chu kỳ mua */}
          <Card variant="outlined" sx={{ p: 1.75, borderRadius: 2 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, display: 'block', mb: 1 }}>
              1. CHU KỲ MUA ĐỊNH KỲ
            </Typography>
            <Stack direction="row" spacing={1}>
              {[
                { key: 'DAILY', label: 'Hàng ngày' },
                { key: 'WEEKLY', label: 'Hàng tuần' },
                { key: 'MONTHLY', label: 'Hàng tháng' }
              ].map((item) => (
                <Button
                  key={item.key}
                  fullWidth
                  size="small"
                  variant={frequency === item.key ? 'contained' : 'outlined'}
                  onClick={() => {
                    setFrequency(item.key);
                    executeBacktest({ frequency: item.key });
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </Stack>
          </Card>

          {/* Số tiền mỗi mã */}
          <Card variant="outlined" sx={{ p: 1.75, borderRadius: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                2. SỐ TIỀN / MỖI TÀI SẢN / KỲ
              </Typography>
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={`${selectedSymbols.length} mã × $${amtNum} = $${perCycleUsd.toFixed(0)}/kỳ`}
              />
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField
                size="small"
                type="number"
                value={amountPerSymbol}
                onChange={(e) => setAmountPerSymbol(e.target.value)}
                InputProps={{
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                  inputProps: { min: 0.5, step: 0.5 }
                }}
                sx={{ width: 110 }}
              />
              {['1', '2', '5', '10'].map((preset) => (
                <Chip
                  key={preset}
                  label={`$${preset}`}
                  clickable
                  color={String(amountPerSymbol) === preset ? 'primary' : 'default'}
                  variant={String(amountPerSymbol) === preset ? 'filled' : 'outlined'}
                  onClick={() => {
                    setAmountPerSymbol(preset);
                    executeBacktest({ amountPerSymbol: Number(preset) });
                  }}
                />
              ))}
            </Stack>
          </Card>

          {/* Khoảng thời gian */}
          <Card variant="outlined" sx={{ p: 1.75, borderRadius: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                3. KHOẢNG THỜI GIAN TÍCH SẢN
              </Typography>
              <FormControlLabel
                sx={{ m: 0 }}
                control={<Switch size="small" checked={includeFee} onChange={(e) => setIncludeFee(e.target.checked)} />}
                label={<Typography variant="caption">Phí Spot 0.1%</Typography>}
              />
            </Stack>
            <Stack direction="row" spacing={0.75} sx={{ mb: 1, flexWrap: 'wrap', gap: 0.5 }}>
              {[
                { key: '6m', label: '6 tháng', days: 180 },
                { key: '1y', label: '1 năm', days: 365 },
                { key: '2y', label: '2 năm', days: 730 },
                { key: '3y', label: '3 năm', days: 1095 },
                { key: '4y', label: '4 năm', days: 1460 }
              ].map((p) => (
                <Chip
                  key={p.key}
                  size="small"
                  label={p.label}
                  clickable
                  color={activeRangePreset === p.key ? 'primary' : 'default'}
                  variant={activeRangePreset === p.key ? 'filled' : 'outlined'}
                  onClick={() => handleRangePreset(p.key, p.days)}
                />
              ))}
            </Stack>
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="date"
                label="Từ ngày"
                value={startDate}
                onChange={(e) => {
                  setActiveRangePreset('custom');
                  setStartDate(e.target.value);
                }}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
              <TextField
                size="small"
                type="date"
                label="Đến ngày"
                value={endDate}
                onChange={(e) => {
                  setActiveRangePreset('custom');
                  setEndDate(e.target.value);
                }}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
            </Stack>
          </Card>
        </Box>

        {/* Hàng 2: Chọn rổ tài sản Top 10 */}
        <Box>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1, flexWrap: 'wrap', gap: 0.75 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
              4. CHỌN RỔ TÀI SẢN ({selectedSymbols.length}/{coins.length} MÃ):
            </Typography>
            <Button
              size="small"
              variant="text"
              onClick={() => setSelectedSymbols(coins.map((c) => c.symbol))}
            >
              Chọn đủ Top 10
            </Button>
            <Button size="small" variant="text" onClick={() => setSelectedSymbols([...TOP_5_SYMBOLS])}>
              Top 5 Core
            </Button>
            <Button size="small" variant="text" onClick={() => setSelectedSymbols([...CORE_2_SYMBOLS])}>
              Chỉ BTC + ETH
            </Button>
          </Stack>
          <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', gap: 0.75 }}>
            {coins.map((c) => {
              const checked = selectedSymbols.includes(c.symbol);
              return (
                <Chip
                  key={c.symbol}
                  label={`#${c.rank} ${c.coin}`}
                  clickable
                  color={checked ? 'primary' : 'default'}
                  variant={checked ? 'filled' : 'outlined'}
                  onClick={() => toggleSymbol(c.symbol)}
                />
              );
            })}
          </Stack>
        </Box>
      </MainCard>

      {errorMsg && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMsg}
        </Alert>
      )}

      {loading && !result && (
        <Box sx={{ py: 8, textAlign: 'center' }}>
          <CircularProgress />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            Đang tải lịch sử giá D1 từ Binance cho rổ Top 10...
          </Typography>
        </Box>
      )}

      {summary && (
        <>
          {/* 4 Thẻ KPI Tổng kết */}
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
                {formatUsd(summary.totalInvested)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {summary.buyEvents} kỳ mua ({summary.startDate} → {summary.endDate}) • Phí: {formatUsd(summary.totalFeeUsd)}
              </Typography>
            </Card>

            <Card variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                  GIÁ TRỊ DANH MỤC CUỐI KỲ
                </Typography>
                <FundOutlined style={{ color: theme.palette.info.main, fontSize: 18 }} />
              </Stack>
              <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5 }}>
                {formatUsd(summary.finalValue)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Rổ {summary.symbolsCount} tài sản × ${summary.amountPerSymbol}/kỳ ({summary.frequency})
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
                  TỔNG LỜI / LỖ RÒNG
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
                {formatUsd(summary.totalPnlUsd)} ({isProfit ? '+' : ''}
                {summary.totalPnlPct}%)
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {isProfit ? 'Vượt trên vốn gốc tích lũy' : 'Đang âm tạm thời so với vốn góp'}
              </Typography>
            </Card>

            <Card variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                  SỤT GIẢM SÂU NHẤT (MAX DD)
                </Typography>
                <SafetyOutlined style={{ color: theme.palette.warning.main, fontSize: 18 }} />
              </Stack>
              <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5, color: 'warning.main' }}>
                -{summary.maxDrawdownPct}%
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Khỏe nhất: {summary.bestCoin ? `${summary.bestCoin.coin} (${summary.bestCoin.pnlPct >= 0 ? '+' : ''}${summary.bestCoin.pnlPct}%)` : '—'} • Yếu nhất:{' '}
                {summary.worstCoin ? `${summary.worstCoin.coin} (${summary.worstCoin.pnlPct >= 0 ? '+' : ''}${summary.worstCoin.pnlPct}%)` : '—'}
              </Typography>
            </Card>
          </Box>

          {/* Biểu đồ Vốn gốc đã góp vs Giá trị danh mục thực tế */}
          <MainCard title="Đường cong Tích sản: Vốn gốc đã góp vs Giá trị tài sản thực tế" sx={{ mb: 2.5 }}>
            <Box sx={{ width: '100%', height: 340 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={result.equityCurve} margin={{ top: 10, right: 20, left: 5, bottom: 5 }}>
                  <defs>
                    <linearGradient id="dcaValueGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={isProfit ? '#10b981' : '#ef4444'} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={isProfit ? '#10b981' : '#ef4444'} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={alpha(theme.palette.divider, 0.5)} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={35} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} width={68} />
                  <ChartTooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#1e293b' : '#ffffff',
                      borderColor: theme.palette.divider,
                      borderRadius: 8
                    }}
                    formatter={(value, name) => [formatUsd(value), name]}
                    labelFormatter={(label) => `Ngày ${label}`}
                  />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="invested"
                    name="Tổng vốn đã góp"
                    stroke="#64748b"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    fill="transparent"
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    name="Giá trị danh mục"
                    stroke={isProfit ? '#10b981' : '#ef4444'}
                    strokeWidth={2.5}
                    fill="url(#dcaValueGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </Box>
          </MainCard>

          {/* So sánh Hàng ngày vs Hàng tuần vs Hàng tháng (cùng tổng ngân sách tương đương) */}
          {Array.isArray(result.frequencyComparison) && result.frequencyComparison.length > 0 && (
            <MainCard
              title="So sánh 3 tần suất DCA (Cùng mức ngân sách quy đổi trong giai đoạn đã chọn)"
              sx={{ mb: 2.5 }}
            >
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
                  gap: 2
                }}
              >
                {result.frequencyComparison.map((cmp) => {
                  const active = cmp.key === frequency;
                  const pos = cmp.totalPnlUsd >= 0;
                  return (
                    <Card
                      key={cmp.key}
                      variant="outlined"
                      onClick={() => {
                        setFrequency(cmp.key);
                        executeBacktest({ frequency: cmp.key });
                      }}
                      sx={{
                        p: 2,
                        borderRadius: 2,
                        cursor: 'pointer',
                        borderWidth: active ? 2 : 1,
                        borderColor: active ? theme.palette.primary.main : theme.palette.divider,
                        bgcolor: active ? alpha(theme.palette.primary.main, 0.06) : 'transparent'
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <CalendarOutlined />
                          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                            {cmp.label}
                          </Typography>
                        </Stack>
                        {active && <Chip size="small" label="Đang chọn" color="primary" />}
                      </Stack>
                      <Typography variant="body2" color="text.secondary">
                        Mỗi kỳ: ${cmp.amountPerSymbol}/mã • {cmp.buyEvents} lần mua
                      </Typography>
                      <Divider sx={{ my: 1 }} />
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" color="text.secondary">
                          Vốn góp:
                        </Typography>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {formatUsd(cmp.totalInvested)}
                        </Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.5 }}>
                        <Typography variant="body2" color="text.secondary">
                          Giá trị cuối kỳ:
                        </Typography>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {formatUsd(cmp.finalValue)}
                        </Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.5 }}>
                        <Typography variant="body2" color="text.secondary">
                          Lời / Lỗ:
                        </Typography>
                        <Typography
                          variant="body2"
                          sx={{ fontWeight: 800, color: pos ? 'success.main' : 'error.main' }}
                        >
                          {pos ? '+' : ''}
                          {formatUsd(cmp.totalPnlUsd)} ({pos ? '+' : ''}
                          {cmp.totalPnlPct}%)
                        </Typography>
                      </Stack>
                    </Card>
                  );
                })}
              </Box>
            </MainCard>
          )}

          {/* Bảng chi tiết hiệu suất từng mã trong rổ */}
          <MainCard title="Chi tiết Lời / Lỗ từng tài sản trong rổ tích sản">
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Tài sản</TableCell>
                    <TableCell align="right">Số lần mua</TableCell>
                    <TableCell align="right">Tổng vốn mua</TableCell>
                    <TableCell align="right">Giá TB mua</TableCell>
                    <TableCell align="right">Giá cuối kỳ</TableCell>
                    <TableCell align="right">Số lượng coin</TableCell>
                    <TableCell align="right">Giá trị hiện tại</TableCell>
                    <TableCell align="right">Lời / Lỗ</TableCell>
                    <TableCell align="right">Tỷ trọng</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(result.perCoin || []).map((row) => {
                    const rowPos = row.pnlUsd >= 0;
                    return (
                      <TableRow key={row.symbol} hover>
                        <TableCell>
                          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                            {row.coin}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {row.name} • {row.category}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">{row.buysCount}</TableCell>
                        <TableCell align="right">{formatUsd(row.totalInvested)}</TableCell>
                        <TableCell align="right">${row.avgBuyPrice.toLocaleString('en-US')}</TableCell>
                        <TableCell align="right">${row.latestPrice.toLocaleString('en-US')}</TableCell>
                        <TableCell align="right">{row.totalQty}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>
                          {formatUsd(row.currentValue)}
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{ fontWeight: 700, color: rowPos ? 'success.main' : 'error.main' }}
                        >
                          {rowPos ? '+' : ''}
                          {formatUsd(row.pnlUsd)} ({rowPos ? '+' : ''}
                          {row.pnlPct}%)
                        </TableCell>
                        <TableCell align="right">{row.weightPct}%</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
            <Alert severity="info" sx={{ mt: 2 }}>
              Giả định mô phỏng: Khớp lệnh tại giá đóng cửa nến Ngày (D1) trên Binance Spot, có trừ phí giao dịch {summary.feeRatePct}%/lệnh (chưa tính trượt giá khi thị trường biến động mạnh). Kết quả lịch sử chỉ dùng để nghiên cứu chiến lược tích sản và không đảm bảo lợi nhuận tương lai.
            </Alert>
          </MainCard>
        </>
      )}
    </Box>
  );
}
