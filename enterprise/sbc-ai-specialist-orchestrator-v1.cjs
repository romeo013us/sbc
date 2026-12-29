'use strict';
const crypto=require('node:crypto');
const registry=require('./sbc-ai-specialist-registry-v1.cjs');
const VERSION='1.0.0';
const TASK_ROUTES=Object.freeze({
 prospect_research:Object.freeze(['MARKET_STRATEGIST','ICP_SPECIALIST','BUSINESS_DISCOVERY','CONTACT_VERIFIER','BUSINESS_RESEARCH','LEAD_SCORER','CAMPAIGN_PLANNER','ACCOUNT_PREPARATION']),
 first_contact:Object.freeze(['FIRST_CONTACT','ENGAGEMENT_MANAGER','NEEDS_DISCOVERY','QUALIFICATION','PROBLEM_DIAGNOSIS']),
 solution_consulting:Object.freeze(['COMPETITIVE_INTELLIGENCE','SOLUTION_ARCHITECT','VALUE_CONSULTANT','DEMONSTRATION','OBJECTION_RESOLUTION']),
 proposal_and_close:Object.freeze(['PROPOSAL_BUILDER','FOLLOWUP_NEGOTIATION','CLOSING','PAYMENT_ORDER']),
 paid_customer_handoff:Object.freeze(['CUSTOMER_ONBOARDING','FULFILLMENT_COORDINATOR','PRODUCTION','QUALITY_ASSURANCE','DELIVERY_ACCEPTANCE']),
 customer_growth:Object.freeze(['CUSTOMER_SUCCESS','RETENTION_RENEWAL','EXPANSION_REFERRAL'])
});
const BLOCKING_CONTROLS=new Set(['suppress_outreach','wrong_party_stop','human_handoff','hold_for_consent']);
function uniqueStrings(values){return [...new Set((Array.isArray(values)?values:[]).filter(v=>typeof v==='string').map(v=>v.trim()).filter(Boolean))];}
function buildSpecialistPlan({taskType,specialistIds,availableInputs=[],customerControl='normal',correlationId}={}){
 if(!['normal','suppress_outreach','wrong_party_stop','human_handoff','hold_for_consent'].includes(customerControl))throw new TypeError('customerControl is invalid');
 const routeTaskType=taskType==='first_conversation'?'first_contact':taskType;
 const requested=uniqueStrings(specialistIds||TASK_ROUTES[routeTaskType]);
 if(!requested.length)throw new TypeError('A known taskType or specialistIds list is required');
 const agents=requested.map(id=>{const agent=registry.getAgent(id);if(!agent)throw new Error('Unknown specialist: '+id);return agent;}).sort((a,b)=>a.stage-b.stage);
 const inputs=new Set(uniqueStrings(availableInputs));
 const blocked=BLOCKING_CONTROLS.has(customerControl);
 const steps=agents.map(agent=>{
  const missingInputs=agent.inputs.filter(name=>!inputs.has(name));
  return Object.freeze({specialistId:agent.id,stage:agent.stage,mission:agent.mission,missingInputs:Object.freeze(missingInputs),state:blocked?'blocked_by_customer_control':missingInputs.length?'needs_context':'ready_for_review',executionEnabled:false,enabledByDefault:agent.enabledByDefault});
 });
 return Object.freeze({
  version:VERSION,correlationId:typeof correlationId==='string'&&correlationId.trim()?correlationId.trim().slice(0,120):crypto.randomUUID(),
  taskType:typeof taskType==='string'?taskType:null,customerControl,
  state:blocked?'blocked':steps.every(s=>s.state==='ready_for_review')?'ready_for_review':'needs_context',
  steps:Object.freeze(steps),executionEnabled:false,externalActionsAuthorized:false,
  humanApprovalRequired:Object.freeze(['outreach','pricing_exception','checkout','payment','fulfillment_release','refund','account_changes']),
  policy:'Planning only. Specialists are invoked on demand; no agent, provider, outbound message, payment or fulfillment action is executed by this module.'
 });
}
function getTaskRoutes(){return Object.freeze(Object.fromEntries(Object.entries(TASK_ROUTES).map(([k,v])=>[k,Object.freeze([...v])])));}
module.exports=Object.freeze({VERSION,TASK_ROUTES,getTaskRoutes,buildSpecialistPlan});
