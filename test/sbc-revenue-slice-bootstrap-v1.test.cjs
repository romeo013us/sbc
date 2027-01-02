'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createRevenueSliceBootstrap } = require('../enterprise/sbc-revenue-slice-bootstrap-v1.cjs');
const { computeApprovalDigest } = require('../enterprise/sbc-canonical-v1.cjs');

function fixture(t, overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sbc-bootstrap-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const keyDir = path.join(root, 'keys');
  const forbidden = path.join(root, 'repo');
  fs.mkdirSync(keyDir, { mode: 0o700 });
  fs.mkdirSync(forbidden, { mode: 0o700 });
  const keyPath = path.join(keyDir, 'k1.bin');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key, { mode: 0o600 });

  const rows = new Map();
  const credentialStore = {
    async insert(row) { rows.set([row.tenant_id, row.credential_id, row.credential_version].join(':'), row); },
    async findVersion(tenantId, credentialId, version) {
      return rows.get([tenantId, credentialId, version].join(':')) || null;
    },
  };
  const level2Calls = [];
  const level2Repository = {
    async createApprovedExecution(input) {
      level2Calls.push(['create', input]);
      return { approvalId: input.approvalId, executionId: input.executionId, tenantId: input.payload.tenant_id,
        payloadSha256: computeApprovalDigest(input.payload), state: 'APPROVED' };
    },
    async claimExecution(input) {
      level2Calls.push(['claim', input]);
      return { executionId: input.executionId, tenantId: input.tenantId, state: 'CLAIMED' };
    },
  };
  const humanReviewStore = {
    enabled: true,
    async list(input) {
      level2Calls.push(['review_read', input]);
      return overrides.reviews || [{
        id: '42', tenantId: 7, customerId: 'cust-1', status: 'approved',
        proposedPlan: { level2Execution: {
          approvalId: 'approval-1', executionId: 'exec-1',
          payloadSha256: computeApprovalDigest(validPayload()),
        } },
      }];
    },
  };
  const pool = { async getConnection() { throw new Error('Square DB must not be touched by these tests'); } };
  const bootstrap = createRevenueSliceBootstrap({
    pool, credentialStore,
    verifySpendReservation: async (input) => ({
      reservation_id: input.reservation_id, status: 'reserved',
      provider: input.provider_name, category: input.category,
    }),
    level2Repository, humanReviewStore,
    keyFiles: { k1: keyPath }, forbiddenRoots: [forbidden],
    expectedUid: typeof process.geteuid === 'function' ? process.geteuid() : 0,
    expectedMerchantId: 'merchant-test',
    notificationUrl: 'https://example.test/square/webhook',
    getSignatureKey: async () => 'test-signature-key',
  });
  return { bootstrap, key, keyPath, forbidden, level2Calls, credentialStore };
}

function validPayload() {
  return {
    action_type: 'square.create_order_link', tenant_id: '7', customer_id: 'cust-1',
    crm_record_id: 'crm-1', package_id: 'pkg-499', catalog_version: 'catalog-v1',
    approval_policy_version: 'policy-v1', external_destination: 'square.orders',
    currency: 'USD', amount_cents: 49900, discount_cents: 0, execution_id: 'exec-1',
  };
}

test('bootstrap wires host keyring into credential vault and round-trips only under reserved spend', async (t) => {
  const f = fixture(t);
  const meta = {
    tenant_id: '7', credential_id: 'square-test', credential_version: 1,
    encryption_key_version: 'k1',
  };
  await f.bootstrap.vault.putEncryptedCredential(meta, 'synthetic-provider-secret');
  const recovered = await f.bootstrap.vault.withSpendReservedCredential({
    reservation_id: 'reservation-1', tenant_id: '7', credential_id: 'square-test',
    credential_version: 1, provider_name: 'square', category: 'order_link',
  }, async (secret) => secret.toString('utf8'));
  assert.equal(recovered, 'synthetic-provider-secret');

  const forbiddenKey = path.join(f.forbidden, 'blocked.bin');
  fs.writeFileSync(forbiddenKey, f.key, { mode: 0o600 });
  const blocked = createRevenueSliceBootstrap({
    pool: { async getConnection() { throw new Error('unused'); } },
    credentialStore: f.credentialStore,
    verifySpendReservation: async () => ({ reservation_id: 'reservation-1', status: 'reserved' }),
    level2Repository: {
      async createApprovedExecution() {},
      async claimExecution() {},
    },
    humanReviewStore: { enabled: true, async list() { return []; } },
    keyFiles: { k1: forbiddenKey }, forbiddenRoots: [f.forbidden],
    expectedUid: typeof process.geteuid === 'function' ? process.geteuid() : 0,
    expectedMerchantId: 'merchant-test', notificationUrl: 'https://example.test/hook',
    getSignatureKey: async () => 'secret',
  });
  await assert.rejects(
    () => blocked.vault.putEncryptedCredential({ ...meta, credential_id: 'blocked' }, 'secret'),
    { code: 'SBC_CREDENTIAL_KEY_VERSION_UNAVAILABLE' },
  );
});

