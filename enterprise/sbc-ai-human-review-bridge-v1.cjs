'use strict';
const automation=require('./sbc-ai-automation-bridge-v1.cjs');
const VERSION='1.0.0';
function fail(code,message){return Object.assign(new Error(message||code),{code});}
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
module.exports=Object.freeze({VERSION,flattenMissing,queueAutomationEventForHumanReview,queuePendingAutomationBatchForHumanReview});
