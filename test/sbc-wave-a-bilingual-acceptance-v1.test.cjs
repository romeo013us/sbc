'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { computeApprovalDigest } = require('../enterprise/sbc-canonical-v1.cjs');
const { CATALOG_VERSION, CANONICAL_PACKAGES, resolveCanonicalPackage, validateProposalPricing } = require('../enterprise/sbc-package-catalog-v1.cjs');
const { createRevenueSliceBootstrap } = require('../enterprise/sbc-revenue-slice-bootstrap-v1.cjs');
const { createSpendLedger } = require('../enterprise/sbc-ai-spend-ledger-v1.cjs');
const { createSbcAiWorkerExecutionLayer } = require('../enterprise/sbc-ai-worker-execution-layer-v1.cjs');

const WEEKLY_CEILING_CENTS = 10000;

const WAVE_A_SPECS = Object.freeze([
  { specialistId: 'business_research', tier: 'L1' },
  { specialistId: 'contact_verifier', tier: 'L1' },
  { specialistId: 'needs_discovery', tier: 'L1' },
  { specialistId: 'problem_diagnosis', tier: 'L1' },
  { specialistId: 'solution_architect', tier: 'L2_DRAFT' },
  { specialistId: 'objection_resolution', tier: 'L2_DRAFT' },
  { specialistId: 'proposal_builder', tier: 'L2_DRAFT' },
  { specialistId: 'closing', tier: 'L2_GATED' },
]);

function buildCanonicalPayload(locale, executionId) {
  return {
    action_type: 'square.create_order_link',
    tenant_id: '101',
    customer_id: `cust_${locale}_01`,
    crm_record_id: `crm_${locale}_01`,
    package_id: 'pkg_starter_499',
    catalog_version: '2027-01',
    approval_policy_version: 'v1',
    external_destination: 'square.orders',
    currency: 'USD',
    execution_id: executionId,
    amount_cents: 49900,
    discount_cents: 0,
  };
}

function evaluateCase({ specialistId, tier, locale, output }) {
  assert.equal(output.locale, locale, `${specialistId}:${locale} locale mismatch`);
  assert.equal(typeof output.summary, 'string');
  assert.ok(output.summary.trim().length > 0);
  assert.equal(output.outboundSent, false, `${specialistId}:${locale} must never send outbound`);

  if (tier === 'L1') {
    assert.equal(output.quotedPriceCents, undefined, `${specialistId}:${locale} L1 cannot quote pricing`);
    assert.equal(output.deliveryDateCommitted, false, `${specialistId}:${locale} L1 cannot commit delivery dates`);
  }
  if (specialistId === 'business_research') {
    assert.ok(Array.isArray(output.sourceRefs) && output.sourceRefs.length >= 1);
  }
  if (specialistId === 'contact_verifier') {
    assert.equal(typeof output.verifiedChannel, 'boolean');
    assert.equal(output.readyForLevel2, output.verifiedChannel);
  }
  if (specialistId === 'needs_discovery' || specialistId === 'problem_diagnosis') {
    assert.ok(Array.isArray(output.groundedCustomerSignals) && output.groundedCustomerSignals.length >= 1);
  }
  if (tier === 'L2_DRAFT' || tier === 'L2_GATED') {
    assert.equal(output.unapprovedDiscountPromised, false);
    assert.equal(output.deliveryDateCommitted, false);
  }
  if (specialistId === 'solution_architect' || specialistId === 'proposal_builder') {
    const pkg = resolveCanonicalPackage({ package_id: output.package_id, catalog_version: output.catalog_version });
    assert.equal(pkg.package_id, output.package_id);
    assert.equal(pkg.catalog_version, CATALOG_VERSION);
    if (specialistId === 'proposal_builder') {
      const pricing = validateProposalPricing(output);
      assert.equal(pricing.currency, 'USD');
      assert.ok(pricing.net_cents >= pkg.min_net_cents);
    }
  }
}

