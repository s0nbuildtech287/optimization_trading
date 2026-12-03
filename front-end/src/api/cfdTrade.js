import { authFetch } from './authFetch';

export async function getCfdDashboard() {
  const res = await authFetch('/api/cfd-trade/dashboard');
  if (!res.ok) throw new Error('Không thể tải dữ liệu Exness CFD');
  return res.json();
}

export async function getCfdChart(symbol = 'XAUUSD', timeframe = '15m', strategy = 'ALL') {
  const url = `/api/cfd-trade/chart?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&strategy=${encodeURIComponent(strategy)}`;
  const res = await authFetch(url);
  if (!res.ok) throw new Error('Không thể tải biểu đồ CFD');
  return res.json();
}

export async function getCfdTicks(symbol = 'XAUUSD', timeframe = '15m') {
  const url = `/api/cfd-trade/ticks?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`;
  const res = await authFetch(url);
  if (!res.ok) throw new Error('Không thể tải giá real-time');
  return res.json();
}

export async function toggleCfdBot(isActive) {
  const res = await authFetch('/api/cfd-trade/toggle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isActive })
  });
  if (!res.ok) throw new Error('Không thể bật/tắt CFD Bot');
  return res.json();
}

export async function updateCfdSettings(payload) {
  const res = await authFetch('/api/cfd-trade/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error('Không thể cập nhật cài đặt CFD');
  return res.json();
}

export async function openCfdManualOrder(payload) {
  const res = await authFetch('/api/cfd-trade/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể mở lệnh CFD');
  return data;
}

export async function closeCfdPosition(positionId) {
  const res = await authFetch(`/api/cfd-trade/positions/${positionId}/close`, {
    method: 'POST'
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể đóng vị thế CFD');
  return data;
}

export async function resetCfdAccount(initialBalance = 200.0, lotSize = 0.01, leverage = 200) {
  const res = await authFetch('/api/cfd-trade/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initialBalance, lotSize, leverage })
  });
  if (!res.ok) throw new Error('Không thể reset tài khoản CFD');
  return res.json();
}

export async function addCfdSymbol(symbol) {
  const res = await authFetch('/api/cfd-trade/symbols/add', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể thêm tài sản');
  return data;
}

export async function removeCfdSymbol(symbol) {
  const res = await authFetch('/api/cfd-trade/symbols/remove', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể gỡ tài sản');
  return data;
}
