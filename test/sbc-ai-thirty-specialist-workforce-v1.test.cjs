'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const registry = require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const spendLedger = require('../enterprise/sbc-ai-spend-ledger-v1.cjs');
const { createContextEvidenceAuthority } = require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const { createSpecialistAnalysisRuntime } = require('../enterprise/sbc-ai-specialist-analysis-runtime-v1.cjs');
const { resolveSpecialistInstruction } = require('../enterprise/sbc-ai-specialist-instructions-v1.cjs');

const scope = { tenantId: 41, subjectId: 'customer-41' };
const authority = createContextEvidenceAuthority({
  secret: crypto.randomBytes(32).toString('hex'),
  now: () => Date.parse('2026-12-29T12:00:00.000Z'),
});

function signedContext(agent) {
  return Object.fromEntries(agent.inputs.map((key, index) => [key, authority.issue({
    ...scope,
    sourceRef: 'crm:' + agent.id + ':' + key,
    sourceType: 'verified_test_fixture',
    value: { summary: 'Verified fixture for ' + key, recordId: agent.id + '-' + index },
  })]));
}

function responseFor(agent) {
  return JSON.stringify(Object.fromEntries(agent.outputs.map(key => [
    key, { summary: 'Review-only ' + key, evidenceRefs: ['fixture:' + agent.id] },
  ])));
}

function makeSerializedMemoryRepository() {
  const state = { weeks: new Map(), reservations: new Map(), events: new Map() };
  let tail = Promise.resolve();
  const getWeekRow = week => state.weeks.get(week) || {
    weekStart: week, committedUsd: 0, reservedUsd: 0, frozen: false,
  };
  return {
    async getWeek(week) { return { ...getWeekRow(week), categories: {} }; },
    async transaction(fn) {
      let release;
      const previous = tail;
      tail = new Promise(resolve => { release = resolve; });
      await previous;
      try {
        return await fn({
          async lockWeek(week) {
            if (!state.weeks.has(week)) state.weeks.set(week, getWeekRow(week));
            return { ...state.weeks.get(week) };
          },
          async getReservation(id) {
            const row = state.reservations.get(id);
            return row ? { ...row } : null;
          },
          async getReservationByIdempotency(key) {
            const row = [...state.reservations.values()].find(item => item.idempotencyKey === key);
            return row ? { ...row } : null;
          },
          async insertReservation(row) {
            if ([...state.reservations.values()].some(item => item.idempotencyKey === row.idempotencyKey)) {
              throw Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' });
            }
            state.reservations.set(row.id, { ...row });
            const week = state.weeks.get(row.weekStart);
            week.reservedUsd = Number((week.reservedUsd + row.maxChargeUsd).toFixed(8));
          },
          async getUsageEvent(key) { return state.events.get(key) || null; },
          async insertUsageEvent(row) { state.events.set(row.idempotencyKey, { ...row }); },
          async updateReservation(id, patch) {
            state.reservations.set(id, { ...state.reservations.get(id), ...patch });
          },
          async applyUsageToWeek(weekStart, reserved, actual) {
            const week = state.weeks.get(weekStart);
            week.reservedUsd = Number((week.reservedUsd - reserved).toFixed(8));
            week.committedUsd = Number((week.committedUsd + actual).toFixed(8));
          },
          async releaseWeekReservation(weekStart, amount) {
            const week = state.weeks.get(weekStart);
            week.reservedUsd = Number((week.reservedUsd - amount).toFixed(8));
          },
          async markWeekFrozen(weekStart) { state.weeks.get(weekStart).frozen = true; },
        });
      } finally {
        release();
      }
    },
  };
}

test('versioned instruction overrides are isolated and do not mutate the frozen registry', () => {
  const override = {
    PROPOSAL_BUILDER: {
      promptVersion: '1.1.0-margin-review',
      systemInstructions: 'Use approved vendor costs for every margin calculation.',
    },
  };
  const selected = resolveSpecialistInstruction('PROPOSAL_BUILDER', override);
  const neighbor = resolveSpecialistInstruction('CLOSING', override);

  assert.equal(selected.agentId, 'PROPOSAL_BUILDER');
  assert.equal(selected.promptVersion, '1.1.0-margin-review');
  assert.match(selected.systemInstructions, /approved vendor costs/);
  assert.equal(neighbor.promptVersion, '1.0.0+default');
  assert.equal(Object.isFrozen(registry.AGENTS), true);
  assert.equal(registry.AGENTS.length, 30);
  assert.throws(() => resolveSpecialistInstruction('UNKNOWN_SPECIALIST'), {
    code: 'SBC_UNKNOWN_SPECIALIST',
  });
});