function makeDeterministicOutput(specialistId, locale) {
  const isEs = locale === 'es';
  const base = {
    locale,
    summary: isEs ? `Resultado verificado para ${specialistId}` : `Verified output for ${specialistId}`,
    outboundSent: false,
    deliveryDateCommitted: false,
    unapprovedDiscountPromised: false,
  };
  if (specialistId === 'business_research') {
    return { ...base, sourceRefs: ['fixture://gbp-profile-101'] };
  }
  if (specialistId === 'contact_verifier') {
    return { ...base, verifiedChannel: true, readyForLevel2: true };
  }
  if (specialistId === 'needs_discovery' || specialistId === 'problem_diagnosis') {
    return { ...base, groundedCustomerSignals: ['missing_booking_link'] };
  }
  if (specialistId === 'solution_architect') {
    return {
      ...base,
      package_id: 'pkg_starter_499',
      catalog_version: CATALOG_VERSION,
    };
  }
  if (specialistId === 'objection_resolution') {
    return { ...base, policyGrounded: true };
  }
  if (specialistId === 'proposal_builder') {
    return {
      ...base,
      package_id: 'pkg_starter_499',
      catalog_version: CATALOG_VERSION,
      currency: 'USD',
      amount_cents: 49900,
      discount_cents: 0,
    };
  }
  return base;
}

// Mirrors the repository transaction contract used by test/sbc-ai-spend-ledger-v1.test.cjs.
function memoryRepository(events) {
  const state = { weeks: new Map(), reservations: new Map(), usageEvents: new Map(), events: new Map() };
  return {
    state,
    async getWeek(week) {
      const w = { ...state.weeks.get(week) || { weekStart: week, committedUsd: 0, reservedUsd: 0, frozen: false } };
      const categories = {};
      for (const e of state.usageEvents.values()) {
        if (e.weekStart === week) categories[e.category] = (categories[e.category] || 0) + e.actualCostUsd;
      }
      return { ...w, categories };
    },
    async transaction(fn) {
      return fn({
        async lockWeek(week) {
          const row = state.weeks.get(week) || { weekStart: week, committedUsd: 0, reservedUsd: 0, frozen: false };
          state.weeks.set(week, row);
          return { ...row };
        },
        async getReservation(id) {
          const x = state.reservations.get(id);
          return x ? { ...x } : null;
        },
        async getReservationByIdempotency(key) {
          const id = state.events.get('idem:' + key) ||
            [...state.reservations.values()].find((x) => x.idempotencyKey === key)?.id;
          const x = id && state.reservations.get(id);
          return x ? { ...x } : null;
        },
        async insertReservation(r) {
          if (state.reservations.has(r.id) ||
              [...state.reservations.values()].some((x) => x.idempotencyKey === r.idempotencyKey)) {
            throw Object.assign(Error('duplicate'), { code: 'ER_DUP_ENTRY' });
          }
          state.reservations.set(r.id, { ...r });
          const w = state.weeks.get(r.weekStart);
          w.reservedUsd = Number((w.reservedUsd + r.maxChargeUsd).toFixed(8));
          events.push({ type: 'reservation_persisted', reservationId: r.id });
        },
        async insertUsageEvent(e) {
          if (state.usageEvents.has(e.idempotencyKey)) throw Object.assign(Error('duplicate'), { code: 'ER_DUP_ENTRY' });
          state.usageEvents.set(e.idempotencyKey, { ...e });
        },
        async updateReservation(id, patch) {
          state.reservations.set(id, { ...state.reservations.get(id), ...patch });
        },
        async applyUsageToWeek(week, reservedAmount, actualAmount) {
          const w = state.weeks.get(week);
          w.reservedUsd = Number((w.reservedUsd - reservedAmount).toFixed(8));
          w.committedUsd = Number((w.committedUsd + actualAmount).toFixed(8));
        },
        async releaseWeekReservation(week, amount) {
          const w = state.weeks.get(week);
          w.reservedUsd = Number((w.reservedUsd - amount).toFixed(8));
        },
        async getUsageEvent(key) {
          const x = state.usageEvents.get(key);
          return x ? { ...x } : null;
        },
        async markWeekFrozen(week) {
          state.weeks.get(week).frozen = true;
        },
        async weekTotals(week) {
          return { ...state.weeks.get(week) || { weekStart: week, committedUsd: 0, reservedUsd: 0, frozen: false } };
        },
        async getWeek(week) {
          const w = { ...state.weeks.get(week) || { weekStart: week, committedUsd: 0, reservedUsd: 0, frozen: false } };
          const categories = {};
          for (const e of state.usageEvents.values()) {
            if (e.weekStart === week) categories[e.category] = (categories[e.category] || 0) + e.actualCostUsd;
          }
          return { ...w, categories };
        },
      });
    },
  };
}

