'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createMysqlLevel2ExecutionRepository,
} = require('../enterprise/sbc-ai-level2-execution-v1.cjs');
const {
  computeApprovalDigest,
  computeExternalIdempotencyKey,
} = require('../enterprise/sbc-canonical-v1.cjs');

function makePool() {
  const state = { approval: null, execution: null, statements: [] };
  async function execute(sql, params = []) {
    state.statements.push(sql);
    if (sql.startsWith('INSERT INTO level2_action_approvals')) {
      state.approval = {
        approval_id: params[0], tenant_id: params[1], execution_id: params[2],
        order_intent_sha256: params[3], customer_id: params[4], crm_record_id: params[5],
        action_type: params[6], external_destination: params[7], package_id: params[8],
        catalog_version: params[9], approval_policy_version: params[10],
        amount_cents: params[11], discount_cents: params[12], currency: params[13],
        payload_sha256: params[14], supervisor_verdict: 'APPROVED',
        supervisor_reservation_id: params[15], runtime_ttl_ms: params[16],
        expires_at_utc: params[17], consumed_at_utc: null,
      };
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO level2_action_executions')) {
      state.execution = {
        execution_id: params[0], tenant_id: params[1], approval_id: params[2],
        order_intent_sha256: params[3], payload_sha256: params[4],
        external_idempotency_key: params[5], state: 'APPROVED',
        reconciliation_required: 0, external_ref: null,
      };
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT execution_id,tenant_id,approval_id')) {
      return [[state.execution ? { ...state.execution } : null], []];
    }
    if (sql.startsWith('SELECT approval_id,payload_sha256')) {
      return [[state.approval ? { ...state.approval } : null], []];
    }
    if (sql.startsWith('UPDATE level2_action_approvals SET consumed_at_utc')) {
      if (!state.approval || state.approval.consumed_at_utc) return [{ affectedRows: 0 }, []];
      state.approval.consumed_at_utc = '2027-01-01 12:00:00.000';
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith("UPDATE level2_action_executions SET state='CLAIMED'")) {
      if (!state.execution || state.execution.state !== 'APPROVED') return [{ affectedRows: 0 }, []];
      state.execution.state = 'CLAIMED';
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE level2_action_executions SET state=')) {
      const toState = params[0];
      const fromCount = sql.match(/state IN \(([^)]+)\)/)?.[1]?.split(',').length || 0;
      const tenantId = params[params.length - fromCount - 3];
      const executionId = params[params.length - fromCount - 2];
      const idempotencyKey = params[params.length - fromCount - 1];
      const fromStates = params.slice(-fromCount);
      if (!state.execution || state.execution.tenant_id !== tenantId ||
          state.execution.execution_id !== executionId ||
          state.execution.external_idempotency_key !== idempotencyKey ||
          !fromStates.includes(state.execution.state)) return [{ affectedRows: 0 }, []];
      state.execution.state = toState;
      if (sql.includes('external_ref=?')) state.execution.external_ref = params[1];
      if (sql.includes('last_error_code=?')) state.execution.last_error_code = params[1];
      if (sql.includes('reconciliation_required=1')) state.execution.reconciliation_required = 1;
      else state.execution.reconciliation_required = 0;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT execution_id,tenant_id,approval_id,order_intent_sha256')) {
      return [[state.execution], []];
    }
    return [{ affectedRows: 1 }, []];
  }
  const connection = {
    execute,
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
  };
  return {
    state,
    async getConnection() { return connection; },
    execute,
  };
}

