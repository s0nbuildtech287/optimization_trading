import { authFetch } from './authFetch';

export const MANUAL_CHART_ACCOUNT_ID = 'acc_manual_chart_demo';

export async function getCfdDashboard(accountId = null) {
  const qs = accountId ? `?accountId=${encodeURIComponent(accountId)}` : '';
  const res = await authFetch(`/api/cfd-trade/dashboard${qs}`);
  if (!res.ok) throw new Error('Không thể tải dữ liệu Exness CFD');
  return res.json();
}

export async function getCfdChart(symbol = 'XAUUSD', timeframe = '15m', strategy = 'ALL', accountId = null) {
  let url = `/api/cfd-trade/chart?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}&strategy=${encodeURIComponent(strategy)}`;
  if (accountId) url += `&accountId=${encodeURIComponent(accountId)}`;
  const res = await authFetch(url);
  if (!res.ok) throw new Error('Không thể tải biểu đồ CFD');
  return res.json();
}

export async function getCfdTicks(symbol = 'XAUUSD', timeframe = '15m', accountId = null) {
  let url = `/api/cfd-trade/ticks?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`;
  if (accountId) url += `&accountId=${encodeURIComponent(accountId)}`;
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

export async function moveCfdPositionBreakeven(positionId) {
  const res = await authFetch(`/api/cfd-trade/positions/${positionId}/breakeven`, {
    method: 'POST'
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể dời hòa vốn');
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

export async function resetCfdAccount(initialBalance = 200.0, lotSize = 0.01, leverage = 200, accountId = null) {
  const res = await authFetch('/api/cfd-trade/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initialBalance, lotSize, leverage, accountId })
  });
  if (!res.ok) throw new Error('Không thể reset tài khoản CFD');
  return res.json();
}

export async function addCfdSymbol(symbol, accountId = null) {
  const res = await authFetch('/api/cfd-trade/symbols/add', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol, accountId })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể thêm tài sản');
  return data;
}

export async function removeCfdSymbol(symbol, accountId = null) {
  const res = await authFetch('/api/cfd-trade/symbols/remove', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol, accountId })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể gỡ tài sản');
  return data;
}
