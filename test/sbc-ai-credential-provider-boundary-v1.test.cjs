'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { executeWithSpendLedger } = require('../enterprise/sbc-ai-spend-execution-v1.cjs');
const { createCredentialVault } = require('../enterprise/sbc-credential-vault-v1.cjs');
const { createSpendBoundCredentialProvider } = require('../enterprise/sbc-ai-credential-provider-boundary-v1.cjs');

function fakeLedger(order, deny) {
  return {
    async reserve(input) {
      order.push('reserve');
      if (deny) throw Object.assign(new Error('budget denied'), { code: 'SBC_AI_BUDGET_EXCEEDED' });
      return { id: 'reservation-1', idempotencyKey: input.idempotencyKey, status: 'reserved' };
    },
    async commitUsage(input) {
      order.push('commit');
      return { id: 'usage-1', ...input };
    },
    async release() { order.push('release'); },
    async freezeReservation() { order.push('freeze'); },
  };
}

test('provider credential is decrypted only after shared spend reservation and wiped after provider execution', async () => {
  const order = [];
  const rows = new Map();
  const masterKey = crypto.randomBytes(32);
  const store = {
    async insert(row) { rows.set('sbc:openai:1', { ...row }); },
    async findVersion(tenantId, credentialId, version) {
      order.push('credential-read');
      return rows.get(tenantId + ':' + credentialId + ':' + version) || null;
    },
  };
  const vault = createCredentialVault({
    store,
    keyRing: () => masterKey,
    verifySpendReservation: async ({ idempotency_key }) => {
      order.push('reservation-verified');
      return idempotency_key === 'provider-call-1'
        ? { reservation_id: 'reservation-1', idempotency_key, status: 'reserved', provider: 'openai', category: 'model' }
        : null;
    },
  });
  await vault.putEncryptedCredential({
    tenant_id: 'sbc', credential_id: 'openai',
    credential_version: 1, encryption_key_version: 'key-v1',
  }, 'provider-secret');

  let credentialReference;
  const provider = {
    async executeWithCredential(request, credentialBuffer) {
      order.push('provider');
      credentialReference = credentialBuffer;
      assert.equal(credentialBuffer.toString('utf8'), 'provider-secret');
      return {
        output: { ok: true, prompt: request.prompt },
        actualCostUsd: 0.12,
        providerEventId: 'provider-event-1',
      };
    },
  };
  const wrappedProvider = createSpendBoundCredentialProvider({
    provider,
    credentialVault: vault,
    credentialRef: {
      tenant_id: 'sbc', credential_id: 'openai', credential_version: 1,
    },
    reservationIdempotencyKey: 'provider-call-1',
    providerName: 'openai',
    category: 'model',
  });

  const result = await executeWithSpendLedger({
    ledger: fakeLedger(order, false),
    providerName: 'openai',
    category: 'model',
    maxChargeUsd: 0.5,
    idempotencyKey: 'provider-call-1',
    provider: wrappedProvider,
    request: { prompt: 'hello' },
  });

  assert.deepEqual(order, [
    'reserve', 'reservation-verified', 'credential-read', 'provider', 'commit',
  ]);
  assert.equal(result.output.ok, true);
  assert.equal(credentialReference.every((byte) => byte === 0), true);
});

test('provider is never invoked and credentials are never read when spend reservation is denied', async () => {
  const order = [];
  const vault = createCredentialVault({
    store: {
      async insert() {},
      async findVersion() { order.push('credential-read'); return null; },
    },
    keyRing: () => crypto.randomBytes(32),
    verifySpendReservation: async () => {
      order.push('reservation-verified');
      return null;
    },
  });
  const provider = {
    async executeWithCredential() { order.push('provider'); return {}; },
  };
  const wrappedProvider = createSpendBoundCredentialProvider({
    provider,
    credentialVault: vault,
    credentialRef: {
      tenant_id: 'sbc', credential_id: 'openai', credential_version: 1,
    },
    reservationIdempotencyKey: 'denied-call',
    providerName: 'openai',
    category: 'model',
  });
  await assert.rejects(() => executeWithSpendLedger({
    ledger: fakeLedger(order, true),
    providerName: 'openai',
    category: 'model',
    maxChargeUsd: 0.5,
    idempotencyKey: 'denied-call',
    provider: wrappedProvider,
    request: { prompt: 'hello' },
  }), { code: 'SBC_AI_BUDGET_EXCEEDED' });
  assert.deepEqual(order, ['reserve']);
});
