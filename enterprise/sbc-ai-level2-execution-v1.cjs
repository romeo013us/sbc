'use strict';

const {
  computeApprovalDigest,
  computeOrderIntentDigest,
  computeExternalIdempotencyKey,
} = require('./sbc-canonical-v1.cjs');

const DEFAULT_LEVEL2_ACTIONS = Object.freeze([
  'square.create_order_link',
  'square.create_order',
]);

function fail(code, message) {
  const error = new Error(message || code);
  error.code = code;
  return error;
}
function unwrap(result) {
  return Array.isArray(result) ? result[0] : result;
}
function toMysqlUtcDatetime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('SBC_L2_INVALID_UTC_TIME');
  return date.toISOString().slice(0, 23).replace('T', ' ');
}
function affectedRows(result) {
  return Number(result && result.affectedRows || 0);
}
function requireString(value, code) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(code);
}
function validatePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('SBC_L2_PAYLOAD_REQUIRED');
  }
  for (const key of [
    'action_type', 'tenant_id', 'customer_id', 'crm_record_id',
    'package_id', 'catalog_version', 'approval_policy_version',
    'external_destination', 'currency', 'execution_id',
  ]) requireString(payload[key], 'SBC_L2_PAYLOAD_FIELD_REQUIRED:' + key);
  for (const key of ['amount_cents', 'discount_cents']) {
    if (!Number.isSafeInteger(payload[key]) || payload[key] < 0) {
      throw new TypeError('SBC_L2_INVALID_MONEY_FIELD:' + key);
    }
  }
  if (payload.discount_cents > payload.amount_cents) {
    throw fail('SBC_L2_DISCOUNT_EXCEEDS_AMOUNT');
  }
  if (!/^[A-Z]{3}$/.test(payload.currency)) throw new TypeError('SBC_L2_CURRENCY_INVALID');
}

