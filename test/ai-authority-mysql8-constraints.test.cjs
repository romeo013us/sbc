'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const mysql = require('mysql2/promise');
const {
  computeApprovalDigest,
  computeOrderIntentDigest,
  computeExternalIdempotencyKey,
} = require('../enterprise/sbc-canonical-v1.cjs');
const {
  createMysqlLevel2ExecutionRepository,
} = require('../enterprise/sbc-ai-level2-execution-v1.cjs');

const MYSQL_URL = process.env.MYSQL_TEST_URL;
const MIGRATION_SQL_PATH = process.env.MIGRATION_SQL_PATH ||
  'migrations/20270101_001_sbc_authority_and_credentials_v1.sql';

function parsePoolOptions(connectionUrl, overrides = {}) {
  const parsed = new URL(connectionUrl);
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    timezone: 'Z',
    ...overrides,
  };
}

async function applyPr883Migration() {
  const sql = fs.readFileSync(path.resolve(MIGRATION_SQL_PATH), 'utf8');
  const connection = await mysql.createConnection(
    parsePoolOptions(MYSQL_URL, { multipleStatements: true }),
  );
  try {
    await connection.query(sql);
  } finally {
    await connection.end();
  }
}

function buildPayload(tenantId, executionId) {
  return {
    action_type: 'square.create_order_link',
    tenant_id: tenantId,
    customer_id: 'cust_01',
    crm_record_id: 'crm_01',
    package_id: 'pkg_499',
    catalog_version: '2027-01',
    approval_policy_version: 'v1',
    external_destination: 'square.orders',
    currency: 'USD',
    execution_id: executionId,
    amount_cents: 49900,
    discount_cents: 0,
  };
}

function makeRepository(pool, verifyExternalReconciliation) {
  return createMysqlLevel2ExecutionRepository({
    pool,
    allowedActionTypes: ['square.create_order_link'],
    async resolveLevel2Preconditions(payload) {
      return {
        verifiedContact: true,
        packageActive: true,
        externalDestinationAllowed: true,
        packageId: payload.package_id,
        catalogVersion: payload.catalog_version,
        currency: payload.currency,
        priceFloorCents: 39900,
      };
    },
    async verifySupervisorApproval({ reservationId }) {
      return { approved: true, reservationId };
    },
    verifyExternalReconciliation,
  });
}

async function createApproved(repo, payload, approvalId) {
  const preflightToken = await repo.preflightLevel2Action(payload);
  return repo.createApprovedExecution({
    approvalId,
    executionId: payload.execution_id,
    payload,
    preflightToken,
    supervisorReservationId: `reservation_${payload.execution_id}`,
    runtimeTtlMs: 900000,
  });
}

async function cleanupTenants(pool, tenantIds) {
  for (const tenantId of tenantIds) {
    await pool.execute(
      'DELETE FROM level2_action_executions WHERE tenant_id = ?',
      [tenantId],
    );
    await pool.execute(
      'DELETE FROM level2_action_approvals WHERE tenant_id = ?',
      [tenantId],
    );
  }
}

