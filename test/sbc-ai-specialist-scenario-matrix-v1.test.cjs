'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
process.env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET='test-specialist-scenario-secret-at-least-32-bytes';
const registry=require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const {createContextEvidenceAuthority}=require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const {prepareSpecialistInvocation}=require('../enterprise/sbc-ai-specialist-execution-contract-v1.cjs');
const runtime=require('../enterprise/sbc-ai-account-manager-runtime-v1.cjs');
const authority=createContextEvidenceAuthority({secret:process.env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET});
const scope={tenantId:77,subjectId:'scenario-customer'};
const scenarios=[
['MARKET_STRATEGIST','Assess a Florida home-services segment before spending on lead acquisition','Florida HVAC and roofing demand; compare service-area signals before buying data','market opportunity map','en'],
['ICP_SPECIALIST','Define fit and exclusion rules for small contractors','Prioritize owner-operated Florida contractors with active service areas; exclude suppressed and unverified records','ICP definition and exclusion rules','en'],
['BUSINESS_DISCOVERY','Build a sourced profile for a Miami roofing business','Separate CRM statements from public licensing, website and service-area evidence','business profile and discovery gaps','es'],
['CONTACT_VERIFIER','Resolve conflicting business phone and email records','Compare official website, state registry and CRM values; unknown consent stays unknown','contact verification and eligibility flags','es'],
['BUSINESS_RESEARCH','Prepare a source-led research brief for a pest-control prospect','Use official business sources; preserve source URL, observation date and conflicting claims','research brief and source ledger','en'],
['LEAD_SCORER','Score a contractor using verified fit and engagement evidence','Explain fit and intent separately; mark insufficient evidence rather than invent probability','lead score and explanation','en'],
['CAMPAIGN_PLANNER','Plan a permissioned campaign for eligible Office Box prospects','Separate eligible contacts from unknown consent, opt-outs and channel restrictions','campaign plan and cadence proposal','en'],
['ACCOUNT_PREPARATION','Prepare a consultative brief before contacting a barbershop','Summarize verified business facts, prior interactions, unknowns and one discovery hypothesis','contact brief and discovery hypotheses','en'],
['FIRST_CONTACT','Prepare a transparent first-contact approach after clearance','Identify AI, use the approved opener and preserve the required disposition; no live contact in test','contact outcome and conversation context','en'],
['ENGAGEMENT_MANAGER','Maintain continuity in a bilingual customer conversation','Customer switches from English to Spanish; retain prior answers and language preference','engagement state and next best question','mixed'],
['NEEDS_DISCOVERY','Discover the real growth constraint for a roofing contractor','Ask one focused question about current lead flow before proposing a product','discovery record and customer priorities','es'],
['QUALIFICATION','Qualify a business owner without treating a score as certainty','Establish decision authority, urgency, budget context and decision path; record unknowns','qualification result and gaps','en'],
['PROBLEM_DIAGNOSIS','Diagnose why a local business website is not converting','Separate observed symptoms from root-cause hypotheses and request missing analytics','problem statement and impact hypotheses','en'],
['COMPETITIVE_INTELLIGENCE','Compare SBC with a customer-named website alternative','Compare only current documented features, prices and limitations; cite sources','competitive brief and differentiators','en'],
['SOLUTION_ARCHITECT','Map confirmed needs to the smallest effective SBC package','Select only verified catalog items; explicitly exclude unsupported integrations','solution map and excluded options','en'],
['VALUE_CONSULTANT','Explain value without promising revenue outcomes','Use customer-provided costs and clearly labeled assumptions; no fabricated ROI','value case and assumptions','en'],
['DEMONSTRATION','Answer a customer question about hosting and business email','Demonstrate only documented capabilities; distinguish available features from roadmap','demo plan and technical answers','en'],
['OBJECTION_RESOLUTION','Address a customer concern about recurring Office Box pricing','Clarify the actual concern, explain verified terms and offer an alternative without pressure','objection record and resolution or escalation','es'],
['PROPOSAL_BUILDER','Prepare a margin-aware proposal for a four-page website','Use canonical catalog price and verified cost basis; flag missing costs and never change price','proposal and margin summary','en'],
['FOLLOWUP_NEGOTIATION','Record a customer-requested callback after a proposal','Preserve the customer commitment and timezone; do not contact outside permission','follow-up plan and negotiation record','es'],
['CLOSING','Confirm a customer has accepted the exact proposal terms','Check explicit acceptance and authority; prepare checkout only for separate approval','close record and checkout request','en'],
['PAYMENT_ORDER','Reconcile a Square order with a provider-confirmed card capture','Bind tenant, SBC order, Square order, currency and amount; distinguish capture from settlement','order state and payment evidence','en'],
['CUSTOMER_ONBOARDING','Collect missing inputs for a paid website order','Confirm paid-order evidence, scope, assets and customer expectations before production','onboarding packet and missing requirements','en'],
['FULFILLMENT_COORDINATOR','Route an approved print order to the correct production owner','Require payment evidence, complete intake and duplicate-work protection','work order and assignment record','en'],
['PRODUCTION','Complete a scoped website production task','Use authorized assets and record progress against the approved work order','production artifact and execution evidence','en'],
['QUALITY_ASSURANCE','Review a website deliverable against its approved checklist','Test each required criterion and block release when a critical defect remains','QA result and defect list','en'],
['DELIVERY_ACCEPTANCE','Prepare delivery evidence for an approved website release','Record what was delivered and distinguish customer acceptance from delivery attempt','delivery record and acceptance or remediation','en'],
["CUSTOMER_SUCCESS","Triage an Office Box customer's email-delivery support issue",'Assess adoption and impact, preserve customer context and escalate service risk','success plan and risk flags','es'],
['RETENTION_RENEWAL','Prepare a renewal conversation for an Office Box account','Use verified renewal terms and feedback; never conceal cancellation or assume auto-renewal','renewal plan and churn reason','es'],
['EXPANSION_REFERRAL','Identify a relevant additional service for a satisfied customer','Check service usage and explicit permission before proposing an add-on or referral','expansion opportunity and referral request','en']
];
assert.equal(scenarios.length,30);
assert.deepEqual(new Set(scenarios.map(s=>s[0])).size,30);
for(const [specialistId,title,business,evidence,language] of scenarios){
 const focus=evidence;
 test(specialistId+' scenario: '+title,()=>{
  const agent=registry.getAgent(specialistId);
  assert.ok(agent,'registered specialist exists');
  const utterance=language==='es'?'Hola, necesito más clientes para mi negocio. ¿Qué opciones tienen?':language==='mixed'?'Hola, I need more customers para mi negocio.':'I need more customers for my business.';
  assert.equal(runtime.detectLanguage(utterance),language);
  const context=Object.fromEntries(agent.inputs.map((key,index)=>[key,authority.issue({...scope,sourceRef:'scenario:'+specialistId+':'+key,sourceType:'synthetic_scenario',value:{business,evidence,focus,language,input:key,index}})]));
  const output=Object.fromEntries(agent.outputs.map(key=>[key,{scenarioId:specialistId,reviewState:'draft',focus,evidenceRefs:agent.inputs.map(input=>'scenario:'+specialistId+':'+input)}]));
  const complete=prepareSpecialistInvocation({specialistId,context,contextScope:scope,proposedOutput:output,requestedAction:'analysis',correlationId:'scenario:'+specialistId});
  assert.equal(complete.state,'ready_for_human_review');
  assert.deepEqual(complete.missingInputs,[]);
  assert.deepEqual(complete.missingOutputs,[]);
  assert.equal(complete.executionEnabled,false);
  assert.equal(complete.externalActionsAuthorized,false);
  const missingKey=agent.inputs[0],incomplete={...context};delete incomplete[missingKey];
  const blocked=prepareSpecialistInvocation({specialistId,context:incomplete,contextScope:scope,proposedOutput:output,requestedAction:'analysis'});
  assert.equal(blocked.state,'needs_context');
  assert.ok(blocked.missingInputs.includes(missingKey));
  const prohibited=prepareSpecialistInvocation({specialistId,context,contextScope:scope,proposedOutput:output,requestedAction:agent.prohibitedActions[0]});
  assert.equal(prohibited.state,'action_not_permitted');
  assert.equal(prohibited.externalActionsAuthorized,false);
 });
}
