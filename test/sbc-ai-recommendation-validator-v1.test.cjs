'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateRecommendation } = require('../enterprise/sbc-ai-recommendation-validator-v1.cjs');
const { createSbcInitialKnowledgeBase } = require('../enterprise/sbc-ai-knowledge-base-v1.cjs');

const evidence = [{ id: 'web-1', kind: 'public_business_fact', summary: 'Business has no website listed on its verified profile.', source: 'https://example.com/profile', verified: true }];
const base = {
 status: 'ready_for_human_review', customerSituation: 'The owner wants a clearer online presence.',
 diagnosis: 'A dedicated web presence may help customers understand the business.',
 evidenceRefs: ['web-1'], options: [{ offerId: 'starter', fitRationale: 'The customer confirmed a single-page web presence.' }],
 alternatives: ['Continue using existing social profiles while evaluating needs.'],
 likelyObjections: ['Concern about ongoing costs.'], risks: ['Scope needs confirmation.'],
 missingInformation: [], confidence: 'medium', suggestedNextStep: 'Confirm required content and desired launch timing.'
};

test('accepts an evidence-backed recommendation mapped to confirmed need and current offer facts', () => {
 const result = validateRecommendation({ candidate: base, evidence, confirmedNeeds: ['single_page_web_presence'], knowledgeBase: createSbcInitialKnowledgeBase(), now: '2026-12-27T12:00:00Z' });
 assert.equal(result.options[0].offerId, 'starter');
 assert.equal(result.options[0].checkoutAuthorized, false);
 assert.equal(result.executionEnabled, false);
 assert.equal(result.customerContactAuthorized, false);
 assert.ok(result.knowledgeSources.length > 0);
});

test('rejects fabricated or unverified evidence references', () => {
 assert.throws(() => validateRecommendation({ candidate: { ...base, evidenceRefs: ['made-up'] }, evidence, confirmedNeeds: ['single_page_web_presence'] }), { code: 'AI_EVIDENCE_REFERENCE_INVALID' });
 assert.throws(() => validateRecommendation({ candidate: base, evidence: [{ ...evidence[0], verified: false }], confirmedNeeds: ['single_page_web_presence'] }), { code: 'AI_EVIDENCE_REFERENCE_INVALID' });
});

test('rejects offers not supported by confirmed customer needs', () => {
 assert.throws(() => validateRecommendation({ candidate: base, evidence, confirmedNeeds: ['google_business_profile_visibility'] }), { code: 'AI_OFFER_NOT_SUPPORTED' });
});

test('requires evidence for review-ready recommendations and blocks malformed confidence', () => {
 assert.throws(() => validateRecommendation({ candidate: { ...base, evidenceRefs: [] }, evidence, confirmedNeeds: ['single_page_web_presence'] }), { code: 'AI_RECOMMENDATION_INCOMPLETE' });
 assert.throws(() => validateRecommendation({ candidate: { ...base, confidence: 'certain' }, evidence, confirmedNeeds: ['single_page_web_presence'] }), { code: 'AI_RECOMMENDATION_INVALID' });
});

test('does not allow an offer when confirmed needs are absent', () => {
 assert.throws(() => validateRecommendation({ candidate: base, evidence, confirmedNeeds: [] }), { code: 'AI_OFFER_NOT_SUPPORTED' });
});