test('only a persisted approved Human Review record bound to this exact Level 2 payload can create and claim', async (t) => {
  const f = fixture(t);
  const payload = validPayload();
  const common = {
    reviewId: '42', tenantId: 7, customerId: 'cust-1', actor: { id: 'owner-1', role: 'owner' },
    approvalId: 'approval-1', executionId: 'exec-1', payload, preflightToken: Object.freeze({}),
    supervisorReservationId: 'supervisor-res-1', supervisorApprovalToken: 'opaque',
    runtimeTtlMs: 60000,
  };
  const created = await f.bootstrap.createApprovedExecutionAfterHumanReview(common);
  assert.equal(created.state, 'APPROVED');
  assert.deepEqual(f.level2Calls.filter(([kind]) => kind === 'create')[0][1], {
    approvalId: common.approvalId, executionId: common.executionId, payload,
    preflightToken: common.preflightToken, supervisorReservationId: common.supervisorReservationId,
    supervisorApprovalToken: common.supervisorApprovalToken, runtimeTtlMs: common.runtimeTtlMs,
  });
  const claimed = await f.bootstrap.claimExecutionAfterHumanReview({
    ...common, payloadSha256: created.payloadSha256,
  });
  assert.equal(claimed.state, 'CLAIMED');
  assert.equal(f.level2Calls.filter(([kind]) => kind === 'claim').length, 1);
});

test('rejected, needs-information, wrong-scope, and mismatched approvals never create or claim', async (t) => {
  for (const review of [
    { id: '42', tenantId: 7, customerId: 'cust-1', status: 'rejected', proposedPlan: {} },
    { id: '42', tenantId: 7, customerId: 'cust-1', status: 'needs_information', proposedPlan: {} },
    { id: '42', tenantId: 8, customerId: 'cust-1', status: 'approved', proposedPlan: {} },
    { id: '42', tenantId: 7, customerId: 'other-customer', status: 'approved', proposedPlan: {} },
    { id: '42', tenantId: 7, customerId: 'cust-1', status: 'approved', proposedPlan: { level2Execution: { approvalId: 'wrong' } } },
  ]) {
    const f = fixture(t, { reviews: [review] });
    await assert.rejects(() => f.bootstrap.createApprovedExecutionAfterHumanReview({
      reviewId: '42', tenantId: 7, customerId: 'cust-1', actor: { id: 'owner-1', role: 'owner' },
      approvalId: 'approval-1', executionId: 'exec-1', payload: validPayload(),
      preflightToken: {}, supervisorReservationId: 'supervisor-res-1', runtimeTtlMs: 60000,
    }), { code: 'SBC_HUMAN_REVIEW_APPROVAL_REQUIRED' });
    assert.equal(f.level2Calls.some(([kind]) => kind === 'create' || kind === 'claim'), false);
  }
});

test('claim re-reads the persisted approval and rejects if the review is no longer approved', async (t) => {
  const f = fixture(t, { reviews: [{ id: '42', tenantId: 7, customerId: 'cust-1', status: 'rejected', proposedPlan: {} }] });
  await assert.rejects(() => f.bootstrap.claimExecutionAfterHumanReview({
    reviewId: '42', tenantId: 7, customerId: 'cust-1', actor: { id: 'owner-1', role: 'owner' },
    approvalId: 'approval-1', executionId: 'exec-1', payload: validPayload(),
    payloadSha256: computeApprovalDigest(validPayload()),
  }), { code: 'SBC_HUMAN_REVIEW_APPROVAL_REQUIRED' });
  assert.equal(f.level2Calls.some(([kind]) => kind === 'claim'), false);
});
