'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateRecommendation } = require('../enterprise/sbc-ai-recommendation-validator-v1.cjs');
const { createSbcInitialKnowledgeBase } = require('../enterprise/sbc-ai-knowledge-base-v1.cjs');

const evidence = [{ id: 'web-1', kind: 'customer_confirmed_need', summary: 'Customer confirmed a single-page web presence is needed.', source: 'verified CRM discovery note', confirmedNeedCodes: ['single_page_web_presence'], verified: true }];
const base = {
 status: 'ready_for_human_review', customerSituation: 'The owner wants a clearer online presence.',
 diagnosis: 'A dedicated web presence may help customers understand the business.',
 evidenceRefs: ['web-1'], options: [{ offerId: 'starter', fitRationale: 'The customer confirmed a single-page web presence.' }],
 alternatives: ['Continue using existing social profiles while evaluating needs.'],
 likelyObjections: ['Concern about ongoing costs.'], risks: ['Scope needs confirmation.'],
 missingInformation: [], confidence: 'medium', suggestedNextStep: 'Confirm required content and desired launch timing.'
};

test('accepts an evidence-backed recommendation mapped to confirmed need and current offer facts', () => {
 const result = validateRecommendation({ candidate: base, evidence, confirmedNeeds: ['single_page_web_presence'], knowledgeBase: createSbcInitialKnowledgeBase({verifiedAt:'2026-12-27T11:00:00Z'}), now: '2026-12-27T12:00:00Z' });
 assert.equal(result.options[0].offerId, 'starter');
 assert.equal(result.options[0].checkoutAuthorized, false);
 assert.equal(result.executionEnabled, false);
 assert.equal(result.customerContactAuthorized, false);
 assert.ok(result.knowledgeSources.length > 0);
});

test('Starter card-inclusion conflict downgrades only the affected offer to manual review',()=>{
 const knowledgeBase={retrieve:()=>({facts:[{id:'offer-starter',claimKey:'sbc-offer-starter',source:'enterprise/sbc-website-checkout-offers.cjs'}],
  conflicts:[{domain:'sbc-offers',claimKey:'sbc-starter-card-inclusion',factIds:['owner-policy','renewals-code']}]})};
 const result=validateRecommendation({candidate:base,evidence,confirmedNeeds:['single_page_web_presence'],knowledgeBase});
 assert.equal(result.status,'manual_review');
 assert.equal(result.options[0].offerId,'starter');
 assert.ok(result.missingInformation.some(value=>value.includes('card inclusion is unresolved')));
 assert.ok(result.risks.some(value=>value.includes('Do not promise or include printed business cards in Starter')));
 assert.equal(result.knowledgeConflicts[0].claimKey,'sbc-starter-card-inclusion');
});

test('Starter-specific knowledge conflicts do not block an unrelated verified offer',()=>{
 const knowledgeBase={retrieve:()=>({facts:[{id:'offer-custom',claimKey:'sbc-offer-website-custom',source:'enterprise/sbc-website-checkout-offers.cjs'}],
  conflicts:[{domain:'sbc-offers',claimKey:'sbc-starter-card-inclusion',factIds:['owner-policy','renewals-code']}]})};
 const customEvidence=[{...evidence[0],confirmedNeedCodes:['multi_page_web_presence']}];
 const candidate={...base,options:[{offerId:'website-custom',fitRationale:'The customer confirmed a multi-page website.'}]};
 const result=validateRecommendation({candidate,evidence:customEvidence,confirmedNeeds:['multi_page_web_presence'],knowledgeBase});
 assert.equal(result.status,'ready_for_human_review');
 assert.equal(result.options[0].offerId,'website-custom');
 assert.equal(result.missingInformation.length,0);
 assert.equal(result.knowledgeConflicts[0].claimKey,'sbc-starter-card-inclusion');
});

test('rejects fabricated or unverified evidence references', () => {
 assert.throws(() => validateRecommendation({ candidate: { ...base, evidenceRefs: ['made-up'] }, evidence, confirmedNeeds: ['single_page_web_presence'] }), { code: 'AI_EVIDENCE_REFERENCE_INVALID' });
 assert.throws(() => validateRecommendation({ candidate: base, evidence: [{ ...evidence[0], verified: false }], confirmedNeeds: ['single_page_web_presence'] }), { code: 'AI_EVIDENCE_REFERENCE_INVALID' });
});

test('rejects offers not supported by confirmed customer needs', () => {
 assert.throws(() => validateRecommendation({ candidate: { ...base, options: [{ offerId: 'website-growth', fitRationale: 'Unsupported offer.' }] }, evidence, confirmedNeeds: ['single_page_web_presence'] }), { code: 'AI_OFFER_NOT_SUPPORTED' });
});

test('requires evidence for review-ready recommendations and blocks malformed confidence', () => {
 assert.throws(() => validateRecommendation({ candidate: { ...base, evidenceRefs: [] }, evidence, confirmedNeeds: ['single_page_web_presence'] }), { code: 'AI_RECOMMENDATION_INCOMPLETE' });
 assert.throws(() => validateRecommendation({ candidate: { ...base, confidence: 'certain' }, evidence, confirmedNeeds: ['single_page_web_presence'] }), { code: 'AI_RECOMMENDATION_INVALID' });
});

test('does not allow an offer when confirmed needs are absent', () => {
 assert.throws(() => validateRecommendation({ candidate: base, evidence, confirmedNeeds: [] }), { code: 'AI_OFFER_NOT_SUPPORTED' });
});

test('requires every confirmed need to be backed by referenced customer-confirmation evidence',()=>{
 assert.throws(()=>validateRecommendation({candidate:base,evidence,confirmedNeeds:['google_business_profile_visibility']}),{code:'AI_CONFIRMED_NEED_EVIDENCE_REQUIRED'});
});
test('solution-fit clarification state overrides a model-suggested review-ready status',()=>{
 const result=validateRecommendation({
  candidate:{...base,status:'ready_for_human_review',evidenceRefs:['web-1'],options:[],missingInformation:[]},
  evidence:[{...evidence[0],confirmedNeedCodes:['single_page_web_presence','multi_page_web_presence']}],
  confirmedNeeds:['single_page_web_presence','multi_page_web_presence']
 });
 assert.equal(result.status,'needs_clarification');
 assert.equal(result.options.length,0);
});
