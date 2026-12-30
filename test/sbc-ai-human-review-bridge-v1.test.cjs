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
test('validated recommendations append a customer-journey review event with draft trust',async()=>{
 const store=fakeStore(),events=[],actor={id:'owner',role:'owner'};
 const specialistPlan={correlationId:'journey-validated-9',steps:[{specialistId:'NEEDS_DISCOVERY',missingInputs:[]}]};
 const result=await bridge.queueValidatedRecommendationForHumanReview({
  reviewStore:store,journeyStore:{enabled:true,async append(event){events.push(event);}},journeyActor:actor,
  tenantId:7,customerId:'crm-customer-9',actor,idempotencyKey:'recommendation:journey-9',
  sourceRef:'crm-customer-9',taskType:'solution_consulting',candidate:recommendationCandidate,
  evidence:recommendationEvidence,confirmedNeeds:['single_page_web_presence'],
  knowledgeBase:createSbcInitialKnowledgeBase(),specialistPlan
 });
 assert.equal(result.reviewId,'91');
 assert.equal(events.length,1);
 assert.equal(events[0].eventType,'review_submitted');
 assert.equal(events[0].trustLevel,'unverified_model_draft');
 assert.equal(events[0].correlationId,'journey-validated-9');
 assert.equal(events[0].reviewId,'91');
 assert.deepEqual(events[0].sourceRefs,['crm-need-1']);
 assert.equal(events[0].specialistId,'NEEDS_DISCOVERY');
});

