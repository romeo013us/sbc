'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mysql = require('mysql2/promise');
const { AGENTS, BUDGET } = require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const { createRuntimeSpendLedger } = require('../enterprise/sbc-ai-spend-ledger-runtime-v1.cjs');

const config = {
  host: process.env.SBC_AI_WEEKLY_BUDGET_MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.SBC_AI_WEEKLY_BUDGET_MYSQL_PORT || 3306),
  user: process.env.SBC_AI_WEEKLY_BUDGET_MYSQL_USER || 'root',
  password: process.env.SBC_AI_WEEKLY_BUDGET_MYSQL_PASSWORD,
  database: process.env.SBC_AI_WEEKLY_BUDGET_MYSQL_DATABASE,
  waitForConnections: true,
  connectionLimit: 1,
  connectTimeout: 10000,
};
const required = {
  sbc_ai_spend_weeks: ['week_start', 'committed_usd', 'reserved_usd', 'frozen'],
  sbc_ai_spend_reservations: ['reservation_id', 'idempotency_key', 'provider', 'category', 'week_start', 'max_charge_usd', 'status', 'created_at'],
  sbc_ai_spend_events: ['event_id', 'idempotency_key', 'provider', 'category', 'week_start', 'reservation_id', 'provider_event_id', 'actual_cost_usd', 'occurred_at', 'status'],
};

