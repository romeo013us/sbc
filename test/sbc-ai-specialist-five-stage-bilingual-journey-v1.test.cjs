'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const registry = require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const { prepareTurn, detectLanguage, createConversationResponse } = require('../enterprise/sbc-ai-account-manager-runtime-v1.cjs');
const { createSpecialistPlanAnalysisRunner } = require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
const { createContextEvidenceAuthority } = require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const { createSpecialistDraftHandoff } = require('../enterprise/sbc-ai-specialist-handoff-v1.cjs');
const { queueSpecialistDraftForHumanReview, getApprovedSpecialistDraftForNextSpecialist } = require('../enterprise/sbc-ai-human-review-bridge-v1.cjs');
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
    secret: crypto.randomBytes(32).toString('hex'),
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

test('the Account Manager runtime receives the Business Research draft in the same bilingual journey', async () => {
  for (const item of [
    { language: 'en', message: 'I want to understand how to get more customers.', answer: 'What kind of customers are you trying to reach?' },
    { language: 'es', message: 'Quiero entender cómo conseguir más clientes.', answer: '¿Qué tipo de clientes desea alcanzar?' }
  ]) {
    const result = await createConversationResponse({
      message: item.message,
      preferredLanguage: item.language,
      channel: 'inbound_chat',
      conversationId: CONVERSATION_ID,
      turnId: CONVERSATION_ID,
      journeyCorrelationId: CORRELATION_ID,
      idempotencyKey: 'account-manager-' + item.language,
      tenantId: TENANT_ID,
      customerId: SUBJECT_ID,
      conversationScope: { tenantId: TENANT_ID, customerId: SUBJECT_ID },
      conversationHistory: [{ role: 'user', content: item.message }],
      specialistResearchDraft: {
        specialistId: 'BUSINESS_RESEARCH',
        state: 'draft_for_human_review',
        tenantId: TENANT_ID,
        subjectId: SUBJECT_ID,
        correlationId: CORRELATION_ID,
        sourceRefs: ['fixture:business-research:account-manager'],
        output: draftOutput('BUSINESS_RESEARCH'),
        executionEnabled: false,
        externalActionsAuthorized: false
      }
    }, {
      knowledgeBase: { retrieve: () => ({ facts: [], conflicts: [] }) },
      executeRoutedTask: async () => ({
        output: { text: item.answer },
        route: { provider: 'synthetic-test', model: 'synthetic-test' },
        usage: {}
      })
    });

    assert.equal(result.status, 'shadow_only');
    assert.equal(result.language, item.language);
    assert.equal(result.specialistHandoff.correlationId, CONVERSATION_ID);
    assert.equal(result.researchDraftIncluded, true);
    assert.equal(result.deliveryAuthorized, false);
  }
});