test('disabled optional journey storage does not block a validated review submission',async()=>{
 const store=fakeStore();
 const result=await bridge.queueValidatedRecommendationForHumanReview({
  reviewStore:store,journeyStore:{enabled:false,async append(){throw new Error('must not write');}},
  tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'recommendation:journey-disabled',sourceRef:'crm-customer-9',
  taskType:'solution_consulting',candidate:recommendationCandidate,evidence:recommendationEvidence,
  confirmedNeeds:['single_page_web_presence'],knowledgeBase:createSbcInitialKnowledgeBase()
 });
 assert.equal(result.status,'queued_for_human_review');
 assert.equal(store.submissions.length,1);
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

const {createSpecialistDraftHandoff}=require('../enterprise/sbc-ai-specialist-handoff-v1.cjs');
test('specialist drafts can be queued for owner review without becoming verified evidence or authorizing actions',async()=>{
 const store=fakeStore();
 const specialist={specialistId:'NEEDS_DISCOVERY',specialistVersion:'1.0.0',state:'draft_for_human_review',
  tenantId:7,subjectId:'crm-subject-9',correlationId:'journey-9',sourceRefs:['crm:discovery:9'],
  output:{discovery_record:{summary:'Unverified model draft'},customer_priorities:{summary:'Unverified priorities draft'}},model:'approved-model',usage:{actualCostUsd:0.001},
  provenance:'Model-generated draft; not independently verified.',executionEnabled:false,externalActionsAuthorized:false};
 const result=await bridge.queueSpecialistDraftForHumanReview({
  reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'specialist:journey-9:needs-discovery',sourceRef:'crm:discovery:9',
  taskType:'first_conversation',sourceResult:specialist,
  contextScope:{tenantId:7,subjectId:'crm-subject-9'},targetSpecialistId:'QUALIFICATION',
  correlationId:'journey-9',resolveCustomerId:async ({tenantId,subjectId})=>tenantId===7&&subjectId==='crm-subject-9'?'crm-customer-9':null,
 });
 assert.equal(result.status,'queued_for_human_review');
 assert.equal(result.reviewId,'91');
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
 assert.equal(result.customerContactAuthorized,false);
 assert.equal(store.submissions.length,1);
 const submitted=store.submissions[0];
 assert.equal(submitted.customerId,'crm-customer-9');
 assert.equal(submitted.evidence[0].verified,false);
 assert.equal(submitted.proposedPlan.specialistHandoff.trustLevel,'unverified_model_draft');
 assert.equal(submitted.proposedPlan.specialistHandoff.requiresHumanReview,true);
 assert.equal(submitted.proposedPlan.specialistHandoff.signedContextEvidence,false);
 assert.equal(submitted.proposedPlan.paymentAuthorized,false);
 assert.equal(submitted.proposedPlan.fulfillmentReleaseAuthorized,false);
});
test('specialist draft review queue rejects tenant, customer, correlation and task mismatches before submit',async()=>{
 const store=fakeStore();
 const sourceResult={specialistId:'NEEDS_DISCOVERY',state:'draft_for_human_review',tenantId:7,subjectId:'crm-subject-9',
  correlationId:'journey-9',sourceRefs:['crm:discovery:9'],output:{discovery_record:{summary:'draft'},customer_priorities:{summary:'draft priorities'}},
  executionEnabled:false,externalActionsAuthorized:false};
 const base={reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'specialist:journey-9',sourceRef:'crm:discovery:9',taskType:'first_conversation',
  sourceResult,contextScope:{tenantId:7,subjectId:'crm-subject-9'},targetSpecialistId:'QUALIFICATION',correlationId:'journey-9',resolveCustomerId:async ({tenantId,subjectId})=>tenantId===7&&subjectId==='crm-subject-9'?'crm-customer-9':null,};
 await assert.rejects(()=>bridge.queueSpecialistDraftForHumanReview({...base,tenantId:8}),e=>e.code==='SBC_SPECIALIST_HANDOFF_SCOPE_MISMATCH');
 await assert.rejects(()=>bridge.queueSpecialistDraftForHumanReview({...base,customerId:''}),e=>e.code==='REVIEW_SCOPE_REQUIRED');
 await assert.rejects(()=>bridge.queueSpecialistDraftForHumanReview({...base,correlationId:'wrong'}),e=>e.code==='SBC_SPECIALIST_HANDOFF_CORRELATION_MISMATCH');
 await assert.rejects(()=>bridge.queueSpecialistDraftForHumanReview({...base,taskType:'unknown'}),e=>e.code==='REVIEW_TASK_TYPE_INVALID');
 assert.equal(store.submissions.length,0);
});

test('oversized specialist drafts are rejected before the Human Review Center write',async()=>{
 const store=fakeStore();
 const sourceResult={specialistId:'NEEDS_DISCOVERY',state:'draft_for_human_review',tenantId:7,subjectId:'crm-subject-9',
  correlationId:'journey-9',sourceRefs:['crm:discovery:9'],
  output:{discovery_record:{summary:'x'.repeat(6000)},customer_priorities:{summary:'y'.repeat(6000)}},
  executionEnabled:false,externalActionsAuthorized:false};
 await assert.rejects(()=>bridge.queueSpecialistDraftForHumanReview({
  reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'specialist:journey-9:large',sourceRef:'crm:discovery:9',taskType:'first_conversation',
  sourceResult,contextScope:{tenantId:7,subjectId:'crm-subject-9'},targetSpecialistId:'QUALIFICATION',correlationId:'journey-9',resolveCustomerId:async ({tenantId,subjectId})=>tenantId===7&&subjectId==='crm-subject-9'?'crm-customer-9':null
 }),error=>error.code==='SBC_SPECIALIST_HANDOFF_TOO_LARGE');
 assert.equal(store.submissions.length,0);
});

test('specialist review source reference must be one of the draft provenance references',async()=>{
 const store=fakeStore();
 const sourceResult={specialistId:'NEEDS_DISCOVERY',state:'draft_for_human_review',tenantId:7,subjectId:'crm-subject-9',
  correlationId:'journey-9',sourceRefs:['crm:discovery:9'],
  output:{discovery_record:{summary:'draft'},customer_priorities:{summary:'draft priorities'}},
  executionEnabled:false,externalActionsAuthorized:false};
 await assert.rejects(()=>bridge.queueSpecialistDraftForHumanReview({
  reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'specialist:journey-9:wrong-source',sourceRef:'crm:other-record:9',taskType:'first_conversation',
  sourceResult,contextScope:{tenantId:7,subjectId:'crm-subject-9'},targetSpecialistId:'QUALIFICATION',correlationId:'journey-9',resolveCustomerId:async ({tenantId,subjectId})=>tenantId===7&&subjectId==='crm-subject-9'?'crm-customer-9':null
 }),error=>error.code==='REVIEW_SOURCE_REF_MISMATCH');
 assert.equal(store.submissions.length,0);
});


test('specialist draft review requires a server-side subject-to-CRM customer mapping',async()=>{
 const store=fakeStore();
 const sourceResult={specialistId:'NEEDS_DISCOVERY',state:'draft_for_human_review',tenantId:7,subjectId:'crm-subject-9',
  correlationId:'journey-9',sourceRefs:['crm:discovery:9'],
  output:{discovery_record:{summary:'draft'},customer_priorities:{summary:'draft priorities'}},
  executionEnabled:false,externalActionsAuthorized:false};
 const base={reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'specialist:journey-9:mapping',sourceRef:'crm:discovery:9',taskType:'first_conversation',
  sourceResult,contextScope:{tenantId:7,subjectId:'crm-subject-9'},targetSpecialistId:'QUALIFICATION',correlationId:'journey-9'};
 await assert.rejects(()=>bridge.queueSpecialistDraftForHumanReview(base),e=>e.code==='REVIEW_CUSTOMER_RESOLVER_REQUIRED');
 await assert.rejects(()=>bridge.queueSpecialistDraftForHumanReview({...base,resolveCustomerId:async()=> 'different-customer'}),e=>e.code==='REVIEW_CUSTOMER_SCOPE_MISMATCH');
 await assert.rejects(()=>bridge.queueSpecialistDraftForHumanReview({...base,resolveCustomerId:async()=>{throw new Error('CRM unavailable');}}),e=>e.code==='REVIEW_CUSTOMER_SCOPE_UNVERIFIED');
 assert.equal(store.submissions.length,0);
});


test('reports idempotent specialist review submissions as existing rather than newly created',async()=>{
 const store={enabled:true,async submit(){return{status:'already_submitted',reviewId:'91',reviewStatus:'pending'};}};
 const sourceResult={specialistId:'NEEDS_DISCOVERY',state:'draft_for_human_review',tenantId:7,subjectId:'crm-subject-9',
  correlationId:'journey-9',sourceRefs:['crm:discovery:9'],
  output:{discovery_record:{summary:'draft'},customer_priorities:{summary:'draft priorities'}},
  executionEnabled:false,externalActionsAuthorized:false};
 const result=await bridge.queueSpecialistDraftForHumanReview({
  reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'specialist:journey-9:duplicate',sourceRef:'crm:discovery:9',taskType:'first_conversation',
  sourceResult,contextScope:{tenantId:7,subjectId:'crm-subject-9'},targetSpecialistId:'QUALIFICATION',correlationId:'journey-9',
  resolveCustomerId:async ({tenantId,subjectId})=>tenantId===7&&subjectId==='crm-subject-9'?'crm-customer-9':null
 });
 assert.equal(result.status,'already_queued_for_human_review');
 assert.equal(result.reviewCreated,false);
 assert.equal(result.reviewAlreadyExists,true);
 assert.equal(result.reviewId,'91');
});


test('approved specialist draft readback is scoped, target-bound and remains unverified',async()=>{
 const handoff={version:'1.0.0',tenantId:7,subjectId:'crm-subject-9',correlationId:'journey-9',sourceSpecialistId:'NEEDS_DISCOVERY',targetSpecialistId:'QUALIFICATION',output:{discovery_record:{summary:'draft'}},targetInputDrafts:{discovery_record:{summary:'draft'}},availableTargetInputs:['discovery_record'],missingTargetInputs:['lead_score'],unmappedSourceOutputs:['customer_priorities'],sourceRefs:['crm:discovery:9'],trustLevel:'unverified_model_draft',requiresHumanReview:true,executionEnabled:false,externalActionsAuthorized:false,signedContextEvidence:false,contextEvidenceEnvelope:null};
 const reviewStore={enabled:true,async getApprovedSpecialistDraft(input){assert.equal(input.tenantId,7);assert.equal(input.customerId,'crm-customer-9');return {id:'91',tenantId:7,customerId:'crm-customer-9',status:'approved',proposedPlan:{specialistHandoff:handoff}};}};
 const result=await bridge.getApprovedSpecialistDraftForNextSpecialist({reviewStore,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},reviewId:'91',targetSpecialistId:'QUALIFICATION',correlationId:'journey-9',resolveCustomerId:async()=> 'crm-customer-9'});
 assert.equal(result.status,'approved_draft_available');assert.equal(result.trustLevel,'unverified_model_draft');assert.equal(result.executionEnabled,false);assert.equal(result.requiresOriginalSignedContext,true);
 assert.deepEqual(result.draftInputs,{discovery_record:{summary:'draft'}});
 await assert.rejects(()=>bridge.getApprovedSpecialistDraftForNextSpecialist({reviewStore,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},reviewId:'91',targetSpecialistId:'CLOSING',correlationId:'journey-9',resolveCustomerId:async()=> 'crm-customer-9'}),e=>e.code==='REVIEW_SPECIALIST_TARGET_MISMATCH');
 await assert.rejects(()=>bridge.getApprovedSpecialistDraftForNextSpecialist({reviewStore,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},reviewId:'91',targetSpecialistId:'QUALIFICATION',correlationId:'other-journey',resolveCustomerId:async()=> 'crm-customer-9'}),e=>e.code==='REVIEW_SPECIALIST_CORRELATION_MISMATCH');
});

