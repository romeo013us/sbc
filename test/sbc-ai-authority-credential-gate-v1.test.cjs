'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const {
  serializeCanonicalFrame,
  computeApprovalDigest,
  computeOrderIntentDigest,
  computeExternalIdempotencyKey,
} = require('../enterprise/sbc-canonical-v1.cjs');
const { createCredentialVault } = require('../enterprise/sbc-credential-vault-v1.cjs');

function approvalPayload() {
  return {
    action_type: 'square.create_order_link',
    amount_cents: 49900,
    approval_policy_version: 'v1',
    catalog_version: '2027-01',
    currency: 'USD',
    customer_id: 'cust_1',
    crm_record_id: 'crm_1',
    discount_cents: 0,
    execution_id: 'exec_1',
    external_destination: 'square.orders',
    package_id: 'pkg_499',
    tenant_id: 'sbc',
  };
}

test('canonical frame sorts keys and uses UTF-8 byte lengths for names and values', () => {
  const payload = approvalPayload();
  const frame = serializeCanonicalFrame(payload);
  assert.match(frame, /K:11:customer_id=S:6:cust_1/);
  assert.match(frame, /K:12:execution_id=S:6:exec_1/);
  assert.equal(computeApprovalDigest(payload), computeApprovalDigest({ ...payload }));
  assert.notEqual(computeApprovalDigest(payload), computeApprovalDigest({
    ...payload, amount_cents: 50000,
  }));
});

test('canonical frame distinguishes missing, null, strings, and safe integers', () => {
  const fields = ['value'];
  const missing = serializeCanonicalFrame({}, fields);
  const explicitNull = serializeCanonicalFrame({ value: null }, fields);
  const textValue = serializeCanonicalFrame({ value: '7' }, fields);
  const integerValue = serializeCanonicalFrame({ value: 7 }, fields);
  assert.notEqual(missing, explicitNull);
  assert.notEqual(textValue, integerValue);
  assert.throws(() => serializeCanonicalFrame({ value: 1.5 }, fields), {
    code: 'SBC_CANONICAL_NON_SAFE_INTEGER',
  });
});

test('UTF-8 byte lengths use encoded bytes rather than JavaScript character counts', () => {
  const frame = serializeCanonicalFrame({ customer_id: 'cust_é' }, ['customer_id']);
  assert.match(frame, /S:7:cust_é/);
});

test('order intent digest is stable across execution IDs and price changes', () => {
  const first = approvalPayload();
  const second = {
    ...first, execution_id: 'exec_2', amount_cents: 59900, discount_cents: 1000,
  };
  assert.equal(computeOrderIntentDigest(first), computeOrderIntentDigest(second));
  assert.notEqual(computeApprovalDigest(first), computeApprovalDigest(second));
});

test('external idempotency key is deterministic and tenant-scoped', () => {
  const first = computeExternalIdempotencyKey('tenant_a', 'exec_1');
  assert.equal(first, computeExternalIdempotencyKey('tenant_a', 'exec_1'));
  assert.notEqual(first, computeExternalIdempotencyKey('tenant_b', 'exec_1'));
});

test('credential vault encrypts with fresh 96-bit nonces and requires a verified spend reservation', async () => {
  const masterKey = crypto.randomBytes(32);
  const rows = new Map();
  const store = {
    async insert(row) { rows.set(row.credential_version, { ...row }); },
    async findVersion(_tenantId, _credentialId, version) { return rows.get(version) || null; },
  };
  let reservationActive = false;
  const vault = createCredentialVault({
    store,
    keyRing: (version) => version === 'k1' ? masterKey : null,
    verifySpendReservation: async ({ reservation_id, tenant_id }) => (
      reservationActive ? { reservation_id, tenant_id, status: 'reserved' } : null
    ),
  });

  assert.equal(typeof vault.decrypt, 'undefined');
  await vault.putEncryptedCredential({
    tenant_id: 'sbc', credential_id: 'openai',
    credential_version: 1, encryption_key_version: 'k1',
  }, 'sk-test-secret');
  await vault.putEncryptedCredential({
    tenant_id: 'sbc', credential_id: 'openai',
    credential_version: 2, encryption_key_version: 'k1',
  }, 'sk-test-secret');

  const first = rows.get(1);
  const second = rows.get(2);
  assert.equal(first.nonce_12.length, 12);
  assert.notEqual(first.nonce_12.toString('hex'), second.nonce_12.toString('hex'));

  const ref = {
    reservation_id: 'res_1', tenant_id: 'sbc',
    credential_id: 'openai', credential_version: 1, encryption_key_version: 'k1',
  };
  await assert.rejects(
    () => vault.withSpendReservedCredential({ ...ref, reservation_id: '' }, async () => {}),
    { code: 'SBC_SPEND_RESERVATION_REQUIRED' },
  );
  await assert.rejects(
    () => vault.withSpendReservedCredential(ref, async () => {}),
    { code: 'SBC_SPEND_RESERVATION_REQUIRED' },
  );

  reservationActive = true;
  let observed = '';
  let secretReference;
  await vault.withSpendReservedCredential(ref, async (secretBuffer) => {
    secretReference = secretBuffer;
    observed = secretBuffer.toString('utf8');
    return 'provider-result';
  });
  assert.equal(observed, 'sk-test-secret');
  assert.equal(secretReference.every((byte) => byte === 0), true);
});

