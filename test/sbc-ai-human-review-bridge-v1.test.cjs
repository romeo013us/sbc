'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const events=require('../enterprise/sbc-automation-events.cjs');
const bridge=require('../enterprise/sbc-ai-human-review-bridge-v1.cjs');
function makeEvent(tenantId,type,ref){const e=events.envelope(tenantId,type,ref);return{id:e.key,tenant_id:tenantId,entity_type:'sbc_automation',event_type:type,entity_id:ref,payload_json:JSON.stringify({v:1,department:e.department})};}
function fakeStore(){const submissions=[];return{submissions,enabled:true,async submit(value){submissions.push(value);return{reviewId:'91',reviewStatus:'pending'};}};}
test('verified automation plans are persisted as human review items, never executed',async()=>{
 const store=fakeStore();
 const result=await bridge.queueAutomationEventForHumanReview({reviewStore:store,tenantId:7,customerId:'crm-customer-9',actor:{id:'owner',role:'owner'},event:makeEvent(7,'lead.followup','customer-ref-9')});
 assert.equal(result.status,'queued_for_human_review');
 assert.equal(result.reviewId,'91');
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
 assert.equal(store.submissions.length,1);
 assert.equal(store.submissions[0].customerId,'crm-customer-9');
 assert.equal(store.submissions[0].evidence[0].schedulingHintOnly,true);
 assert.equal(store.submissions[0].proposedPlan.customerPermissionRevalidationRequired,true);
});
test('unverified events and missing CRM customer mapping are held',async()=>{
 const store=fakeStore();
 const invalid=await bridge.queueAutomationEventForHumanReview({reviewStore:store,tenantId:7,customerId:'c1',actor:{id:'owner',role:'owner'},event:{id:'bad'}});
 assert.equal(invalid.status,'held');
 const missing=await bridge.queueAutomationEventForHumanReview({reviewStore:store,tenantId:7,customerId:'',actor:{id:'owner',role:'owner'},event:makeEvent(7,'lead.stale','ref-1')});
 assert.equal(missing.reason,'verified_customer_scope_required');
 assert.equal(store.submissions.length,0);
});
test('requires the actual review store to be enabled',async()=>{
 await assert.rejects(()=>bridge.queueAutomationEventForHumanReview({reviewStore:{enabled:false,submit(){}},tenantId:7,customerId:'c1',actor:{},event:makeEvent(7,'lead.stale','ref-1')}),e=>e.code==='REVIEW_BRIDGE_DISABLED');
});
test('batch bridge requires server-side CRM customer resolution and keeps held items out of queue',async()=>{
 const row=makeEvent(7,'lead.stale','crm-ref-1');
 const pool={async query(){return[[row]];}};
 const store=fakeStore();
 const results=await bridge.queuePendingAutomationBatchForHumanReview({pool,tenantId:7,reviewStore:store,actor:{id:'owner',role:'owner'},canRead:()=>true,resolveCustomerId:async()=> 'customer-1'});
 assert.equal(results.length,1);
 assert.equal(results[0].status,'queued_for_human_review');
 assert.equal(store.submissions[0].customerId,'customer-1');
 await assert.rejects(()=>bridge.queuePendingAutomationBatchForHumanReview({pool,tenantId:7,reviewStore:store,actor:{id:'owner',role:'owner'},canRead:()=>true}),e=>e.code==='REVIEW_CUSTOMER_RESOLVER_REQUIRED');
});