test('server-bound approved draft resolver derives customer scope and revalidates owner approval',async()=>{
 const handoff={tenantId:7,subjectId:'crm-subject-9',correlationId:'journey-9',sourceSpecialistId:'NEEDS_DISCOVERY',
  targetSpecialistId:'QUALIFICATION',targetInputDrafts:{discovery_record:{summary:'prior draft'}},
  availableTargetInputs:['discovery_record'],missingTargetInputs:[],sourceRefs:['crm:discovery:9'],
  trustLevel:'unverified_model_draft',requiresHumanReview:true,executionEnabled:false,
  externalActionsAuthorized:false,signedContextEvidence:false,contextEvidenceEnvelope:null};
 const store={enabled:true,async getApprovedSpecialistDraft(input){
  assert.equal(input.tenantId,7);assert.equal(input.customerId,'crm-customer-9');
  assert.equal(input.actor.id,'owner-1');assert.equal(input.reviewId,'91');
  return {id:'91',tenantId:7,customerId:'crm-customer-9',status:'approved',expiresAt:'2026-12-29T13:00:00.000Z',
   proposedPlan:{specialistHandoff:handoff}};
 }};
 const resolver=bridge.createApprovedSpecialistDraftResolver({
  reviewStore:store,actor:{id:'owner-1',role:'owner'},
  resolveCustomerId:async ({tenantId,subjectId})=>tenantId===7&&subjectId==='crm-subject-9'?'crm-customer-9':null
 });
 const result=await resolver({reviewId:'91',tenantId:7,subjectId:'crm-subject-9',
  targetSpecialistId:'QUALIFICATION',correlationId:'journey-9'});
 assert.equal(result.status,'approved_draft_available');
 assert.equal(result.subjectId,'crm-subject-9');
 assert.equal(result.expiresAt,'2026-12-29T13:00:00.000Z');
 assert.equal(result.trustLevel,'unverified_model_draft');
 assert.equal(result.executionEnabled,false);
 assert.deepEqual(result.draftInputs,{discovery_record:{summary:'prior draft'}});
});
test('server-bound approved draft resolver requires a trusted owner and CRM resolver',()=>{
 assert.throws(()=>bridge.createApprovedSpecialistDraftResolver({reviewStore:{enabled:true,getApprovedSpecialistDraft(){}}}),e=>e.code==='REVIEW_ACCESS_DENIED');
 assert.throws(()=>bridge.createApprovedSpecialistDraftResolver({reviewStore:{enabled:true,getApprovedSpecialistDraft(){}},actor:{id:'owner',role:'owner'}}),e=>e.code==='REVIEW_CUSTOMER_RESOLVER_REQUIRED');
});


