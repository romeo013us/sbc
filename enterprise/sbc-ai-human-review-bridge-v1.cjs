'use strict';
const automation=require('./sbc-ai-automation-bridge-v1.cjs');
const specialistHandoff=require('./sbc-ai-specialist-handoff-v1.cjs');
const VERSION='1.0.0';
function fail(code,message){return Object.assign(new Error(message||code),{code});}
async function recordSpecialistJourney({journeyStore,journeyActor,tenantId,customerId,correlationId,idempotencyKey,eventType,specialistId,sourceSpecialistId,targetSpecialistId,reviewId,trustLevel,sourceRefs=[],missingInputs=[]}){
 if(!journeyStore||journeyStore.enabled!==true)return;
 if(typeof journeyStore.append!=='function')
  throw fail('SPECIALIST_JOURNEY_STORE_UNAVAILABLE','The enabled specialist journey store cannot append events');
 const actor=journeyActor;
 if(!actor||actor.role!=='owner'||!String(actor.id||'').trim())
  throw fail('REVIEW_ACCESS_DENIED','An identified owner actor is required for journey recording');
 await journeyStore.append({tenantId,customerId,correlationId,idempotencyKey,eventType,
  specialistId,sourceSpecialistId,targetSpecialistId,reviewId,trustLevel,sourceRefs,missingInputs,actor});
}
function flattenMissing(plan){
 const seen=new Set(),out=[];
 for(const step of plan?.steps||[])for(const value of step.missingInputs||[])if(typeof value==='string'&&!seen.has(value)){seen.add(value);out.push(value);}
 return out.slice(0,40);
}
async function queueAutomationEventForHumanReview({reviewStore,tenantId,customerId,actor,event,availableInputs=[],customerControl='normal',correlationId}={}){
 if(!reviewStore||typeof reviewStore.submit!=='function'||reviewStore.enabled!==true)throw fail('REVIEW_BRIDGE_DISABLED','An enabled Human Review Center store is required');
 const plan=automation.buildAutomationSpecialistPlan({tenantId,event,availableInputs,customerControl,correlationId});
 if(plan.status==='held')return Object.freeze({status:'held',reason:plan.reason,reviewCreated:false,executionEnabled:false});
 const verifiedCustomerId=typeof customerId==='string'?customerId.trim():'';
 if(!verifiedCustomerId)return Object.freeze({status:'held',reason:'verified_customer_scope_required',reviewCreated:false,executionEnabled:false});
 const missingInformation=flattenMissing(plan.plan);
 const risk=plan.status==='blocked'?'high':missingInformation.length?'medium':'low';
 const result=await reviewStore.submit({
  tenantId,customerId:verifiedCustomerId,actor,
  idempotencyKey:'automation:'+plan.event.id,
  taskType:plan.taskType,sourceRef:plan.event.ref,
  title:'AI review: '+plan.taskType.replace(/_/g,' '),
  recommendation:'Review the proposed specialist workflow and confirm whether it is appropriate to proceed to the next separately authorized stage.',
  rationale:'A verified internal automation event scheduled this workflow. It is a scheduling hint only; current CRM evidence, customer permissions, and any required payment proof must be revalidated before action.',
  risk,missingInformation,
  evidence:[{kind:'verified_automation_event',eventId:plan.event.id,eventType:plan.event.type,department:plan.event.department,schedulingHintOnly:true}],
  proposedPlan:{taskType:plan.taskType,specialistPlan:plan.plan,executionEnabled:false,externalActionsAuthorized:false,paymentRevalidationRequired:plan.paymentRevalidationRequired,customerPermissionRevalidationRequired:plan.customerPermissionRevalidationRequired}
 });
 return Object.freeze({status:'queued_for_human_review',reviewCreated:true,reviewId:result.reviewId,reviewStatus:result.reviewStatus||'pending',eventId:plan.event.id,taskType:plan.taskType,executionEnabled:false,externalActionsAuthorized:false});
}
async function queuePendingAutomationBatchForHumanReview({pool,tenantId,reviewStore,actor,canRead=()=>false,limit=10,availableInputsByRef={},resolveCustomerId}={}){
 if(typeof resolveCustomerId!=='function')throw fail('REVIEW_CUSTOMER_RESOLVER_REQUIRED','A server-side customer resolver is required');
 const plans=await automation.planPendingAutomationBatch(pool,tenantId,{canRead,limit,availableInputsByRef});
 const results=[];
 for(const plan of plans){
  if(plan.status==='held'){results.push(Object.freeze({status:'held',reason:plan.reason,reviewCreated:false,executionEnabled:false}));continue;}
  const customerId=await resolveCustomerId({tenantId,eventRef:plan.event.ref,eventType:plan.event.type});
  if(typeof customerId!=='string'||!customerId.trim()){results.push(Object.freeze({status:'held',reason:'verified_customer_scope_required',eventId:plan.event.id,reviewCreated:false,executionEnabled:false}));continue;}
  results.push(await queueAutomationEventForHumanReview({reviewStore,tenantId,customerId,actor,event:{
   id:plan.event.id,tenant_id:tenantId,entity_type:'sbc_automation',event_type:plan.event.type,entity_id:plan.event.ref,
   payload_json:JSON.stringify({v:1,department:plan.event.department})
  },availableInputs:availableInputsByRef[plan.event.ref]||[],customerControl:plan.plan.customerControl,correlationId:plan.plan.correlationId}));
 }
 return Object.freeze(results);
}

