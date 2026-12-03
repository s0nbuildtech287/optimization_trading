import React, { useState } from 'react';
import {
  Box,
  Card,
  Typography,
  Button,
  Chip,
  Stack,
  Grid,
  Switch,
  Divider,
  LinearProgress,
  Alert,
  useTheme,
  alpha
} from '@mui/material';
import {
  CheckCircleOutlined,
  BookOutlined,
  ArrowRightOutlined,
  LineChartOutlined
} from '@ant-design/icons';

function CandlestickSvgGuide({ isDark }) {
  const txt = isDark ? '#cbd5e1' : '#334155';
  const muted = isDark ? '#94a3b8' : '#64748b';
  const bg = isDark ? '#0f172a' : '#f8fafc';
  const border = isDark ? '#1e293b' : '#e2e8f0';

  return (
    <Box sx={{ p: 2, borderRadius: 2, bgcolor: bg, border: `1px solid ${border}`, overflowX: 'auto' }}>
      <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 1.5 }}>
        MINH HỌA 4 DẠNG NẾN QUAN TRỌNG NHẤT (NẾN XANH = GIÁ TĂNG • NẾN ĐỎ = GIÁ GIẢM)
      </Typography>
      <svg viewBox="0 0 680 185" width="100%" style={{ minWidth: 520, display: 'block' }}>
        {/* 1. Nến Xanh Tăng */}
        <g transform="translate(20, 10)">
          <line x1="55" y1="15" x2="55" y2="125" stroke="#10b981" strokeWidth="3" />
          <rect x="40" y="38" width="30" height="62" rx="3" fill="#10b981" />
          <text x="80" y="22" fill={muted} fontSize="10">Giá cao nhất (Râu trên)</text>
          <text x="80" y="44" fill="#10b981" fontSize="10" fontWeight="700">Giá đóng cửa</text>
          <text x="80" y="100" fill={txt} fontSize="10">Giá mở cửa</text>
          <text x="80" y="124" fill={muted} fontSize="10">Giá thấp nhất (Râu dưới)</text>
          <text x="55" y="152" textAnchor="middle" fill={txt} fontSize="11" fontWeight="700">Nến Tăng</text>
          <text x="55" y="167" textAnchor="middle" fill={muted} fontSize="10">Phe mua thắng</text>
        </g>

        {/* 2. Nến Đỏ Giảm */}
        <g transform="translate(215, 10)">
          <line x1="45" y1="15" x2="45" y2="125" stroke="#ef4444" strokeWidth="3" />
          <rect x="30" y="38" width="30" height="62" rx="3" fill="#ef4444" />
          <text x="70" y="44" fill={txt} fontSize="10">Giá mở cửa</text>
          <text x="70" y="100" fill="#ef4444" fontSize="10" fontWeight="700">Giá đóng cửa</text>
          <text x="45" y="152" textAnchor="middle" fill={txt} fontSize="11" fontWeight="700">Nến Giảm</text>
          <text x="45" y="167" textAnchor="middle" fill={muted} fontSize="10">Phe bán thắng</text>
        </g>

        {/* 3. Pin Bar Rút chân */}
        <g transform="translate(380, 10)">
          <line x1="45" y1="22" x2="45" y2="128" stroke="#10b981" strokeWidth="3" />
          <rect x="31" y="28" width="28" height="22" rx="3" fill="#10b981" />
          <text x="68" y="42" fill="#10b981" fontSize="10" fontWeight="700">Thân nhỏ ở trên</text>
          <text x="68" y="98" fill={muted} fontSize="10">Râu dưới rất dài</text>
          <text x="68" y="112" fill={muted} fontSize="10">(lực mua kéo bật lên)</text>
          <text x="45" y="152" textAnchor="middle" fill={txt} fontSize="11" fontWeight="700">Pin Bar (Rút chân)</text>
          <text x="45" y="167" textAnchor="middle" fill={muted} fontSize="10">Hay báo đảo chiều</text>
        </g>

        {/* 4. Doji Giằng co */}
        <g transform="translate(555, 10)">
          <line x1="45" y1="25" x2="45" y2="120" stroke="#f59e0b" strokeWidth="3" />
          <rect x="30" y="70" width="30" height="5" rx="2" fill="#f59e0b" />
          <text x="45" y="152" textAnchor="middle" fill={txt} fontSize="11" fontWeight="700">Nến Doji</text>
          <text x="45" y="167" textAnchor="middle" fill={muted} fontSize="10">Mua & bán giằng co</text>
        </g>
      </svg>
    </Box>
  );
}

