'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const mysql = require('mysql2/promise');

const { createMysqlSpendLedgerRepository } = require('../enterprise/sbc-ai-spend-ledger-mysql-v1.cjs');
const { createSpendLedger } = require('../enterprise/sbc-ai-spend-ledger-v1.cjs');

const MIGRATIONS = Object.freeze([
  'migrations/20261227_sbc_ai_spend_ledger_v1.sql',
  'migrations/20261227_sbc_ai_spend_adjustments_v1_1.sql',
  'migrations/20270101_003_sbc_ai_reservation_tenant_bindings_v1.sql',
]);

function parsePoolConfig(connectionUrl, overrides = {}) {
  const parsed = new URL(connectionUrl);
  const database = parsed.pathname.startsWith('/') ? parsed.pathname.slice(1) : parsed.pathname;
  if (!database.startsWith('sbc_disposable_')) {
    throw new Error('MYSQL_TEST_URL must target an isolated sbc_disposable_* database');
  }
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
    timezone: 'Z',
    ...overrides,
  };
}

test('canonical MySQL 8 ledger covers commitUsage, freezeReservation, and recordAdjustment', { skip: !process.env.MYSQL_TEST_URL }, async () => {
  const config = parsePoolConfig(process.env.MYSQL_TEST_URL);
  const ddlConn = await mysql.createConnection({ ...config, multipleStatements: true });
  try {
    for (const rel of MIGRATIONS) {
      await ddlConn.query(fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8'));
    }
  } finally {
    await ddlConn.end();
  }

  const pool = mysql.createPool({ ...config, connectionLimit: 6 });
  const repository = createMysqlSpendLedgerRepository(pool);
  const ledger = createSpendLedger({
    repository,
    weeklyCapUsd: 100,
    authorizeAdjustment: ({ reason }) => ({
      authorized: reason === 'verified_provider_credit',
      actorId: 'owner',
      approvalId: 'owner-approved-adj-1',
    }),
  });

  const tag = crypto.randomBytes(4).toString('hex');
  const tenantId = `sbc_settle_${tag}`;
  const createdIds = [];
  let resolvedWeekStart = null;

  try {
    // 1. Reserve $10.00, commit actual usage of $3.25 once, verify idempotent repeat commit.
    const resCommit = await ledger.reserve({
      maxChargeUsd: 10,
      idempotencyKey: `idem_commit_${tag}`,
      provider: 'openai',
      category: 'model',
      tenantId,
    });
    createdIds.push(resCommit.id);

    const [rMeta] = await pool.execute(
      "SELECT DATE_FORMAT(week_start, '%Y-%m-%d') AS weekStart FROM sbc_ai_spend_reservations WHERE reservation_id = ?",
      [resCommit.id],
    );
    resolvedWeekStart = rMeta[0].weekStart;

    const commitInput = {
      reservationId: resCommit.id,
      actualCostUsd: 3.25,
      providerEventId: `prov_evt_${tag}`,
      idempotencyKey: `idem_evt_${tag}`,
    };
    // Concurrent duplicate provider callbacks must settle exactly once under the MySQL row lock.
    await Promise.all([
      ledger.commitUsage(commitInput),
      ledger.commitUsage(commitInput),
    ]);

    const [afterCommit] = await pool.execute(
      "SELECT CAST(committed_usd AS CHAR) AS committed_text, CAST(reserved_usd AS CHAR) AS reserved_text FROM sbc_ai_spend_weeks WHERE week_start = ?",
      [resolvedWeekStart],
    );
    const [eventRows] = await pool.execute(
      'SELECT COUNT(*) AS eventCount FROM sbc_ai_spend_events WHERE reservation_id = ?',
      [resCommit.id],
    );
    assert.equal(afterCommit[0].committed_text, '3.25000000');
    assert.equal(afterCommit[0].reserved_text, '0.00000000');
    assert.equal(Number(eventRows[0].eventCount), 1, 'concurrent duplicate provider callbacks must persist one usage event');

    // 2. Unauthorized adjustment fails closed; owner-approved adjustment updates committed_usd.
    await assert.rejects(() =>
      ledger.recordAdjustment({
        idempotencyKey: `idem_adj_denied_${tag}`,
        provider: 'openai',
        category: 'model',
        weekStart: resolvedWeekStart,
        amountUsd: -1.0,
        reason: 'unauthorized_credit',
        sourceReference: `src_denied_${tag}`,
        actorId: 'worker_1',
        approvalId: 'unapproved',
      }),
    );

    await ledger.recordAdjustment({
      idempotencyKey: `idem_adj_ok_${tag}`,
      provider: 'openai',
      category: 'model',
      weekStart: resolvedWeekStart,
      amountUsd: -0.75,
      reason: 'verified_provider_credit',
      sourceReference: `src_ok_${tag}`,
      actorId: 'owner',
      approvalId: 'owner-approved-adj-1',
    });

    const [afterAdj] = await pool.execute(
      'SELECT CAST(committed_usd AS CHAR) AS committed_text FROM sbc_ai_spend_weeks WHERE week_start = ?',
      [resolvedWeekStart],
    );
    assert.equal(afterAdj[0].committed_text, '2.50000000');

    // 3. Concurrent reservations serialize on the MySQL weekly row lock and cannot exceed the $100 cap.
    const competing = await Promise.allSettled([
      ledger.reserve({
        maxChargeUsd: 60,
        idempotencyKey: `idem_cap_a_${tag}`,
        provider: 'openai',
        category: 'model',
        tenantId,
      }),
      ledger.reserve({
        maxChargeUsd: 60,
        idempotencyKey: `idem_cap_b_${tag}`,
        provider: 'openai',
        category: 'model',
        tenantId,
      }),
    ]);
    const accepted = competing.filter((result) => result.status === 'fulfilled');
    const rejected = competing.filter((result) => result.status === 'rejected');
    assert.equal(accepted.length, 1, 'only one concurrent $60 reservation may fit within the remaining weekly budget');
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.code, 'SBC_AI_BUDGET_EXCEEDED');
    const resFreeze = accepted[0].value;
    createdIds.push(resFreeze.id);

    const [afterConcurrentReserve] = await pool.execute(
      'SELECT CAST(committed_usd AS CHAR) AS committed_text, CAST(reserved_usd AS CHAR) AS reserved_text FROM sbc_ai_spend_weeks WHERE week_start = ?',
      [resolvedWeekStart],
    );
    assert.equal(afterConcurrentReserve[0].committed_text, '2.50000000');
    assert.equal(afterConcurrentReserve[0].reserved_text, '60.00000000');

    // 4. A tenant-bound idempotency key cannot be replayed without its tenant identity.
    await assert.rejects(
      () => ledger.reserve({
        maxChargeUsd: 60,
        idempotencyKey: resFreeze.idempotencyKey,
        provider: 'openai',
        category: 'model',
      }),
      { code: 'SBC_AI_TENANT_BINDING_CONFLICT' },
    );

    // 5. Freezing an ambiguous reservation locks the week and blocks further reservations.
    await ledger.freezeReservation({
      reservationId: resFreeze.id,
      reason: 'ambiguous_provider_timeout',
    });

    const [frozenWeek] = await pool.execute(
      'SELECT frozen FROM sbc_ai_spend_weeks WHERE week_start = ?',
      [resolvedWeekStart],
    );
    assert.equal(Number(frozenWeek[0].frozen), 1);

    await assert.rejects(
      () =>
        ledger.reserve({
          maxChargeUsd: 1,
          idempotencyKey: `idem_blocked_frozen_${tag}`,
          provider: 'openai',
          category: 'model',
          tenantId,
        }),
      { code: 'SBC_AI_BUDGET_FROZEN' },
    );
  } finally {
    // Safe because parsePoolConfig rejects every database except sbc_disposable_*.
    for (const id of createdIds) {
      await pool.execute('DELETE FROM sbc_ai_spend_events WHERE reservation_id = ?', [id]);
      await pool.execute('DELETE FROM sbc_ai_reservation_tenant_bindings WHERE reservation_id = ?', [id]);
      await pool.execute('DELETE FROM sbc_ai_spend_reservations WHERE reservation_id = ?', [id]);
    }
    await pool.execute('DELETE FROM sbc_ai_spend_adjustments WHERE idempotency_key LIKE ?', [`idem_adj_%_${tag}`]);
    if (resolvedWeekStart) {
      await pool.execute(
        'UPDATE sbc_ai_spend_weeks SET committed_usd = 0, reserved_usd = 0, frozen = 0 WHERE week_start = ?',
        [resolvedWeekStart],
      );
    }
    await pool.end();
  }
});
