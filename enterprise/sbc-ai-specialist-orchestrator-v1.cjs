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
function buildSpecialistPlan({taskType,specialistIds,availableInputs=[],availableInputsBySpecialist={},customerControl='normal',correlationId}={}){
 if(!['normal','suppress_outreach','wrong_party_stop','human_handoff','hold_for_consent'].includes(customerControl))throw new TypeError('customerControl is invalid');
 const routeTaskType=taskType==='first_conversation'?'first_contact':taskType;
 const requested=uniqueStrings(specialistIds||TASK_ROUTES[routeTaskType]);
 if(!requested.length)throw new TypeError('A known taskType or specialistIds list is required');
 const agents=requested.map(id=>{const agent=registry.getAgent(id);if(!agent)throw new Error('Unknown specialist: '+id);return agent;}).sort((a,b)=>a.stage-b.stage);
 const inputs=new Set(uniqueStrings(availableInputs));
 const blocked=BLOCKING_CONTROLS.has(customerControl);
 const steps=agents.map(agent=>{
  const scoped=availableInputsBySpecialist&&typeof availableInputsBySpecialist==='object'&&!Array.isArray(availableInputsBySpecialist)&&Object.prototype.hasOwnProperty.call(availableInputsBySpecialist,agent.id)?new Set(uniqueStrings(availableInputsBySpecialist[agent.id])):inputs;
  const missingInputs=agent.inputs.filter(name=>!scoped.has(name));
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

function createSpecialistPlanAnalysisRunner({analysisRuntime,resolveSignedContext,journeyStore,journeyActor,resolveJourneyCustomerId}={}){
 if(!analysisRuntime||typeof analysisRuntime.execute!=='function')throw new TypeError('A guarded specialist analysis runtime is required');
 if(typeof resolveSignedContext!=='function')throw new TypeError('A trusted server-side signed-context resolver is required');
 if(journeyStore&&typeof resolveJourneyCustomerId!=='function')throw new TypeError('A trusted subject-to-CRM customer resolver is required for journey recording');
 if(journeyStore&&(!journeyStore.enabled||typeof journeyStore.append!=='function'||!journeyActor||journeyActor.role!=='owner'||!String(journeyActor.id||'').trim())){
  throw new TypeError('Journey recording requires an enabled store and identified owner actor');
 }
 async function recordJourney({tenantId,customerId,correlationId,baseKey,eventType,specialistId,sourceRefs=[],missingInputs=[]}){
  if(!journeyStore)return;
  const keyHash=crypto.createHash('sha256').update(baseKey).digest('hex').slice(0,48);
  const suffix=specialistId?':'+specialistId:'';
  await journeyStore.append({
   tenantId,customerId,correlationId,
   idempotencyKey:'journey:'+keyHash+':'+eventType+suffix,
   actor:journeyActor,eventType,specialistId:specialistId||undefined,
   trustLevel:({
    plan_created:'system_metadata',context_resolved:'system_metadata',
    context_verified:'verified_context',context_missing:'system_metadata',
    analysis_completed:'unverified_model_draft',analysis_failed:'system_metadata'
   })[eventType],
   sourceRefs:Array.isArray(sourceRefs)?sourceRefs:[],
   missingInputs:Array.isArray(missingInputs)?missingInputs:[]
  });
 }
 async function analyze(input={}){
  const tenantId=input.tenantId,subjectId=typeof input.subjectId==='string'?input.subjectId.trim():'';
  if(!Number.isSafeInteger(tenantId)||tenantId<1||!subjectId)throw new TypeError('A valid tenantId and subjectId are required');
  const baseKey=typeof input.idempotencyKey==='string'?input.idempotencyKey.trim():'';
  if(!baseKey||baseKey.length>150)throw new TypeError('A stable idempotencyKey of 1-150 characters is required');
  const requestedApprovedDraftReviewId=typeof input.approvedDraftReviewId==='string'?input.approvedDraftReviewId.trim():'';
  const approvedDraftTargetSpecialistId=typeof input.approvedDraftTargetSpecialistId==='string'?input.approvedDraftTargetSpecialistId.trim():'';
  if(requestedApprovedDraftReviewId&&!/^[0-9]{1,32}$/.test(requestedApprovedDraftReviewId))throw new TypeError('A numeric approvedDraftReviewId of 1-32 digits is required');
  let journeyCustomerId=null;
  if(journeyStore){
   try{journeyCustomerId=await resolveJourneyCustomerId({tenantId,subjectId});}
   catch{const error=new Error('The server-side CRM customer mapping could not be verified for journey recording');error.code='SPECIALIST_JOURNEY_CUSTOMER_SCOPE_UNVERIFIED';throw error;}
   if(typeof journeyCustomerId!=='string'||!journeyCustomerId.trim()||journeyCustomerId.trim().length>128){
    const error=new Error('The subject does not map to a verified CRM customer for journey recording');error.code='SPECIALIST_JOURNEY_CUSTOMER_SCOPE_UNVERIFIED';throw error;
   }
   journeyCustomerId=journeyCustomerId.trim();
  }
  const requestedCorrelation=typeof input.correlationId==='string'&&input.correlationId.trim()?input.correlationId.trim().slice(0,120):
   'sbc-journey:'+crypto.createHash('sha256').update([tenantId,subjectId,baseKey].join('|')).digest('hex').slice(0,48);
  const initialPlan=buildSpecialistPlan({
   taskType:input.taskType,specialistIds:input.specialistIds,customerControl:input.customerControl===undefined?'normal':input.customerControl,
   correlationId:requestedCorrelation
  });
  if(requestedApprovedDraftReviewId&&(!approvedDraftTargetSpecialistId||!initialPlan.steps.some(step=>step.specialistId===approvedDraftTargetSpecialistId)))throw new TypeError('approvedDraftTargetSpecialistId must identify a specialist in the requested plan');
  await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:initialPlan.correlationId,baseKey,eventType:'plan_created'});
  if(initialPlan.state==='blocked'){
   return Object.freeze({version:VERSION,plan:initialPlan,state:'blocked',
    results:Object.freeze(initialPlan.steps.map(step=>Object.freeze({specialistId:step.specialistId,state:'blocked_by_customer_control',executionEnabled:false,externalActionsAuthorized:false}))),
    executionEnabled:false,externalActionsAuthorized:false});
  }
  const resolvedById=Object.create(null),availableInputsBySpecialist=Object.create(null);
  for(const step of initialPlan.steps){
   let resolved;
   try{
    resolved=await resolveSignedContext({tenantId,subjectId,specialistId:step.specialistId,correlationId:initialPlan.correlationId,...(typeof input.conversationId==='string'&&input.conversationId.trim()?{conversationId:input.conversationId.trim().slice(0,120)}:{}),...(typeof input.conversationTurnId==='string'&&input.conversationTurnId.trim()?{conversationTurnId:input.conversationTurnId.trim().slice(0,128)}:{}),...(requestedApprovedDraftReviewId&&step.specialistId===approvedDraftTargetSpecialistId?{requestedApprovedDraftReviewId}:{})});
   }catch{
    resolvedById[step.specialistId]={state:'context_unavailable',reason:'context_resolution_failed'};
    availableInputsBySpecialist[step.specialistId]=[];
    await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:initialPlan.correlationId,baseKey,eventType:'context_missing',specialistId:step.specialistId});
    continue;
   }
   const context=resolved?.context,scope=resolved?.contextScope;
   if(!context||typeof context!=='object'||Array.isArray(context)||
      !scope||scope.tenantId!==tenantId||scope.subjectId!==subjectId){
    resolvedById[step.specialistId]={state:'context_unavailable',reason:'context_scope_mismatch'};
    availableInputsBySpecialist[step.specialistId]=[];
    await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:initialPlan.correlationId,baseKey,eventType:'context_missing',specialistId:step.specialistId});
    continue;
   }
   resolvedById[step.specialistId]={state:'resolved',context,contextScope:scope,
    approvedDraftReviewId:typeof resolved.approvedDraftReviewId==='string'?resolved.approvedDraftReviewId:null,
    sourceRefs:Array.isArray(resolved.sourceRefs)?resolved.sourceRefs:[],
    ...(resolved.researchProvenance&&typeof resolved.researchProvenance==='object'?{researchProvenance:resolved.researchProvenance}:{})};
   availableInputsBySpecialist[step.specialistId]=Object.keys(context);
   await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:initialPlan.correlationId,baseKey,eventType:'context_resolved',
    specialistId:step.specialistId,sourceRefs:resolvedById[step.specialistId].sourceRefs});
  }
  const plan=buildSpecialistPlan({
   taskType:input.taskType,specialistIds:input.specialistIds,availableInputsBySpecialist,
   customerControl:input.customerControl||'normal',correlationId:initialPlan.correlationId
  });
  const results=[];
  for(const step of plan.steps){
   const resolved=resolvedById[step.specialistId];
   if(!resolved||resolved.state!=='resolved'){
    results.push(Object.freeze({specialistId:step.specialistId,state:'context_unavailable',reason:resolved?.reason||'context_unavailable'}));
    continue;
   }
   if(step.state!=='ready_for_review'){
    await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:plan.correlationId,baseKey,eventType:'context_missing',
     specialistId:step.specialistId,sourceRefs:resolved.sourceRefs,missingInputs:step.missingInputs});
    results.push(Object.freeze({specialistId:step.specialistId,state:'needs_context',missingInputs:step.missingInputs}));
    continue;
   }
   let analysis;
   try{
    analysis=await analysisRuntime.execute({
     specialistId:step.specialistId,context:resolved.context,contextScope:resolved.contextScope,
     idempotencyKey:baseKey+':'+step.specialistId,correlationId:plan.correlationId,
     language:input.language,now:input.now,
     ...(typeof input.conversationId==='string'&&input.conversationId.trim()?{conversationId:input.conversationId.trim().slice(0,120)}:{}),
     ...(input.instructionOverrides&&typeof input.instructionOverrides==='object'&&!Array.isArray(input.instructionOverrides)?{instructionOverrides:input.instructionOverrides}:{}),
     ...(resolved.approvedDraftReviewId?{approvedDraftReviewId:resolved.approvedDraftReviewId}:{})
    });
   }catch(error){
    await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:plan.correlationId,baseKey,eventType:'analysis_failed',
     specialistId:step.specialistId,sourceRefs:resolved.sourceRefs});
    results.push(Object.freeze({specialistId:step.specialistId,state:'analysis_failed',
     errorCode:typeof error?.code==='string'?error.code:'SPECIALIST_ANALYSIS_FAILED',
     executionEnabled:false,externalActionsAuthorized:false}));
    continue;
   }
   const verifiedAgent=registry.getAgent(step.specialistId);
   const validSourceRefs=Array.isArray(analysis?.sourceRefs)&&
    analysis.sourceRefs.every(ref=>typeof ref==='string'&&ref.trim());
   const completeDraftProvenance=analysis?.state==='draft_for_human_review'&&
    validSourceRefs&&analysis.sourceRefs.length===verifiedAgent.inputs.length;
   const validMissingInputs=Array.isArray(analysis?.missingInputs)&&analysis.missingInputs.length>0&&
    analysis.missingInputs.every(key=>verifiedAgent.inputs.includes(key))&&
    new Set(analysis.missingInputs).size===analysis.missingInputs.length;
   const partialContextProvenance=analysis?.state==='needs_context'&&validSourceRefs&&validMissingInputs&&
    analysis.sourceRefs.length+analysis.missingInputs.length===verifiedAgent.inputs.length;
   const journeyProvenanceValid=!journeyStore||Boolean(analysis&&
    analysis.specialistId===step.specialistId&&analysis.tenantId===tenantId&&
    analysis.subjectId===subjectId&&analysis.correlationId===plan.correlationId&&
    (completeDraftProvenance||partialContextProvenance));
   if(!analysis||!['draft_for_human_review','needs_context'].includes(analysis.state)||
      analysis.executionEnabled!==false||analysis.externalActionsAuthorized!==false||!journeyProvenanceValid){
    await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:plan.correlationId,baseKey,eventType:'analysis_failed',
     specialistId:step.specialistId,sourceRefs:resolved.sourceRefs});
    results.push(Object.freeze({specialistId:step.specialistId,state:'analysis_failed',
     errorCode:'SPECIALIST_RUNTIME_RESULT_INVALID',executionEnabled:false,externalActionsAuthorized:false}));
    continue;
   }
   if(analysis.state==='draft_for_human_review'){
    // The analysis runtime's sourceRefs are emitted only after its trusted authority verifies
    // every signed envelope. Never promote resolver-supplied or model-authored references.
    const verifiedSourceRefs=Array.isArray(analysis.sourceRefs)?analysis.sourceRefs:[];
    await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:plan.correlationId,baseKey,eventType:'context_verified',
     specialistId:step.specialistId,sourceRefs:verifiedSourceRefs});
    await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:plan.correlationId,baseKey,eventType:'analysis_completed',
     specialistId:step.specialistId,sourceRefs:verifiedSourceRefs});
   }else{
    await recordJourney({tenantId,customerId:journeyCustomerId,correlationId:plan.correlationId,baseKey,eventType:'context_missing',
     specialistId:step.specialistId,sourceRefs:resolved.sourceRefs,missingInputs:analysis.missingInputs||[]});
   }
   results.push(Object.freeze({specialistId:step.specialistId,state:analysis.state,
    missingInputs:analysis.missingInputs||Object.freeze([]),analysis,
    ...(resolved.researchProvenance?{researchProvenance:resolved.researchProvenance}:{}),
    executionEnabled:false,externalActionsAuthorized:false}));
  }
  const completed=results.filter(result=>result.state==='draft_for_human_review').length;
  const blocked=results.filter(result=>result.state==='blocked_by_customer_control').length;
  const state=completed===results.length&&results.length?'drafts_ready_for_human_review':
   completed>0?'partial_drafts_ready':blocked===results.length?'blocked':'needs_context_or_review';
  return Object.freeze({version:VERSION,plan,state,results:Object.freeze(results),completedCount:completed,
   executionEnabled:false,externalActionsAuthorized:false,
   policy:'Guarded specialist analysis only. Every invocation revalidates signed context and returns a human-review draft; no external action is authorized.'});
 }
 return Object.freeze({version:VERSION,enabled:true,analyze});
}
function getTaskRoutes(){return Object.freeze(Object.fromEntries(Object.entries(TASK_ROUTES).map(([k,v])=>[k,Object.freeze([...v])])));}
module.exports=Object.freeze({VERSION,TASK_ROUTES,getTaskRoutes,buildSpecialistPlan,createSpecialistPlanAnalysisRunner});
