'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const events=require('../enterprise/sbc-automation-events.cjs');
const bridge=require('../enterprise/sbc-ai-automation-bridge-v1.cjs');
function event(tenantId,type,ref){
 const e=events.envelope(tenantId,type,ref);
 return {id:e.key,tenant_id:tenantId,entity_type:'sbc_automation',event_type:type,entity_id:ref,payload_json:JSON.stringify({v:1,department:e.department})};
}
test('verified lead event becomes an on-demand research plan without executing actions',()=>{
 const e=event(7,'lead.stale','customer-1');
 const result=bridge.buildAutomationSpecialistPlan({tenantId:7,event:e,availableInputs:['lead_record']});
 assert.equal(result.status,'planned');
 assert.equal(result.taskType,'prospect_research');
 assert.deepEqual(result.plan.steps.map(s=>s.specialistId),['BUSINESS_DISCOVERY','CONTACT_VERIFIER','BUSINESS_RESEARCH','LEAD_SCORER','ACCOUNT_PREPARATION']);
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
 assert.equal(result.eventIsSchedulingHint,true);
});
test('paid-order events never count as payment proof and require independent revalidation',()=>{
 const result=bridge.buildAutomationSpecialistPlan({tenantId:7,event:event(7,'order.paid','order-99')});
 assert.equal(result.taskType,'paid_customer_handoff');
 assert.equal(result.paymentRevalidationRequired,true);
 assert.equal(result.paymentEvidenceRevalidated,false);
 assert.equal(result.executionEnabled,false);
});
test('follow-up events require current permission revalidation',()=>{
 const result=bridge.buildAutomationSpecialistPlan({tenantId:7,event:event(7,'lead.followup','customer-2')});
 assert.equal(result.customerPermissionRevalidationRequired,true);
 assert.equal(result.executionEnabled,false);
});
test('rejects cross-tenant, tampered, or malformed automation events',()=>{
 const valid=event(7,'lead.stale','customer-1');
 assert.equal(bridge.validateEvent({tenantId:8,event:valid}),null);
 assert.equal(bridge.validateEvent({tenantId:7,event:{...valid,payload_json:'{"v":1,"department":"Finance"}'}}),null);
 assert.equal(bridge.validateEvent({tenantId:7,event:{...valid,id:'forged'}}),null);
 assert.equal(bridge.buildAutomationSpecialistPlan({tenantId:7,event:null}).status,'held');
});
test('holds unknown event types rather than inventing a specialist route',()=>{
 const e=event(7,'vendor.backorder','vendor-job-3');
 const result=bridge.buildAutomationSpecialistPlan({tenantId:7,event:e});
 assert.equal(result.status,'held');
 assert.equal(result.reason,'no_specialist_route_for_event');
});
test('customer opt-out control blocks the specialist workflow',()=>{
 const result=bridge.buildAutomationSpecialistPlan({tenantId:7,event:event(7,'lead.followup','customer-2'),customerControl:'suppress_outreach'});
 assert.equal(result.status,'blocked');
 assert.equal(result.plan.state,'blocked');
});

test('reads a bounded tenant-scoped automation queue and creates plans only',async()=>{
 const row=event(7,'lead.stale','customer-queue-1');
 let queryArgs=null;
 const pool={async query(sql,args){queryArgs={sql,args};return[[row]];}};
 const plans=await bridge.planPendingAutomationBatch(pool,7,{canRead:()=>true,limit:50});
 assert.equal(queryArgs.args[0],7);
 assert.equal(queryArgs.args[1],20);
 assert.equal(plans.length,1);
 assert.equal(plans[0].status,'planned');
 assert.equal(plans[0].executionEnabled,false);
});
test('automation queue planner fails closed without a read gate and never reads another tenant',async()=>{
 let reads=0;
 const pool={async query(){reads++;return[[]];}};
 await assert.rejects(()=>bridge.planPendingAutomationBatch(pool,7,{canRead:()=>false}),/READ_GATE_CLOSED/);
 assert.equal(reads,0);
});
