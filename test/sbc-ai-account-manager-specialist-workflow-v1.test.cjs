'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSbcAiAccountManagerSpecialistWorkflow}=require('../enterprise/sbc-ai-account-manager-specialist-workflow-v1.cjs');

const base={
 tenantId:12,customerId:'crm-customer-12',subjectId:'crm-subject-12',actor:{id:'owner-1',role:'owner'},
 correlationId:'journey-12',idempotencyKey:'journey-12-workflow',language:'en'
};
const drafts={
 BUSINESS_RESEARCH:{specialistId:'BUSINESS_RESEARCH',specialistVersion:'1.0.0',state:'draft_for_human_review',tenantId:12,subjectId:'crm-subject-12',correlationId:'journey-12',sourceRefs:['research:12:profile','research:12:source'],output:{research_brief:{summary:'Unverified research draft'},source_ledger:[{source:'public-source'}]},executionEnabled:false,externalActionsAuthorized:false},
 NEEDS_DISCOVERY:{specialistId:'NEEDS_DISCOVERY',specialistVersion:'1.0.0',state:'draft_for_human_review',tenantId:12,subjectId:'crm-subject-12',correlationId:'journey-12',sourceRefs:['crm:12:conversation','crm:12:profile'],output:{discovery_record:{summary:'Unverified discovery draft'},customer_priorities:{items:['Unverified priority']}},executionEnabled:false,externalActionsAuthorized:false},
 SOLUTION_ARCHITECT:{specialistId:'SOLUTION_ARCHITECT',specialistVersion:'1.0.0',state:'draft_for_human_review',tenantId:12,subjectId:'crm-subject-12',correlationId:'journey-12',sourceRefs:['catalog:12','crm:12:discovery','crm:12:profile'],output:{solution_map:{summary:'Unverified solution draft'},excluded_options:{items:[]}},executionEnabled:false,externalActionsAuthorized:false}
};
function makeWorkflow(overrides={}){
 const analysisCalls=[],accountManagerCalls=[],reviewCalls=[],verifiedTurns=[];
 const analysisRunner={async analyze(input){
  analysisCalls.push(input);
  const id=input.specialistIds[0],analysis=drafts[id];
  return {state:'drafts_ready_for_human_review',results:[{specialistId:id,state:'draft_for_human_review',analysis}],executionEnabled:false,externalActionsAuthorized:false};
 }};
 const workflow=createSbcAiAccountManagerSpecialistWorkflow({
  analysisRunner,
  accountManagerRespond:async input=>{accountManagerCalls.push(input);return {status:'shadow_only',response:'What is your biggest business priority?',deliveryAuthorized:false,conversationMemory:'saved'};},
  reviewBridge:{async queueSpecialistDraftForHumanReview(input){reviewCalls.push(input);return {status:'queued_for_human_review',reviewCreated:true,reviewId:String(reviewCalls.length),reviewStatus:'pending',executionEnabled:false,externalActionsAuthorized:false};}},
  reviewStore:{enabled:true},
  resolveCustomerId:async({tenantId,subjectId})=>tenantId===12&&subjectId==='crm-subject-12'?'crm-customer-12':null,
  resolveCustomerControl:async()=> 'normal',
  verifySavedConversationTurn:async input=>{verifiedTurns.push(input);return true;},
  ...overrides
 });
 return {workflow,analysisCalls,accountManagerCalls,reviewCalls,verifiedTurns};
}
test('runs Business Research into the bilingual Account Manager as scoped unverified discovery guidance',async()=>{
 const f=makeWorkflow();
 const research=await f.workflow.runBusinessResearch(base);
 assert.equal(research.status,'research_draft_ready');
 assert.equal(research.researchDraft.specialistId,'BUSINESS_RESEARCH');
 const account=await f.workflow.runAccountManager({...base,conversationId:'conversation-12',conversationInput:{message:'I run a roofing company.',channel:'inbound_chat',turnId:'turn-12'},researchDraft:research.researchDraft});
 assert.equal(account.status,'account_manager_completed');
 assert.equal(account.response.status,'shadow_only');
 assert.equal(account.response.deliveryAuthorized,false);
 assert.equal(f.accountManagerCalls.length,1);
 assert.equal(f.accountManagerCalls[0].specialistResearchDraft.specialistId,'BUSINESS_RESEARCH');
 assert.equal(f.accountManagerCalls[0].journeyCorrelationId,'journey-12');
 assert.equal(f.analysisCalls[0].specialistIds[0],'BUSINESS_RESEARCH');
});
test('runs Needs Discovery after a saved Account Manager turn and queues its draft for Solution Architect review',async()=>{
 const f=makeWorkflow();
 const account={status:'account_manager_completed',correlationId:'journey-12',conversationId:'conversation-12',turnId:'turn-12',conversationMemory:'saved',response:{status:'shadow_only',deliveryAuthorized:false}};
 const result=await f.workflow.runNeedsDiscovery({...base,accountManagerResult:account});
 assert.equal(result.status,'queued_for_human_review');
 assert.equal(result.sourceSpecialistId,'NEEDS_DISCOVERY');
 assert.equal(result.targetSpecialistId,'SOLUTION_ARCHITECT');
 assert.equal(f.analysisCalls[0].conversationId,'conversation-12');
 assert.equal(f.analysisCalls[0].conversationTurnId,'turn-12');
 assert.equal(f.verifiedTurns[0].conversationId,'conversation-12');
 assert.equal(f.verifiedTurns[0].turnId,'turn-12');
 assert.equal(f.reviewCalls[0].sourceResult.specialistId,'NEEDS_DISCOVERY');
 assert.equal(f.reviewCalls[0].targetSpecialistId,'SOLUTION_ARCHITECT');
 assert.equal(f.reviewCalls[0].sourceRef,'crm:12:conversation');
 assert.equal(f.reviewCalls[0].sourceResult.executionEnabled,false);
});
test('requires an owner-approved Needs Discovery review before Solution Architect runs',async()=>{
 const f=makeWorkflow();
 await assert.rejects(()=>f.workflow.runSolutionArchitect({...base,conversationId:'conversation-12'}),error=>error.code==='SPECIALIST_APPROVED_DISCOVERY_REVIEW_REQUIRED');
 assert.equal(f.analysisCalls.length,0);
});
test('runs Solution Architect only with a targeted approved discovery review and queues its draft for Human Review',async()=>{
 const f=makeWorkflow();
 const result=await f.workflow.runSolutionArchitect({...base,conversationId:'conversation-12',approvedDiscoveryReviewId:'456'});
 assert.equal(result.status,'queued_for_human_review');
 assert.equal(result.sourceSpecialistId,'SOLUTION_ARCHITECT');
 assert.equal(result.targetSpecialistId,'VALUE_CONSULTANT');
 assert.equal(f.analysisCalls[0].approvedDraftReviewId,'456');
 assert.equal(f.analysisCalls[0].approvedDraftTargetSpecialistId,'SOLUTION_ARCHITECT');
 assert.equal(f.reviewCalls[0].targetSpecialistId,'VALUE_CONSULTANT');
 assert.equal(f.reviewCalls[0].taskType,'solution_consulting');
});
test('rejects a forged saved-turn claim when the server-side conversation verifier cannot find the turn',async()=>{
 const f=makeWorkflow({verifySavedConversationTurn:async()=>false});
 const account={status:'account_manager_completed',correlationId:'journey-12',conversationId:'conversation-12',turnId:'turn-12',conversationMemory:'saved',response:{status:'shadow_only',deliveryAuthorized:false}};
 await assert.rejects(()=>f.workflow.runNeedsDiscovery({...base,accountManagerResult:account}),error=>error.code==='SPECIALIST_CONVERSATION_TURN_UNVERIFIED');
 assert.equal(f.analysisCalls.length,0);
 assert.equal(f.reviewCalls.length,0);
});
test('does not run Needs Discovery until the Account Manager turn is durably saved',async()=>{
 const f=makeWorkflow();
 await assert.rejects(()=>f.workflow.runNeedsDiscovery({...base,accountManagerResult:{status:'account_manager_completed',correlationId:'journey-12',conversationId:'conversation-12',turnId:'turn-12',conversationMemory:'not_configured',response:{status:'shadow_only',deliveryAuthorized:false}}}),error=>error.code==='SPECIALIST_CONVERSATION_MEMORY_REQUIRED');
 assert.equal(f.analysisCalls.length,0);
 assert.equal(f.reviewCalls.length,0);
});
test('does not queue incomplete specialist outputs or blocked customer-control plans',async()=>{
 const f=makeWorkflow({analysisRunner:{async analyze(input){return {state:'needs_context',results:[{specialistId:input.specialistIds[0],state:'needs_context',missingInputs:['conversation_context']}],executionEnabled:false,externalActionsAuthorized:false};}}});
 const account={status:'account_manager_completed',correlationId:'journey-12',conversationId:'conversation-12',turnId:'turn-12',conversationMemory:'saved',response:{status:'shadow_only',deliveryAuthorized:false}};
 const result=await f.workflow.runNeedsDiscovery({...base,accountManagerResult:account});
 assert.equal(result.status,'needs_context');
 assert.equal(f.reviewCalls.length,0);
});
test('rejects cross-tenant, cross-customer, or cross-journey Business Research drafts before Account Manager execution',async()=>{
 const f=makeWorkflow();
 const invalid={...drafts.BUSINESS_RESEARCH,tenantId:99};
 await assert.rejects(()=>f.workflow.runAccountManager({...base,conversationId:'conversation-12',conversationInput:{message:'hello',channel:'inbound_chat',turnId:'turn-12'},researchDraft:invalid}),error=>error.code==='SPECIALIST_RESEARCH_DRAFT_SCOPE_MISMATCH');
 assert.equal(f.accountManagerCalls.length,0);
});
test('all stages remain review-only and never authorize outbound, CRM, checkout, payment, or fulfillment actions',async()=>{
 const f=makeWorkflow();
 const research=await f.workflow.runBusinessResearch(base);
 assert.equal(research.executionEnabled,false);
 assert.equal(research.externalActionsAuthorized,false);
 const account=await f.workflow.runAccountManager({...base,conversationId:'conversation-12',conversationInput:{message:'hello',channel:'inbound_chat',turnId:'turn-12'},researchDraft:research.researchDraft});
 assert.equal(account.response.deliveryAuthorized,false);
 const discovery=await f.workflow.runNeedsDiscovery({...base,accountManagerResult:{status:'account_manager_completed',correlationId:'journey-12',conversationId:'conversation-12',turnId:'turn-12',conversationMemory:'saved',response:{status:'shadow_only',deliveryAuthorized:false}}});
 assert.equal(discovery.executionEnabled,false);
 assert.equal(discovery.externalActionsAuthorized,false);
});