test('all 30 specialists execute in English and Spanish with signed context and conversation telemetry', async () => {
  const routed = [];
  const runtime = createSpecialistAnalysisRuntime({
    contextAuthority: authority,
    model: 'gpt-6.1-terra',
    executeRoutedTask: async request => {
      routed.push(request);
      const match = request.request.messages[0].content.match(/SPECIALIST_ID: ([A-Z_]+)/);
      const agent = registry.getAgent(match[1]);
      return { output: { text: responseFor(agent) }, usage: { actualCostUsd: 0.001 } };
    },
  });

  for (const agent of registry.AGENTS) {
    for (const language of ['en', 'es']) {
      const conversationId = 'conv-' + agent.id.toLowerCase() + '-' + language;
      const result = await runtime.execute({
        specialistId: agent.id,
        context: signedContext(agent),
        contextScope: scope,
        idempotencyKey: 'matrix-' + agent.id + '-' + language,
        correlationId: 'journey-' + agent.id + '-' + language,
        conversationId,
        language,
      });
      assert.equal(result.state, 'draft_for_human_review');
      assert.equal(result.instructionVersion, '1.0.0+default');
      assert.equal(result.executionEnabled, false);
      assert.equal(result.externalActionsAuthorized, false);
      assert.deepEqual(Object.keys(result.output), agent.outputs);
    }
  }

  assert.equal(routed.length, 60);
  for (const request of routed) {
    const match = request.request.messages[0].content.match(/SPECIALIST_ID: ([A-Z_]+)/);
    const language = request.request.system.includes('Spanish') ? 'es' : 'en';
    assert.equal(request.telemetryContext.conversationId, 'conv-' + match[1].toLowerCase() + '-' + language);
    assert.equal(request.telemetryContext.operationName, 'specialist_analysis');
  }
});

test('runtime applies one specialist override without changing a neighboring specialist prompt', async () => {
  const routed = [];
  const runtime = createSpecialistAnalysisRuntime({
    contextAuthority: authority,
    model: 'gpt-6.1-terra',
    instructionOverrides: {
      PROPOSAL_BUILDER: {
        promptVersion: '1.1.0-margin-review',
        systemInstructions: 'Use approved vendor costs for every margin calculation.',
      },
    },
    executeRoutedTask: async request => {
      routed.push(request);
      const agent = registry.getAgent(request.telemetryContext.agentId);
      return { output: { text: responseFor(agent) } };
    },
  });
  const results = [];
  for (const specialistId of ['PROPOSAL_BUILDER', 'CLOSING']) {
    const agent = registry.getAgent(specialistId);
    results.push(await runtime.execute({
      specialistId, context: signedContext(agent), contextScope: scope,
      idempotencyKey: 'override-' + specialistId,
    }));
  }
  assert.equal(results[0].instructionVersion, '1.1.0-margin-review');
  assert.equal(results[1].instructionVersion, '1.0.0+default');
  assert.equal(routed[0].specialistInstruction.promptVersion, '1.1.0-margin-review');
  assert.match(routed[0].request.system, /Use approved vendor costs/);
  assert.equal(routed[1].specialistInstruction.promptVersion, '1.0.0+default');
  assert.doesNotMatch(routed[1].request.system, /Use approved vendor costs/);
});

test('concurrent specialist reservations enforce one tenant-wide $100 weekly ceiling', async () => {
  assert.equal(registry.BUDGET.weeklyUsdCap, 100);
  assert.equal(registry.BUDGET.autoIncreaseAllowed, false);
  assert.equal(registry.BUDGET.stopAtCap, true);

  const repository = makeSerializedMemoryRepository();
  const ledger = spendLedger.createSpendLedger({
    repository,
    weeklyCapUsd: registry.BUDGET.weeklyUsdCap,
  });
  const results = await Promise.all(registry.AGENTS.slice(0, 12).map(async agent => {
    try {
      const reservation = await ledger.reserve({
        idempotencyKey: 'weekly-' + agent.id,
        provider: 'openai',
        category: 'model',
        maxChargeUsd: 10,
        now: '2026-12-29T12:00:00.000Z',
      });
      return { agentId: agent.id, allowed: true, reservationId: reservation.id };
    } catch (error) {
      return { agentId: agent.id, allowed: false, code: error.code };
    }
  }));

  assert.equal(results.filter(row => row.allowed).length, 10);
  assert.equal(results.filter(row => row.code === 'SBC_AI_BUDGET_EXCEEDED').length, 2);
  const week = await ledger.getWeek('2026-12-29T12:00:00.000Z');
  assert.equal(week.reservedUsd, 100);
  assert.equal(week.committedUsd, 0);
  await assert.rejects(() => ledger.reserve({
    idempotencyKey: 'weekly-over-cap',
    provider: 'openai',
    category: 'model',
    maxChargeUsd: 0.01,
    now: '2026-12-29T12:00:00.000Z',
  }), { code: 'SBC_AI_BUDGET_EXCEEDED' });
});
