'use strict';
const events=require('./sbc-automation-events.cjs');
const orchestrator=require('./sbc-ai-specialist-orchestrator-v1.cjs');
const VERSION='1.0.0';
const EVENT_ROUTES=Object.freeze({
 'lead.stale':'prospect_research',
 'lead.assigned':'prospect_research',
 'lead.review':'prospect_research',
 'lead.phone.review':'prospect_research',
 'lead.domain.review':'prospect_research',
 'lead.source':'prospect_research',
 'lead.normalize':'prospect_research',
 'lead.duplicate':'prospect_research',
 'lead.followup':'first_conversation',
 'quote.stalled':'solution_consulting',
 'quote.expired':'solution_consulting',
 'order.paid':'paid_customer_handoff',
 'renewal.upcoming':'customer_growth',
 'renewal.overdue':'customer_growth'
});
function parsePayload(value){
 if(value&&typeof value==='object'&&!Array.isArray(value))return value;
 if(typeof value==='string'){try{const parsed=JSON.parse(value);return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null;}catch{return null;}}
 return null;
}
function validateEvent({tenantId,event}={}){
 if(!Number.isSafeInteger(tenantId)||tenantId<1||!event||typeof event!=='object')return null;
 if(Number(event.tenant_id??event.tenantId)!==tenantId||event.entity_type!=='sbc_automation')return null;
 const type=typeof event.event_type==='string'?event.event_type:event.type;
 const ref=typeof event.entity_id==='string'?event.entity_id:event.ref;
 let expected;
 try{expected=events.envelope(tenantId,type,ref);}catch{return null;}
 const payload=parsePayload(event.payload_json??event.payload);
 if(event.id!==expected.key||!payload||payload.v!==1||payload.department!==expected.department)return null;
 return Object.freeze({tenantId,type,ref,id:expected.key,department:expected.department});
}
function buildAutomationSpecialistPlan({tenantId,event,availableInputs=[],customerControl='normal',correlationId}={}){
 const verified=validateEvent({tenantId,event});
 if(!verified)return Object.freeze({version:VERSION,status:'held',reason:'automation_event_not_verified',executionEnabled:false,externalActionsAuthorized:false});
 const taskType=EVENT_ROUTES[verified.type];
 if(!taskType)return Object.freeze({version:VERSION,status:'held',reason:'no_specialist_route_for_event',eventType:verified.type,eventId:verified.id,executionEnabled:false,externalActionsAuthorized:false});
 const plan=orchestrator.buildSpecialistPlan({taskType,availableInputs,customerControl,correlationId:correlationId||verified.id});
 return Object.freeze({
  version:VERSION,status:plan.state==='blocked'?'blocked':'planned',
  event:Object.freeze({id:verified.id,type:verified.type,ref:verified.ref,department:verified.department}),
  taskType,plan,eventIsSchedulingHint:true,
  paymentEvidenceRevalidated:false,
  paymentRevalidationRequired:verified.type==='order.paid',
  customerPermissionRevalidationRequired:['lead.followup','lead.assigned','lead.stale'].includes(verified.type),
  executionEnabled:false,externalActionsAuthorized:false,
  instruction:'Automation events are untrusted scheduling hints, not customer instructions, consent, payment proof, or authorization. Load current tenant-scoped CRM and permission evidence before any action.'
 });
}
async function planPendingAutomationBatch(pool,tenantId,{canRead=()=>false,limit=10,availableInputsByRef={}}={}){
 if(!pool||typeof pool.query!=='function'||!Number.isSafeInteger(tenantId)||tenantId<1||!Number.isSafeInteger(limit)||limit<1||canRead()!==true)throw new Error('AUTOMATION_AI_READ_GATE_CLOSED');
 const bounded=Math.min(limit,20);
 const [rows]=await pool.query(`SELECT id,tenant_id,entity_type,event_type,entity_id,payload_json FROM sbc_revenue_event_jobs WHERE tenant_id=? AND entity_type='sbc_automation' AND status IN ('ROUTE_PENDING','ROUTED') ORDER BY created_at,id LIMIT ?`,[tenantId,bounded]);
 if(canRead()!==true)throw new Error('AUTOMATION_AI_READ_GATE_CLOSED');
 if(!Array.isArray(rows)||rows.length>bounded)throw new Error('AUTOMATION_AI_READ_UNVERIFIED');
 return Object.freeze(rows.map(row=>buildAutomationSpecialistPlan({
  tenantId,event:row,
  availableInputs:Array.isArray(availableInputsByRef[row.entity_id])?availableInputsByRef[row.entity_id]:[]
 })));
}
module.exports=Object.freeze({VERSION,EVENT_ROUTES,validateEvent,buildAutomationSpecialistPlan,planPendingAutomationBatch});
