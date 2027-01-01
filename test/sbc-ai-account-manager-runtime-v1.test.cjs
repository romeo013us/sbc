'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
// The handoff test requires cryptographically signed context evidence. Supply a
// deterministic test-only key before loading the runtime (which initializes
// its evidence authority at module load); never weaken production fail-closed behavior.
process.env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET ||= 'sbc-test-only-context-evidence-secret-32-bytes-minimum';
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

test('creates a bilingual customer turn using customer language and conversation context',()=>{
 const turn=runtime.prepareTurn({message:'Necesito email profesional para mi negocio',conversationId:'c-1',businessName:'Sol Cleaning',preferredLanguage:'es'});
 assert.equal(turn.language,'es');assert.equal(turn.conversationId,'c-1');assert.equal(turn.customerBusiness,'Sol Cleaning');assert.ok(turn.systemPolicy.includes('Spanish'));
});
test('preserves code-switching instead of forcing an unsupported language switch',()=>{
 const turn=runtime.prepareTurn({message:'Necesito more customers para mi negocio',conversationId:'c-2'});
 assert.equal(turn.language,'mixed');
});
test('routes product and technical questions to appropriate specialist IDs',()=>{
 assert.equal(runtime.prepareTurn({message:'Can I run a Node.js app with background jobs?'}).specialistId,'SOLUTION_ARCHITECT');
 assert.equal(runtime.prepareTurn({message:'I need more qualified leads for my roofing company'}).specialistId,'NEEDS_DISCOVERY');
});
test('customer opt-out takes precedence and blocks sales continuation',()=>{
 const turn=runtime.prepareTurn({message:'No me llamen más',channel:'phone'});
 assert.equal(turn.control,'suppress_outreach');assert.equal(turn.specialistId,null);assert.equal(turn.allowSalesContinuation,false);
});
test('human handoff request is preserved and never concealed',()=>{
 const turn=runtime.prepareTurn({message:'I want to speak to a real person'});
 assert.equal(turn.control,'human_handoff');assert.equal(turn.allowSalesContinuation,false);
});
test('unknown outbound consent blocks initiation even when a lead exists',()=>{
 const turn=runtime.prepareTurn({message:'Hello',channel:'outbound_phone',leadExists:true,consentStatus:'unknown'});
 assert.equal(turn.control,'hold_for_consent');assert.equal(turn.allowOutbound,false);
});
test('verified permission allows outbound only when all other gates are explicitly true',()=>{
 const turn=runtime.prepareTurn({message:'Hello',channel:'outbound_phone',consentStatus:'verified',suppressed:false,withinCallingWindow:true});
 assert.equal(turn.allowOutbound,true);
});
test('does not invent product facts when catalog evidence is missing',()=>{
 assert.throws(()=>runtime.requireVerifiedClaim({claim:'Office Box includes unlimited users',evidence:[]}),/verified source evidence/);
 assert.equal(runtime.requireVerifiedClaim({claim:'Business email is available',evidence:[{source:'catalog-v1',verified:true}]}).verified,true);
});
test('rejects missing messages and invalid consent states',()=>{
 assert.throws(()=>runtime.prepareTurn({message:'  '}),/message is required/);
 assert.throws(()=>runtime.prepareTurn({message:'Hello',channel:'outbound_phone',consentStatus:'maybe'}),/consentStatus/);
});

test('creates a typed on-demand handoff to a registered specialist with missing context visible',()=>{
 const turn=runtime.prepareTurn({message:'Can I run a Node.js app with background jobs?'});
 const handoff=runtime.buildSpecialistHandoff({turn,taskPayload:{customer_goal:'Host a Node.js application'},correlationId:'corr-7'});
 assert.equal(handoff.specialist.id,'SOLUTION_ARCHITECT');
 assert.equal(handoff.correlationId,'corr-7');
 assert.ok(handoff.missingInputs.includes('approved_catalog'));
 assert.equal(handoff.executionEnabled,false);
});
test('refuses specialist handoff when customer control requires suppression or human takeover',()=>{
 const turn=runtime.prepareTurn({message:'Stop calling me'});
 assert.throws(()=>runtime.buildSpecialistHandoff({turn,taskPayload:{}}),/does not permit specialist sales handoff/);
});

test('attaches only current approved knowledge with provenance to the Account Manager turn',()=>{
 const {createKnowledgeBase}=require('../enterprise/sbc-ai-knowledge-base-v1.cjs');
 const knowledgeBase=createKnowledgeBase({facts:[{
  id:'fact-1',domain:'sbc-offers',claimKey:'starter-price',content:'Business Starter is $199.',
  source:'catalog-v1',sourceType:'internal-code',owner:'SBC',verifiedAt:'2026-12-27T12:00:00.000Z',
  effectiveFrom:null,effectiveTo:null,confidence:1,status:'approved',reviewIntervalDays:30,version:1
 }]});
 const result=runtime.retrieveKnowledgeForTurn({knowledgeBase,query:'starter price',domain:'sbc-offers',now:'2026-12-27T13:00:00.000Z'});
 assert.equal(result.evidence.length,1);
 assert.equal(result.evidence[0].verified,true);
 assert.equal(result.evidence[0].source,'catalog-v1');
 assert.equal(result.conflicts.length,0);
});
test('surfaces knowledge conflicts and never marks conflicting evidence verified',()=>{
 const {createKnowledgeBase}=require('../enterprise/sbc-ai-knowledge-base-v1.cjs');
 const fact={id:'fact-a',domain:'sbc-offers',claimKey:'starter-price',content:'Business Starter is $199.',
  source:'catalog-v1',sourceType:'internal-code',owner:'SBC',verifiedAt:'2026-12-27T12:00:00.000Z',
  effectiveFrom:null,effectiveTo:null,confidence:1,status:'approved',reviewIntervalDays:30,version:1};
 const knowledgeBase=createKnowledgeBase({facts:[fact,{...fact,id:'fact-b',content:'Business Starter is $299.',version:2}]});
 const result=runtime.retrieveKnowledgeForTurn({knowledgeBase,query:'starter price',now:'2026-12-27T13:00:00.000Z'});
 assert.equal(result.evidence.length,0);
 assert.equal(result.conflicts.length,1);
});