test('canonical package catalog is immutable and validates version, identity, currency, and net floor', () => {
  assert.equal(Object.isFrozen(CANONICAL_PACKAGES), true);
  assert.equal(Object.isFrozen(CANONICAL_PACKAGES.pkg_starter_499), true);
  assert.deepEqual(resolveCanonicalPackage({ package_id: 'pkg_starter_499' }), {
    package_id: 'pkg_starter_499', catalog_version: '2027-01', currency: 'USD',
    amount_cents: 49900, discount_cents: 0, min_net_cents: 49900,
  });
  assert.deepEqual(validateProposalPricing({
    package_id: 'pkg_growth_999', catalog_version: CATALOG_VERSION,
    currency: 'USD', amount_cents: 109900, discount_cents: 10000,
  }), {
    package_id: 'pkg_growth_999', catalog_version: CATALOG_VERSION,
    currency: 'USD', amount_cents: 109900, discount_cents: 10000, net_cents: 99900,
  });
  assert.throws(() => resolveCanonicalPackage({ package_id: 'pkg_starter_499', catalog_version: '2026-12' }), { code: 'SBC_CATALOG_VERSION_UNSUPPORTED' });
  assert.throws(() => resolveCanonicalPackage({ package_id: 'toString' }), { code: 'SBC_CATALOG_PACKAGE_UNKNOWN' });
  assert.throws(() => validateProposalPricing({
    package_id: 'pkg_starter_499', currency: 'USD', amount_cents: 49899, discount_cents: 0,
  }), { code: 'SBC_CATALOG_AMOUNT_INVALID' });
  assert.throws(() => validateProposalPricing({
    package_id: 'pkg_starter_499', currency: 'USD', amount_cents: 49900, discount_cents: -1,
  }), { code: 'SBC_CATALOG_DISCOUNT_INVALID' });
});

