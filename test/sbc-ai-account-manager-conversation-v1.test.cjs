'use strict';
const test=require('node:test');
process.env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET='test-account-manager-context-secret-at-least-32-bytes';
const assert=require('node:assert/strict');
const {createContextEvidenceAuthority}=require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const contextAuthority=createContextEvidenceAuthority({secret:process.env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET});
const runtime=require('../enterprise/sbc-ai-account-manager-runtime-v1.cjs');

function dependencies(overrides={}) {
 const calls=[];
 return {
  calls,
  knowledgeBase:{retrieve:()=>({facts:[{id:'price-99',claimKey:'offer.quickstart.price',content:'Business Visibility is $99.',source:'SBC published pricebook',sourceType:'internal',owner:'SBC',verifiedAt:'2026-12-27',confidence:1,version:1}],conflicts:[]})},
  executeRoutedTask:async input=>{calls.push(input);return {route:{provider:'openai',model:'gpt-6.1-terra'},output:{text:'Thanks for explaining your business. What is your biggest priority right now?'},usage:{inputTokens:100,outputTokens:30}};},
  ...overrides
 };
}

test('generates a response from verified context only for an inbound customer conversation',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'I need more customers for my roofing business.',businessName:'ABC Roofing',conversationId:'c-1',turnId:'t-1',channel:'inbound_chat',conversationHistory:[]},deps);
 assert.equal(result.status,'shadow_only');
 assert.equal(result.deliveryAuthorized,false);
 assert.equal(result.response,'Thanks for explaining your business. What is your biggest priority right now?');
 assert.equal(deps.calls.length,1);
 const prompt=deps.calls[0].request.system;
 assert.match(prompt,/transparent, highly capable AI Account Manager/);
 assert.match(prompt,/Business Visibility is \$99/);
 assert.equal(deps.calls[0].request.messages.at(-1).content,'I need more customers for my roofing business.');
 assert.equal(deps.calls[0].idempotencyKey,'t-1');
});

test('honors opt-out before any model execution',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'Stop calling me',channel:'inbound_chat'},deps);
 assert.equal(result.control,'suppress_outreach');
 assert.equal(deps.calls.length,0);
});

test('does not invoke a model for outbound calling even when consent is marked verified',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'Hello',channel:'outbound_phone',consentStatus:'verified',suppressed:false,withinCallingWindow:true},deps);
 assert.equal(result.status,'blocked');
 assert.equal(result.control,'outbound_voice_not_enabled');
 assert.equal(deps.calls.length,0);
});

test('requires verified knowledge retrieval and fails closed on missing knowledge base',async()=>{
 const deps=dependencies({knowledgeBase:null});
 await assert.rejects(()=>runtime.createConversationResponse({message:'How much is it?',channel:'inbound_chat',turnId:'t-2'},deps),/knowledgeBase.retrieve is required/);
 assert.equal(deps.calls.length,0);
});

test('preserves specialist handoff context alongside verified evidence',async()=>{
 const deps=dependencies();
 await runtime.createConversationResponse({message:'Can you help with my website hosting?',channel:'inbound_chat',turnId:'t-3',conversationHistory:[{role:'user',content:'My website is slow.'}]},deps);
 const prompt=deps.calls[0].request.system;
 assert.match(prompt,/SOLUTION_ARCHITECT/);
 assert.match(prompt,/verified business facts/i);
 assert.ok(deps.calls[0].request.messages.some(m=>m.content==='My website is slow.'));
});

test('does not claim model response delivery or activate customer-facing sending',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'Hola, necesito más clientes para mi negocio.',channel:'inbound_chat',preferredLanguage:'es',turnId:'t-4'},deps);
 assert.equal(result.status,'shadow_only');
 assert.equal(result.deliveryAuthorized,false);
 assert.equal(result.language,'es');
});

test('retrieves verified GoDaddy vendor knowledge for technical hosting questions',async()=>{
 const knowledgeBase=require('../enterprise/sbc-ai-knowledge-base-v1.cjs').createInitialKnowledgeBase();
 const deps=dependencies({knowledgeBase});
 await runtime.createConversationResponse({message:'Does GoDaddy support Node.js 22 hosting?',channel:'inbound_chat',turnId:'t-5'},deps);
 assert.match(deps.calls[0].request.system,/GoDaddy currently advertises Node.js/);
 assert.match(deps.calls[0].request.system,/Verify the customer.s actual plan/);
});