test('credential vault fails closed for revoked credentials and authenticated AAD tampering', async () => {
  const masterKey = crypto.randomBytes(32);
  const rows = new Map();
  const store = {
    async insert(row) { rows.set(row.credential_version, { ...row }); },
    async findVersion(_tenantId, _credentialId, version) { return rows.get(version) || null; },
  };
  const vault = createCredentialVault({
    store,
    keyRing: () => masterKey,
    verifySpendReservation: async ({ reservation_id, tenant_id }) => ({
      reservation_id, tenant_id, status: 'reserved',
    }),
  });
  const meta = {
    tenant_id: 'sbc', credential_id: 'openai',
    credential_version: 1, encryption_key_version: 'k1',
  };
  await vault.putEncryptedCredential(meta, 'sk-secret');
  const ref = { ...meta, reservation_id: 'res_1' };

  rows.get(1).status = 'disabled';
  await assert.rejects(
    () => vault.withSpendReservedCredential(ref, async () => {}),
    { code: 'SBC_CREDENTIAL_DISABLED' },
  );
  rows.get(1).status = 'revoked';
  await assert.rejects(
    () => vault.withSpendReservedCredential(ref, async () => {}),
    { code: 'SBC_CREDENTIAL_REVOKED' },
  );

  rows.get(1).status = 'active';
  rows.get(1).tenant_id = 'tampered-tenant';
  await assert.rejects(
    () => vault.withSpendReservedCredential(ref, async () => {}),
    { code: 'SBC_CREDENTIAL_AUTH_FAILED' },
  );
});

test('credential store errors are sanitized and never return provider-key material', async () => {
  const masterKey = crypto.randomBytes(32);
  const rows = new Map();
  const vault = createCredentialVault({
    store: {
      async insert(row) { rows.set(1, row); },
      async findVersion() { throw new Error('provider key sk-secret leaked'); },
    },
    keyRing: () => masterKey,
    verifySpendReservation: async ({ reservation_id, tenant_id }) => ({
      reservation_id, tenant_id, status: 'reserved',
    }),
  });
  await vault.putEncryptedCredential({
    tenant_id: 'sbc', credential_id: 'openai',
    credential_version: 1, encryption_key_version: 'k1',
  }, 'sk-secret');
  await assert.rejects(
    () => vault.withSpendReservedCredential({
      reservation_id: 'res_1', tenant_id: 'sbc',
      credential_id: 'openai', credential_version: 1,
    }, async () => {}),
    (error) => {
      assert.equal(error.code, 'SBC_CREDENTIAL_STORE_UNAVAILABLE');
      assert.equal(error.message.includes('sk-secret'), false);
      return true;
    },
  );
});


test('additive migration enforces tenant-bound approvals and active duplicate order intent', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const sql = fs.readFileSync(
    path.join(__dirname, '../migrations/20270101_001_sbc_authority_and_credentials_v1.sql'),
    'utf8',
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS level2_action_approvals/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS level2_action_executions/);
  assert.match(sql, /UNIQUE KEY uq_l2_exec_active_intent/);
  assert.match(sql, /FOREIGN KEY \(tenant_id, approval_id\)/);
  assert.match(sql, /UNIQUE KEY uq_provider_credential_nonce/);
  assert.match(sql, /CHECK \(OCTET_LENGTH\(nonce_12\) = 12\)/);
});
