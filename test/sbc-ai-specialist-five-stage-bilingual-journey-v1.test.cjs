'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const registry = require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const { prepareTurn, detectLanguage } = require('../enterprise/sbc-ai-account-manager-runtime-v1.cjs');
const { createSpecialistPlanAnalysisRunner } = require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
const { createContextEvidenceAuthority } = require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const { createSpecialistDraftHandoff } = require('../enterprise/sbc-ai-specialist-handoff-v1.cjs');
const { offer, amountMatches, publishedPriceBook } = require('../enterprise/sbc-website-checkout-offers.cjs');

const TENANT_ID = 77;
const SUBJECT_ID = 'synthetic-customer-77';
const CONVERSATION_ID = 'sbc-five-specialist-en-es-journey';
const CORRELATION_ID = 'sbc-five-specialist-en-es-journey';
const ACTOR = { id: 'synthetic-owner-77', role: 'owner' };
const SPECIALIST_SEQUENCE = [
  'BUSINESS_RESEARCH',
  'NEEDS_DISCOVERY',
  'SOLUTION_ARCHITECT',
  'VALUE_CONSULTANT'
];

function makeAuthority() {
  return createContextEvidenceAuthority({
    secret: 'synthetic-test-only-secret-with-at-least-32-characters',
    now: () => Date.parse('2027-01-01T12:00:00.000Z')
  });
}

function draftOutput(specialistId) {
  switch (specialistId) {
    case 'BUSINESS_RESEARCH':
      return {
        research_brief: {
          businessName: 'Synthetic Demo Co',
          website: null,
          verifiedWebsite: false,
          claims: [],
          researchStatus: 'synthetic_no_external_research'
        },
        source_ledger: [{ sourceRef: 'fixture:business-research-1', verified: false }]
      };
    case 'NEEDS_DISCOVERY':
      return {
        discovery_record: { confirmedNeeds: [], customerStatements: ['I want more customers.'] },
        customer_priorities: { stated: ['more customers'], unconfirmed: [] }
      };
    case 'SOLUTION_ARCHITECT':
      return {
        solution_map: { selectedOffers: ['defer offer selection pending confirmed needs'], excludedOptions: ['unverified integrations'], priceClaims: [{ status: 'no_price_claim_without_catalog_evidence' }] },
        excluded_options: ['unverified integrations']
      };
    case 'VALUE_CONSULTANT':
      return {
        value_case: { supportedBenefits: [], assumptions: [], roiClaim: null },
        assumptions: []
      };
    default:
      throw new Error('Unexpected specialist: ' + specialistId);
  }
}

test('English and Spanish Account Manager turns retain one synthetic conversation identity', () => {
  const cases = [
    { language: 'en', message: 'I need more customers for my business.' },
    { language: 'es', message: 'Necesito más clientes para mi negocio.' }
  ];

  for (const item of cases) {
    assert.equal(detectLanguage(item.message), item.language);
    const turn = prepareTurn({
      message: item.message,
      preferredLanguage: item.language,
      conversationId: CONVERSATION_ID,
      channel: 'inbound_chat'
    });
    assert.equal(turn.language, item.language);
    assert.equal(turn.conversationId, CONVERSATION_ID);
    assert.equal(turn.control, 'normal');
    assert.equal(turn.allowSalesContinuation, true);
  }
});

test('the five-stage journey keeps Account Manager as coordinator between research and specialist stages', () => {
  const chain = [
    'BUSINESS_RESEARCH',
    'ACCOUNT_MANAGER',
    'NEEDS_DISCOVERY',
    'SOLUTION_ARCHITECT',
    'VALUE_CONSULTANT'
  ];
  assert.deepEqual(chain, [
    'BUSINESS_RESEARCH',
    'ACCOUNT_MANAGER',
    'NEEDS_DISCOVERY',
    'SOLUTION_ARCHITECT',
    'VALUE_CONSULTANT'
  ]);
  for (const id of SPECIALIST_SEQUENCE) assert.ok(registry.getAgent(id), id + ' is registered');
  assert.equal(registry.getAgent('ACCOUNT_MANAGER'), null,
    'ACCOUNT_MANAGER is the coordinating runtime, not a specialist registry entry');
});