test('specialist review submission is linked to its customer journey without promoting draft trust',async()=>{
 const store=fakeStore(),events=[],actor={id:'owner',role:'owner'};
 const sourceResult={specialistId:'NEEDS_DISCOVERY',state:'draft_for_human_review',tenantId:7,subjectId:'crm-subject-9',
  correlationId:'journey-9',sourceRefs:['crm:discovery:9'],
  output:{discovery_record:{summary:'draft'},customer_priorities:{summary:'draft priorities'}},
  executionEnabled:false,externalActionsAuthorized:false};
 const result=await bridge.queueSpecialistDraftForHumanReview({
  reviewStore:store,journeyStore:{enabled:true,async append(event){events.push(event);}},journeyActor:actor,
  tenantId:7,customerId:'crm-customer-9',actor,idempotencyKey:'specialist:journey-9:audit',
  sourceRef:'crm:discovery:9',taskType:'first_conversation',sourceResult,
  contextScope:{tenantId:7,subjectId:'crm-subject-9'},targetSpecialistId:'QUALIFICATION',
  correlationId:'journey-9',resolveCustomerId:async()=> 'crm-customer-9'
 });
 assert.equal(result.reviewId,'91');
 assert.equal(events.length,1);
 assert.equal(events[0].eventType,'review_submitted');
 assert.equal(events[0].trustLevel,'unverified_model_draft');
 assert.equal(events[0].reviewId,'91');
 assert.equal(events[0].sourceSpecialistId,'NEEDS_DISCOVERY');
 assert.equal(events[0].targetSpecialistId,'QUALIFICATION');
});

