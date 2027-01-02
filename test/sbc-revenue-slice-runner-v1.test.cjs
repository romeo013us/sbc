'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createHostFileKeyRing } = require('../enterprise/sbc-host-keyring-v1.cjs');
const { createRevenueSliceRunner } = require('../enterprise/sbc-revenue-slice-runner-v1.cjs');

function makeKeyringFixture(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sbc-keyring-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const forbidden = path.join(root, 'repo');
  const safe = path.join(root, 'keys');
  fs.mkdirSync(forbidden, { mode: 0o700 });
  fs.mkdirSync(safe, { mode: 0o700 });
  const keyPath = path.join(safe, 'k1.bin');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key, { mode: 0o600 });
  return {
    root, forbidden, safe, keyPath, key,
    create(overrides = {}) {
      return createHostFileKeyRing({
        versionToPathMap: { k1: keyPath },
        forbiddenRoots: [forbidden],
        ...options,
        ...overrides,
      });
    },
  };
}

test('host keyring reads an exact 32-byte owner-only key outside forbidden roots', (t) => {
  const fixture = makeKeyringFixture(t);
  const ring = fixture.create();
  const loaded = ring('k1');
  assert.deepEqual(loaded, fixture.key);
  loaded.fill(0);
  assert.equal(ring('unknown'), null);
});

test('host keyring rejects symlinks, forbidden paths, wrong UID, and non-0600 modes', (t) => {
  const fixture = makeKeyringFixture(t);
  const linkPath = path.join(fixture.safe, 'link.bin');
  fs.symlinkSync(fixture.keyPath, linkPath);
  const ring = fixture.create({
    versionToPathMap: { k1: fixture.keyPath, link: linkPath, forbidden: path.join(fixture.forbidden, 'key.bin') },
  });
  assert.throws(() => ring('link'), { code: 'SBC_KEY_FILE_NOT_REGULAR' });

  const forbiddenKey = path.join(fixture.forbidden, 'key.bin');
  fs.writeFileSync(forbiddenKey, fixture.key, { mode: 0o600 });
  assert.throws(() => ring('forbidden'), { code: 'SBC_KEY_FILE_INSIDE_FORBIDDEN_DIR' });

  const wrongUid = fixture.create({ expectedUid: (typeof process.geteuid === 'function' ? process.geteuid() : 0) + 1 });
  assert.throws(() => wrongUid('k1'), { code: 'SBC_KEY_FILE_OWNER_MISMATCH' });

  fs.chmodSync(fixture.keyPath, 0o640);
  assert.throws(() => ring('k1'), { code: 'SBC_KEY_FILE_PERMISSIONS_INVALID' });
});

test('host keyring rejects invalid key lengths and missing forbidden-root configuration', (t) => {
  const fixture = makeKeyringFixture(t);
  fs.writeFileSync(fixture.keyPath, Buffer.alloc(31), { mode: 0o600 });
  assert.throws(() => fixture.create()('k1'), { code: 'SBC_KEY_FILE_INVALID_LENGTH' });
  assert.throws(
    () => createHostFileKeyRing({ versionToPathMap: { k1: fixture.keyPath } }),
    { code: 'SBC_KEYRING_FORBIDDEN_ROOTS_REQUIRED' },
  );
});

function makeRunner(overrides = {}) {
  const events = [];
  const workerExecutionLayer = {
    async execute(input) {
      events.push(['worker', input]);
      return {
        state: 'draft_for_human_review',
        executionEnabled: false,
        externalActionsAuthorized: false,
        draft: input.request.system,
      };
    },
  };
  const level2Repository = {
    async preflightLevel2Action(payload) {
      events.push(['level2_preflight', payload]);
      return Object.freeze({ token: 'preflight-only' });
    },
  };
  const squareVerifier = {
    async handleWebhook(input) {
      events.push(['square_verify', input]);
      return {
        duplicate: false,
        eventId: 'evt-1',
        state: 'PAID',
        unlockFulfillment: true,
        ownerReviewRequired: false,
      };
    },
  };
  return {
    events,
    runner: createRevenueSliceRunner({
      workerExecutionLayer, level2Repository, squareVerifier, ...overrides,
    }),
  };
}

