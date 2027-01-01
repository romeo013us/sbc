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
 const account=await f.workflow.runAccountManager({...base,conversationId:'conversation-12',conversationInput:{message:'I run a roofing company.',channel:'inbound_chat',turnId:'turn-12'}});
 assert.equal(account.researchDraft.specialistId,'BUSINESS_RESEARCH');
 assert.equal(account.researchSourceScope,'tenant_scoped_crm_context_only');
 assert.equal(account.externalWebResearch,false);
 assert.equal(account.status,'account_manager_completed');
 assert.equal(account.response.status,'shadow_only');
 assert.equal(account.response.deliveryAuthorized,false);
 assert.equal(f.accountManagerCalls.length,1);
 assert.equal(f.accountManagerCalls[0].specialistResearchDraft.specialistId,'BUSINESS_RESEARCH');
 assert.equal(f.accountManagerCalls[0].journeyCorrelationId,'journey-12');
 assert.equal(f.analysisCalls[0].specialistIds[0],'BUSINESS_RESEARCH');
});
test('reports external research provenance when the trusted resolver includes Places and public web sources',async()=>{
 const analysisRunner={async analyze(){return {state:'drafts_ready_for_human_review',results:[{specialistId:'BUSINESS_RESEARCH',state:'draft_for_human_review',analysis:drafts.BUSINESS_RESEARCH,researchProvenance:{externalWebResearch:true,researchSourceScope:'tenant_scoped_crm_plus_external_sources',providers:{places:'complete',exa:'complete',firecrawl:'complete'}}}],executionEnabled:false,externalActionsAuthorized:false};}};
 const f=makeWorkflow({analysisRunner});
 const result=await f.workflow.runBusinessResearch(base);
 assert.equal(result.externalWebResearch,true);
 assert.equal(result.researchSourceScope,'tenant_scoped_crm_plus_external_sources');
 assert.equal(result.researchProvenance.providers.places,'complete');
});

test('runs Needs Discovery after a saved Account Manager turn and queues its draft for Solution Architect review',async()=>{
 const f=makeWorkflow();
 const result=await f.workflow.runNeedsDiscovery({...base,conversationId:'conversation-12',accountManagerTurnId:'turn-12'});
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
 await assert.rejects(()=>f.workflow.runNeedsDiscovery({...base,conversationId:'conversation-12',accountManagerTurnId:'turn-12'}),error=>error.code==='SPECIALIST_CONVERSATION_TURN_UNVERIFIED');
 assert.equal(f.analysisCalls.length,0);
 assert.equal(f.reviewCalls.length,0);
});
test('requires a conversation ID and Account Manager turn ID before Needs Discovery',async()=>{
 const f=makeWorkflow();
 await assert.rejects(()=>f.workflow.runNeedsDiscovery({...base,accountManagerTurnId:'turn-12'}),/conversationId/);
 assert.equal(f.analysisCalls.length,0);
 assert.equal(f.reviewCalls.length,0);
});
test('does not queue incomplete specialist outputs or blocked customer-control plans',async()=>{
 const f=makeWorkflow({analysisRunner:{async analyze(input){return {state:'needs_context',results:[{specialistId:input.specialistIds[0],state:'needs_context',missingInputs:['conversation_context']}],executionEnabled:false,externalActionsAuthorized:false};}}});
 const result=await f.workflow.runNeedsDiscovery({...base,conversationId:'conversation-12',accountManagerTurnId:'turn-12'});
 assert.equal(result.status,'needs_context');
 assert.equal(f.reviewCalls.length,0);
});
test('ignores client-supplied research drafts and uses only the server-generated scoped result',async()=>{
 const f=makeWorkflow();
 const invalid={...drafts.BUSINESS_RESEARCH,tenantId:99};
 const result=await f.workflow.runAccountManager({...base,conversationId:'conversation-12',conversationInput:{message:'hello',channel:'inbound_chat',turnId:'turn-12'},researchDraft:invalid});
 assert.equal(result.status,'account_manager_completed');
 assert.equal(f.accountManagerCalls[0].specialistResearchDraft.tenantId,12);
 assert.equal(f.accountManagerCalls[0].specialistResearchDraft.subjectId,'crm-subject-12');
});
test('preserves Spanish language through Business Research and Account Manager stages',async()=>{
 const f=makeWorkflow();
 const result=await f.workflow.runAccountManager({...base,language:'es',conversationId:'conversation-12',
  conversationInput:{message:'Tengo un negocio de techos.',channel:'inbound_chat',turnId:'turn-es',preferredLanguage:'es'}});
 assert.equal(result.status,'account_manager_completed');
 assert.equal(f.analysisCalls[0].language,'es');
 assert.equal(f.accountManagerCalls[0].preferredLanguage,'es');
});
test('blocks specialist analysis when trusted CRM customer control is suppressed',async()=>{
 const f=makeWorkflow({resolveCustomerControl:async()=> 'suppress_outreach'});
 const result=await f.workflow.runBusinessResearch(base);
 assert.equal(result.status,'blocked');
 assert.equal(f.analysisCalls.length,0);
 assert.equal(f.reviewCalls.length,0);
});
test('all stages remain review-only and never authorize outbound, CRM, checkout, payment, or fulfillment actions',async()=>{
 const f=makeWorkflow();
 const research=await f.workflow.runBusinessResearch(base);
 assert.equal(research.executionEnabled,false);
 assert.equal(research.externalActionsAuthorized,false);
 assert.equal(research.externalWebResearch,false);
 const account=await f.workflow.runAccountManager({...base,conversationId:'conversation-12',conversationInput:{message:'hello',channel:'inbound_chat',turnId:'turn-12'},researchDraft:research.researchDraft});
 assert.equal(account.response.deliveryAuthorized,false);
 const discovery=await f.workflow.runNeedsDiscovery({...base,conversationId:'conversation-12',accountManagerTurnId:'turn-12'});
 assert.equal(discovery.executionEnabled,false);
 assert.equal(discovery.externalActionsAuthorized,false);
});