const recommendationValidator=require('./sbc-ai-recommendation-validator-v1.cjs');
async function queueValidatedRecommendationForHumanReview({
 reviewStore,tenantId,customerId,actor,idempotencyKey,sourceRef,taskType='solution_consulting',
 candidate,evidence,confirmedNeeds=[],knowledgeBase,now,specialistPlan,journeyStore,journeyActor
}={}){
 if(!reviewStore||typeof reviewStore.submit!=='function'||reviewStore.enabled!==true)throw fail('REVIEW_BRIDGE_DISABLED','An enabled Human Review Center store is required');
 const verifiedCustomerId=typeof customerId==='string'?customerId.trim():'';
 if(!verifiedCustomerId)throw fail('REVIEW_SCOPE_REQUIRED','A verified CRM customer ID is required');
 const key=typeof idempotencyKey==='string'?idempotencyKey.trim().slice(0,190):'';
 const ref=typeof sourceRef==='string'?sourceRef.trim().slice(0,190):'';
 if(!key||!ref)throw fail('REVIEW_IDEMPOTENCY_REQUIRED','Stable idempotencyKey and sourceRef are required');
 const allowedTasks=new Set(['prospect_research','first_conversation','solution_consulting','proposal_and_close','paid_customer_handoff','customer_growth']);
 if(!allowedTasks.has(taskType))throw fail('REVIEW_TASK_TYPE_INVALID','Unsupported specialist task type');
 const recommendation=recommendationValidator.validateRecommendation({candidate,evidence,confirmedNeeds,knowledgeBase,now});
 const planMissing=flattenMissing(specialistPlan);
 const missingInformation=[...new Set([...recommendation.missingInformation,...planMissing])].slice(0,40);
 const risk=recommendation.confidence==='low'||recommendation.status==='manual_review'?'high':recommendation.risks.length||missingInformation.length||recommendation.status!=='ready_for_human_review'?'medium':'low';
 const result=await reviewStore.submit({
  tenantId,customerId:verifiedCustomerId,actor,idempotencyKey:key,taskType,sourceRef:ref,
  title:'AI specialist recommendation: '+taskType.replace(/_/g,' '),
  recommendation:recommendation.diagnosis,
  rationale:recommendation.customerSituation+' Next step: '+recommendation.suggestedNextStep,
  risk,missingInformation,
  evidence:recommendation.evidence.map(item=>({id:item.id,kind:item.kind,summary:item.summary,source:item.source,observedAt:item.observedAt,verified:item.verified,confirmedNeedCodes:item.confirmedNeedCodes})),
  proposedPlan:{
   specialistPlan:specialistPlan||null,
   recommendation,
   executionEnabled:false,externalActionsAuthorized:false,customerContactAuthorized:false,
   checkoutAuthorized:false,paymentAuthorized:false,fulfillmentReleaseAuthorized:false
  }
 });
 if(journeyStore?.enabled===true){
  const firstStep=Array.isArray(specialistPlan?.steps)?specialistPlan.steps.find(step=>step&&typeof step.specialistId==='string'):null;
  const sourceRefs=recommendation.evidence.map(item=>item.id);
  await recordSpecialistJourney({journeyStore,journeyActor:journeyActor||actor,tenantId,customerId:verifiedCustomerId,
   correlationId:typeof specialistPlan?.correlationId==='string'?specialistPlan.correlationId:sourceRef,
   idempotencyKey:'review-submitted:'+String(result.reviewId)+':'+taskType,
   eventType:'review_submitted',specialistId:firstStep?.specialistId,
   reviewId:result.reviewId,trustLevel:'unverified_model_draft',sourceRefs,missingInputs:planMissing});
 }
 return Object.freeze({
  status:'queued_for_human_review',reviewCreated:true,reviewId:result.reviewId,
  reviewStatus:result.reviewStatus||'pending',recommendationStatus:recommendation.status,
  confidence:recommendation.confidence,executionEnabled:false,externalActionsAuthorized:false,
  customerContactAuthorized:false,checkoutAuthorized:false
 });
}