const validProposal = {
  tenantId: 'tenant-a',
  locale: 'en',
  workerInput: {
    customerId: 'customer-a',
    specialistId: 'ACCOUNT_MANAGER',
    provider: 'openai',
    model: 'gpt-test',
    taskType: 'account_manager_conversation',
    idempotencyKey: 'proposal-1',
    sourceRef: 'crm:customer-a',
    credential: { credential_id: 'openai-primary', credential_version: 1 },
    request: { system: 'SBC account context.', messages: [{ role: 'user', content: 'Prepare a proposal.' }] },
  },
  level2Payload: {
    tenant_id: 'tenant-a',
    customer_id: 'customer-a',
    execution_id: 'exec-a',
  },
};

test('runner routes English and Spanish proposals through Level 2 preflight and guarded worker drafts', async () => {
  const { runner, events } = makeRunner();
  const english = await runner.runBilingualProposalDraft(validProposal);
  const spanish = await runner.runBilingualProposalDraft({ ...validProposal, locale: 'es' });

  assert.equal(english.reviewStatus, 'draft_pending_human_review');
  assert.equal(english.outboundAuthorized, false);
  assert.equal(english.level2State, 'preflight_only_pending_human_review');
  assert.match(events[1][1].request.system, /Respond exclusively in English/);
  assert.match(events[3][1].request.system, /Responde exclusivamente en español/);
  assert.equal(events.filter(([name]) => name === 'level2_preflight').length, 2);
  assert.equal(events.filter(([name]) => name === 'worker').length, 2);
});

test('runner rejects tenant/customer mismatches and unsupported locales before worker execution', async () => {
  const { runner, events } = makeRunner();
  await assert.rejects(
    () => runner.runBilingualProposalDraft({
      ...validProposal,
      level2Payload: { ...validProposal.level2Payload, tenant_id: 'tenant-b' },
    }),
    { code: 'SBC_TENANT_OR_CUSTOMER_MISMATCH' },
  );
  await assert.rejects(
    () => runner.runBilingualProposalDraft({ ...validProposal, locale: 'fr' }),
    { code: 'SBC_UNSUPPORTED_LOCALE' },
  );
  assert.equal(events.some(([name]) => name === 'worker'), false);
});

test('runner fails closed if the worker returns a non-review or externally authorized result', async () => {
  const { runner } = makeRunner({
    workerExecutionLayer: {
      async execute() {
        return { state: 'completed', executionEnabled: true, externalActionsAuthorized: true };
      },
    },
  });
  await assert.rejects(
    () => runner.runBilingualProposalDraft(validProposal),
    { code: 'SBC_WORKER_DRAFT_NOT_FAIL_CLOSED' },
  );
});

test('Square paid event may create a pending outbox row but runner never authorizes dispatch', async () => {
  const { runner, events } = makeRunner();
  const result = await runner.ingestSignedSquareEvent({
    rawBody: Buffer.from('signed-event'),
    signatureHeader: 'signature',
  });
  assert.equal(events[0][0], 'square_verify');
  assert.equal(result.state, 'PAID');
  assert.equal(result.outboxStatus, 'PENDING');
  assert.equal(result.fulfillmentDispatchExecuted, false);
  assert.equal(result.fulfillmentDispatchAuthorized, false);
  assert.equal(Object.hasOwn(result, 'unlockFulfillment'), false);
});

test('runner rejects attempts to enable live customer actions or fulfillment dispatch', () => {
  assert.throws(
    () => makeRunner({ liveCustomerActionsEnabled: true }),
    { code: 'SBC_LIVE_SLICE_ACTIONS_LOCKED' },
  );
  assert.throws(
    () => makeRunner({ fulfillmentDispatchEnabled: true }),
    { code: 'SBC_LIVE_SLICE_ACTIONS_LOCKED' },
  );
});
