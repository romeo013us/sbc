'use strict';
const crypto=require('node:crypto');
const registry=require('./sbc-ai-specialist-registry-v1.cjs');
const VERSION='1.0.0';
const CONTROLS=new Set(['normal','suppress_outreach','wrong_party_stop','human_handoff','hold_for_consent']);
function fail(code,message){return Object.assign(new Error(message||code),{code});}
function required(value,name,max){
 const text=typeof value==='string'?value.trim():'';
 if(!text||text.length>max)throw new TypeError(name+' must be a non-empty string of at most '+max+' characters');
 return text;
}
function validateBase(input={}){
 const tenantId=input.tenantId;
 if(!Number.isSafeInteger(tenantId)||tenantId<1)throw new TypeError('A verified tenantId is required');
 const customerId=required(input.customerId,'customerId',128);
 const subjectId=required(input.subjectId,'subjectId',200);
 const correlationId=required(input.correlationId,'correlationId',120);
 const idempotencyKey=required(input.idempotencyKey,'idempotencyKey',150);
 const actor=input.actor;
 if(!actor||actor.role!=='owner'||!String(actor.id||'').trim())throw fail('REVIEW_ACCESS_DENIED','An authenticated owner actor is required');
 const language=input.language==='es'?'es':'en';
 return {tenantId,customerId,subjectId,correlationId,idempotencyKey,actor,language};
}
function stageKey(base,stage){
 return stage+':'+crypto.createHash('sha256').update(base+'|'+stage).digest('hex').slice(0,48);
}
function validateDraft(result,specialistId,scope){
 const item=Array.isArray(result?.results)?result.results.find(value=>value?.specialistId===specialistId):null;
 const draft=item?.analysis;
 const agent=registry.getAgent(specialistId);
 const expected=agent.outputs.slice().sort();
 const actual=draft?.output&&typeof draft.output==='object'&&!Array.isArray(draft.output)?Object.keys(draft.output).sort():[];
 const valid=draft&&draft.specialistId===specialistId&&draft.state==='draft_for_human_review'&&
  draft.tenantId===scope.tenantId&&draft.subjectId===scope.subjectId&&draft.correlationId===scope.correlationId&&
  draft.executionEnabled===false&&draft.externalActionsAuthorized===false&&
  Array.isArray(draft.sourceRefs)&&draft.sourceRefs.length>0&&draft.sourceRefs.length<=20&&
  draft.sourceRefs.every(ref=>typeof ref==='string'&&ref.trim()&&ref.length<=500)&&
  actual.length===expected.length&&actual.every((key,index)=>key===expected[index])&&
  Buffer.byteLength(JSON.stringify(draft))<=12000;
 return valid?draft:null;
}
function createSbcAiAccountManagerSpecialistWorkflow(config={}){
 const analysisRunner=config.analysisRunner;
 const accountManagerRespond=config.accountManagerRespond;
 const reviewBridge=config.reviewBridge;
 const reviewStore=config.reviewStore;
 const journeyStore=config.journeyStore;
 const resolveCustomerId=config.resolveCustomerId;
 const resolveCustomerControl=config.resolveCustomerControl;
 const verifySavedConversationTurn=config.verifySavedConversationTurn;
 if(!analysisRunner||typeof analysisRunner.analyze!=='function')throw new TypeError('A guarded specialist analysis runner is required');
 if(typeof accountManagerRespond!=='function')throw new TypeError('The Account Manager response service is required');
 if(!reviewBridge||typeof reviewBridge.queueSpecialistDraftForHumanReview!=='function')throw new TypeError('The specialist Human Review bridge is required');
 if(!reviewStore||reviewStore.enabled!==true)throw fail('REVIEW_BRIDGE_DISABLED','An enabled Human Review store is required');
 if(typeof resolveCustomerId!=='function')throw new TypeError('A trusted subject-to-CRM customer resolver is required');
 if(typeof resolveCustomerControl!=='function')throw new TypeError('A trusted customer-control resolver is required');
 if(typeof verifySavedConversationTurn!=='function')throw new TypeError('A trusted saved-conversation verifier is required');
 async function customerControl(scope){
  const value=await resolveCustomerControl({tenantId:scope.tenantId,customerId:scope.customerId,subjectId:scope.subjectId,actor:scope.actor});
  if(!CONTROLS.has(value))throw fail('SPECIALIST_CUSTOMER_CONTROL_UNVERIFIED','Customer contact and handoff controls could not be verified');
  return value;
 }
 async function analyzeOne(scope,specialistId,stage,{conversationId,conversationTurnId,approvedReviewId}={}){
  const control=await customerControl(scope);
  if(control!=='normal')return {state:'blocked',customerControl:control,executionEnabled:false,externalActionsAuthorized:false};
  return analysisRunner.analyze({
   tenantId:scope.tenantId,subjectId:scope.subjectId,correlationId:scope.correlationId,
   idempotencyKey:stageKey(scope.idempotencyKey,stage),specialistIds:[specialistId],
   customerControl:control,language:scope.language,
   ...(conversationId?{conversationId}:{}),...(conversationTurnId?{conversationTurnId}:{}),
   ...(approvedReviewId?{approvedDraftReviewId:approvedReviewId,approvedDraftTargetSpecialistId:specialistId}:{})
  });
 }
 async function queueDraft(scope,draft,targetSpecialistId,taskType,stage){
  const sourceRef=draft.sourceRefs[0];
  const queued=await reviewBridge.queueSpecialistDraftForHumanReview({
   reviewStore,journeyStore,journeyActor:scope.actor,tenantId:scope.tenantId,customerId:scope.customerId,
   actor:scope.actor,idempotencyKey:stageKey(scope.idempotencyKey,'review:'+stage),sourceRef,taskType,
   sourceResult:draft,contextScope:{tenantId:scope.tenantId,subjectId:scope.subjectId},
   targetSpecialistId,correlationId:scope.correlationId,resolveCustomerId
  });
  return Object.freeze({...queued,sourceSpecialistId:draft.specialistId,targetSpecialistId,
   executionEnabled:false,externalActionsAuthorized:false,customerContactAuthorized:false,
   checkoutAuthorized:false,paymentAuthorized:false,fulfillmentReleaseAuthorized:false});
 }
 async function runResearchDraft(scope){
  const result=await analyzeOne(scope,'BUSINESS_RESEARCH','business-research');
  const specialistResult=Array.isArray(result?.results)?result.results.find(item=>item?.specialistId==='BUSINESS_RESEARCH'):null;
  const provenance=specialistResult?.researchProvenance&&typeof specialistResult.researchProvenance==='object'
   ?specialistResult.researchProvenance:{externalWebResearch:false,researchSourceScope:'tenant_scoped_crm_context_only',providers:{}};
  const draft=validateDraft(result,'BUSINESS_RESEARCH',scope);
  return draft?{status:'research_draft_ready',researchDraft:draft,researchProvenance:provenance}:
   {status:result.state==='blocked'?'blocked':'needs_context',analysisResult:result,researchProvenance:provenance};
 }
 async function runBusinessResearch(input={}){
  const scope=validateBase(input);
  const result=await runResearchDraft(scope);
  const provenance=result.researchProvenance||{externalWebResearch:false,researchSourceScope:'tenant_scoped_crm_context_only'};
  return Object.freeze({...result,correlationId:scope.correlationId,researchSourceScope:provenance.researchSourceScope,
   externalWebResearch:provenance.externalWebResearch===true,researchProvenance:provenance,
   executionEnabled:false,externalActionsAuthorized:false});
 }
 async function runAccountManager(input={}){
  const scope=validateBase(input);
  const research=await runResearchDraft(scope);
  if(research.status!=='research_draft_ready')return Object.freeze({status:research.status==='blocked'?'blocked':'needs_research_context',analysisResult:research.analysisResult,
   executionEnabled:false,externalActionsAuthorized:false});
  const researchDraft=research.researchDraft;
  const control=await customerControl(scope);
  if(control!=='normal')return Object.freeze({status:'blocked',customerControl:control,executionEnabled:false,externalActionsAuthorized:false});
  const conversationId=required(input.conversationId,'conversationId',120);
  const conversationInput=input.conversationInput;
  if(!conversationInput||typeof conversationInput!=='object'||typeof conversationInput.message!=='string'||!conversationInput.message.trim())
   throw new TypeError('A customer conversation message is required');
  const turnId=required(conversationInput.turnId||conversationInput.idempotencyKey,'Account Manager turnId',128);
  const response=await accountManagerRespond({...conversationInput,tenantId:scope.tenantId,customerId:scope.customerId,
   journeyCorrelationId:scope.correlationId,conversationId,turnId,idempotencyKey:turnId,
   conversationScope:{tenantId:scope.tenantId,customerId:scope.customerId,conversationId},
   specialistResearchDraft:researchDraft});
  if(!response||response.status!=='shadow_only'||response.deliveryAuthorized!==false||typeof response.response!=='string')
   throw fail('SPECIALIST_ACCOUNT_MANAGER_RESPONSE_INVALID','The Account Manager must return a shadow-only response with delivery disabled');
  return Object.freeze({status:'account_manager_completed',correlationId:scope.correlationId,conversationId,turnId,
   conversationMemory:response.conversationMemory||'not_configured',researchDraft,researchSourceScope:research.researchProvenance?.researchSourceScope||'tenant_scoped_crm_context_only',\n   externalWebResearch:research.researchProvenance?.externalWebResearch===true,researchProvenance:research.researchProvenance,response,
   executionEnabled:false,externalActionsAuthorized:false});
 }
 async function runNeedsDiscovery(input={}){
  const scope=validateBase(input);
  const conversationId=required(input.conversationId,'conversationId',120);
  const conversationTurnId=required(input.accountManagerTurnId,'Account Manager turnId',128);
  let saved=false;
  try{saved=await verifySavedConversationTurn({tenantId:scope.tenantId,customerId:scope.customerId,subjectId:scope.subjectId,conversationId,turnId:conversationTurnId,correlationId:scope.correlationId,actor:scope.actor})===true;}catch{}
  if(!saved)throw fail('SPECIALIST_CONVERSATION_TURN_UNVERIFIED','The saved Account Manager turn could not be verified for this customer journey');
  const result=await analyzeOne(scope,'NEEDS_DISCOVERY','needs-discovery',{conversationId,conversationTurnId});
  const draft=validateDraft(result,'NEEDS_DISCOVERY',scope);
  if(!draft)return Object.freeze({status:result.state==='blocked'?'blocked':'needs_context',analysisResult:result,
   executionEnabled:false,externalActionsAuthorized:false});
  return queueDraft(scope,draft,'SOLUTION_ARCHITECT','first_conversation','needs-discovery');
 }
 async function runSolutionArchitect(input={}){
  const scope=validateBase(input);
  const approvedReviewId=typeof input.approvedDiscoveryReviewId==='string'?input.approvedDiscoveryReviewId.trim():'';
  if(!/^[0-9]{1,32}$/.test(approvedReviewId))throw fail('SPECIALIST_APPROVED_DISCOVERY_REVIEW_REQUIRED','An approved Needs Discovery Human Review ID is required');
  const conversationId=required(input.conversationId,'conversationId',120);
  const result=await analyzeOne(scope,'SOLUTION_ARCHITECT','solution-architect',{conversationId,approvedReviewId});
  const draft=validateDraft(result,'SOLUTION_ARCHITECT',scope);
  if(!draft)return Object.freeze({status:result.state==='blocked'?'blocked':'needs_context',analysisResult:result,
   executionEnabled:false,externalActionsAuthorized:false});
  return queueDraft(scope,draft,'VALUE_CONSULTANT','solution_consulting','solution-architect');
 }
 return Object.freeze({version:VERSION,enabled:true,runBusinessResearch,runAccountManager,runNeedsDiscovery,runSolutionArchitect,
  policy:'Staged specialist analysis only. Business Research informs Account Manager discovery; Needs Discovery must be durably saved and owner-reviewed before Solution Architect receives its approved draft. Final output is queued for Human Review. No external action is authorized.'});
}
module.exports=Object.freeze({VERSION,createSbcAiAccountManagerSpecialistWorkflow});