async function queueSpecialistDraftForHumanReview({
 reviewStore,tenantId,customerId,actor,idempotencyKey,sourceRef,journeyStore,journeyActor,
 taskType='first_conversation',sourceResult,contextScope,targetSpecialistId,correlationId,resolveCustomerId
}={}){
 if(!reviewStore||typeof reviewStore.submit!=='function'||reviewStore.enabled!==true)
  throw fail('REVIEW_BRIDGE_DISABLED','An enabled Human Review Center store is required');
 const verifiedCustomerId=typeof customerId==='string'?customerId.trim():'';
 if(!verifiedCustomerId)throw fail('REVIEW_SCOPE_REQUIRED','A verified CRM customer ID is required');
 if(typeof resolveCustomerId!=='function')throw fail('REVIEW_CUSTOMER_RESOLVER_REQUIRED','A server-side subject-to-CRM customer resolver is required');
 if(!Number.isSafeInteger(tenantId)||tenantId<1)throw fail('REVIEW_SCOPE_REQUIRED','A server-derived tenant ID is required');
 const key=typeof idempotencyKey==='string'?idempotencyKey.trim().slice(0,190):'';
 const ref=typeof sourceRef==='string'?sourceRef.trim().slice(0,190):'';
 if(!key||!ref)throw fail('REVIEW_IDEMPOTENCY_REQUIRED','Stable idempotencyKey and sourceRef are required');
 const allowedTasks=new Set(['prospect_research','first_conversation','solution_consulting','proposal_and_close','paid_customer_handoff','customer_growth']);
 if(!allowedTasks.has(taskType))throw fail('REVIEW_TASK_TYPE_INVALID','Unsupported specialist task type');
 const handoff=specialistHandoff.createSpecialistDraftHandoff({
  sourceResult,targetSpecialistId,contextScope,correlationId
 });
 if(!handoff.sourceRefs.includes(ref))throw fail('REVIEW_SOURCE_REF_MISMATCH','The review source reference must be present in the specialist draft provenance.');
 if(handoff.tenantId!==tenantId)throw fail('SBC_SPECIALIST_HANDOFF_SCOPE_MISMATCH','The review tenant must match the specialist draft tenant.');
 let resolvedCustomerId;
 try{resolvedCustomerId=await resolveCustomerId({tenantId:handoff.tenantId,subjectId:handoff.subjectId});}
 catch{throw fail('REVIEW_CUSTOMER_SCOPE_UNVERIFIED','The server-side CRM customer mapping could not be verified.');}
 if(typeof resolvedCustomerId!=='string'||resolvedCustomerId.trim()!==verifiedCustomerId)
  throw fail('REVIEW_CUSTOMER_SCOPE_MISMATCH','The supplied CRM customer ID does not match the server-resolved specialist subject.');
 if(Buffer.byteLength(JSON.stringify({specialistHandoff:handoff}))>10000)throw fail('SBC_SPECIALIST_HANDOFF_TOO_LARGE','Specialist draft exceeds the Human Review Center payload limit; no review item was written.');
 const result=await reviewStore.submit({
  tenantId,customerId:verifiedCustomerId,actor,idempotencyKey:key,taskType,sourceRef:ref,
  title:'AI specialist draft: '+handoff.sourceSpecialistId.replace(/_/g,' '),
  recommendation:'Review the specialist draft and verify every claim against the original CRM evidence before deciding whether it can inform the next workflow stage.',
  rationale:'This is an unverified model-generated draft from '+handoff.sourceSpecialistId+'. It is not signed context evidence, does not establish customer consent or approval, and cannot authorize customer contact, checkout, payment, or fulfillment.',
  risk:'medium',
  missingInformation:[],
  evidence:handoff.sourceRefs.map(source=>({kind:'specialist_model_draft_source',source,verified:false,trustLevel:'unverified_model_draft'})),
  proposedPlan:{
   specialistHandoff:handoff,
   targetSpecialistId:handoff.targetSpecialistId,
   requiresHumanReview:true,
   originalSignedContextMustBeRevalidated:true,
   executionEnabled:false,externalActionsAuthorized:false,customerContactAuthorized:false,
   checkoutAuthorized:false,paymentAuthorized:false,fulfillmentReleaseAuthorized:false
  }
 });
 await recordSpecialistJourney({journeyStore,journeyActor:journeyActor||actor,tenantId,customerId:verifiedCustomerId,
  correlationId:handoff.correlationId,idempotencyKey:'review-submitted:'+result.reviewId+':'+handoff.sourceSpecialistId+':'+handoff.targetSpecialistId,
  eventType:'review_submitted',specialistId:handoff.sourceSpecialistId,sourceSpecialistId:handoff.sourceSpecialistId,
  targetSpecialistId:handoff.targetSpecialistId,reviewId:result.reviewId,trustLevel:'unverified_model_draft',
  sourceRefs:handoff.sourceRefs,missingInputs:handoff.missingTargetInputs});
 const alreadySubmitted=result.status==='already_submitted';
 return Object.freeze({
  status:alreadySubmitted?'already_queued_for_human_review':'queued_for_human_review',
  reviewCreated:!alreadySubmitted,reviewAlreadyExists:alreadySubmitted,reviewId:result.reviewId,
  reviewStatus:result.reviewStatus||'pending',sourceSpecialistId:handoff.sourceSpecialistId,
  targetSpecialistId:handoff.targetSpecialistId,trustLevel:handoff.trustLevel,
  executionEnabled:false,externalActionsAuthorized:false,customerContactAuthorized:false,
  checkoutAuthorized:false,paymentAuthorized:false,fulfillmentReleaseAuthorized:false
 });
}