function SupportResistanceSvg({ isDark }) {
  const txt = isDark ? '#cbd5e1' : '#334155';
  const bg = isDark ? '#0f172a' : '#f8fafc';
  const border = isDark ? '#1e293b' : '#e2e8f0';

  return (
    <Box sx={{ p: 2, borderRadius: 2, bgcolor: bg, border: `1px solid ${border}` }}>
      <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 1 }}>
        MINH HỌA HỖ TRỢ (SÀN ĐỠ GIÁ) & KHÁNG CỰ (TRẦN CHẶN GIÁ)
      </Typography>
      <svg viewBox="0 0 600 165" width="100%" style={{ display: 'block' }}>
        {/* Resistance zone */}
        <rect x="20" y="20" width="560" height="18" fill="#ef444422" />
        <line x1="20" y1="29" x2="580" y2="29" stroke="#ef4444" strokeWidth="2" strokeDasharray="6 4" />
        <text x="30" y="15" fill="#ef4444" fontSize="11" fontWeight="700">KHÁNG CỰ (Trần giá — hay bị bán dội xuống)</text>

        {/* Support zone */}
        <rect x="20" y="122" width="560" height="18" fill="#10b98122" />
        <line x1="20" y1="131" x2="580" y2="131" stroke="#10b981" strokeWidth="2" strokeDasharray="6 4" />
        <text x="30" y="156" fill="#10b981" fontSize="11" fontWeight="700">HỖ TRỢ (Sàn giá — hay có lực mua bật lên)</text>

        {/* Zigzag price */}
        <polyline
          points="40,115 110,33 200,127 295,31 385,129 480,35 545,92"
          fill="none"
          stroke={txt}
          strokeWidth="2.5"
        />
        <circle cx="200" cy="127" r="6" fill="#10b981" />
        <text x="200" y="114" textAnchor="middle" fill="#10b981" fontSize="10" fontWeight="700">Vùng canh BUY</text>
        <circle cx="295" cy="31" r="6" fill="#ef4444" />
        <text x="295" y="51" textAnchor="middle" fill="#ef4444" fontSize="10" fontWeight="700">Vùng canh SELL</text>
        <circle cx="385" cy="129" r="6" fill="#10b981" />
        <text x="385" y="114" textAnchor="middle" fill="#10b981" fontSize="10" fontWeight="700">Vùng canh BUY</text>
      </svg>
    </Box>
  );
}

const LESSONS = [
  {
    id: 1,
    title: 'Bài 1: Đọc hiểu cây nến Nhật',
    subtitle: 'Thân nến, râu nến, Pin Bar, Doji là gì?',
    duration: '2 phút'
  },
  {
    id: 2,
    title: 'Bài 2: BUY, SELL, 0.01 Lot, SL & TP',
    subtitle: 'Hiểu rõ tiền lãi/lỗ thật với vốn $200',
    duration: '3 phút'
  },
  {
    id: 3,
    title: 'Bài 3: Xu hướng & Đường EMA',
    subtitle: 'Đừng bao giờ đánh ngược chiều con sóng lớn',
    duration: '2 phút'
  },
  {
    id: 4,
    title: 'Bài 4: Hỗ trợ (Sàn) & Kháng cự (Trần)',
    subtitle: 'Tránh mua ngay đỉnh, tránh bán ngay đáy',
    duration: '2 phút'
  },
  {
    id: 5,
    title: 'Bài 5: 4 Chiến lược giao dịch chính',
    subtitle: 'Chọn chiến lược để học & cho Bot tự chạy',
    duration: '3 phút'
  },
  {
    id: 6,
    title: 'Bài 6: Giữ tiền với $200 (0.01 Lot)',
    subtitle: 'Tỷ lệ 1 ăn 2 (R:R) & cảnh báo giờ tin Mỹ',
    duration: '2 phút'
  }
];