test('approved specialist handoff is journaled as unverified draft input, not verified evidence',async()=>{
 const events=[],actor={id:'owner',role:'owner'};
 const handoff={version:'1.0.0',tenantId:7,subjectId:'crm-subject-9',correlationId:'journey-9',
  sourceSpecialistId:'NEEDS_DISCOVERY',targetSpecialistId:'QUALIFICATION',
  targetInputDrafts:{discovery_record:{summary:'draft'}},availableTargetInputs:['discovery_record'],
  missingTargetInputs:[],sourceRefs:['crm:discovery:9'],trustLevel:'unverified_model_draft',
  requiresHumanReview:true,executionEnabled:false,externalActionsAuthorized:false,
  signedContextEvidence:false,contextEvidenceEnvelope:null};
 const reviewStore={enabled:true,async getApprovedSpecialistDraft(){return {id:'91',tenantId:7,customerId:'crm-customer-9',
  status:'approved',proposedPlan:{specialistHandoff:handoff}};}};
 const result=await bridge.getApprovedSpecialistDraftForNextSpecialist({
  reviewStore,journeyStore:{enabled:true,async append(event){events.push(event);}},journeyActor:actor,
  tenantId:7,customerId:'crm-customer-9',actor,reviewId:'91',targetSpecialistId:'QUALIFICATION',
  correlationId:'journey-9',resolveCustomerId:async()=> 'crm-customer-9'
 });
 assert.equal(result.status,'approved_draft_available');
 assert.equal(events.length,2);
 assert.deepEqual(events.map(event=>event.eventType),['review_approval_verified','handoff_available']);
 assert.deepEqual(events.map(event=>event.trustLevel),['human_decision','unverified_model_draft']);
 assert.equal(events[0].reviewId,'91');
 assert.equal(events[1].reviewId,'91');
 assert.equal(events[1].sourceSpecialistId,'NEEDS_DISCOVERY');
 assert.equal(events[1].targetSpecialistId,'QUALIFICATION');
});


test('disabled optional journey storage does not block specialist draft submission',async()=>{
 const store=fakeStore();
 const sourceResult={specialistId:'NEEDS_DISCOVERY',state:'draft_for_human_review',tenantId:7,subjectId:'crm-subject-9',
  correlationId:'journey-disabled-specialist',sourceRefs:['crm:discovery:disabled'],output:{discovery_record:{summary:'Draft'},customer_priorities:{summary:'Customer priorities draft'}},
  executionEnabled:false,externalActionsAuthorized:false};
 const result=await bridge.queueSpecialistDraftForHumanReview({
  reviewStore:store,journeyStore:{enabled:false,append(){throw new Error('must not write');}},
  tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},
  idempotencyKey:'specialist:journey-disabled',sourceRef:'crm:discovery:disabled',taskType:'first_conversation',
  sourceResult,contextScope:{tenantId:7,subjectId:'crm-subject-9'},targetSpecialistId:'QUALIFICATION',
  correlationId:'journey-disabled-specialist',resolveCustomerId:async()=> 'crm-customer-9'
 });
 assert.equal(result.status,'queued_for_human_review');
 assert.equal(store.submissions.length,1);
});
