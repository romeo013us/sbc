'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createMysqlCredentialStore } = require('../enterprise/sbc-ai-credential-mysql-v1.cjs');

test('MySQL credential store persists ciphertext, reads status on every access, and verifies live reservations', async () => {
  const calls = [];
  const credentialRow = {
    tenant_id: 'sbc',
    credential_id: 'openai',
    credential_version: 3,
    encryption_key_version: 'kms-v2',
    nonce_12: Buffer.alloc(12, 1),
    auth_tag_16: Buffer.alloc(16, 2),
    ciphertext: Buffer.from('ciphertext'),
    status: 'active',
  };
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.startsWith('INSERT INTO provider_credentials')) return [{ affectedRows: 1 }, []];
      if (sql.includes('FROM provider_credentials')) return [[credentialRow], []];
      if (sql.includes('FROM sbc_ai_spend_reservations')) {
        return [[{
          reservation_id: 'res_1',
          idempotency_key: 'ai-call-1',
          status: 'reserved',
          provider: 'openai',
          category: 'model',
        }], []];
      }
      if (sql.startsWith('UPDATE provider_credentials')) return [{ affectedRows: 1 }, []];
      throw new Error('unexpected SQL');
    },
  };
  const store = createMysqlCredentialStore({ pool });

  await store.insert(credentialRow);
  const loaded = await store.findVersion('sbc', 'openai', 3);
  assert.equal(loaded.status, 'active');
  assert.equal(loaded.nonce_12.length, 12);
  assert.equal(loaded.ciphertext.toString(), 'ciphertext');

  const byId = await store.verifySpendReservation({ reservation_id: 'res_1' });
  assert.equal(byId.reservation_id, 'res_1');
  assert.equal(byId.status, 'reserved');
  const byKey = await store.verifySpendReservation({ idempotency_key: 'ai-call-1', provider_name: 'openai', category: 'model' });
  assert.equal(byKey.idempotency_key, 'ai-call-1');

  const disabled = await store.disable({
    tenantId: 'sbc', credentialId: 'openai', credentialVersion: 3,
  });
  assert.equal(disabled.affectedRows, 1);
  assert.equal(disabled.status, 'disabled');
  const revoked = await store.revoke({
    tenantId: 'sbc', credentialId: 'openai', credentialVersion: 3,
  });
  assert.equal(revoked.status, 'revoked');
  assert.equal(calls.length, 6);
});

test('MySQL credential store rejects an invalid pool and invalid status', async () => {
  assert.throws(() => createMysqlCredentialStore({ pool: {} }), /SBC_CREDENTIAL_MYSQL_POOL_REQUIRED/);
  const store = createMysqlCredentialStore({
    pool: { execute: async () => [{ affectedRows: 0 }, []] },
  });
  await assert.rejects(
    () => store.setStatus({
      tenantId: 'sbc', credentialId: 'openai', credentialVersion: 1, status: 'deleted',
    }),
    { code: 'SBC_CREDENTIAL_STATUS_INVALID' },
  );
});