test('MySQL 8: concurrent claims serialize duplicate intent; UNKNOWN remains locked until confirmed FAILED', {
  skip: !MYSQL_URL,
}, async () => {
  await applyPr883Migration();
  const pool = mysql.createPool(parsePoolOptions(MYSQL_URL, { connectionLimit: 6 }));
  const tenantId = `sbc_m8_${crypto.randomBytes(6).toString('hex')}`;
  const exec1 = `exec_1_${tenantId}`;
  const exec2 = `exec_2_${tenantId}`;
  const app1 = `app_1_${tenantId}`;
  const app2 = `app_2_${tenantId}`;
  const payload1 = buildPayload(tenantId, exec1);
  const payload2 = buildPayload(tenantId, exec2);

  let reconciliationMode = 'inconclusive';
  const seenContexts = [];
  const repo = makeRepository(pool, async (context) => {
    seenContexts.push(context);
    if (reconciliationMode === 'throw') {
      throw new Error('SQUARE_RECONCILE_TRANSPORT_ERROR');
    }
    if (reconciliationMode === 'inconclusive') return { confirmed: false };
    return {
      confirmed: true,
      outcome: 'FAILED',
      errorCode: 'SQUARE_ORDER_NOT_CREATED',
    };
  });

  try {
    const [created1, created2] = await Promise.all([
      createApproved(repo, payload1, app1),
      createApproved(repo, payload2, app2),
    ]);
    assert.equal(created1.state, 'APPROVED');
    assert.equal(created2.state, 'APPROVED');
    assert.equal(created1.orderIntentSha256, created2.orderIntentSha256);

    const settled = await Promise.allSettled([
      repo.claimExecution({
        tenantId,
        executionId: exec1,
        approvalId: app1,
        payloadSha256: computeApprovalDigest(payload1),
      }),
      repo.claimExecution({
        tenantId,
        executionId: exec2,
        approvalId: app2,
        payloadSha256: computeApprovalDigest(payload2),
      }),
    ]);
    assert.equal(settled.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(settled.filter((result) => result.status === 'rejected').length, 1);

    const winnerExec = settled[0].status === 'fulfilled' ? exec1 : exec2;
    const loserExec = settled[0].status === 'fulfilled' ? exec2 : exec1;
    const loserApp = settled[0].status === 'fulfilled' ? app2 : app1;
    const loserPayload = settled[0].status === 'fulfilled' ? payload2 : payload1;
    const winnerCreated = winnerExec === exec1 ? created1 : created2;
    const winnerKey = winnerCreated.externalIdempotencyKey;
    const transitionInput = {
      tenantId,
      executionId: winnerExec,
      externalIdempotencyKey: winnerKey,
    };

    assert.equal(
      winnerKey,
      computeExternalIdempotencyKey(tenantId, winnerExec),
    );
    await repo.markExecuting(transitionInput);
    await repo.markUnknown({
      ...transitionInput,
      errorCode: 'SQUARE_TIMEOUT',
    });

    const inconclusive = await repo.reconcileUnknown(transitionInput);
    assert.equal(inconclusive.state, 'UNKNOWN');
    assert.equal((await repo.getExecution({ tenantId, executionId: winnerExec })).state, 'UNKNOWN');

    await assert.rejects(() => repo.claimExecution({
      tenantId,
      executionId: loserExec,
      approvalId: loserApp,
      payloadSha256: computeApprovalDigest(loserPayload),
    }));

    reconciliationMode = 'throw';
    await assert.rejects(
      () => repo.reconcileUnknown(transitionInput),
      { code: 'SBC_L2_RECONCILIATION_UNVERIFIED' },
    );
    assert.equal((await repo.getExecution({ tenantId, executionId: winnerExec })).state, 'UNKNOWN');

    reconciliationMode = 'confirmed_failed';
    const reconciled = await repo.reconcileUnknown(transitionInput);
    assert.equal(reconciled.state, 'FAILED');
    assert.equal((await repo.getExecution({ tenantId, executionId: winnerExec })).state, 'FAILED');

    const retry = await repo.claimExecution({
      tenantId,
      executionId: loserExec,
      approvalId: loserApp,
      payloadSha256: computeApprovalDigest(loserPayload),
    });
    assert.equal(retry.state, 'CLAIMED');
    assert.ok(seenContexts.length >= 3);
    assert.ok(seenContexts.every((context) =>
      context.tenantId === tenantId &&
      context.executionId === winnerExec &&
      context.externalIdempotencyKey === winnerKey
    ));
  } finally {
    try {
      await cleanupTenants(pool, [tenantId]);
    } finally {
      await pool.end();
    }
  }
});

test('MySQL 8: composite tenant/approval foreign key rejects a cross-tenant reference', {
  skip: !MYSQL_URL,
}, async () => {
  await applyPr883Migration();
  const pool = mysql.createPool(parsePoolOptions(MYSQL_URL, { connectionLimit: 2 }));
  const tenantA = `sbc_a_${crypto.randomBytes(6).toString('hex')}`;
  const tenantB = `sbc_b_${crypto.randomBytes(6).toString('hex')}`;
  const execA = `exec_a_${tenantA}`;
  const execB = `exec_b_${tenantB}`;
  const crossTenantExec = `exec_cross_${tenantA}`;
  const approvalA = `app_a_${tenantA}`;
  const approvalB = `app_b_${tenantB}`;
  const payloadA = buildPayload(tenantA, execA);
  const payloadB = buildPayload(tenantB, execB);
  const repo = makeRepository(pool, async () => ({ confirmed: false }));

  try {
    const createdA = await createApproved(repo, payloadA, approvalA);
    const createdB = await createApproved(repo, payloadB, approvalB);

    // Create a tenantB parent approval with no execution row. This ensures
    // uq_l2_exec_approval and the execution PRIMARY KEY cannot mask the
    // composite (tenant_id, approval_id) foreign-key violation.
    const unusedTenantBApprovalId = `app_b_unused_${crypto.randomBytes(4).toString('hex')}`;
    const crossTenantPayload = buildPayload(tenantB, crossTenantExec);

    await pool.execute(
      `INSERT INTO level2_action_approvals (
        approval_id, tenant_id, execution_id, order_intent_sha256,
        customer_id, crm_record_id, action_type, external_destination,
        package_id, catalog_version, approval_policy_version,
        amount_cents, discount_cents, currency, payload_sha256,
        supervisor_verdict, supervisor_reservation_id, runtime_ttl_ms, expires_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?, 900000,
        DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE))`,
      [
        unusedTenantBApprovalId,
        tenantB,
        crossTenantExec,
        computeOrderIntentDigest(crossTenantPayload),
        crossTenantPayload.customer_id,
        crossTenantPayload.crm_record_id,
        crossTenantPayload.action_type,
        crossTenantPayload.external_destination,
        crossTenantPayload.package_id,
        crossTenantPayload.catalog_version,
        crossTenantPayload.approval_policy_version,
        crossTenantPayload.amount_cents,
        crossTenantPayload.discount_cents,
        crossTenantPayload.currency,
        computeApprovalDigest(crossTenantPayload),
        `res_${crossTenantExec}`,
      ],
    );

    const [parentExecutions] = await pool.execute(
      'SELECT COUNT(*) AS execution_count FROM level2_action_executions WHERE approval_id = ?',
      [unusedTenantBApprovalId],
    );
    assert.equal(Number(parentExecutions[0].execution_count), 0);

    await assert.rejects(
      () => pool.execute(
        'INSERT INTO level2_action_executions ' +
        '(execution_id,tenant_id,approval_id,order_intent_sha256,payload_sha256,' +
        'external_idempotency_key,state,created_at_utc,updated_at_utc) ' +
        "VALUES (?,?,?,?,?,?,'APPROVED',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))",
        [
          crossTenantExec,
          tenantA,
          unusedTenantBApprovalId,
          computeOrderIntentDigest(buildPayload(tenantA, crossTenantExec)),
          computeApprovalDigest(buildPayload(tenantA, crossTenantExec)),
          computeExternalIdempotencyKey(tenantA, crossTenantExec),
        ],
      ),
      (err) => err.code === 'ER_NO_REFERENCED_ROW_2',
    );

    assert.equal(createdA.tenantId, tenantA);
    assert.equal(createdB.tenantId, tenantB);
  } finally {
    try {
      await cleanupTenants(pool, [tenantB, tenantA]);
    } finally {
      await pool.end();
    }
  }
});
