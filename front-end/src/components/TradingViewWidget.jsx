import React, { useEffect, useId, memo } from 'react';
import { Box } from '@mui/material';

const TV_SYMBOL_MAP = {
  XAUUSD: 'OANDA:XAUUSD',
  XAGUSD: 'OANDA:XAGUSD',
  EURUSD: 'OANDA:EURUSD',
  GBPUSD: 'OANDA:GBPUSD',
  USDJPY: 'OANDA:USDJPY',
  AUDUSD: 'OANDA:AUDUSD',
  USDCAD: 'OANDA:USDCAD',
  USDCHF: 'OANDA:USDCHF',
  EURJPY: 'OANDA:EURJPY',
  GBPJPY: 'OANDA:GBPJPY',
  USOIL: 'OANDA:WTICOUSD',
  US500: 'OANDA:SPX500USD',
  USTEC: 'OANDA:NAS100USD',
  US30: 'OANDA:US30USD',
  BTCUSD: 'BINANCE:BTCUSDT',
  ETHUSD: 'BINANCE:ETHUSDT',
  NVDA: 'NASDAQ:NVDA',
  AAPL: 'NASDAQ:AAPL',
  TSLA: 'NASDAQ:TSLA',
  MSFT: 'NASDAQ:MSFT',
  AMZN: 'NASDAQ:AMZN',
  META: 'NASDAQ:META',
  GOOGL: 'NASDAQ:GOOGL'
};

const TF_TO_TV_INTERVAL = {
  '5m': '5',
  '15m': '15',
  '1h': '60',
  '4h': '240'
};

export function resolveTradingViewSymbol(symbol) {
  const upper = String(symbol || 'XAUUSD').toUpperCase().trim();
  return TV_SYMBOL_MAP[upper] || upper;
}

let tvScriptPromise = null;
function loadTvScript() {
  if (typeof window !== 'undefined' && window.TradingView) {
    return Promise.resolve();
  }
  if (!tvScriptPromise) {
    tvScriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="https://s3.tradingview.com/tv.js"]');
      if (existing) {
        existing.addEventListener('load', () => resolve());
        if (window.TradingView) resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://s3.tradingview.com/tv.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = (err) => reject(err);
      document.head.appendChild(script);
    });
  }
  return tvScriptPromise;
}

function TradingViewWidget({
  symbol = 'XAUUSD',
  timeframe = '15m',
  isDark = true,
  height = 520,
  showEma = true,
  showBB = false,
  showRsi = false,
  showMacd = false
}) {
  const rawId = useId();
  const containerId = `tv_chart_${rawId.replace(/[^a-zA-Z0-9_]/g, '')}`;
  const tvSymbol = resolveTradingViewSymbol(symbol);
  const interval = TF_TO_TV_INTERVAL[timeframe] || '15';

  useEffect(() => {
    let cancelled = false;

    loadTvScript()
      .then(() => {
        if (cancelled || !window.TradingView) return;
        const el = document.getElementById(containerId);
        if (!el) return;
        el.innerHTML = '';

        const studies = [];
        const studiesOverrides = {};

        if (showEma) {
          // Use 3 distinct built-in MA types so TradingView's free widget renders 3 distinct colors cleanly
          studies.push(
            { id: 'MAExp@tv-basicstudies', inputs: { length: 21 } },
            { id: 'MASimple@tv-basicstudies', inputs: { length: 50 } },
            { id: 'MAWeighted@tv-basicstudies', inputs: { length: 200 } }
          );
          studiesOverrides['moving average exponential.plot.color'] = '#f59e0b'; // EMA 21 — Vàng
          studiesOverrides['moving average exponential.plot.linewidth'] = 2;
          studiesOverrides['moving average.plot.color'] = '#a855f7'; // SMA 50 — Tím
          studiesOverrides['moving average.plot.linewidth'] = 2;
          studiesOverrides['moving average weighted.plot.color'] = '#06b6d4'; // WMA 200 — Xanh ngọc
          studiesOverrides['moving average weighted.plot.linewidth'] = 2;
        }
        if (showBB) {
          studies.push('BB@tv-basicstudies');
        }
        if (showRsi) {
          studies.push('RSI@tv-basicstudies');
        }
        if (showMacd) {
          studies.push('MACD@tv-basicstudies');
        }

        new window.TradingView.widget({
          container_id: containerId,
          autosize: true,
          symbol: tvSymbol,
          interval,
          timezone: 'Asia/Ho_Chi_Minh',
          theme: isDark ? 'dark' : 'light',
          style: '1',
          locale: 'vi_VN',
          toolbar_bg: isDark ? '#0f141c' : '#f8fafc',
          enable_publishing: false,
          allow_symbol_change: true,
          hide_side_toolbar: false,
          withdateranges: true,
          save_image: false,
          studies,
          studies_overrides: studiesOverrides
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      const el = document.getElementById(containerId);
      if (el) el.innerHTML = '';
    };
  }, [containerId, tvSymbol, interval, isDark, showEma, showBB, showRsi, showMacd]);

  return (
    <Box
      id={containerId}
      sx={{ width: '100%', height, overflow: 'hidden', borderRadius: 1.5 }}
    />
  );
}

export default memo(TradingViewWidget);