test('loads a bilingual industry discovery playbook only when the business vertical is supplied',()=>{
 const result=runtime.getIndustryContext({industryId:'construction'});
 assert.equal(result.id,'construction');
 assert.ok(result.discoveryQuestions.en.length>=3);
 assert.ok(result.discoveryQuestions.es.length>=3);
 assert.ok(result.operatingRule.includes('Treat pain points as hypotheses'));
 assert.equal(runtime.getIndustryContext({industryId:'unknown'}),null);
});

test('exposes evidence-gated consultative SBC solution matching through the Account Manager',()=>{
 const result=runtime.matchSolutions({confirmedNeeds:['google_business_profile_visibility']});
 assert.equal(result.status,'candidate_matches_found');
 assert.equal(result.recommendations[0].offerId,'quickstart');
 assert.equal(result.recommendations[0].checkoutAuthorized,false);
 assert.equal(runtime.matchSolutions({confirmedNeeds:[]}).status,'needs_discovery');
});


test('prepares a sourced research brief and typed BUSINESS_RESEARCH specialist handoff',()=>{
 const result=runtime.prepareResearchHandoff({tenantId:1,customerId:'customer-research-1',correlationId:'research-1',researchInput:{prospect:{businessName:'Miami Tile',industry:'construction'},now:'2026-12-27T12:00:00Z',observations:[{claim:'Lists tile installation services',url:'https://miamitile.example/services',observedAt:'2026-12-27T11:00:00Z',sourceType:'website',identityMatch:'high'}]}});
 assert.equal(result.brief.verifiedFacts.length,1);
 assert.equal(result.handoff.specialist.id,'BUSINESS_RESEARCH');
 assert.equal(result.handoff.handoffState,'ready_for_orchestrator_review');
 assert.deepEqual(result.handoff.executionContract.missingOutputs,[]);
 assert.equal(result.handoff.executionEnabled,false);
});
test('does not mark a research handoff ready when no source observations are supplied',()=>{
 const result=runtime.prepareResearchHandoff({researchInput:{prospect:{businessName:'Miami Tile'},now:'2026-12-27T12:00:00Z'}});
 assert.equal(result.brief.verifiedFacts.length,0);
 assert.equal(result.handoff.handoffState,'needs_context');
 assert.equal(result.brief.websiteStatus,'not_assessed');
});
test('rejects research handoff when prospect identity is missing',()=>{
 assert.throws(()=>runtime.prepareResearchHandoff({researchInput:{prospect:{location:'Miami'}}}),/businessName is required/);
});

test('uses a scoped Business Research draft as unverified Account Manager discovery guidance',async()=>{
 const deps=dependencies();
 const result=await runtime.createConversationResponse({
  message:'I run a roofing company. Can you help me grow?',
  channel:'inbound_chat',turnId:'am-research-1',tenantId:12,customerId:'customer-12',
  journeyCorrelationId:'journey-12',
  specialistResearchDraft:{
   specialistId:'BUSINESS_RESEARCH',state:'draft_for_human_review',tenantId:12,subjectId:'customer-12',
   correlationId:'journey-12',sourceRefs:['research:source-1'],
   output:{research_brief:{summary:'Unverified market observations'},source_ledger:[{source:'public source',claim:'Unverified claim'}]},
   executionEnabled:false,externalActionsAuthorized:false
  }
 },deps);
 const system=deps.calls[0].request.system;
 assert.match(system,/UNVERIFIED BUSINESS RESEARCH DRAFT/);
 assert.match(system,/Do not present draft claims as verified facts/);
 assert.match(system,/Ask the customer to confirm relevant observations/);
 assert.equal(result.researchDraftIncluded,true);
 assert.equal(result.knowledgeEvidenceCount,1);
 assert.equal(result.deliveryAuthorized,false);
 assert.equal(result.status,'shadow_only');
});
test('rejects a Business Research draft with mismatched tenant, customer, correlation, or execution flags',async()=>{
 const base={
  specialistId:'BUSINESS_RESEARCH',state:'draft_for_human_review',tenantId:12,subjectId:'customer-12',
  correlationId:'journey-12',sourceRefs:['research:source-1'],
  output:{research_brief:{summary:'draft'},source_ledger:[{source:'source'}]},
  executionEnabled:false,externalActionsAuthorized:false
 };
 for(const patch of [
  {tenantId:99},{subjectId:'other-customer'},{correlationId:'other-journey'},
  {executionEnabled:true},{externalActionsAuthorized:true}
 ]){
  const deps=dependencies();
  await assert.rejects(()=>runtime.createConversationResponse({
   message:'Help me grow my business.',channel:'inbound_chat',turnId:'am-research-invalid',
   tenantId:12,customerId:'customer-12',journeyCorrelationId:'journey-12',
   specialistResearchDraft:{...base,...patch}
  },deps),error=>error.code==='SBC_SPECIALIST_RESEARCH_DRAFT_INVALID');
  assert.equal(deps.calls.length,0);
 }
});
test('stops on a wrong-party response before any model call',async()=>{
 const turn=runtime.prepareTurn({message:"You have the wrong person. I don't own that business.",channel:'inbound_chat'});
 assert.equal(turn.control,'wrong_party_stop');
 assert.equal(turn.allowSalesContinuation,false);
});
