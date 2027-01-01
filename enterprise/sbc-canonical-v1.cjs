'use strict';

const crypto = require('node:crypto');

const CANONICAL_VERSION = 'sbc.canonical.v1';
const APPROVAL_FIELDS = Object.freeze([
  'action_type', 'amount_cents', 'approval_policy_version', 'catalog_version',
  'currency', 'customer_id', 'discount_cents', 'execution_id',
  'external_destination', 'package_id', 'tenant_id',
]);
function codedError(ErrorCtor, code, message = code) {
  const err = new ErrorCtor(message);
  err.code = code;
  err.error = code;
  return err;
}

const ORDER_INTENT_FIELDS = Object.freeze([
  'action_type', 'catalog_version', 'currency', 'customer_id',
  'crm_record_id', 'external_destination', 'package_id', 'tenant_id',
]);

function encodeBytes(value) {
  const bytes = Buffer.from(value, 'utf8');
  return String(bytes.length) + ':' + bytes.toString('utf8');
}
function encodeTypedValue(hasKey, value) {
  if (!hasKey) return 'M:0:';
  if (value === null) return 'N:0:';
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw codedError(TypeError, 'SBC_CANONICAL_NON_SAFE_INTEGER');
    return 'I:' + encodeBytes(String(value));
  }
  if (typeof value === 'string') return 'S:' + encodeBytes(value);
  throw codedError(TypeError, 'SBC_CANONICAL_UNSUPPORTED_TYPE:' + typeof value);
}
function serializeCanonicalFrame(payload, fields) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw codedError(TypeError, 'SBC_CANONICAL_INVALID_PAYLOAD');
  }
  const selected = fields || APPROVAL_FIELDS;
  if (!Array.isArray(selected) || selected.some((field) => typeof field !== 'string')) {
    throw codedError(TypeError, 'SBC_CANONICAL_INVALID_FIELDS');
  }
  const sorted = Array.from(new Set(selected)).sort();
  const lines = ['V:' + encodeBytes(CANONICAL_VERSION), 'C:' + String(sorted.length)];
  for (const key of sorted) {
    const present = Object.prototype.hasOwnProperty.call(payload, key) && payload[key] !== undefined;
    lines.push('K:' + encodeBytes(key) + '=' + encodeTypedValue(present, payload[key]));
  }
  return lines.join('\n') + '\n';
}
function digest(payload, fields) {
  return crypto.createHash('sha256').update(serializeCanonicalFrame(payload, fields), 'utf8').digest('hex');
}
function computeApprovalDigest(payload) { return digest(payload, APPROVAL_FIELDS); }
function computeOrderIntentDigest(payload) { return digest(payload, ORDER_INTENT_FIELDS); }
function computeExternalIdempotencyKey(tenantId, executionId) {
  if (typeof tenantId !== 'string' || !tenantId || typeof executionId !== 'string' || !executionId) {
    throw codedError(TypeError, 'SBC_EXTERNAL_IDEMPOTENCY_INPUT_REQUIRED');
  }
  return crypto.createHash('sha256')
    .update('sbc.ext.v1|' + tenantId + '|' + executionId, 'utf8').digest('hex');
}
module.exports = Object.freeze({
  CANONICAL_VERSION, APPROVAL_FIELDS, ORDER_INTENT_FIELDS, serializeCanonicalFrame,
  computeApprovalDigest, computeOrderIntentDigest, computeExternalIdempotencyKey,
});