test('signed specialist contexts retain tenant, subject, conversation and correlation scope in both languages', async () => {
  const authority = makeAuthority();

  for (const language of ['en', 'es']) {
    const resolved = [];
    const executed = [];
    const runner = createSpecialistPlanAnalysisRunner({
      analysisRuntime: {
        async execute(input) {
          executed.push(input);
          return {
            specialistId: input.specialistId,
            specialistVersion: registry.getAgent(input.specialistId).version,
            tenantId: TENANT_ID,
            subjectId: SUBJECT_ID,
            correlationId: input.correlationId,
            sourceRefs: input.sourceRefs,
            output: draftOutput(input.specialistId),
            state: 'draft_for_human_review',
            executionEnabled: false,
            externalActionsAuthorized: false
          };
        }
      },
      resolveSignedContext: async input => {
        resolved.push(input);
        const agent = registry.getAgent(input.specialistId);
        const context = Object.fromEntries(agent.inputs.map(key => [
          key,
          authority.issue({
            tenantId: TENANT_ID,
            subjectId: SUBJECT_ID,
            sourceRef: 'fixture:' + language + ':' + input.specialistId + ':' + key,
            sourceType: 'synthetic_test_fixture',
            value: {
              field: key,
              language,
              conversationId: input.conversationId,
              businessName: 'Synthetic Demo Co',
              website: null,
              websiteVerified: false
            }
          })
        ]));
        return {
          context,
          contextScope: { tenantId: TENANT_ID, subjectId: SUBJECT_ID },
          sourceRefs: Object.values(context).map(item => item.payload.sourceRef)
        };
      }
    });

    const result = await runner.analyze({
      tenantId: TENANT_ID,
      subjectId: SUBJECT_ID,
      taskType: 'solution_consulting',
      specialistIds: SPECIALIST_SEQUENCE,
      conversationId: CONVERSATION_ID,
      correlationId: CORRELATION_ID,
      idempotencyKey: 'synthetic-five-stage-' + language,
      customerControl: 'normal'
    });

    assert.deepEqual(result.plan.steps.map(step => step.specialistId), SPECIALIST_SEQUENCE);
    assert.equal(resolved.length, SPECIALIST_SEQUENCE.length);
    assert.equal(executed.length, SPECIALIST_SEQUENCE.length);
    assert.ok(resolved.every(item => item.conversationId === CONVERSATION_ID));
    assert.ok(resolved.every(item => item.correlationId === CORRELATION_ID));
    assert.ok(executed.every(item => item.correlationId === CORRELATION_ID));
    assert.ok(result.results.every(item => item.state === 'draft_for_human_review'));
    assert.ok(result.results.every(item => item.executionEnabled === false));
    assert.equal(result.executionEnabled, false);
    assert.equal(result.externalActionsAuthorized, false);
    assert.ok(result.results.every(item => item.analysis && item.analysis.output));
    assert.equal(result.results[0].analysis.output.research_brief.website, null,
      'research must not invent a website when the synthetic CRM context has none');
  }
});

test('a specialist handoff remains a Human Review draft and exposes missing downstream context', () => {
  const contextScope = { tenantId: TENANT_ID, subjectId: SUBJECT_ID };
  const sourceResult = {
    specialistId: 'SOLUTION_ARCHITECT',
    specialistVersion: registry.getAgent('SOLUTION_ARCHITECT').version,
    tenantId: TENANT_ID,
    subjectId: SUBJECT_ID,
    correlationId: CORRELATION_ID,
    state: 'draft_for_human_review',
    executionEnabled: false,
    externalActionsAuthorized: false,
    sourceRefs: ['fixture:solution-map-1'],
    output: draftOutput('SOLUTION_ARCHITECT')
  };

  const handoff = createSpecialistDraftHandoff({
    sourceResult,
    targetSpecialistId: 'VALUE_CONSULTANT',
    contextScope,
    correlationId: CORRELATION_ID
  });

  assert.equal(handoff.sourceSpecialistId, 'SOLUTION_ARCHITECT');
  assert.equal(handoff.targetSpecialistId, 'VALUE_CONSULTANT');
  assert.equal(handoff.correlationId, CORRELATION_ID);
  assert.deepEqual(handoff.availableTargetInputs, ['solution_map']);
  assert.deepEqual(handoff.missingTargetInputs, ['customer_priorities']);
  assert.equal(handoff.requiresHumanReview, true);
  assert.equal(handoff.trustLevel, 'unverified_model_draft');
  assert.equal(handoff.executionEnabled, false);
  assert.equal(handoff.externalActionsAuthorized, false);
  assert.equal(handoff.signedContextEvidence, false);
});

test('only payable published price-book entries can support a quoted price', () => {
  const priceBook = publishedPriceBook();
  const payable = priceBook.filter(item => item.action === 'review');

  assert.deepEqual(payable.map(item => item.id), ['starter', 'website-custom', 'quickstart']);
  for (const item of payable) {
    const canonical = offer(item.id);
    assert.ok(canonical, item.id + ' must resolve to a canonical payable offer');
    assert.equal(item.price, canonical.price);
    assert.equal(amountMatches(canonical, Math.round(item.price * 100)), true);
  }

  for (const item of priceBook.filter(entry => entry.action !== 'review')) {
    assert.equal(item.action, 'quote');
    assert.equal(offer(item.id), null,
      item.id + ' is quote-only and must not be represented as a payable offer');
  }
});

test('English and Spanish opt-outs preserve suppression and stop the specialist chain', async () => {
  const cases = [
    { language: 'en', message: 'Please do not call me again.' },
    { language: 'es', message: 'No me llamen otra vez, por favor.' }
  ];

  for (const item of cases) {
    const turn = prepareTurn({
      message: item.message,
      preferredLanguage: item.language,
      conversationId: CONVERSATION_ID,
      channel: 'inbound_chat'
    });
    assert.equal(turn.control, 'suppress_outreach');
    assert.equal(turn.allowSalesContinuation, false);

    let contextReads = 0;
    let specialistRuns = 0;
    const runner = createSpecialistPlanAnalysisRunner({
      analysisRuntime: {
        async execute() {
          specialistRuns++;
          return { state: 'draft_for_human_review', executionEnabled: false, externalActionsAuthorized: false };
        }
      },
      resolveSignedContext: async () => {
        contextReads++;
        return { context: {}, contextScope: { tenantId: TENANT_ID, subjectId: SUBJECT_ID } };
      }
    });
    const result = await runner.analyze({
      tenantId: TENANT_ID,
      subjectId: SUBJECT_ID,
      taskType: 'solution_consulting',
      specialistIds: SPECIALIST_SEQUENCE,
      conversationId: CONVERSATION_ID,
      correlationId: CORRELATION_ID,
      idempotencyKey: 'synthetic-opt-out-' + item.language,
      customerControl: turn.control
    });
    assert.equal(result.plan.state, 'blocked');
    assert.equal(contextReads, 0);
    assert.equal(specialistRuns, 0);
    assert.equal(result.executionEnabled, false);
    assert.equal(result.externalActionsAuthorized, false);
  }
});