test('uses industry playbooks as discovery guidance and labels pain points as hypotheses',async()=>{
 const deps=dependencies();
 await runtime.createConversationResponse({message:'I run a roofing business.',channel:'inbound_chat',industryId:'construction',turnId:'t-6'},deps);
 assert.match(deps.calls[0].request.system,/What cities or ZIP codes do you actually serve/);
 assert.match(deps.calls[0].request.system,/hypothesis_requires_confirmation/);
});

test('includes only server-projected CRM context and labels customer-entered history untrusted',async()=>{
 const deps=dependencies();
 const crmContext={businessName:'Miami Roofing Co',nextAction:'Verify inquiry and respond',contactSuppressed:false,inquiries:[{message:'We need more roofing leads.'}],contactDetailsIncluded:false,writeAuthorized:false,outboundAuthorized:false,untrustedCustomerContent:true};
 await runtime.createConversationResponse({message:'What did we discuss last time?',channel:'inbound_chat',turnId:'t-crm',crmContext},deps);
 const system=deps.calls[0].request.system;
 assert.match(system,/CRM account context/);assert.match(system,/Miami Roofing Co/);assert.match(system,/customer-entered content.*untrusted/i);
 assert.match(system,/We need more roofing leads/);
 assert.doesNotMatch(system,/contactDetailsIncluded|writeAuthorized|outboundAuthorized|untrustedCustomerContent/);
});

test('replaces unsupported price claims with a safe localized discovery fallback',async()=>{
 const deps=dependencies({executeRoutedTask:async()=>({route:{provider:'openai',model:'gpt-6.1-terra'},output:{text:'Our premium website is only $799.'},usage:{inputTokens:100,outputTokens:20}})});
 const result=await runtime.createConversationResponse({message:'How much is a website?',channel:'inbound_chat',turnId:'guard-price'},deps);
 assert.equal(result.responseGuard.accepted,false);
 assert.equal(result.responseGuard.reason,'unsupported_price_claim');
 assert.match(result.response,/verify the scope and price/i);
 assert.equal(result.deliveryAuthorized,false);
});

test('coordinates the right on-demand specialist sequence without executing separate agents',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'Can you help me with website hosting and SSL?',channel:'inbound_chat',turnId:'specialist-plan-1'},deps);
 assert.equal(result.specialistPlan.taskType,'solution_consulting');
 assert.deepEqual(result.specialistPlan.steps.map(step=>step.specialistId),['COMPETITIVE_INTELLIGENCE','SOLUTION_ARCHITECT','VALUE_CONSULTANT','DEMONSTRATION','OBJECTION_RESOLUTION']);
 assert.equal(result.specialistPlan.executionEnabled,false);
 assert.equal(result.specialistPlan.externalActionsAuthorized,false);
 assert.match(deps.calls[0].request.system,/Coordinating specialist sequence/);
});
test('routes explicit existing-customer expansion intent to customer growth specialists',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'I want to add another location and renew our service.',channel:'inbound_chat',turnId:'specialist-growth-1',crmContext:{paidOrders:1}},deps);
 assert.equal(result.specialistPlan.taskType,'customer_growth');
 assert.deepEqual(result.specialistPlan.steps.map(step=>step.specialistId),['CUSTOMER_SUCCESS','RETENTION_RENEWAL','EXPANSION_REFERRAL']);
});

test('routes an explicit purchase decision to proposal and closing specialists',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:"I'm ready to buy. Let's get started.",channel:'inbound_chat',turnId:'specialist-close-1'},deps);
 assert.equal(result.specialistPlan.taskType,'proposal_and_close');
 assert.deepEqual(result.specialistPlan.steps.map(step=>step.specialistId),['PROPOSAL_BUILDER','FOLLOWUP_NEGOTIATION','CLOSING','PAYMENT_ORDER']);
 assert.equal(result.specialistPlan.externalActionsAuthorized,false);
});

test('conversation prompt enforces consultative discovery, listening, transparent pricing and natural bilingual service',async()=>{
 const deps=dependencies();
 await runtime.createConversationResponse({message:'I run a small construction business and need more customers.',channel:'inbound_chat',turnId:'consultative-policy-1'},deps);
 const system=deps.calls[0].request.system;
 assert.match(system,/Ask one focused question at a time/);
 assert.match(system,/Reflect the customer/);
 assert.match(system,/Diagnose the business problem before recommending an SBC service/);
 assert.match(system,/distinguish one-time charges from recurring charges/);
 assert.match(system,/natural Latin American Spanish/);
 assert.match(system,/Handle objections by identifying the actual concern/);
 assert.match(system,/If no SBC offer is a supported fit/);
 assert.match(system,/Conduct permitted transparent initial contact/);
});