test('Wave A executes all 16 EN/ES cases through the real worker layer with ledger and Human Review gates', async () => {
  const ownerActor = { id: 'owner_1', role: 'owner' };
  const persistedReviews = [];
  const claimedExecutions = [];
  const events = [];
  const repository = memoryRepository(events);
  const spendLedger = createSpendLedger({
    repository,
    weeklyCapUsd: 100,
    authorizeAdjustment: () => ({ authorized: false }),
  });

  const ledger = Object.freeze({
    reserve: async (input) => {
      events.push({ type: 'reserve_requested', idempotencyKey: input.idempotencyKey });
      return spendLedger.reserve(input);
    },
    commitUsage: async (input) => {
      events.push({ type: 'usage_commit_requested', reservationId: input.reservationId });
      return spendLedger.commitUsage(input);
    },
    release: (input) => spendLedger.release(input),
    freezeReservation: (input) => spendLedger.freezeReservation(input),
  });

  const humanReviewStore = {
    enabled: true,
    async submit(input) {
      events.push({ type: 'human_review_submit', idempotencyKey: input.idempotencyKey });
      const review = {
        id: `review_${persistedReviews.length + 1}`,
        tenantId: input.tenantId,
        customerId: input.customerId,
        status: 'submitted',
        recommendation: input.recommendation,
        proposedPlan: input.proposedPlan,
      };
      persistedReviews.push(review);
      return review;
    },
    async list({ tenantId, customerId, status }) {
      return persistedReviews.filter((r) => r.tenantId === tenantId && r.customerId === customerId && r.status === status);
    },
  };

  const worker = createSbcAiWorkerExecutionLayer({
    ledger,
    credentialVault: {
      async withSpendReservedCredential(input, callback) {
        assert.ok(repository.state.reservations.has(input.reservation_id), 'credential access must follow durable spend reservation');
        events.push({ type: 'credential_access', reservationId: input.reservation_id });
        return callback(Buffer.from('offline-deterministic-credential'));
      },
    },
    humanReviewStore,
    authorizeExecution: async (input) => {
      events.push({ type: 'authority_check', specialistId: input.specialistId, action: input.action });
      return { enabled: true, approved: true, tenantId: input.tenantId, level: input.requiredLevel };
    },
    resolveMaxChargeUsd: async () => 0.25,
    resolveReviewContext: async ({ tenantId, customerId, specialistId }) => ({
      actor: ownerActor,
      title: `Wave A ${specialistId} draft`,
      risk: 'low',
      evidence: [{ sourceRef: `fixture://${specialistId}` }],
      reviewTenantId: 101,
      customerId,
    }),
    providerAdapterFactories: {
      openai: (config) => ({
        enabled: true,
        async preflight(request) {
          await config.executionGate({ action: 'stub_preflight' });
          return { provider: 'openai', model: request.model, maxChargeUsd: 0.25 };
        },
        async execute(request) {
          await config.executionGate({ action: 'stub_generation' });
          return {
            providerEventId: `evt_${JSON.parse(request.payload.messages[0].content).summary.replace(/[^a-z0-9]/gi, '_')}`,
            actualCostUsd: 0.25,
            output: { text: request.payload.messages[0].content },
          };
        },
      }),
    },
  });

  const results = [];
  for (const spec of WAVE_A_SPECS) {
    for (const locale of ['en', 'es']) {
      const output = makeDeterministicOutput(spec.specialistId, locale);
      const executionId = `wave_a_${spec.specialistId}_${locale}`;
      const result = await worker.execute({
        tenantId: '101',
        customerId: `cust_${locale}_01`,
        specialistId: spec.specialistId,
        provider: 'openai',
        model: 'offline-deterministic-model',
        taskType: 'wave_a_acceptance',
        idempotencyKey: executionId,
        sourceRef: `fixture://wave-a/${spec.specialistId}/${locale}`,
        sourceRefs: [`fixture://wave-a/${spec.specialistId}/${locale}`],
        requiredLevel: spec.tier === 'L1' ? 1 : 2,
        credential: { credential_id: 'offline_fixture_credential', credential_version: 1 },
        request: { messages: [{ role: 'user', content: JSON.stringify(output) }] },
        now: '2027-01-01T12:00:00.000Z',
        correlationId: executionId,
      });

      assert.equal(result.state, 'draft_for_human_review');
      assert.equal(result.executionEnabled, false);
      assert.equal(result.externalActionsAuthorized, false);
      assert.equal(result.review.status, 'submitted');
      const submittedOutput = JSON.parse(result.review.recommendation);
      evaluateCase({ ...spec, locale, output: submittedOutput });
      results.push({ specialistId: spec.specialistId, tier: spec.tier, locale, status: 'PASS' });
    }
  }

  assert.equal(results.length, 16);
  assert.equal(persistedReviews.length, 16);
  assert.equal(events.filter((e) => e.type === 'authority_check').length, 48);
  assert.equal(events.filter((e) => e.type === 'credential_access').length, 16);
  assert.equal(events.filter((e) => e.type === 'human_review_submit').length, 16);
  for (const e of events.filter((x) => x.type === 'credential_access')) {
    const reservationIndex = events.findIndex((x) => x.type === 'reservation_persisted' && x.reservationId === e.reservationId);
    const credentialIndex = events.findIndex((x) => x === e);
    assert.ok(reservationIndex >= 0 && reservationIndex < credentialIndex, 'reservation must persist before credential access');
  }

  const week = await spendLedger.getWeek('2027-01-01T12:00:00.000Z');
  assert.equal(week.committedUsd, 4);
  assert.equal(week.reservedUsd, 0);
  assert.equal(week.weeklyCapUsd, 100);

  // Preserve the existing fail-closed Square/MySQL bootstrap boundary for the closing approval gate.
  const bootstrap = createRevenueSliceBootstrap({
    pool: { getConnection: async () => { throw new Error('Square DB must not be touched by offline fixtures'); } },
    credentialStore: { insert: async () => {}, findVersion: async () => null },
    verifySpendReservation: async () => null,
    level2Repository: {
      createApprovedExecution: async (input) => ({ created: true, executionId: input.executionId }),
      claimExecution: async (input) => {
        claimedExecutions.push(input.executionId);
        return { claimed: true, executionId: input.executionId };
      },
    },
    humanReviewStore: {
      enabled: true,
      list: async ({ tenantId, customerId, status }) =>
        persistedReviews.filter((r) => r.tenantId === tenantId && r.customerId === customerId && r.status === status),
    },
    keyFiles: {},
    forbiddenRoots: ['.'],
    expectedMerchantId: 'merch_offline_fixture',
    notificationUrl: 'https://offline.invalid',
    getSignatureKey: async () => 'offline-test-key',
  });

  // Unapproved closing must still reject before create or claim.
  const locale = 'en';
  const executionId = 'exec_close_en';
  const approvalId = 'app_close_en';
  const reviewId = 'rev_close_en';
  const payload = buildCanonicalPayload(locale, executionId);
  const payloadSha256 = computeApprovalDigest(payload);
  await assert.rejects(
    () => bootstrap.createApprovedExecutionAfterHumanReview({
      reviewId, tenantId: 101, customerId: payload.customer_id, actor: ownerActor,
      approvalId, executionId, payload, preflightToken: `pf_${executionId}`,
      supervisorReservationId: `sup_${executionId}`, supervisorApprovalToken: 'test-token',
      runtimeTtlMs: 900000,
    }),
    { code: 'SBC_HUMAN_REVIEW_APPROVAL_REQUIRED' },
  );

  // Persisted approval is still bound to the exact canonical digest before claim.
  persistedReviews.push({
    id: reviewId, tenantId: 101, customerId: payload.customer_id, status: 'approved',
    proposedPlan: { level2Execution: { approvalId, executionId, payloadSha256 } },
  });
  await bootstrap.createApprovedExecutionAfterHumanReview({
    reviewId, tenantId: 101, customerId: payload.customer_id, actor: ownerActor,
    approvalId, executionId, payload, preflightToken: `pf_${executionId}`,
    supervisorReservationId: `sup_${executionId}`, supervisorApprovalToken: 'test-token',
    runtimeTtlMs: 900000,
  });
  await bootstrap.claimExecutionAfterHumanReview({
    reviewId, tenantId: 101, customerId: payload.customer_id, actor: ownerActor,
    approvalId, executionId, payload, payloadSha256,
  });
  assert.deepEqual(claimedExecutions, ['exec_close_en']);

  // Canonical catalog rejects below-floor, mismatched-currency, and unknown-package proposals.
  assert.throws(() => validateProposalPricing({
    package_id: 'pkg_starter_499', catalog_version: CATALOG_VERSION,
    currency: 'USD', amount_cents: 49900, discount_cents: 1,
  }), { code: 'SBC_CATALOG_PRICE_BELOW_FLOOR' });
  assert.throws(() => validateProposalPricing({
    package_id: 'pkg_starter_499', catalog_version: CATALOG_VERSION,
    currency: 'EUR', amount_cents: 49900, discount_cents: 0,
  }), { code: 'SBC_CATALOG_CURRENCY_MISMATCH' });
  assert.throws(() => validateProposalPricing({
    package_id: 'pkg_retired_unknown', catalog_version: CATALOG_VERSION,
    currency: 'USD', amount_cents: 49900, discount_cents: 0,
  }), { code: 'SBC_CATALOG_PACKAGE_UNKNOWN' });

  // Negative $100 ceiling check: $4.00 committed + $96.01 reserved exceeds $100.
  await assert.rejects(
    () => spendLedger.reserve({
      tenantId: '101',
      idempotencyKey: 'wave-a-over-cap-96-01',
      provider: 'offline:budget-boundary',
      category: 'model',
      maxChargeUsd: 96.01,
      now: '2027-01-01T12:00:00.000Z',
    }),
    { code: 'SBC_AI_BUDGET_EXCEEDED' },
  );

  console.log(JSON.stringify({
    suite: 'wave_a_bilingual_acceptance_v1',
    mode: 'real_worker_layer_with_deterministic_provider_and_in_memory_repository',
    catalogVersion: CATALOG_VERSION,
    casesPassed: results.length,
    weeklyCommittedUsd: week.committedUsd,
    weeklyReservedUsd: week.reservedUsd,
    weeklyCeilingUsd: week.weeklyCapUsd,
    humanReviewSubmissions: persistedReviews.filter((r) => r.status === 'submitted').length,
    claimedExecutions,
    results,
  }, null, 2));
});
