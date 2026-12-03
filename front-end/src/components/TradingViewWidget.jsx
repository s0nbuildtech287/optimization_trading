import React, { useEffect, useRef, memo } from 'react';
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

function TradingViewWidget({ symbol = 'XAUUSD', timeframe = '15m', isDark = true, height = 500 }) {
  const containerRef = useRef(null);
  const tvSymbol = resolveTradingViewSymbol(symbol);
  const interval = TF_TO_TV_INTERVAL[timeframe] || '15';

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.innerHTML = '';

    const widgetDiv = document.createElement('div');
    widgetDiv.className = 'tradingview-widget-container__widget';
    widgetDiv.style.height = '100%';
    widgetDiv.style.width = '100%';
    container.appendChild(widgetDiv);

    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: tvSymbol,
      interval,
      timezone: 'Asia/Ho_Chi_Minh',
      theme: isDark ? 'dark' : 'light',
      style: '1',
      locale: 'vi_VN',
      allow_symbol_change: true,
      hide_side_toolbar: false,
      withdateranges: true,
      save_image: false,
      calendar: false,
      studies: ['STD;EMA'],
      support_host: 'https://www.tradingview.com'
    });

    container.appendChild(script);

    return () => {
      if (container) container.innerHTML = '';
    };
  }, [tvSymbol, interval, isDark]);

  return (
    <Box
      ref={containerRef}
      className="tradingview-widget-container"
      sx={{ width: '100%', height, overflow: 'hidden', borderRadius: 1.5 }}
    />
  );
}

export default memo(TradingViewWidget);