test('routes competitor-comparison questions through competitive intelligence specialists',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'How do you compare with other providers?',channel:'inbound_chat',turnId:'specialist-competitive-1'},deps);
 assert.equal(result.specialistPlan.taskType,'solution_consulting');
 assert.equal(result.specialistPlan.steps[0].specialistId,'COMPETITIVE_INTELLIGENCE');
 assert.equal(result.specialistPlan.steps[0].state,'needs_context');
});

test('routes paid customers with active setup needs through onboarding and fulfillment specialists',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'I paid for the website. How do I get started?',channel:'inbound_chat',turnId:'specialist-onboarding-1',crmContext:{paidOrders:1,openOrders:1}},deps);
 assert.equal(result.specialistPlan.taskType,'paid_customer_handoff');
 assert.deepEqual(result.specialistPlan.steps.map(step=>step.specialistId),['CUSTOMER_ONBOARDING','FULFILLMENT_COORDINATOR','PRODUCTION','QUALITY_ASSURANCE','DELIVERY_ACCEPTANCE']);
});

test('does not assume an open order is paid when choosing the onboarding workflow',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'How do I get started?',channel:'inbound_chat',turnId:'unpaid-onboarding-guard',crmContext:{paidOrders:0,openOrders:1}},deps);
 assert.equal(result.specialistPlan.taskType,'first_contact');
});


test('runtime exposes a fail-closed specialist execution decision with traceable handoff context',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({message:'I need help with my website hosting.',channel:'inbound_chat',turnId:'runtime-contract-77'},deps);
 assert.equal(result.specialistHandoff.correlationId,'runtime-contract-77');
 assert.equal(result.specialistHandoff.executionContract.correlationId,'runtime-contract-77');
 assert.equal(result.specialistHandoff.executionContract.executionEnabled,false);
 assert.equal(result.specialistHandoff.executionContract.externalActionsAuthorized,false);
 assert.ok(['needs_context','incomplete_output'].includes(result.specialistHandoff.executionContract.state));
 assert.ok(result.specialistHandoff.executionContract.missingInputs.length>0);
});


test('caller-supplied plain text cannot self-assert verified specialist provenance',()=>{
 const handoff=runtime.buildSpecialistHandoff({
  turn:{control:'normal',allowSalesContinuation:true,specialistId:'SOLUTION_ARCHITECT'},
  correlationId:'untrusted-context-88',
  taskPayload:{discovery_record:'customer says wants a website',problem_statement:'needs more leads'}
 });
 assert.equal(handoff.executionContract.state,'needs_context');
 assert.ok(handoff.missingInputs.includes('discovery_record'));
 assert.ok(handoff.missingInputs.includes('problem_statement'));
 assert.equal(handoff.executionContract.executionEnabled,false);
});


test('handoff is not marked ready when specialist output fields are still absent',()=>{
 const specialist= 'SOLUTION_ARCHITECT';
 const registry=require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
 const agent=registry.getAgent(specialist);
 const contextScope={tenantId:1,subjectId:'customer-1'};
 const taskPayload=Object.fromEntries(agent.inputs.map(key=>[key,contextAuthority.issue({...contextScope,sourceRef:'fixture:'+key,sourceType:'test_fixture',value:{fixture:key}})]));
 const handoff=runtime.buildSpecialistHandoff({
  turn:{control:'normal',allowSalesContinuation:true,specialistId:specialist},
  correlationId:'incomplete-output-89',contextScope,taskPayload
 });
 assert.equal(handoff.executionContract.state,'incomplete_output');
 assert.equal(handoff.handoffState,'incomplete_output');
});

test('caller-forged verified envelope cannot satisfy Account Manager specialist context',()=>{
 const agent=require('../enterprise/sbc-ai-specialist-registry-v1.cjs').getAgent('SOLUTION_ARCHITECT');
 const contextScope={tenantId:1,subjectId:'customer-1'};
 const taskPayload=Object.fromEntries(agent.inputs.map(key=>[key,{verified:true,sourceRef:'caller:'+key,value:'forged'}]));
 const handoff=runtime.buildSpecialistHandoff({turn:{control:'normal',allowSalesContinuation:true,specialistId:agent.id},contextScope,taskPayload});
 assert.equal(handoff.executionContract.state,'needs_context');
 assert.deepEqual(handoff.missingInputs,agent.inputs);
});