function createMysqlLevel2ExecutionRepository({
  pool,
  resolveLevel2Preconditions,
  verifySupervisorApproval,
  verifyExternalReconciliation,
  allowedActionTypes = DEFAULT_LEVEL2_ACTIONS,
} = {}) {
  if (!pool || typeof pool.getConnection !== 'function' || typeof pool.execute !== 'function') {
    throw new TypeError('SBC_L2_MYSQL_POOL_REQUIRED');
  }
  if (typeof resolveLevel2Preconditions !== 'function') {
    throw new TypeError('SBC_L2_PRECONDITION_RESOLVER_REQUIRED');
  }
  if (typeof verifySupervisorApproval !== 'function') {
    throw new TypeError('SBC_L2_SUPERVISOR_VERIFIER_REQUIRED');
  }
  if (typeof verifyExternalReconciliation !== 'function') {
    throw new TypeError('SBC_L2_SQUARE_RECONCILIATION_VERIFIER_REQUIRED');
  }
  if (!Array.isArray(allowedActionTypes) || !allowedActionTypes.length) {
    throw new TypeError('SBC_L2_ACTION_ALLOWLIST_REQUIRED');
  }
  const preflightTokens = new WeakMap();

  async function assertDeterministicPreconditions(payload) {
    validatePayload(payload);
    if (!allowedActionTypes.includes(payload.action_type)) {
      throw fail('SBC_L2_ACTION_NOT_AUTHORIZED');
    }
    const preconditions = await resolveLevel2Preconditions(Object.freeze({ ...payload }));
    if (!preconditions || preconditions.verifiedContact !== true ||
        preconditions.packageActive !== true ||
        preconditions.externalDestinationAllowed !== true ||
        preconditions.packageId !== payload.package_id ||
        preconditions.catalogVersion !== payload.catalog_version ||
        preconditions.currency !== payload.currency ||
        !Number.isSafeInteger(preconditions.priceFloorCents) ||
        preconditions.priceFloorCents < 0 ||
        (payload.amount_cents - payload.discount_cents) < preconditions.priceFloorCents) {
      throw fail('SBC_L2_DETERMINISTIC_PRECONDITION_FAILED');
    }
    return preconditions;
  }

  async function preflightLevel2Action(payload) {
    await assertDeterministicPreconditions(payload);
    const token = Object.freeze(Object.create(null));
    preflightTokens.set(token, {
      payloadSha256: computeApprovalDigest(payload),
      expiresAtMs: Date.now() + 60000,
    });
    return token;
  }

  async function transaction(work) {
    const connection = await pool.getConnection();
    let open = false;
    try {
      await connection.execute("SET time_zone = '+00:00'");
      await connection.beginTransaction();
      open = true;
      const tx = {
        async queryOne(sql, params) {
          const rows = unwrap(await connection.execute(sql, params || []));
          return Array.isArray(rows) ? (rows[0] || null) : null;
        },
        async execute(sql, params) {
          return unwrap(await connection.execute(sql, params || []));
        },
      };
      const result = await work(tx);
      await connection.commit();
      open = false;
      return result;
    } catch (error) {
      if (open) {
        try { await connection.rollback(); } catch (_) {}
      }
      if (error && (error.code === 'ER_DUP_ENTRY' || error.errno === 1062)) {
        const message = String(error.message || '');
        if (message.includes('uq_l2_exec_active_intent')) {
          throw fail('SBC_ORDER_INTENT_ALREADY_ACTIVE');
        }
        throw fail('SBC_L2_DUPLICATE_RECORD');
      }
      throw error;
    } finally {
      try { connection.release(); } catch (_) {}
    }
  }

  async function createApprovedExecution(input) {
    if (!input || typeof input !== 'object') throw new TypeError('SBC_L2_APPROVAL_INPUT_REQUIRED');
    const payload = input.payload;
    validatePayload(payload);
    const preflight = input.preflightToken && preflightTokens.get(input.preflightToken);
    if (!preflight || preflight.expiresAtMs <= Date.now() ||
        preflight.payloadSha256 !== computeApprovalDigest(payload)) {
      throw fail('SBC_L2_DETERMINISTIC_PREFLIGHT_REQUIRED');
    }
    preflightTokens.delete(input.preflightToken);

    requireString(input.approvalId, 'SBC_L2_APPROVAL_ID_REQUIRED');
    if (input.executionId !== payload.execution_id) {
      throw fail('SBC_L2_EXECUTION_ID_MISMATCH');
    }
    requireString(input.supervisorReservationId, 'SBC_L2_SUPERVISOR_RESERVATION_REQUIRED');
    if (!Number.isSafeInteger(input.runtimeTtlMs) || input.runtimeTtlMs < 1 || input.runtimeTtlMs > 900000) {
      throw new TypeError('SBC_L2_RUNTIME_TTL_INVALID');
    }

    const supervisor = await verifySupervisorApproval({
      payload: Object.freeze({ ...payload }),
      reservationId: input.supervisorReservationId,
      approvalToken: input.supervisorApprovalToken || null,
    });
    if (!supervisor || supervisor.approved !== true ||
        supervisor.reservationId !== input.supervisorReservationId) {
      throw fail('SBC_L2_SUPERVISOR_REJECTED');
    }

    const now = new Date(input.now || Date.now());
    if (!Number.isFinite(now.getTime())) throw new TypeError('SBC_L2_INVALID_UTC_TIME');
    const expiresAt = new Date(now.getTime() + input.runtimeTtlMs);
    const payloadSha256 = computeApprovalDigest(payload);
    const orderIntentSha256 = computeOrderIntentDigest(payload);
    const externalIdempotencyKey = computeExternalIdempotencyKey(
      payload.tenant_id, payload.execution_id,
    );

    await transaction(async (tx) => {
      await tx.execute(
        'INSERT INTO level2_action_approvals ' +
        '(approval_id,tenant_id,execution_id,order_intent_sha256,customer_id,crm_record_id,' +
        'action_type,external_destination,package_id,catalog_version,approval_policy_version,' +
        'amount_cents,discount_cents,currency,payload_sha256,supervisor_verdict,' +
        'supervisor_reservation_id,runtime_ttl_ms,expires_at_utc,created_at_utc) ' +
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'APPROVED',?,?,?,?)",
        [
          input.approvalId, payload.tenant_id, payload.execution_id, orderIntentSha256,
          payload.customer_id, payload.crm_record_id, payload.action_type,
          payload.external_destination, payload.package_id, payload.catalog_version,
          payload.approval_policy_version, payload.amount_cents, payload.discount_cents,
          payload.currency, payloadSha256, input.supervisorReservationId,
          input.runtimeTtlMs, toMysqlUtcDatetime(expiresAt), toMysqlUtcDatetime(now),
        ],
      );
      await tx.execute(
        'INSERT INTO level2_action_executions ' +
        '(execution_id,tenant_id,approval_id,order_intent_sha256,payload_sha256,' +
        'external_idempotency_key,state,created_at_utc,updated_at_utc) ' +
        "VALUES (?,?,?,?,?,?,'APPROVED',?,?)",
        [
          payload.execution_id, payload.tenant_id, input.approvalId,
          orderIntentSha256, payloadSha256, externalIdempotencyKey,
          toMysqlUtcDatetime(now), toMysqlUtcDatetime(now),
        ],
      );
    });

    return Object.freeze({
      approvalId: input.approvalId,
      executionId: payload.execution_id,
      tenantId: payload.tenant_id,
      payloadSha256,
      orderIntentSha256,
      externalIdempotencyKey,
      state: 'APPROVED',
      runtimeTtlMs: input.runtimeTtlMs,
      expiresAtUtc: expiresAt.toISOString(),
    });
  }

  async function claimExecution(input) {
    requireString(input && input.tenantId, 'SBC_L2_TENANT_REQUIRED');
    requireString(input && input.executionId, 'SBC_L2_EXECUTION_ID_REQUIRED');
    requireString(input && input.approvalId, 'SBC_L2_APPROVAL_ID_REQUIRED');
    requireString(input && input.payloadSha256, 'SBC_L2_PAYLOAD_DIGEST_REQUIRED');

    return transaction(async (tx) => {
      const execution = await tx.queryOne(
        'SELECT execution_id,tenant_id,approval_id,payload_sha256,external_idempotency_key,state ' +
        'FROM level2_action_executions WHERE tenant_id=? AND execution_id=? FOR UPDATE',
        [input.tenantId, input.executionId],
      );
      if (!execution || execution.approval_id !== input.approvalId ||
          execution.payload_sha256 !== input.payloadSha256 || execution.state !== 'APPROVED') {
        throw fail('SBC_L2_EXECUTION_NOT_CLAIMABLE');
      }
      const approval = await tx.queryOne(
        "SELECT approval_id,payload_sha256,supervisor_verdict,consumed_at_utc " +
        "FROM level2_action_approvals WHERE tenant_id=? AND execution_id=? AND approval_id=? " +
        "AND supervisor_verdict='APPROVED' AND consumed_at_utc IS NULL " +
        'AND expires_at_utc > UTC_TIMESTAMP(3) FOR UPDATE',
        [input.tenantId, input.executionId, input.approvalId],
      );
      if (!approval || approval.payload_sha256 !== input.payloadSha256) {
        throw fail('SBC_L2_APPROVAL_INVALID_EXPIRED_OR_CONSUMED');
      }
      const consumed = await tx.execute(
        'UPDATE level2_action_approvals SET consumed_at_utc=UTC_TIMESTAMP(3) ' +
        'WHERE tenant_id=? AND execution_id=? AND approval_id=? AND payload_sha256=? ' +
        'AND consumed_at_utc IS NULL AND expires_at_utc > UTC_TIMESTAMP(3)',
        [input.tenantId, input.executionId, input.approvalId, input.payloadSha256],
      );
      if (affectedRows(consumed) !== 1) throw fail('SBC_L2_APPROVAL_CONSUMPTION_FAILED');
      const claimed = await tx.execute(
        "UPDATE level2_action_executions SET state='CLAIMED',updated_at_utc=UTC_TIMESTAMP(3) " +
        "WHERE tenant_id=? AND execution_id=? AND approval_id=? AND payload_sha256=? AND state='APPROVED'",
        [input.tenantId, input.executionId, input.approvalId, input.payloadSha256],
      );
      if (affectedRows(claimed) !== 1) throw fail('SBC_L2_EXECUTION_CLAIM_FAILED');
      return Object.freeze({
        executionId: execution.execution_id,
        tenantId: execution.tenant_id,
        externalIdempotencyKey: execution.external_idempotency_key,
        state: 'CLAIMED',
      });
    });
  }

  async function transition(input, fromStates, toState, extraSql, extraParams) {
    requireString(input && input.tenantId, 'SBC_L2_TENANT_REQUIRED');
    requireString(input && input.executionId, 'SBC_L2_EXECUTION_ID_REQUIRED');
    requireString(input && input.externalIdempotencyKey, 'SBC_L2_EXTERNAL_IDEMPOTENCY_REQUIRED');
    const placeholders = fromStates.map(() => '?').join(',');
    const result = unwrap(await pool.execute(
      'UPDATE level2_action_executions SET state=?,updated_at_utc=UTC_TIMESTAMP(3)' +
      (extraSql || '') + ' WHERE tenant_id=? AND execution_id=? AND external_idempotency_key=? ' +
      'AND state IN (' + placeholders + ')',
      [toState, ...(extraParams || []), input.tenantId, input.executionId,
        input.externalIdempotencyKey, ...fromStates],
    ));
    if (affectedRows(result) !== 1) throw fail('SBC_L2_INVALID_STATE_TRANSITION');
    return Object.freeze({ executionId: input.executionId, state: toState });
  }

  async function markExecuting(input) {
    return transition(input, ['CLAIMED'], 'EXECUTING');
  }
  async function markSucceeded(input) {
    requireString(input && input.externalRef, 'SBC_L2_EXTERNAL_REF_REQUIRED');
    return transition(input, ['EXECUTING'], 'SUCCEEDED',
      ',external_ref=?,reconciliation_required=0,last_error_code=NULL', [input.externalRef]);
  }
  async function markFailed(input) {
    const errorCode = String(input && input.errorCode || 'EXTERNAL_ACTION_FAILED').slice(0, 64);
    return transition(input, ['CLAIMED'], 'FAILED',
      ',reconciliation_required=0,last_error_code=?', [errorCode]);
  }
  async function markUnknown(input) {
    const errorCode = String(input && input.errorCode || 'EXTERNAL_OUTCOME_UNKNOWN').slice(0, 64);
    return transition(input, ['EXECUTING'], 'UNKNOWN',
      ',reconciliation_required=1,last_error_code=?', [errorCode]);
  }
  async function reconcileUnknown(input) {
    requireString(input && input.tenantId, 'SBC_L2_TENANT_REQUIRED');
    requireString(input && input.executionId, 'SBC_L2_EXECUTION_ID_REQUIRED');
    requireString(input && input.externalIdempotencyKey, 'SBC_L2_EXTERNAL_IDEMPOTENCY_REQUIRED');
    const current = await getExecution({
      tenantId: input.tenantId,
      executionId: input.executionId,
    });
    if (!current || current.state !== 'UNKNOWN' ||
        current.external_idempotency_key !== input.externalIdempotencyKey ||
        Number(current.reconciliation_required) !== 1) {
      throw fail('SBC_L2_RECONCILIATION_NOT_REQUIRED');
    }
    let evidence;
    try {
      evidence = await verifyExternalReconciliation(Object.freeze({
        tenantId: input.tenantId,
        executionId: input.executionId,
        externalIdempotencyKey: input.externalIdempotencyKey,
      }));
    } catch (_) {
      throw fail('SBC_L2_RECONCILIATION_UNVERIFIED');
    }
    if (!evidence || evidence.confirmed !== true) {
      return Object.freeze({ executionId: input.executionId, state: 'UNKNOWN', reconciliationRequired: true });
    }
    if (evidence.outcome === 'SUCCEEDED') {
      requireString(evidence.externalRef, 'SBC_L2_RECONCILIATION_EXTERNAL_REF_REQUIRED');
      return transition(input, ['UNKNOWN'], 'SUCCEEDED',
        ',external_ref=?,reconciliation_required=0,last_error_code=NULL',
        [evidence.externalRef]);
    }
    if (evidence.outcome === 'FAILED') {
      return transition(input, ['UNKNOWN'], 'FAILED',
        ',reconciliation_required=0,last_error_code=?',
        [String(evidence.errorCode || 'SQUARE_CONFIRMED_NOT_CREATED').slice(0, 64)]);
    }
    throw fail('SBC_L2_RECONCILIATION_OUTCOME_INVALID');
  }
  async function getExecution({ tenantId, executionId }) {
    const rows = unwrap(await pool.execute(
      'SELECT execution_id,tenant_id,approval_id,order_intent_sha256,payload_sha256,' +
      'external_idempotency_key,state,external_ref,reconciliation_required,last_error_code,' +
      'created_at_utc,updated_at_utc FROM level2_action_executions ' +
      'WHERE tenant_id=? AND execution_id=? LIMIT 1',
      [tenantId, executionId],
    ));
    const row = Array.isArray(rows) ? (rows[0] || null) : null;
    return row ? Object.freeze(row) : null;
  }

  return Object.freeze({
    preflightLevel2Action,
    createApprovedExecution,
    claimExecution,
    markExecuting,
    markSucceeded,
    markFailed,
    markUnknown,
    reconcileUnknown,
    getExecution,
  });
}

module.exports = Object.freeze({
  DEFAULT_LEVEL2_ACTIONS,
  createMysqlLevel2ExecutionRepository,
  validatePayload,
});