test('one bilingual journey carries prior-stage context through research, Account Manager, discovery, architecture and value', async () => {
  const authority = makeAuthority();

  for (const language of ['en', 'es']) {
    const priorStages = [];
    const resolved = [];
    const executed = [];
    for (const specialistId of SPECIALIST_SEQUENCE) {
      const runner = createSpecialistPlanAnalysisRunner({
        analysisRuntime: {
          async execute(input) {
            executed.push({ specialistId: input.specialistId, context: input.context });
            return {
              specialistId: input.specialistId,
              specialistVersion: registry.getAgent(input.specialistId).version,
              tenantId: TENANT_ID,
              subjectId: SUBJECT_ID,
              correlationId: input.correlationId,
              sourceRefs: Object.values(input.context).map(item => item.payload.sourceRef),
              output: draftOutput(input.specialistId),
              missingInputs: [],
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
                priorStages: priorStages.map(stage => stage.specialistId),
                priorStageEvidence: priorStages.map(stage => ({ specialistId: stage.specialistId, output: stage.output })),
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
        specialistIds: [specialistId],
        conversationId: CONVERSATION_ID,
        conversationTurnId: CONVERSATION_ID,
        correlationId: CORRELATION_ID,
        language,
        idempotencyKey: 'synthetic-five-stage-' + language + ':' + specialistId,
        customerControl: 'normal'
      });

      assert.equal(result.completedCount, 1);
      assert.equal(result.results[0].state, 'draft_for_human_review');
      assert.equal(result.results[0].executionEnabled, false);
      assert.equal(result.executionEnabled, false);
      assert.equal(result.externalActionsAuthorized, false);
      assert.equal(resolved.at(-1).conversationId, CONVERSATION_ID);
      assert.equal(resolved.at(-1).correlationId, CORRELATION_ID);

      const verifiedInput = executed.at(-1);
      for (const envelope of Object.values(verifiedInput.context)) {
        assert.equal(envelope.payload.tenantId, TENANT_ID);
        assert.equal(envelope.payload.subjectId, SUBJECT_ID);
        assert.equal(envelope.payload.value.conversationId, CONVERSATION_ID);
        assert.equal(envelope.payload.value.language, language);
        assert.equal(envelope.payload.value.website, null);
        assert.deepEqual(envelope.payload.value.priorStages, priorStages.map(stage => stage.specialistId));
      }

      priorStages.push({
        specialistId,
        output: result.results[0].analysis.output
      });

      if (specialistId === 'BUSINESS_RESEARCH') {
        const research = result.results[0].analysis;
        const accountManager = await createConversationResponse({
          message: language === 'es'
            ? 'Quiero entender cómo conseguir más clientes.'
            : 'I want to understand how to get more customers.',
          preferredLanguage: language,
          channel: 'inbound_chat',
          conversationId: CONVERSATION_ID,
          turnId: CONVERSATION_ID,
          journeyCorrelationId: CORRELATION_ID,
          idempotencyKey: 'account-manager-middle-stage-' + language,
          tenantId: TENANT_ID,
          customerId: SUBJECT_ID,
          conversationScope: { tenantId: TENANT_ID, customerId: SUBJECT_ID },
          conversationHistory: [{
            role: 'user',
            content: language === 'es' ? 'Quiero entender cómo conseguir más clientes.' : 'I want to understand how to get more customers.'
          }],
          specialistResearchDraft: {
            specialistId: 'BUSINESS_RESEARCH',
            state: 'draft_for_human_review',
            tenantId: TENANT_ID,
            subjectId: SUBJECT_ID,
            correlationId: CORRELATION_ID,
            sourceRefs: research.sourceRefs,
            output: research.output,
            executionEnabled: false,
            externalActionsAuthorized: false
          }
        }, {
          knowledgeBase: { retrieve: () => ({ facts: [], conflicts: [] }) },
          executeRoutedTask: async () => ({
            output: { text: language === 'es' ? '¿Qué tipo de clientes desea alcanzar?' : 'What kind of customers are you trying to reach?' },
            route: { provider: 'synthetic-test', model: 'synthetic-test' },
            usage: {}
          })
        });
        assert.equal(accountManager.status, 'shadow_only');
        assert.equal(accountManager.language, language);
        assert.equal(accountManager.specialistHandoff.correlationId, CONVERSATION_ID);
        assert.equal(accountManager.researchDraftIncluded, true);
        assert.equal(accountManager.deliveryAuthorized, false);
        priorStages.push({
          specialistId: 'ACCOUNT_MANAGER',
          output: { response: accountManager.response, researchDraftIncluded: accountManager.researchDraftIncluded }
        });
      }
    }

    assert.deepEqual(priorStages.map(stage => stage.specialistId), [
      'BUSINESS_RESEARCH',
      'ACCOUNT_MANAGER',
      'NEEDS_DISCOVERY',
      'SOLUTION_ARCHITECT',
      'VALUE_CONSULTANT'
    ]);
    assert.equal(resolved.length, SPECIALIST_SEQUENCE.length);
    assert.equal(executed.length, SPECIALIST_SEQUENCE.length);
    assert.equal(priorStages[0].output.research_brief.website, null,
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

  const dncDerivedSuppression = prepareTurn({
    message: 'I need more customers for my business.',
    channel: 'outbound_phone',
    consentStatus: 'verified',
    suppressed: true,
    withinCallingWindow: true
  });
  assert.equal(dncDerivedSuppression.control, 'hold_for_contact_policy');
  assert.equal(dncDerivedSuppression.allowOutbound, false);
  assert.equal(dncDerivedSuppression.allowSalesContinuation, false);
});


test('downstream specialist handoff remains blocked until an owner approves the Human Review item', async () => {
  const contextScope = { tenantId: TENANT_ID, subjectId: SUBJECT_ID };
  const sourceResult = {
    specialistId: 'NEEDS_DISCOVERY',
    specialistVersion: registry.getAgent('NEEDS_DISCOVERY').version,
    tenantId: TENANT_ID,
    subjectId: SUBJECT_ID,
    correlationId: CORRELATION_ID,
    state: 'draft_for_human_review',
    executionEnabled: false,
    externalActionsAuthorized: false,
    sourceRefs: ['fixture:discovery-record-1'],
    output: draftOutput('NEEDS_DISCOVERY')
  };
  let savedReview;
  const reviewStore = {
    enabled: true,
    async submit(item) {
      savedReview = { id: 901, status: 'pending', tenantId: item.tenantId, customerId: item.customerId, proposedPlan: item.proposedPlan };
      return { reviewId: '901', reviewStatus: 'pending' };
    },
    async getApprovedSpecialistDraft() {
      return savedReview;
    }
  };
  const resolveCustomerId = async ({ tenantId, subjectId }) =>
    tenantId === TENANT_ID && subjectId === SUBJECT_ID ? SUBJECT_ID : null;

  const queued = await queueSpecialistDraftForHumanReview({
    reviewStore,
    tenantId: TENANT_ID,
    customerId: SUBJECT_ID,
    actor: ACTOR,
    idempotencyKey: 'review-needs-discovery-to-architect',
    sourceRef: 'fixture:discovery-record-1',
    taskType: 'solution_consulting',
    sourceResult,
    contextScope,
    targetSpecialistId: 'SOLUTION_ARCHITECT',
    correlationId: CORRELATION_ID,
    resolveCustomerId
  });
  assert.equal(queued.status, 'queued_for_human_review');
  assert.equal(queued.reviewStatus, 'pending');
  assert.equal(queued.executionEnabled, false);
  assert.equal(queued.externalActionsAuthorized, false);

  await assert.rejects(
    () => getApprovedSpecialistDraftForNextSpecialist({
      reviewStore, tenantId: TENANT_ID, customerId: SUBJECT_ID, actor: ACTOR,
      reviewId: '901', targetSpecialistId: 'SOLUTION_ARCHITECT',
      correlationId: CORRELATION_ID, resolveCustomerId
    }),
    error => error.code === 'REVIEW_APPROVED_DRAFT_SCOPE_MISMATCH'
  );

  savedReview.status = 'approved';
  const approved = await getApprovedSpecialistDraftForNextSpecialist({
    reviewStore, tenantId: TENANT_ID, customerId: SUBJECT_ID, actor: ACTOR,
    reviewId: '901', targetSpecialistId: 'SOLUTION_ARCHITECT',
    correlationId: CORRELATION_ID, resolveCustomerId
  });
  assert.equal(approved.status, 'approved_draft_available');
  assert.equal(approved.humanApproved, true);
  assert.equal(approved.targetSpecialistId, 'SOLUTION_ARCHITECT');
  assert.equal(approved.correlationId, CORRELATION_ID);
  assert.equal(approved.executionEnabled, false);
  assert.equal(approved.externalActionsAuthorized, false);
  assert.equal(approved.customerContactAuthorized, false);
  assert.equal(approved.checkoutAuthorized, false);
  assert.equal(approved.paymentAuthorized, false);
  assert.equal(approved.fulfillmentReleaseAuthorized, false);
});