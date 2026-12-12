'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {eventKey,planAssignment,assignmentReadback,resourceBudget,recordAssignment}=require('../enterprise/sbc-autonomy-business-events-v1.cjs');
const event={tenantId:7,handoffId:'handoff-1',customerId:'customer-1',managerId:'am-1',occurredAt:'2026-12-07T15:00:00.000Z'};
test('assignment event identity is stable and tenant-scoped',()=>{assert.equal(eventKey(event),eventKey({...event}));assert.notEqual(eventKey(event),eventKey({...event,tenantId:8}));assert.notEqual(eventKey(event),eventKey({...event,occurredAt:'2026-12-08T15:00:00.000Z'}));assert.throws(()=>eventKey({...event,tenantId:0}));});
test('assignment plans do not authorize outreach or spending',()=>{const p=planAssignment(event);assert.equal(p.action,'VERIFY_ACCOUNT_ASSIGNMENT');assert.equal(p.externalCalls,0);assert.equal(p.costCents,0);assert.equal(p.outreachAuthorized,false);});
test('canonical matching ownership required and stale assignment is not success',()=>{const row={tenant_id:7,id:'handoff-1',customer_id:'customer-1',manager_id:'am-1',owner_manager_id:'am-1',status:'ASSIGNED',crm_manager_id:'am-1',crm_customer_id:'customer-1',crm_status:'Lead'};assert.equal(assignmentReadback(event,row).status,'VERIFIED');assert.equal(assignmentReadback(event,{...row,owner_manager_id:'other'}).status,'RECONCILE');assert.equal(assignmentReadback(event,{...row,status:'RESEARCH_RETURNED'}).status,'SUPERSEDED');assert.equal(assignmentReadback(event,null).status,'RECONCILE');});
test('budget blocks external usage and clamps internal work',()=>{assert.equal(resourceBudget({requestedJobs:1000,externalCalls:0,costCents:0}).allowedJobs,20);assert.equal(resourceBudget({requestedJobs:1,externalCalls:1,costCents:0}).allowedJobs,0);assert.equal(resourceBudget({requestedJobs:1,externalCalls:0,costCents:1}).allowedJobs,0);});
test('outbox append uses supplied transaction and never commits independently',async()=>{let called=0;const tx={query:async(sql,args)=>{called++;assert.equal(args[0],7);assert.equal(args[1],eventKey(event));assert.equal(sql.includes('INSERT INTO sbc_autonomy_business_events_v1'),true);}};await recordAssignment(tx,event);assert.equal(called,1);});


test('assignment cannot be verified without current canonical CRM ownership',()=>{
 const row={tenant_id:7,id:'handoff-1',customer_id:'customer-1',manager_id:'am-1',owner_manager_id:'am-1',status:'ASSIGNED',crm_manager_id:'am-1',crm_customer_id:'customer-1',crm_status:'Lead'};
 assert.equal(assignmentReadback(event,row).status,'VERIFIED');
 for(const patch of [{crm_manager_id:'other'},{crm_customer_id:null},{crm_status:'Archived'},{crm_status:'DNC'},{crm_status:'Deleted'},{crm_status:'Duplicate'},{crm_status:'Do Not Contact'}]){
  assert.equal(assignmentReadback(event,{...row,...patch}).status,'RECONCILE');
 }
 assert.equal(assignmentReadback(event,{...row,crm_manager_id:undefined}).status,'RECONCILE');
});
test('assignment worker does not report completion after an unacknowledged event update',async()=>{
 const {reconcileAssignments}=require('../enterprise/sbc-autonomy-business-events-v1.cjs');let commits=0,rollbacks=0;
 const conn={beginTransaction:async()=>{},commit:async()=>{commits++;},rollback:async()=>{rollbacks++;},release:()=>{},query:async(sql)=>{
  if(sql.includes('SELECT status FROM'))return [[{status:'QUEUED'}]];
  if(sql.includes('FROM sbc_lead_handoffs_v1')){assert(sql.includes('sbc_customers'));return [[{tenant_id:7,id:event.handoffId,customer_id:event.customerId,manager_id:event.managerId,owner_manager_id:event.managerId,status:'ASSIGNED',crm_manager_id:event.managerId,crm_customer_id:event.customerId,crm_status:'Lead'}]];}
  if(sql.startsWith('UPDATE'))return [{affectedRows:0}];throw Error('Unexpected SQL');
 }};
 const pool={query:async()=>[[{event_key:eventKey(event),handoff_id:event.handoffId,customer_id:event.customerId,manager_id:event.managerId,occurred_at:event.occurredAt.slice(0,-1)}]],getConnection:async()=>conn};
 await assert.rejects(reconcileAssignments(pool,7,{canWrite:()=>true}),/ASSIGNMENT_EVENT_WRITE_CONFLICT/);assert.equal(commits,0);assert.equal(rollbacks,1);
});