async function getApprovedSpecialistDraftForNextSpecialist({
 reviewStore,tenantId,customerId,actor,reviewId,targetSpecialistId,correlationId,resolveCustomerId,journeyStore,journeyActor
}={}){
 if(!reviewStore||typeof reviewStore.getApprovedSpecialistDraft!=='function'||reviewStore.enabled!==true)
  throw fail('REVIEW_BRIDGE_DISABLED','An enabled Human Review Center readback store is required');
 const verifiedCustomerId=typeof customerId==='string'?customerId.trim():'';
 if(!verifiedCustomerId||!Number.isSafeInteger(tenantId)||tenantId<1)
  throw fail('REVIEW_SCOPE_REQUIRED','A server-derived tenant and verified CRM customer ID are required');
 if(typeof resolveCustomerId!=='function')throw fail('REVIEW_CUSTOMER_RESOLVER_REQUIRED','A server-side subject-to-CRM customer resolver is required');
 const item=await reviewStore.getApprovedSpecialistDraft({tenantId,customerId:verifiedCustomerId,actor,reviewId});
 if(item.status!=='approved'||Number(item.tenantId)!==tenantId||String(item.customerId)!==verifiedCustomerId)
  throw fail('REVIEW_APPROVED_DRAFT_SCOPE_MISMATCH','The approved review must match the requested tenant and customer.');
 const handoff=item.proposedPlan?.specialistHandoff;
 if(!handoff||handoff.trustLevel!=='unverified_model_draft'||handoff.signedContextEvidence!==false||
    handoff.contextEvidenceEnvelope!==null||handoff.executionEnabled!==false||handoff.externalActionsAuthorized!==false||
    handoff.requiresHumanReview!==true)
  throw fail('REVIEW_SPECIALIST_DRAFT_INVALID','The approved record is not a safe unverified specialist handoff.');
 if(handoff.tenantId!==tenantId)throw fail('REVIEW_SPECIALIST_DRAFT_SCOPE_MISMATCH','The specialist handoff tenant does not match the approved review.');
 if(handoff.targetSpecialistId!==targetSpecialistId)throw fail('REVIEW_SPECIALIST_TARGET_MISMATCH','The approved draft was prepared for a different downstream specialist.');
 const correlation=typeof correlationId==='string'?correlationId.trim():'';
 if(!correlation||handoff.correlationId!==correlation)throw fail('REVIEW_SPECIALIST_CORRELATION_MISMATCH','The approved draft belongs to a different customer journey.');
 let resolvedCustomerId;
 try{resolvedCustomerId=await resolveCustomerId({tenantId:handoff.tenantId,subjectId:handoff.subjectId});}
 catch{throw fail('REVIEW_CUSTOMER_SCOPE_UNVERIFIED','The server-side CRM customer mapping could not be verified.');}
 if(typeof resolvedCustomerId!=='string'||resolvedCustomerId.trim()!==verifiedCustomerId)
  throw fail('REVIEW_CUSTOMER_SCOPE_MISMATCH','The approved specialist subject does not map to this CRM customer.');
 if(!Array.isArray(handoff.availableTargetInputs)||!handoff.targetInputDrafts||typeof handoff.targetInputDrafts!=='object'||
    handoff.availableTargetInputs.some(key=>!Object.prototype.hasOwnProperty.call(handoff.targetInputDrafts,key)))
  throw fail('REVIEW_SPECIALIST_DRAFT_INVALID','The approved specialist input mapping is incomplete.');
 await recordSpecialistJourney({journeyStore,journeyActor:journeyActor||actor,tenantId,customerId:verifiedCustomerId,
  correlationId:correlation,idempotencyKey:'review-approval-verified:'+String(item.id)+':'+handoff.targetSpecialistId,
  eventType:'review_approval_verified',specialistId:handoff.targetSpecialistId,
  sourceSpecialistId:handoff.sourceSpecialistId,targetSpecialistId:handoff.targetSpecialistId,
  reviewId:item.id,trustLevel:'human_decision',sourceRefs:handoff.sourceRefs,
  missingInputs:handoff.missingTargetInputs});
 await recordSpecialistJourney({journeyStore,journeyActor:journeyActor||actor,tenantId,customerId:verifiedCustomerId,
  correlationId:correlation,idempotencyKey:'handoff-available:'+String(item.id)+':'+handoff.targetSpecialistId,
  eventType:'handoff_available',specialistId:handoff.targetSpecialistId,
  sourceSpecialistId:handoff.sourceSpecialistId,targetSpecialistId:handoff.targetSpecialistId,
  reviewId:item.id,trustLevel:'unverified_model_draft',sourceRefs:handoff.sourceRefs,
  missingInputs:handoff.missingTargetInputs});
 return Object.freeze({status:'approved_draft_available',reviewId:String(item.id),tenantId,customerId:verifiedCustomerId,expiresAt:item.expiresAt||null,
  subjectId:handoff.subjectId,correlationId:correlation,sourceSpecialistId:handoff.sourceSpecialistId,
  targetSpecialistId:handoff.targetSpecialistId,draftInputs:handoff.targetInputDrafts,
  availableTargetInputs:handoff.availableTargetInputs,missingTargetInputs:handoff.missingTargetInputs,
  sourceRefs:handoff.sourceRefs,trustLevel:'unverified_model_draft',humanApproved:true,
  requiresOriginalSignedContext:true,executionEnabled:false,externalActionsAuthorized:false,
  customerContactAuthorized:false,checkoutAuthorized:false,paymentAuthorized:false,fulfillmentReleaseAuthorized:false});
}