test('all 30 specialist IDs share one InnoDB FOR UPDATE $100/week ledger ceiling', async () => {
  assert.equal(AGENTS.length, 30);
  assert.equal(new Set(AGENTS.map((agent) => agent.id)).size, 30);
  assert.equal(BUDGET.weeklyUsdCap, 100);
  assert.equal(BUDGET.autoIncreaseAllowed, false);
  assert.equal(BUDGET.stopAtCap, true);
  assert.ok(config.password, 'SBC_AI_WEEKLY_BUDGET_MYSQL_PASSWORD is required');
  assert.ok(config.database, 'SBC_AI_WEEKLY_BUDGET_MYSQL_DATABASE is required');

  const poolA = mysql.createPool(config);
  const poolB = mysql.createPool(config);
  let weekStart = null;
  let writesStarted = false;
  let primaryError = null;
  try {
    const connA = await poolA.getConnection();
    const connB = await poolB.getConnection();
    try {
      const [[a]] = await connA.execute('SELECT CONNECTION_ID() AS id, DATABASE() AS dbName');
      const [[b]] = await connB.execute('SELECT CONNECTION_ID() AS id, DATABASE() AS dbName');
      assert.notEqual(Number(a.id), Number(b.id), 'Expected two distinct MySQL CONNECTION_ID() sessions');
      assert.equal(String(a.dbName || ''), String(b.dbName || ''), 'Both pools must target the same database');
    } finally {
      connA.release();
      connB.release();
    }

    const [[dbRow]] = await poolA.execute('SELECT DATABASE() AS dbName');
    const dbName = String(dbRow?.dbName || '');
    assert.match(
      dbName,
      /(?:^|_)(?:test|ci|disposable)(?:_|$)/i,
      `Refusing destructive cleanup against non-disposable database: ${dbName || '<empty>'}`
    );

    const names = Object.keys(required);
    const [tables] = await poolA.execute(
      'SELECT TABLE_NAME AS tableName, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?, ?, ?)',
      [dbName, ...names]
    );
    const [columns] = await poolA.execute(
      'SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?, ?, ?)',
      [dbName, ...names]
    );
    const engines = new Map(tables.map((row) => [row.tableName, String(row.engine || '').toUpperCase()]));
    const present = new Set(columns.map((row) => row.tableName + '.' + row.columnName));
    const missingTables = names.filter((name) => !engines.has(name));
    const nonInnoDb = names.filter((name) => engines.has(name) && engines.get(name) !== 'INNODB');
    const missingColumns = [];
    for (const [table, cols] of Object.entries(required)) {
      for (const col of cols) if (!present.has(table + '.' + col)) missingColumns.push(table + '.' + col);
    }
    assert.deepEqual(missingTables, [], 'Missing spend-ledger tables: ' + missingTables.join(', '));
    assert.deepEqual(nonInnoDb, [], 'Spend-ledger tables are not InnoDB: ' + nonInnoDb.join(', '));
    assert.deepEqual(missingColumns, [], 'Missing sbc_ai_spend_* columns: ' + missingColumns.join(', '));

    const offset = 120 + crypto.randomInt(0, 400);
    const mondayMs = Date.UTC(2027, 0, 4) + offset * 7 * 24 * 60 * 60 * 1000;
    const fixedTimestamp = new Date(mondayMs + 3600 * 1000).toISOString();
    weekStart = new Date(mondayMs).toISOString().slice(0, 10);
    const nonce = crypto.randomBytes(6).toString('hex');

    // Pre-flight: no writes or cleanup are permitted until the DB and all three tables pass.
    for (const table of ['sbc_ai_spend_weeks', 'sbc_ai_spend_reservations', 'sbc_ai_spend_events']) {
      const [[existing]] = await poolA.execute(
        `SELECT COUNT(*) AS cnt FROM ${table} WHERE week_start = ?`,
        [weekStart]
      );
      assert.equal(Number(existing.cnt), 0, `Selected week_start ${weekStart} is not empty in ${table}`);
    }

    const ledgerA = createRuntimeSpendLedger({ pool: poolA, writerLeaseReady: true, readOnly: false });
    const ledgerB = createRuntimeSpendLedger({ pool: poolB, writerLeaseReady: true, readOnly: false });
    writesStarted = true;
    const settled = await Promise.allSettled(AGENTS.map((agent, index) => {
      const ledger = index % 2 === 0 ? ledgerA : ledgerB;
      return ledger.reserve({
        idempotencyKey: `weekly-cap-${nonce}-${agent.id}`,
        provider: 'test-provider',
        category: 'model',
        maxChargeUsd: 4,
        now: fixedTimestamp,
      });
    }));

    const fulfilled = settled.filter((item) => item.status === 'fulfilled');
    const rejected = settled.filter((item) => item.status === 'rejected');
    const rejectionSummary = rejected.map((item) => ({
      code: item.reason?.code || null,
      errno: item.reason?.errno || null,
      sqlState: item.reason?.sqlState || null,
      message: item.reason?.message || String(item.reason),
      stack: item.reason?.stack || null,
    }));

    assert.equal(
      fulfilled.length,
      25,
      `Expected 25 fulfilled reservations, got ${fulfilled.length}. Rejections: ${JSON.stringify(rejectionSummary.slice(0, 3), null, 2)}`
    );
    assert.equal(rejected.length, 5);
    for (const item of rejected) assert.equal(item.reason?.code, 'SBC_AI_BUDGET_EXCEEDED');

    // Read persisted state directly: the test fixture intentionally creates only these three tables.
    // ledger.getWeek() also reads sbc_ai_spend_adjustments, which is outside this test's scope.
    const [[week]] = await poolA.execute(
      "SELECT DATE_FORMAT(week_start, '%Y-%m-%d') AS weekStart, reserved_usd AS reservedUsd, committed_usd AS committedUsd, frozen FROM sbc_ai_spend_weeks WHERE week_start = ?",
      [weekStart]
    );
    assert.ok(week, 'Expected persisted weekly aggregate row');
    assert.equal(week.weekStart, weekStart);
    assert.equal(Number(week.reservedUsd), 100);
    assert.equal(Number(week.committedUsd), 0);
    assert.equal(Math.max(0, 100 - Number(week.reservedUsd) - Number(week.committedUsd)), 0);
    assert.equal(Boolean(week.frozen), false);
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    let cleanupError = null;
    if (writesStarted && weekStart) {
      try {
        await poolA.execute('DELETE FROM sbc_ai_spend_events WHERE week_start = ?', [weekStart]);
        await poolA.execute('DELETE FROM sbc_ai_spend_reservations WHERE week_start = ?', [weekStart]);
        await poolA.execute('DELETE FROM sbc_ai_spend_weeks WHERE week_start = ?', [weekStart]);
      } catch (error) {
        cleanupError = error;
      }
    }
    try {
      await Promise.all([poolA.end(), poolB.end()]);
    } catch (error) {
      cleanupError = cleanupError || error;
    }
    if (cleanupError) {
      if (primaryError) primaryError.cleanupError = cleanupError;
      else throw cleanupError;
    }
  }
});