function validPayload() {
  return {
    action_type: 'square.create_order_link',
    tenant_id: 'sbc',
    customer_id: 'cust_1',
    crm_record_id: 'crm_1',
    package_id: 'pkg_499',
    catalog_version: 'catalog-v1',
    approval_policy_version: 'policy-v1',
    external_destination: 'square.orders',
    currency: 'USD',
    amount_cents: 49900,
    discount_cents: 0,
    execution_id: 'exec_1',
  };
}
function makeRepository(pool, calls, overrides = {}) {
  return createMysqlLevel2ExecutionRepository({
    pool,
    resolveLevel2Preconditions: async (payload) => {
      calls.push('deterministic-preflight');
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
    verifySupervisorApproval: async ({ reservationId }) => {
      calls.push('supervisor');
      return { approved: true, reservationId };
    },
    verifyExternalReconciliation: async () => ({
      confirmed: true, outcome: 'SUCCEEDED', externalRef: 'square-order-123',
    }),
    ...overrides,
  });
}

test('Level 2 preflight precedes supervisor and creates a canonical approval', async () => {
  const pool = makePool();
  const calls = [];
  const repository = makeRepository(pool, calls);
  const payload = validPayload();
  const preflightToken = await repository.preflightLevel2Action(payload);
  const created = await repository.createApprovedExecution({
    approvalId: 'approval_1',
    executionId: payload.execution_id,
    payload,
    preflightToken,
    supervisorReservationId: 'supervisor-reservation-1',
    supervisorApprovalToken: 'opaque-supervisor-token',
    runtimeTtlMs: 900000,
    now: '2027-01-01T12:00:00.000Z',
  });
  assert.deepEqual(calls, ['deterministic-preflight', 'supervisor']);
  assert.equal(created.state, 'APPROVED');
  assert.equal(created.payloadSha256, computeApprovalDigest(payload));
  assert.equal(
    created.externalIdempotencyKey,
    computeExternalIdempotencyKey('sbc', 'exec_1'),
  );
  assert.equal(pool.state.approval.supervisor_verdict, 'APPROVED');
  assert.equal(pool.state.execution.state, 'APPROVED');
});

test('preflight token is one-use and bound to the exact canonical payload', async () => {
  const pool = makePool();
  const calls = [];
  const repository = makeRepository(pool, calls);
  const payload = validPayload();
  const token = await repository.preflightLevel2Action(payload);
  await assert.rejects(() => repository.createApprovedExecution({
    approvalId: 'approval_1',
    executionId: payload.execution_id,
    payload: { ...payload, amount_cents: 59900 },
    preflightToken: token,
    supervisorReservationId: 'supervisor-reservation-1',
    runtimeTtlMs: 900000,
  }), { code: 'SBC_L2_DETERMINISTIC_PREFLIGHT_REQUIRED' });
  assert.deepEqual(calls, ['deterministic-preflight']);
});

test('deterministic price-floor failure prevents supervisor approval', async () => {
  const pool = makePool();
  const calls = [];
  const repository = makeRepository(pool, calls, {
    resolveLevel2Preconditions: async () => ({
      verifiedContact: true,
      packageActive: true,
      externalDestinationAllowed: true,
      packageId: 'pkg_499',
      catalogVersion: 'catalog-v1',
      currency: 'USD',
      priceFloorCents: 50000,
    }),
  });
  await assert.rejects(
    () => repository.preflightLevel2Action(validPayload()),
    { code: 'SBC_L2_DETERMINISTIC_PRECONDITION_FAILED' },
  );
  assert.deepEqual(calls, []);
});

test('execution state machine claims once, marks EXECUTING, and reconciles UNKNOWN', async () => {
  const pool = makePool();
  const calls = [];
  const repository = makeRepository(pool, calls);
  const payload = validPayload();
  const preflightToken = await repository.preflightLevel2Action(payload);
  const created = await repository.createApprovedExecution({
    approvalId: 'approval_1',
    executionId: payload.execution_id,
    payload,
    preflightToken,
    supervisorReservationId: 'supervisor-reservation-1',
    runtimeTtlMs: 900000,
  });
  const claimInput = {
    tenantId: 'sbc',
    executionId: 'exec_1',
    approvalId: 'approval_1',
    payloadSha256: created.payloadSha256,
  };
  const claimed = await repository.claimExecution(claimInput);
  assert.equal(claimed.state, 'CLAIMED');
  assert.equal(pool.state.approval.consumed_at_utc, '2027-01-01 12:00:00.000');
  await assert.rejects(
    () => repository.claimExecution(claimInput),
    { code: 'SBC_L2_EXECUTION_NOT_CLAIMABLE' },
  );

  const transitionInput = {
    tenantId: 'sbc',
    executionId: 'exec_1',
    externalIdempotencyKey: created.externalIdempotencyKey,
  };
  assert.equal((await repository.markExecuting(transitionInput)).state, 'EXECUTING');
  await assert.rejects(
    () => repository.markFailed({ ...transitionInput, errorCode: 'TIMEOUT' }),
    { code: 'SBC_L2_INVALID_STATE_TRANSITION' },
  );
  assert.equal((await repository.markUnknown({
    ...transitionInput, errorCode: 'SQUARE_TIMEOUT',
  })).state, 'UNKNOWN');
  assert.equal(pool.state.execution.reconciliation_required, 1);
  assert.equal((await repository.reconcileUnknown(transitionInput)).state, 'SUCCEEDED');
  assert.equal(pool.state.execution.external_ref, 'square-order-123');
  assert.equal(pool.state.execution.reconciliation_required, 0);
});

test('execution state machine rejects invalid transitions and supports definite failure', async () => {
  const pool = makePool();
  const calls = [];
  const repository = makeRepository(pool, calls);
  const payload = validPayload();
  const preflightToken = await repository.preflightLevel2Action(payload);
  const created = await repository.createApprovedExecution({
    approvalId: 'approval_1',
    executionId: payload.execution_id,
    payload,
    preflightToken,
    supervisorReservationId: 'supervisor-reservation-1',
    runtimeTtlMs: 900000,
  });
  const transitionInput = {
    tenantId: 'sbc',
    executionId: 'exec_1',
    externalIdempotencyKey: created.externalIdempotencyKey,
  };
  await assert.rejects(
    () => repository.markSucceeded({ ...transitionInput, externalRef: 'order-1' }),
    { code: 'SBC_L2_INVALID_STATE_TRANSITION' },
  );
  await repository.claimExecution({
    tenantId: 'sbc', executionId: 'exec_1',
    approvalId: 'approval_1', payloadSha256: created.payloadSha256,
  });
  assert.equal((await repository.markFailed({
    ...transitionInput, errorCode: 'SQUARE_REJECTED',
  })).state, 'FAILED');
});
