const { getAppPool } = require('../config/db');

const pool = getAppPool();

const DEFAULT_ACCOUNT_ID = 'acc_exness_cfd_demo';
const MANUAL_ACCOUNT_ID = 'acc_manual_chart_demo';
const DEFAULT_STRATEGIES = [
  'CFD_TREND_PULLBACK',
  'CFD_SR_PRICE_ACTION',
  'CFD_RSI_MACD',
  'CFD_BB_REVERSION'
];
const DEFAULT_SYMBOLS = ['XAUUSD', 'BTCUSD', 'EURUSD', 'USDJPY', 'USOIL', 'US500'];

async function initCfdPaperTables() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS cfd_paper_accounts (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        initial_balance NUMERIC(15, 2) NOT NULL DEFAULT 200.00,
        balance NUMERIC(15, 2) NOT NULL DEFAULT 200.00,
        equity NUMERIC(15, 2) NOT NULL DEFAULT 200.00,
        realized_pnl NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
        unrealized_pnl NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
        total_trades INTEGER NOT NULL DEFAULT 0,
        winning_trades INTEGER NOT NULL DEFAULT 0,
        losing_trades INTEGER NOT NULL DEFAULT 0,
        max_drawdown_pct NUMERIC(8, 2) NOT NULL DEFAULT 0.00,
        peak_equity NUMERIC(15, 2) NOT NULL DEFAULT 200.00,
        lot_size NUMERIC(8, 2) NOT NULL DEFAULT 0.01,
        leverage INTEGER NOT NULL DEFAULT 200,
        is_bot_active BOOLEAN NOT NULL DEFAULT TRUE,
        active_timeframe VARCHAR(10) NOT NULL DEFAULT '15m',
        enabled_strategies TEXT[] NOT NULL DEFAULT ARRAY['CFD_TREND_PULLBACK','CFD_SR_PRICE_ACTION','CFD_RSI_MACD','CFD_BB_REVERSION'],
        tracked_symbols TEXT[] NOT NULL DEFAULT ARRAY['XAUUSD','EURUSD','GBPUSD','USDJPY','USOIL','US500'],
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS cfd_paper_positions (
        id BIGSERIAL PRIMARY KEY,
        account_id VARCHAR(50) NOT NULL REFERENCES cfd_paper_accounts(id) ON DELETE CASCADE,
        symbol VARCHAR(20) NOT NULL,
        strategy_key VARCHAR(40) NOT NULL,
        timeframe VARCHAR(10) NOT NULL DEFAULT '15m',
        side VARCHAR(10) NOT NULL,
        lot_size NUMERIC(8, 2) NOT NULL DEFAULT 0.01,
        contract_size NUMERIC(18, 4) NOT NULL DEFAULT 100,
        entry_price NUMERIC(18, 5) NOT NULL,
        current_price NUMERIC(18, 5) NOT NULL,
        stop_loss NUMERIC(18, 5) NOT NULL,
        take_profit NUMERIC(18, 5) NOT NULL,
        spread_cost NUMERIC(12, 4) NOT NULL DEFAULT 0,
        margin NUMERIC(15, 4) NOT NULL DEFAULT 0,
        unrealized_pnl NUMERIC(15, 4) NOT NULL DEFAULT 0,
        is_breakeven_triggered BOOLEAN NOT NULL DEFAULT FALSE,
        entry_reason TEXT,
        opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS cfd_paper_orders (
        id BIGSERIAL PRIMARY KEY,
        account_id VARCHAR(50) NOT NULL REFERENCES cfd_paper_accounts(id) ON DELETE CASCADE,
        symbol VARCHAR(20) NOT NULL,
        strategy_key VARCHAR(40) NOT NULL,
        timeframe VARCHAR(10) NOT NULL DEFAULT '15m',
        side VARCHAR(10) NOT NULL,
        lot_size NUMERIC(8, 2) NOT NULL DEFAULT 0.01,
        contract_size NUMERIC(18, 4) NOT NULL DEFAULT 100,
        entry_price NUMERIC(18, 5) NOT NULL,
        exit_price NUMERIC(18, 5) NOT NULL,
        stop_loss NUMERIC(18, 5) NOT NULL,
        take_profit NUMERIC(18, 5) NOT NULL,
        spread_cost NUMERIC(12, 4) NOT NULL DEFAULT 0,
        realized_pnl NUMERIC(15, 4) NOT NULL,
        entry_reason TEXT,
        exit_reason VARCHAR(50) NOT NULL,
        opened_at TIMESTAMPTZ NOT NULL,
        closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS cfd_paper_equity_snapshots (
        id BIGSERIAL PRIMARY KEY,
        account_id VARCHAR(50) NOT NULL REFERENCES cfd_paper_accounts(id) ON DELETE CASCADE,
        balance NUMERIC(15, 2) NOT NULL,
        equity NUMERIC(15, 2) NOT NULL,
        drawdown_pct NUMERIC(8, 2) NOT NULL DEFAULT 0,
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS cfd_paper_logs (
        id BIGSERIAL PRIMARY KEY,
        account_id VARCHAR(50) NOT NULL,
        symbol VARCHAR(20),
        strategy_key VARCHAR(40),
        level VARCHAR(10) NOT NULL DEFAULT 'INFO',
        message TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_cfd_positions_acc ON cfd_paper_positions(account_id);
      CREATE INDEX IF NOT EXISTS idx_cfd_orders_acc ON cfd_paper_orders(account_id, closed_at DESC);
      CREATE INDEX IF NOT EXISTS idx_cfd_snapshots_acc ON cfd_paper_equity_snapshots(account_id, timestamp ASC);
      CREATE INDEX IF NOT EXISTS idx_cfd_logs_acc ON cfd_paper_logs(account_id, created_at DESC);
    `);

    const seedRes = await client.query(
      `INSERT INTO cfd_paper_accounts (
         id, name, initial_balance, balance, equity, peak_equity, lot_size, leverage,
         is_bot_active, active_timeframe, enabled_strategies, tracked_symbols
       )
       VALUES ($1, $2, 200.00, 200.00, 200.00, 200.00, 0.01, 200, TRUE, '15m', $3, $4)
       ON CONFLICT (id) DO NOTHING
       RETURNING id;`,
      [DEFAULT_ACCOUNT_ID, 'Exness MT5 Demo (0.01 Lot)', DEFAULT_STRATEGIES, DEFAULT_SYMBOLS]
    );

    if (seedRes.rows.length > 0) {
      await client.query(
        `INSERT INTO cfd_paper_equity_snapshots (account_id, balance, equity, drawdown_pct)
         VALUES ($1, 200.00, 200.00, 0.00);`,
        [DEFAULT_ACCOUNT_ID]
      );
      await client.query(
        `INSERT INTO cfd_paper_logs (account_id, symbol, strategy_key, level, message)
         VALUES ($1, 'SYSTEM', 'SYSTEM', 'INFO', 'Khởi tạo tài khoản Exness MT5 Demo: vốn $200.00 USD, cố định 0.01 Lot, đòn bẩy 1:200.');`,
        [DEFAULT_ACCOUNT_ID]
      );
    }

    const manualSeedRes = await client.query(
      `INSERT INTO cfd_paper_accounts (
         id, name, initial_balance, balance, equity, peak_equity, lot_size, leverage,
         is_bot_active, active_timeframe, enabled_strategies, tracked_symbols
       )
       VALUES ($1, $2, 200.00, 200.00, 200.00, 200.00, 0.01, 200, FALSE, '15m', $3, $4)
       ON CONFLICT (id) DO NOTHING
       RETURNING id;`,
      [MANUAL_ACCOUNT_ID, 'Chart Tập Tay Demo ($200 • 0.01 Lot)', DEFAULT_STRATEGIES, DEFAULT_SYMBOLS]
    );

    if (manualSeedRes.rows.length > 0) {
      await client.query(
        `INSERT INTO cfd_paper_equity_snapshots (account_id, balance, equity, drawdown_pct)
         VALUES ($1, 200.00, 200.00, 0.00);`,
        [MANUAL_ACCOUNT_ID]
      );
      await client.query(
        `INSERT INTO cfd_paper_logs (account_id, symbol, strategy_key, level, message)
         VALUES ($1, 'SYSTEM', 'MANUAL', 'INFO', 'Khởi tạo tài khoản Chart Tập Tay riêng ($200.00 USD, 0.01 Lot, hoàn toàn không chạy Bot).');`,
        [MANUAL_ACCOUNT_ID]
      );
    }

    console.log('[DB] CFD Paper Trading schema initialized.');
  } catch (err) {
    console.error('[DB] Failed to init CFD Paper Trading schema:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

async function getAccount(accountId = DEFAULT_ACCOUNT_ID) {
  const res = await pool.query('SELECT * FROM cfd_paper_accounts WHERE id = $1', [accountId]);
  return res.rows[0] || null;
}

const ALLOWED_ACCOUNT_COLUMNS = new Set([
  'name',
  'initial_balance',
  'balance',
  'equity',
  'realized_pnl',
  'unrealized_pnl',
  'total_trades',
  'winning_trades',
  'losing_trades',
  'max_drawdown_pct',
  'peak_equity',
  'lot_size',
  'leverage',
  'is_bot_active',
  'active_timeframe',
  'enabled_strategies',
  'tracked_symbols'
]);

async function updateAccount(accountId, updates) {
  const entries = Object.entries(updates).filter(([k]) => ALLOWED_ACCOUNT_COLUMNS.has(k));
  if (entries.length === 0) return getAccount(accountId);

  const setClauses = entries.map(([key], idx) => `"${key}" = $${idx + 2}`);
  setClauses.push('updated_at = NOW()');

  const query = `
    UPDATE cfd_paper_accounts
    SET ${setClauses.join(', ')}
    WHERE id = $1
    RETURNING *;
  `;
  const values = [accountId, ...entries.map(([, v]) => v)];
  const res = await pool.query(query, values);
  return res.rows[0];
}

async function resetAccount(accountId = DEFAULT_ACCOUNT_ID, initialBalance = 200.0, lotSize = 0.01, leverage = 200) {
  const client = await pool.connect();
  try {
    const validBalance = parseFloat(initialBalance) || 200.0;
    const validLot = parseFloat(lotSize) || 0.01;
    const validLev = parseInt(leverage, 10) || 200;

    await client.query('BEGIN');
    await client.query('DELETE FROM cfd_paper_positions WHERE account_id = $1', [accountId]);
    await client.query('DELETE FROM cfd_paper_orders WHERE account_id = $1', [accountId]);
    await client.query('DELETE FROM cfd_paper_equity_snapshots WHERE account_id = $1', [accountId]);
    await client.query('DELETE FROM cfd_paper_logs WHERE account_id = $1', [accountId]);

    const res = await client.query(
      `UPDATE cfd_paper_accounts
       SET initial_balance = $2,
           balance = $2,
           equity = $2,
           peak_equity = $2,
           lot_size = $3,
           leverage = $4,
           realized_pnl = 0.00,
           unrealized_pnl = 0.00,
           total_trades = 0,
           winning_trades = 0,
           losing_trades = 0,
           max_drawdown_pct = 0.00,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *;`,
      [accountId, validBalance, validLot, validLev]
    );

    await client.query(
      `INSERT INTO cfd_paper_equity_snapshots (account_id, balance, equity, drawdown_pct)
       VALUES ($1, $2, $2, 0.00);`,
      [accountId, validBalance]
    );

    await client.query(
      `INSERT INTO cfd_paper_logs (account_id, symbol, strategy_key, level, message)
       VALUES ($1, 'SYSTEM', 'SYSTEM', 'INFO', $2);`,
      [accountId, `Reset tài khoản Exness MT5 Demo về $${validBalance.toFixed(2)} USD (${validLot} Lot, 1:${validLev}).`]
    );

    await client.query('COMMIT');
    return res.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getOpenPositions(accountId = DEFAULT_ACCOUNT_ID) {
  const res = await pool.query(
    'SELECT * FROM cfd_paper_positions WHERE account_id = $1 ORDER BY opened_at DESC',
    [accountId]
  );
  return res.rows;
}

async function getPositionById(positionId) {
  const res = await pool.query('SELECT * FROM cfd_paper_positions WHERE id = $1', [positionId]);
  return res.rows[0] || null;
}

async function createPosition(pos) {
  const res = await pool.query(
    `INSERT INTO cfd_paper_positions (
       account_id, symbol, strategy_key, timeframe, side, lot_size, contract_size,
       entry_price, current_price, stop_loss, take_profit, spread_cost, margin, unrealized_pnl, entry_reason
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     RETURNING *;`,
    [
      pos.accountId,
      pos.symbol,
      pos.strategyKey,
      pos.timeframe || '15m',
      pos.side,
      pos.lotSize,
      pos.contractSize,
      pos.entryPrice,
      pos.currentPrice,
      pos.stopLoss,
      pos.takeProfit,
      pos.spreadCost || 0,
      pos.margin || 0,
      pos.unrealizedPnl || 0,
      pos.entryReason || ''
    ]
  );
  return res.rows[0];
}

const ALLOWED_POSITION_COLUMNS = new Set([
  'current_price',
  'stop_loss',
  'take_profit',
  'unrealized_pnl',
  'is_breakeven_triggered'
]);

async function updatePosition(positionId, updates) {
  const entries = Object.entries(updates).filter(([k]) => ALLOWED_POSITION_COLUMNS.has(k));
  if (entries.length === 0) return getPositionById(positionId);

  const setClauses = entries.map(([key], idx) => `"${key}" = $${idx + 2}`);
  setClauses.push('updated_at = NOW()');

  const res = await pool.query(
    `UPDATE cfd_paper_positions SET ${setClauses.join(', ')} WHERE id = $1 RETURNING *;`,
    [positionId, ...entries.map(([, v]) => v)]
  );
  return res.rows[0];
}

async function deletePosition(positionId) {
  await pool.query('DELETE FROM cfd_paper_positions WHERE id = $1', [positionId]);
}

async function createOrder(order) {
  const res = await pool.query(
    `INSERT INTO cfd_paper_orders (
       account_id, symbol, strategy_key, timeframe, side, lot_size, contract_size,
       entry_price, exit_price, stop_loss, take_profit, spread_cost, realized_pnl,
       entry_reason, exit_reason, opened_at
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     RETURNING *;`,
    [
      order.accountId,
      order.symbol,
      order.strategyKey,
      order.timeframe || '15m',
      order.side,
      order.lotSize,
      order.contractSize,
      order.entryPrice,
      order.exitPrice,
      order.stopLoss,
      order.takeProfit,
      order.spreadCost || 0,
      order.realizedPnl,
      order.entryReason || '',
      order.exitReason,
      order.openedAt
    ]
  );
  return res.rows[0];
}

async function getOrderHistory(accountId = DEFAULT_ACCOUNT_ID, limit = 50, symbol = null) {
  if (symbol) {
    const res = await pool.query(
      'SELECT * FROM cfd_paper_orders WHERE account_id = $1 AND symbol = $2 ORDER BY closed_at DESC LIMIT $3',
      [accountId, symbol, limit]
    );
    return res.rows;
  }
  const res = await pool.query(
    'SELECT * FROM cfd_paper_orders WHERE account_id = $1 ORDER BY closed_at DESC LIMIT $2',
    [accountId, limit]
  );
  return res.rows;
}

async function getLastSlTime(accountId, symbol) {
  try {
    const res = await pool.query(
      `SELECT closed_at FROM cfd_paper_orders
       WHERE account_id = $1 AND symbol = $2 AND exit_reason = 'STOP_LOSS'
       ORDER BY closed_at DESC LIMIT 1;`,
      [accountId, symbol]
    );
    return res.rows.length > 0 ? new Date(res.rows[0].closed_at).getTime() : null;
  } catch (err) {
    console.error(`[cfdPaperDao] getLastSlTime error: ${err.message}`);
    return null;
  }
}

async function createEquitySnapshot(accountId, balance, equity, drawdownPct) {
  const res = await pool.query(
    `INSERT INTO cfd_paper_equity_snapshots (account_id, balance, equity, drawdown_pct)
     VALUES ($1, $2, $3, $4) RETURNING *;`,
    [accountId, balance, equity, drawdownPct]
  );
  return res.rows[0];
}

async function getEquityHistory(accountId = DEFAULT_ACCOUNT_ID, limit = 200) {
  const res = await pool.query(
    `SELECT * FROM (
       SELECT * FROM cfd_paper_equity_snapshots
       WHERE account_id = $1
       ORDER BY timestamp DESC
       LIMIT $2
     ) sub ORDER BY timestamp ASC;`,
    [accountId, limit]
  );
  return res.rows;
}

async function createLog(accountId, symbol, strategyKey, level, message) {
  await pool.query(
    `INSERT INTO cfd_paper_logs (account_id, symbol, strategy_key, level, message)
     VALUES ($1, $2, $3, $4, $5);`,
    [accountId, symbol, strategyKey, level, message]
  );
}

async function getLogs(accountId = DEFAULT_ACCOUNT_ID, limit = 50) {
  const res = await pool.query(
    'SELECT * FROM cfd_paper_logs WHERE account_id = $1 ORDER BY created_at DESC LIMIT $2',
    [accountId, limit]
  );
  return res.rows;
}

module.exports = {
  DEFAULT_ACCOUNT_ID,
  MANUAL_ACCOUNT_ID,
  DEFAULT_STRATEGIES,
  DEFAULT_SYMBOLS,
  initCfdPaperTables,
  getAccount,
  updateAccount,
  resetAccount,
  getOpenPositions,
  getPositionById,
  createPosition,
  updatePosition,
  deletePosition,
  createOrder,
  getOrderHistory,
  getLastSlTime,
  createEquitySnapshot,
  getEquityHistory,
  createLog,
  getLogs
};
