'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const events=require('../enterprise/sbc-automation-events.cjs');
const bridge=require('../enterprise/sbc-ai-human-review-bridge-v1.cjs');
function makeEvent(tenantId,type,ref){const e=events.envelope(tenantId,type,ref);return{id:e.key,tenant_id:tenantId,entity_type:'sbc_automation',event_type:type,entity_id:ref,payload_json:JSON.stringify({v:1,department:e.department})};}
function fakeStore(){const submissions=[];return{submissions,enabled:true,async submit(value){submissions.push(value);return{reviewId:'91',reviewStatus:'pending'};}};}
test('verified automation plans are persisted as human review items, never executed',async()=>{
 const store=fakeStore();
 const result=await bridge.queueAutomationEventForHumanReview({reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},event:makeEvent(7,'lead.followup','customer-ref-9')});
 assert.equal(result.status,'queued_for_human_review');
 assert.equal(result.reviewId,'91');
 assert.equal(result.taskType,'first_contact');
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
 assert.equal(store.submissions.length,1);
 assert.equal(store.submissions[0].customerId,'crm-customer-9');
 assert.equal(store.submissions[0].evidence[0].schedulingHintOnly,true);
 assert.equal(store.submissions[0].proposedPlan.customerPermissionRevalidationRequired,true);
});
test('unverified events and missing CRM customer mapping are held',async()=>{
 const store=fakeStore();
 const invalid=await bridge.queueAutomationEventForHumanReview({reviewStore:store,tenantId:7,customerId:'c1',actor:{id:'owner',role:'owner'},event:{id:'bad'}});
 assert.equal(invalid.status,'held');
 const missing=await bridge.queueAutomationEventForHumanReview({reviewStore:store,tenantId:7,customerId:'',actor:{id:'owner',role:'owner'},event:makeEvent(7,'lead.stale','ref-1')});
 assert.equal(missing.reason,'verified_customer_scope_required');
 assert.equal(store.submissions.length,0);
});
test('requires the actual review store to be enabled',async()=>{
 await assert.rejects(()=>bridge.queueAutomationEventForHumanReview({reviewStore:{enabled:false,submit(){}},tenantId:7,customerId:'c1',actor:{},event:makeEvent(7,'lead.stale','ref-1')}),e=>e.code==='REVIEW_BRIDGE_DISABLED');
});
test('batch bridge requires server-side CRM customer resolution and keeps held items out of queue',async()=>{
 const row=makeEvent(7,'lead.stale','crm-ref-1');
 const pool={async query(){return[[row]];}};
 const store=fakeStore();
 const results=await bridge.queuePendingAutomationBatchForHumanReview({pool,tenantId:7,reviewStore:store,actor:{id:'owner',role:'owner'},canRead:()=>true,resolveCustomerId:async()=> 'customer-1'});
 assert.equal(results.length,1);
 assert.equal(results[0].status,'queued_for_human_review');
 assert.equal(store.submissions[0].customerId,'customer-1');
 await assert.rejects(()=>bridge.queuePendingAutomationBatchForHumanReview({pool,tenantId:7,reviewStore:store,actor:{id:'owner',role:'owner'},canRead:()=>true}),e=>e.code==='REVIEW_CUSTOMER_RESOLVER_REQUIRED');
});

const {createSbcInitialKnowledgeBase}=require('../enterprise/sbc-ai-knowledge-base-v1.cjs');
const recommendationEvidence=[{id:'crm-need-1',kind:'customer_confirmed_need',summary:'Customer confirmed a single-page web presence is needed.',source:'verified CRM discovery note',confirmedNeedCodes:['single_page_web_presence'],verified:true}];
const recommendationCandidate={
 status:'ready_for_human_review',customerSituation:'Customer confirmed a need for a simple web presence.',
 diagnosis:'A single-page web presence may fit the confirmed need.',
 evidenceRefs:['crm-need-1'],
 options:[{offerId:'starter',fitRationale:'Customer confirmed a single-page web presence; scope still requires confirmation.'}],
 alternatives:['Continue with existing social profiles while evaluating the website need.'],
 likelyObjections:['Customer may ask about ongoing costs.'],risks:['Confirm scope and content ownership.'],
 missingInformation:[],confidence:'medium',suggestedNextStep:'Confirm page content, domain status, and launch timing.'
};
test('validated specialist recommendation is queued with evidence and hard no-action flags',async()=>{
 const store=fakeStore();
 const result=await bridge.queueValidatedRecommendationForHumanReview({
  reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'recommendation:crm-customer-9:discovery-1',sourceRef:'crm-customer-9',
  taskType:'solution_consulting',candidate:recommendationCandidate,evidence:recommendationEvidence,
  confirmedNeeds:['single_page_web_presence'],knowledgeBase:createSbcInitialKnowledgeBase()
 });
 assert.equal(result.status,'queued_for_human_review');
 assert.equal(result.reviewId,'91');
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
 assert.equal(result.customerContactAuthorized,false);
 assert.equal(result.checkoutAuthorized,false);
 assert.equal(store.submissions.length,1);
 const submitted=store.submissions[0];
 assert.equal(submitted.proposedPlan.recommendation.options[0].offerId,'starter');
 assert.equal(submitted.proposedPlan.recommendation.options[0].price,199);
 assert.equal(submitted.evidence[0].verified,true);
 assert.deepEqual(submitted.evidence[0].confirmedNeedCodes,['single_page_web_presence']);
 assert.equal(submitted.proposedPlan.paymentAuthorized,false);
 assert(Array.isArray(submitted.missingInformation));
 assert.equal(new Set(submitted.missingInformation).size,submitted.missingInformation.length);
});
test('rejects unsupported recommendations before writing to the review queue',async()=>{
 const store=fakeStore();
 await assert.rejects(()=>bridge.queueValidatedRecommendationForHumanReview({
  reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'recommendation:bad',sourceRef:'crm-customer-9',candidate:{
   ...recommendationCandidate,options:[{offerId:'website-growth',fitRationale:'Assumed best fit.'}]
  },evidence:recommendationEvidence,confirmedNeeds:['single_page_web_presence']
 }),error=>error.code==='AI_OFFER_NOT_SUPPORTED');
 assert.equal(store.submissions.length,0);
});
test('requires stable review identity and a verified CRM customer scope',async()=>{
 const store=fakeStore();
 await assert.rejects(()=>bridge.queueValidatedRecommendationForHumanReview({
  reviewStore:store,tenantId:7,customerId:'',actor:{id:'owner',role:'owner'},
  idempotencyKey:'x',sourceRef:'y',candidate:recommendationCandidate,evidence:recommendationEvidence
 }),error=>error.code==='REVIEW_SCOPE_REQUIRED');
 await assert.rejects(()=>bridge.queueValidatedRecommendationForHumanReview({
  reviewStore:store,tenantId:7,customerId:'c1',actor:{id:'owner',role:'owner'},
  sourceRef:'y',candidate:recommendationCandidate,evidence:recommendationEvidence
 }),error=>error.code==='REVIEW_IDEMPOTENCY_REQUIRED');
 assert.equal(store.submissions.length,0);
});