function createApprovedSpecialistDraftResolver({reviewStore,actor,resolveCustomerId,journeyStore,journeyActor}={}){
 if(!reviewStore||reviewStore.enabled!==true||typeof reviewStore.getApprovedSpecialistDraft!=='function')
  throw fail('REVIEW_BRIDGE_DISABLED','An enabled Human Review Center readback store is required');
 if(!actor||actor.role!=='owner'||!String(actor.id||'').trim())
  throw fail('REVIEW_ACCESS_DENIED','A server-authenticated owner actor is required');
 if(typeof resolveCustomerId!=='function')
  throw fail('REVIEW_CUSTOMER_RESOLVER_REQUIRED','A server-side subject-to-CRM customer resolver is required');
 return async function resolveApprovedDraft({reviewId,tenantId,subjectId,targetSpecialistId,correlationId}={}){
  if(!Number.isSafeInteger(tenantId)||tenantId<1||typeof subjectId!=='string'||!subjectId.trim()||
     typeof targetSpecialistId!=='string'||!targetSpecialistId.trim()||
     typeof correlationId!=='string'||!correlationId.trim())
   throw fail('REVIEW_SCOPE_REQUIRED','Server-derived tenant, subject, target specialist, and journey correlation are required');
  let customerId;
  try{customerId=await resolveCustomerId({tenantId,subjectId});}
  catch{throw fail('REVIEW_CUSTOMER_SCOPE_UNVERIFIED','The server-side CRM customer mapping could not be verified.');}
  if(typeof customerId!=='string'||!customerId.trim())
   throw fail('REVIEW_CUSTOMER_SCOPE_UNVERIFIED','The specialist subject has no verified CRM customer mapping.');
  return getApprovedSpecialistDraftForNextSpecialist({
   reviewStore,tenantId,customerId:customerId.trim(),actor,reviewId,targetSpecialistId,correlationId,
   resolveCustomerId,journeyStore,journeyActor:journeyActor||actor
  });
 };
}

module.exports=Object.freeze({VERSION,flattenMissing,queueAutomationEventForHumanReview,queuePendingAutomationBatchForHumanReview,queueValidatedRecommendationForHumanReview,queueSpecialistDraftForHumanReview,getApprovedSpecialistDraftForNextSpecialist,createApprovedSpecialistDraftResolver});
