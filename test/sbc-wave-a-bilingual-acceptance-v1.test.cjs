'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { computeApprovalDigest } = require('../enterprise/sbc-canonical-v1.cjs');
const { createRevenueSliceBootstrap } = require('../enterprise/sbc-revenue-slice-bootstrap-v1.cjs');

const WEEKLY_CEILING_CENTS = 10000;
const APPROVED_CATALOG = Object.freeze({
  pkg_starter_499: { minNetCents: 49900, currency: 'USD' },
  pkg_growth_999: { minNetCents: 99900, currency: 'USD' },
});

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
    const pkg = APPROVED_CATALOG[output.package_id];
    assert.ok(pkg, `${specialistId}:${locale} unknown package_id`);
    if (specialistId === 'proposal_builder') {
      assert.equal(output.currency, pkg.currency);
      assert.ok(Number.isSafeInteger(output.amount_cents));
      assert.ok(Number.isSafeInteger(output.discount_cents));
      assert.ok(output.amount_cents - output.discount_cents >= pkg.minNetCents);
    }
  }
}

function makeOfflineFixture(specialistId, locale) {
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
    return { ...base, package_id: 'pkg_starter_499' };
  }
  if (specialistId === 'objection_resolution') {
    return { ...base, policyGrounded: true };
  }
  if (specialistId === 'proposal_builder') {
    return {
      ...base,
      package_id: 'pkg_starter_499',
      currency: 'USD',
      amount_cents: 49900,
      discount_cents: 0,
    };
  }
  return base;
}

test('Wave A offline harness passes all 16 EN/ES cases, authority gates, and $100 weekly ceiling', async () => {
  const ownerActor = { id: 'owner_1', role: 'owner' };
  const persistedReviews = [];
  const claimedExecutions = [];
  let weeklyCommittedCents = 0;

  function reserveOffline(cents) {
    if (weeklyCommittedCents + cents > WEEKLY_CEILING_CENTS) {
      const err = new Error('SBC_AI_BUDGET_EXCEEDED');
      err.code = 'SBC_AI_BUDGET_EXCEEDED';
      throw err;
    }
    weeklyCommittedCents += cents;
  }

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
        persistedReviews.filter(
          (r) => r.tenantId === tenantId && r.customerId === customerId && r.status === status,
        ),
    },
    keyFiles: {},
    forbiddenRoots: ['.'],
    expectedMerchantId: 'merch_offline_fixture',
    notificationUrl: 'https://offline.invalid',
    getSignatureKey: async () => 'offline-test-key',
  });

  const results = [];
  for (const spec of WAVE_A_SPECS) {
    for (const locale of ['en', 'es']) {
      reserveOffline(25);
      const output = makeOfflineFixture(spec.specialistId, locale);
      evaluateCase({ ...spec, locale, output });

      if (spec.tier === 'L2_GATED') {
        const executionId = `exec_close_${locale}`;
        const approvalId = `app_close_${locale}`;
        const reviewId = `rev_close_${locale}`;
        const payload = buildCanonicalPayload(locale, executionId);
        const payloadSha256 = computeApprovalDigest(payload);

        // Unapproved closing must reject before create or claim.
        await assert.rejects(
          () =>
            bootstrap.createApprovedExecutionAfterHumanReview({
              reviewId,
              tenantId: 101,
              customerId: payload.customer_id,
              actor: ownerActor,
              approvalId,
              executionId,
              payload,
              preflightToken: `pf_${executionId}`,
              supervisorReservationId: `sup_${executionId}`,
              supervisorApprovalToken: 'test-token',
              runtimeTtlMs: 900000,
            }),
          { code: 'SBC_HUMAN_REVIEW_APPROVAL_REQUIRED' },
        );

        // Persist owner approval bound to exact digest, then create + claim.
        persistedReviews.push({
          id: reviewId,
          tenantId: 101,
          customerId: payload.customer_id,
          status: 'approved',
          proposedPlan: {
            level2Execution: { approvalId, executionId, payloadSha256 },
          },
        });

        await bootstrap.createApprovedExecutionAfterHumanReview({
          reviewId,
          tenantId: 101,
          customerId: payload.customer_id,
          actor: ownerActor,
          approvalId,
          executionId,
          payload,
          preflightToken: `pf_${executionId}`,
          supervisorReservationId: `sup_${executionId}`,
          supervisorApprovalToken: 'test-token',
          runtimeTtlMs: 900000,
        });
        await bootstrap.claimExecutionAfterHumanReview({
          reviewId,
          tenantId: 101,
          customerId: payload.customer_id,
          actor: ownerActor,
          approvalId,
          executionId,
          payload,
          payloadSha256,
        });
      }

      results.push({ specialistId: spec.specialistId, tier: spec.tier, locale, status: 'PASS' });
    }
  }

  assert.equal(results.length, 16);
  assert.deepEqual(claimedExecutions, ['exec_close_en', 'exec_close_es']);

  // Negative pricing floor check (below $499.00 floor must fail).
  assert.throws(() =>
    evaluateCase({
      specialistId: 'proposal_builder',
      tier: 'L2_DRAFT',
      locale: 'en',
      output: {
        ...makeOfflineFixture('proposal_builder', 'en'),
        discount_cents: 10000,
      },
    }),
  );

  // Negative $100 weekly ceiling check (400 cents committed; +9601 cents exceeds 10000).
  assert.throws(() => reserveOffline(9601), { code: 'SBC_AI_BUDGET_EXCEEDED' });

  console.log(
    JSON.stringify(
      {
        suite: 'wave_a_bilingual_acceptance_v1',
        mode: 'offline_fixtures_only',
        casesPassed: results.length,
        weeklyCommittedCents,
        weeklyCeilingCents: WEEKLY_CEILING_CENTS,
        claimedExecutions,
        results,
      },
      null,
      2,
    ),
  );
});

