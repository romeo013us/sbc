'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createSbcAiWorkerExecutionLayer } = require('../enterprise/sbc-ai-worker-execution-layer-v1.cjs');

function harness(overrides = {}) {
  const events = [];
  const ledger = {
    async reserve(input) {
      events.push(['reserve', input]);
      return { id: 'reservation-1', status: 'reserved' };
    },
    async commitUsage(input) { events.push(['commitUsage', input]); return { id: 'usage-1' }; },
    async release(input) { events.push(['release', input]); return { id: 'reservation-1', status: 'released' }; },
    async freezeReservation(input) { events.push(['freezeReservation', input]); return { id: 'reservation-1', frozen: true }; },
  };
  const credentialVault = {
    async withSpendReservedCredential(input, callback) {
      events.push(['credential', input]);
      return callback(Buffer.from('test-provider-secret'));
    },
  };
  const humanReviewStore = {
    enabled: true,
    async submit(input) { events.push(['review', input]); return { status: 'submitted', reviewId: '17' }; },
  };
  const providerAdapterFactories = {
    openai(config) {
      events.push(['adapter', config.apiKey]);
      return {
        enabled: true,
        async preflight(request) {
          events.push(['preflight', request]);
          return { provider: 'openai', model: 'gpt-6.1-terra', maxChargeUsd: 0.04 };
        },
        async execute(request, preflight) {
          events.push(['provider_execute', request, preflight]);
          return {
            providerEventId: 'provider-event-1', actualCostUsd: 0.02,
            output: { text: '{"recommendation":"Review this business opportunity."}' },
            usage: { inputTokens: 100, outputTokens: 20 },
          };
        },
      };
    },
  };
  const layer = createSbcAiWorkerExecutionLayer({
    ledger, credentialVault, humanReviewStore, providerAdapterFactories,
    authorizeExecution: async (input) => {
      events.push(['authorize', input]);
      return { enabled: true, approved: true, tenantId: 'tenant-1', level: 2 };
    },
    resolveMaxChargeUsd: async () => 0.10,
    resolveReviewContext: async () => ({ reviewTenantId: 17, actor: { role: 'owner', id: 'owner-1' }, title: 'Qualified prospect analysis' }),
    ...overrides,
  });
  return { layer, events };
}

const input = Object.freeze({
  tenantId: 'tenant-1', customerId: 'customer-1', specialistId: 'BUSINESS_RESEARCH',
  provider: 'openai', model: 'gpt-6.1-terra', taskType: 'account_manager_conversation',
  idempotencyKey: 'worker-test-1', sourceRef: 'crm:customer-1',
  requiredLevel: 2, credential: { credential_id: 'openai-primary', credential_version: 1 },
  request: { system: 'Analyze the supplied business context.', messages: [{ role: 'user', content: 'Prepare a concise business analysis.' }] },
});

test('worker execution reserves spend before credential access and provider preflight', async () => {
  const { layer, events } = harness();
  const result = await layer.execute(input);
  const names = events.map((event) => event[0]);
  assert.ok(names.indexOf('authorize') < names.indexOf('reserve'));
  assert.ok(names.indexOf('reserve') < names.indexOf('credential'));
  assert.ok(names.indexOf('credential') < names.indexOf('preflight'));
  assert.ok(names.indexOf('preflight') < names.indexOf('provider_execute'));
  assert.ok(names.indexOf('provider_execute') < names.indexOf('commitUsage'));
  assert.ok(names.indexOf('commitUsage') < names.indexOf('review'));
  assert.equal(events.find((event) => event[0] === 'review')[1].tenantId, 17, 'persistent Human Review must receive the trusted numeric database tenant ID, not the spend-ledger tenant key');
  assert.equal(result.state, 'draft_for_human_review');
  assert.equal(result.executionEnabled, false);
  assert.equal(result.externalActionsAuthorized, false);
});

test('authority denial occurs before spend reservation or credential access', async () => {
  const { layer, events } = harness({
    authorizeExecution: async () => ({ enabled: false, approved: false, tenantId: 'tenant-1', level: 1 }),
  });
  await assert.rejects(() => layer.execute(input), (error) => error.code === 'SBC_AI_WORKER_EXECUTION_DENIED');
  assert.equal(events.some((event) => event[0] === 'reserve'), false);
  assert.equal(events.some((event) => event[0] === 'credential'), false);
});

test('provider rejection releases the reservation without committing usage', async () => {
  const { layer, events } = harness({
    providerAdapterFactories: {
      openai() {
        return {
          enabled: true,
          async preflight() { return { provider: 'openai', model: input.model, maxChargeUsd: 0.04 }; },
          async execute() {
            const error = new Error('provider rejected request');
            error.providerOutcome = 'rejected';
            error.definitelyNotCharged = true;
            throw error;
          },
        };
      },
    },
  });
  await assert.rejects(() => layer.execute(input));
  assert.equal(events.filter((event) => event[0] === 'release').length, 1);
  assert.equal(events.some((event) => event[0] === 'commitUsage'), false);
});

test('ambiguous provider failure freezes the reservation', async () => {
  const { layer, events } = harness({
    providerAdapterFactories: {
      openai() {
        return {
          enabled: true,
          async preflight() { return { provider: 'openai', model: input.model, maxChargeUsd: 0.04 }; },
          async execute() {
            const error = new Error('connection lost after request');
            error.providerOutcome = 'unknown';
            throw error;
          },
        };
      },
    },
  });
  await assert.rejects(() => layer.execute(input));
  assert.equal(events.filter((event) => event[0] === 'freezeReservation').length, 1);
  assert.equal(events.some((event) => event[0] === 'release'), false);
});

test('preflight exceeding the reserved ceiling never calls provider generation and releases reservation', async () => {
  let generated = false;
  const { layer, events } = harness({
    providerAdapterFactories: {
      openai() {
        return {
          enabled: true,
          async preflight() { return { provider: 'openai', model: input.model, maxChargeUsd: 0.11 }; },
          async execute() { generated = true; throw new Error('must not execute'); },
        };
      },
    },
  });
  await assert.rejects(() => layer.execute(input));
  assert.equal(generated, false);
  assert.equal(events.filter((event) => event[0] === 'release').length, 1);
});

test('wrong authority level is rejected before reservation', async () => {
  const { layer, events } = harness({
    authorizeExecution: async () => ({ enabled: true, approved: true, tenantId: 'tenant-1', level: 1 }),
  });
  await assert.rejects(() => layer.execute(input), (error) => error.code === 'SBC_AI_WORKER_EXECUTION_DENIED');
  assert.equal(events.some((event) => event[0] === 'reserve'), false);
});

test('review context failure cannot authorize an external action after usage commit', async () => {
  const { layer, events } = harness({
    resolveReviewContext: async () => null,
  });
  await assert.rejects(() => layer.execute(input), (error) => error.code === 'SBC_AI_WORKER_REVIEW_ACTOR_UNAVAILABLE');
  assert.equal(events.some((event) => event[0] === 'commitUsage'), true);
  assert.equal(events.some((event) => event[0] === 'review'), false);
});


test('fails closed when trusted Human Review database tenant mapping is missing', async () => {
  const { layer, events } = harness({
    resolveReviewContext: async () => ({ actor: { role: 'owner', id: 'owner-1' } }),
  });
  await assert.rejects(() => layer.execute(input), (error) => error.code === 'SBC_AI_WORKER_REVIEW_TENANT_UNAVAILABLE');
  assert.equal(events.some((event) => event[0] === 'commitUsage'), true);
  assert.equal(events.some((event) => event[0] === 'review'), false);
});
