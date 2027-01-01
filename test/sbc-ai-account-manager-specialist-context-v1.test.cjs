'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createContextEvidenceAuthority}=require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const {createSbcAiSpecialistContextResolver}=require('../enterprise/sbc-ai-account-manager-specialist-context-v1.cjs');
function makeResolver(overrides={}){
 const authority=createContextEvidenceAuthority({secret:['sbc-specialist-context-test','secret','0123456789'].join('-')});
 const crm={customerId:'cust-7',businessName:'Miami Roofing Co',serviceSlug:'website-design',packageId:'starter',intent:'quote',
  pendingInquiries:1,paidOrders:0,openOrders:0,nextAction:'Review website inquiry',contactSuppressed:false,
  inquiries:[{id:'inq-1',intent:'quote',serviceSlug:'website-design',status:'new',message:'Need more estimates for roofing.',contactVerified:true}]};
 const messages=[
  {turnId:'turn-1',role:'user',content:'I need more roofing estimates.'},
  {turnId:'turn-1',role:'assistant',content:'What services do you offer?'},
  {turnId:'turn-2',role:'user',content:'We do residential roofing.'},
  {turnId:'turn-2',role:'assistant',content:'Do you want more residential leads?'}
 ];
 const resolver=createSbcAiSpecialistContextResolver({
  contextAuthority:authority,tenantId:7,actor:{id:'owner-1',role:'owner'},
  loadCustomerContext:()=>crm,
  conversationStore:{enabled:true,async history(input){return messages;}},
  customerNeedEvidenceStore:{enabled:true,async listActive(){return[{id:'need-1',needCode:'lead_generation',evidenceSummary:'Owner confirmed more leads are needed.',sourceRef:'inq-1',confirmedAt:'2026-12-31T12:00:00.000Z'}];}},
  knowledgeBase:{retrieve:()=>({facts:[{status:'approved',claimKey:'starter-price',content:'Starter starts at $199.',source:'SBC catalog',verifiedAt:'2026-12-30T12:00:00.000Z',confidence:0.99,version:1}],conflicts:[]})},
  resolveApprovedDraft:async input=>({status:'approved_draft_available',reviewId:input.reviewId,tenantId:7,subjectId:'cust-7',targetSpecialistId:input.targetSpecialistId,correlationId:input.correlationId}),
  ...overrides
 });
 return {resolver,authority,crm,messages};
}
test('signs CRM business profile and CRM-derived research queries for Business Research',async()=>{
 const f=makeResolver();
 const result=await f.resolver.resolveSignedContext({tenantId:7,subjectId:'cust-7',specialistId:'BUSINESS_RESEARCH',correlationId:'journey-7'});
 assert.deepEqual(Object.keys(result.context).sort(),['business_profile','research_queries']);
 for(const envelope of Object.values(result.context))assert.equal(f.authority.verify(envelope,{tenantId:7,subjectId:'cust-7'}).valid,true);
 assert.match(result.context.business_profile.payload.value.businessName,/Miami Roofing/);
 assert.ok(result.context.research_queries.payload.value.length>0);
 assert.equal(result.contextScope.tenantId,7);
});
test('signs the saved tenant-scoped Account Manager conversation for Needs Discovery',async()=>{
 const f=makeResolver();
 const result=await f.resolver.resolveSignedContext({tenantId:7,subjectId:'cust-7',specialistId:'NEEDS_DISCOVERY',correlationId:'journey-7',conversationId:'conv-7'});
 assert.deepEqual(Object.keys(result.context).sort(),['business_profile','conversation_context']);
 const value=f.authority.verify(result.context.conversation_context,{tenantId:7,subjectId:'cust-7'}).value;
 assert.equal(value.messages.length,4);
 assert.equal(value.messages[0].content,'I need more roofing estimates.');
});
test('signs customer discovery, problem statements and approved SBC catalog for Solution Architect',async()=>{
 const f=makeResolver();
 const result=await f.resolver.resolveSignedContext({tenantId:7,subjectId:'cust-7',specialistId:'SOLUTION_ARCHITECT',correlationId:'journey-7',conversationId:'conv-7'});
 assert.deepEqual(Object.keys(result.context).sort(),['approved_catalog','discovery_record','problem_statement']);
 const discovery=f.authority.verify(result.context.discovery_record,{tenantId:7,subjectId:'cust-7'}).value;
 assert.equal(discovery.confirmedNeeds[0].needCode,'lead_generation');
 const catalog=f.authority.verify(result.context.approved_catalog,{tenantId:7,subjectId:'cust-7'}).value;
 assert.equal(catalog[0].claimKey,'starter-price');
});
test('approved discovery review is revalidated for the exact tenant, subject, target and journey',async()=>{
 let requested=null;
 const f=makeResolver({resolveApprovedDraft:async input=>{requested=input;return{status:'approved_draft_available',reviewId:'456',tenantId:7,subjectId:'cust-7',targetSpecialistId:'SOLUTION_ARCHITECT',correlationId:'journey-7'};}});
 const result=await f.resolver.resolveSignedContext({tenantId:7,subjectId:'cust-7',specialistId:'SOLUTION_ARCHITECT',correlationId:'journey-7',conversationId:'conv-7',requestedApprovedDraftReviewId:'456'});
 assert.equal(requested.reviewId,'456');
 assert.equal(requested.targetSpecialistId,'SOLUTION_ARCHITECT');
 assert.equal(result.approvedDraftReviewId,'456');
});
// Regression: a configured resolver must reject a foreign tenant even when the backing fake store returns rows.
test('saved conversation verifier requires both user and assistant messages for the exact turn',async()=>{
 const f=makeResolver();
 assert.equal(await f.resolver.verifySavedConversationTurn({tenantId:7,customerId:'cust-7',subjectId:'cust-7',conversationId:'conv-7',turnId:'turn-1'}),true);
 assert.equal(await f.resolver.verifySavedConversationTurn({tenantId:7,customerId:'cust-7',subjectId:'cust-7',conversationId:'conv-7',turnId:'missing'}),false);
 assert.equal(await f.resolver.verifySavedConversationTurn({tenantId:8,customerId:'cust-7',subjectId:'cust-7',conversationId:'conv-7',turnId:'turn-1'}),false);
});
test('refuses CRM context outside the configured tenant and exact customer scope',async()=>{
 const f=makeResolver();
 await assert.rejects(()=>f.resolver.resolveSignedContext({tenantId:8,subjectId:'cust-7',specialistId:'BUSINESS_RESEARCH',correlationId:'journey-7'}),error=>error.code==='SPECIALIST_CONTEXT_SCOPE_INVALID');
 await assert.rejects(()=>f.resolver.resolveSignedContext({tenantId:7,subjectId:'other-customer',specialistId:'BUSINESS_RESEARCH',correlationId:'journey-7'}),error=>error.code==='SPECIALIST_CONTEXT_CUSTOMER_UNVERIFIED');
});