export default function CfdAcademyTab({
  strategies = [],
  enabledStrategies = [],
  onToggleStrategy,
  onPracticeOnChart
}) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [activeLessonId, setActiveLessonId] = useState(1);
  const [completedIds, setCompletedIds] = useState(() => {
    try {
      const saved = localStorage.getItem('cfd_academy_completed');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const toggleCompleted = (id) => {
    const next = completedIds.includes(id)
      ? completedIds.filter((x) => x !== id)
      : [...completedIds, id];
    setCompletedIds(next);
    try {
      localStorage.setItem('cfd_academy_completed', JSON.stringify(next));
    } catch (e) {
      // ignore
    }
  };

  const progressPct = Math.round((completedIds.length / LESSONS.length) * 100);
  const isDone = completedIds.includes(activeLessonId);

  return (
    <Box>
      {/* PROGRESS HEADER */}
      <Card variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1}>
          <Stack direction="row" spacing={1} alignItems="center">
            <BookOutlined style={{ fontSize: 18, color: theme.palette.primary.main }} />
            <Typography variant="h5" fontWeight={700}>
              Lộ trình học từ số 0 — Vừa đọc vừa thực hành trên Demo $200
            </Typography>
          </Stack>
          <Chip
            color={completedIds.length === LESSONS.length ? 'success' : 'primary'}
            label={`Hoàn thành ${completedIds.length}/${LESSONS.length} bài (${progressPct}%)`}
            size="small"
          />
        </Stack>
        <LinearProgress variant="determinate" value={progressPct} sx={{ mt: 1.5, height: 7, borderRadius: 4 }} />
      </Card>

      <Grid container spacing={2}>
        {/* LESSON LIST */}
        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={1}>
            {LESSONS.map((lesson) => {
              const selected = lesson.id === activeLessonId;
              const done = completedIds.includes(lesson.id);
              return (
                <Card
                  key={lesson.id}
                  variant="outlined"
                  onClick={() => setActiveLessonId(lesson.id)}
                  sx={{
                    p: 1.6,
                    cursor: 'pointer',
                    borderColor: selected ? theme.palette.primary.main : 'divider',
                    borderWidth: selected ? 2 : 1,
                    bgcolor: selected ? alpha(theme.palette.primary.main, isDark ? 0.12 : 0.05) : 'background.paper',
                    '&:hover': { borderColor: theme.palette.primary.main }
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700}>
                        {lesson.title}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.3 }}>
                        {lesson.subtitle}
                      </Typography>
                    </Box>
                    {done ? (
                      <CheckCircleOutlined style={{ color: '#10b981', fontSize: 18, marginTop: 2 }} />
                    ) : (
                      <Chip label={lesson.duration} size="small" variant="outlined" sx={{ height: 20, fontSize: 10 }} />
                    )}
                  </Stack>
                </Card>
              );
            })}
          </Stack>
        </Grid>

        {/* LESSON CONTENT */}
        <Grid size={{ xs: 12, md: 8 }}>
          <Card variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
            {activeLessonId === 1 && (
              <Stack spacing={2}>
                <Typography variant="h4" fontWeight={700}>
                  Bài 1: Đọc hiểu 1 cây nến Nhật (Candlestick)
                </Typography>
                <Typography variant="body1" color="text.secondary" sx={{ lineHeight: 1.7 }}>
                  Mỗi cây nến trên biểu đồ kể lại cuộc giằng co giữa Phe Mua và Phe Bán trong đúng 1 khoảng thời gian (ví dụ khung M15 thì 1 cây nến = 15 phút, khung H1 = 1 tiếng).
                </Typography>
                <CandlestickSvgGuide isDark={isDark} />
                <Stack spacing={1}>
                  <Typography variant="body2">• Thân nến dài màu xanh: Phe mua kiểm soát hoàn toàn, giá đóng cửa cao hơn nhiều so với lúc mở cửa.</Typography>
                  <Typography variant="body2">• Râu nến dài: Thể hiện giá từng chạy tới đó nhưng bị phe đối diện đẩy ngược lại (tín hiệu từ chối giá rất quan trọng).</Typography>
                  <Typography variant="body2">• Mẹo thực hành ngay: Ở Tab 1, anh chỉ cần di chuột lên bất kỳ cây nến nào trên biểu đồ, hệ thống sẽ tự động dịch cây nến đó sang tiếng Việt cho anh đọc!</Typography>
                </Stack>
                <Box>
                  <Button
                    variant="contained"
                    startIcon={<LineChartOutlined />}
                    onClick={() => onPracticeOnChart({ showEma: false, showSR: false, showMarkers: false })}
                  >
                    Mở biểu đồ nến sạch để di chuột thực hành
                  </Button>
                </Box>
              </Stack>
            )}

            {activeLessonId === 2 && (
              <Stack spacing={2}>
                <Typography variant="h4" fontWeight={700}>
                  Bài 2: BUY, SELL, 0.01 Lot, Spread, SL & TP
                </Typography>
                <Typography variant="body1" color="text.secondary" sx={{ lineHeight: 1.7 }}>
                  Giao dịch CFD (như XAUUSD trên Exness) là dự đoán giá sẽ tăng hay giảm — anh không cần mua vàng thật cất két.
                </Typography>
                <Grid container spacing={1.5}>
                  {[
                    ['BUY (Mua lên)', 'Anh dự đoán giá sẽ TĂNG. Giá tăng thì lời, giảm thì lỗ.'],
                    ['SELL (Bán xuống)', 'Anh dự đoán giá sẽ GIẢM. Giá giảm thì lời, tăng thì lỗ.'],
                    ['0.01 Lot (Khối lượng nhỏ nhất)', 'Với Vàng (XAUUSD), 0.01 Lot = 1 ounce vàng. Giá vàng nhích 1 USD (vd 3660 → 3661) thì anh lời/lỗ đúng $1.00. Với EURUSD/GBPUSD thì chạy 10 pips = $1.00.'],
                    ['Spread (Phí chênh lệch)', 'Chênh lệch giữa giá Mua và giá Bán của sàn. Vì có Spread nên vừa bấm vào lệnh, tài khoản sẽ âm nhẹ khoảng -$0.15 đến -$0.25 rồi mới chạy tiếp.'],
                    ['Stop Loss (SL - Cắt lỗ)', 'Mức giá tự động thoát lệnh để bảo vệ túi tiền nếu mình đoán sai. Tuyệt đối không bao giờ bỏ SL.'],
                    ['Take Profit (TP - Chốt lời)', 'Mức giá tự động thu tiền lời khi giá chạy đúng hướng.']
                  ].map(([k, v]) => (
                    <Grid key={k} size={{ xs: 12, sm: 6 }}>
                      <Box sx={{ p: 1.5, borderRadius: 1.5, height: '100%', border: `1px solid ${theme.palette.divider}` }}>
                        <Typography variant="subtitle2" fontWeight={700} color="primary.main">{k}</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4, lineHeight: 1.55 }}>{v}</Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              </Stack>
            )}

            {activeLessonId === 3 && (
              <Stack spacing={2}>
                <Typography variant="h4" fontWeight={700}>
                  Bài 3: Xu hướng (Trend) & Đường trung bình EMA
                </Typography>
                <Typography variant="body1" color="text.secondary" sx={{ lineHeight: 1.7 }}>
                  Quy tắc sống còn số 1 của người mới: Nước chảy về đâu thì bơi xuôi theo đó. Đừng cố chặn đầu xe tải đang lao dốc!
                </Typography>
                <Stack spacing={1.2}>
                  <Alert severity="success">
                    Xu hướng TĂNG (chỉ nên canh BUY): Giá nằm TRÊN đường EMA 21 (vàng) và EMA 50 (tím), các đường EMA xếp dốc lên. Đợi giá hồi nhẹ chạm về đường vàng EMA 21 rồi bật nến xanh mới vào BUY — tránh mua đuổi khi giá đã chạy quá xa đường vàng.
                  </Alert>
                  <Alert severity="error">
                    Xu hướng GIẢM (chỉ nên canh SELL): Giá nằm DƯỚI đường EMA 21 và EMA 50, các đường dốc xuống. Đợi giá hồi lên chạm đường vàng rồi bị đạp đỏ mới vào SELL.
                  </Alert>
                  <Alert severity="info">
                    Đi ngang (Sideway): Đường vàng và đường tím quấn vào nhau nằm ngang — lúc này không nên đánh theo Trend mà chuyển sang nhìn biên Hỗ trợ / Kháng cự.
                  </Alert>
                </Stack>
                <Box>
                  <Button
                    variant="contained"
                    startIcon={<LineChartOutlined />}
                    onClick={() => onPracticeOnChart({ showEma: true, showSR: false, showMarkers: true })}
                  >
                    Bật đường EMA trên biểu đồ để xem thực tế
                  </Button>
                </Box>
              </Stack>
            )}

            {activeLessonId === 4 && (
              <Stack spacing={2}>
                <Typography variant="h4" fontWeight={700}>
                  Bài 4: Hỗ trợ (Sàn) & Kháng cự (Trần)
                </Typography>
                <Typography variant="body1" color="text.secondary" sx={{ lineHeight: 1.7 }}>
                  Hỗ trợ giống như sàn nhà (giá rơi tới đó hay nảy lên). Kháng cự giống như trần nhà (giá bay lên đó hay đụng đầu dội xuống).
                </Typography>
                <SupportResistanceSvg isDark={isDark} />
                <Stack spacing={1}>
                  <Typography variant="body2">• Sai lầm hay gặp nhất của người mới: Thấy nến xanh dài tít tắp mới vội bấm BUY — đúng lúc giá vừa đụng trần Kháng cự nên vừa mua xong là quay đầu sập.</Typography>
                  <Typography variant="body2">• Cách đánh kỷ luật: Kiên nhẫn chờ giá về sát đường Hỗ trợ (đường chấm xanh trên biểu đồ) và xuất hiện 1 cây nến rút chân (Pin Bar) hoặc nến xanh nhấn chìm (Engulfing) mới cân nhắc BUY.</Typography>
                </Stack>
                <Box>
                  <Button
                    variant="contained"
                    startIcon={<LineChartOutlined />}
                    onClick={() => onPracticeOnChart({ showEma: false, showSR: true, showMarkers: true })}
                  >
                    Xem vùng Hỗ trợ / Kháng cự trực tiếp trên biểu đồ
                  </Button>
                </Box>
              </Stack>
            )}

            {activeLessonId === 5 && (
              <Stack spacing={2}>
                <Typography variant="h4" fontWeight={700}>
                  Bài 5: 4 Chiến lược giao dịch chính (cài đặt cho Bot)
                </Typography>
                <Typography variant="body1" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                  Không có chiến lược nào thắng 100%. Mỗi chiến lược chỉ hợp với 1 trạng thái thị trường. Anh có thể bật/tắt từng chiến lược ở đây để xem Bot tự động đánh thử và so sánh hiệu quả:
                </Typography>
                <Stack spacing={1.2}>
                  {strategies.map((st) => {
                    const enabled = enabledStrategies.includes(st.key);
                    return (
                      <Box
                        key={st.key}
                        sx={{
                          p: 1.6,
                          borderRadius: 1.5,
                          border: `1px solid ${enabled ? theme.palette.primary.main : theme.palette.divider}`,
                          bgcolor: enabled ? alpha(theme.palette.primary.main, isDark ? 0.08 : 0.03) : 'transparent'
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Box>
                            <Typography variant="subtitle1" fontWeight={700}>{st.name}</Typography>
                            <Typography variant="caption" color="primary.main">{st.tools} • {st.style}</Typography>
                          </Box>
                          <Switch checked={enabled} onChange={() => onToggleStrategy(st.key)} />
                        </Stack>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.6 }}>
                          {st.desc}
                        </Typography>
                      </Box>
                    );
                  })}
                </Stack>
              </Stack>
            )}

            {activeLessonId === 6 && (
              <Stack spacing={2}>
                <Typography variant="h4" fontWeight={700}>
                  Bài 6: Giữ tiền & Tâm lý với vốn $200 (0.01 Lot)
                </Typography>
                <Stack spacing={1.2}>
                  <Alert severity="success">
                    Sức mạnh của tỷ lệ 1 ăn 2 (R:R = 1:2): Nếu mỗi lệnh thua anh mất $4, mỗi lệnh thắng anh lời $8 thì chỉ cần thắng 4 lệnh trên 10 lệnh (thua tới 6 lệnh!), anh vẫn lãi: 4×$8 - 6×$4 = +$8! Vì vậy đừng ham tìm cách thắng mọi lệnh — hãy giữ đúng SL và TP.
                  </Alert>
                  <Typography variant="body2">• Tại sao chỉ nên đi 0.01 Lot với vốn $200? Nếu lỡ gặp chuỗi 5 lệnh thua liên tiếp, tài khoản chỉ sụt khoảng 10-15% và hoàn toàn gỡ lại được nhẹ nhàng. Nếu ham đánh 0.10 Lot thì chỉ 2-3 lệnh sai là bay sạch tài khoản.</Typography>
                  <Typography variant="body2">• Cảnh báo đặc thù khi chơi Vàng (XAUUSD) trên Exness: Vào các tối có tin lớn của Mỹ (Non-Farm tối thứ 6 tuần đầu tháng, CPI, lãi suất FED lúc 19h30 - 01h00 giờ VN), giá vàng có thể giật 20-40 giá trong vài giây và giãn Spread rất mạnh. Người mới tốt nhất nên đứng ngoài trước và sau giờ tin 30 phút.</Typography>
                  <Typography variant="body2">• Mục tiêu giai đoạn Demo: Thực hành đều tay ít nhất 30 - 50 lệnh (cả tự bấm lẫn xem Bot đánh), ghi lại lý do thắng/thua trong Tab 3 (Nhật ký lệnh) để rèn sự kiên nhẫn.</Typography>
                </Stack>
              </Stack>
            )}

            <Divider sx={{ my: 2.5 }} />

            {/* LESSON FOOTER NAVIGATION */}
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" spacing={1}>
              <Button
                variant={isDone ? 'outlined' : 'contained'}
                color="success"
                startIcon={<CheckCircleOutlined />}
                onClick={() => toggleCompleted(activeLessonId)}
              >
                {isDone ? 'Đã hoàn thành bài này (Bấm để bỏ đánh dấu)' : 'Đánh dấu đã hiểu bài này'}
              </Button>
              {activeLessonId < LESSONS.length && (
                <Button
                  variant="outlined"
                  endIcon={<ArrowRightOutlined />}
                  onClick={() => setActiveLessonId(activeLessonId + 1)}
                >
                  Bài tiếp theo
                </Button>
              )}
            </Stack>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
