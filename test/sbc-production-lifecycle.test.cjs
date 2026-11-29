'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../enterprise/sbc-production-lifecycle.cjs');
const owner={id:'owner',tenantId:1,role:'owner',active:true},worker={id:'worker',tenantId:1,role:'fulfillment',active:true};
const base={id:'job',tenantId:1,customerId:'c1',assignedTo:'worker',status:'Open'};
const when='2026-11-29T15:00:00.000Z';
const body=(action,revision,note='Fictional reviewed evidence for this task.',reference='')=>({action,expectedRevision:revision,note,reference,requestId:'a'.repeat(31)+(revision%10)});
const call=(task,actor,action,revision,reference='')=>P.transition(task,actor,body(action,revision,undefined,reference),{now:when});
test('owner-approved production workflow preserves proof, QA, revisions, delivery and follow-up history',()=>{
 let t=base;
 for(const [actor,action,reference] of [[worker,'accept',''],[worker,'progress',''],[worker,'submit_proof','file:proof-v1'],[owner,'request_revision',''],[worker,'progress',''],[worker,'submit_proof','file:proof-v2'],[owner,'qa_pass','qa:checklist-v2'],[owner,'approve','approval:owner-v2'],[owner,'customer_revision','customer:request-v3'],[worker,'progress',''],[worker,'submit_proof','file:proof-v3'],[owner,'qa_pass','qa:v3'],[owner,'approve','approval:v3'],[owner,'record_delivery','receipt:delivery-v3'],[owner,'record_followup','crm:followup-v3'],[owner,'complete','']]){
  const rev=t.production?.revision||0;
  const b=body(action,rev,undefined,reference);b.requestId=rev.toString(16).padStart(32,'0');
  t=P.transition(t,actor,b,{now:when}).task;
 }
 assert.equal(t.status,'Completed');assert.equal(t.production.phase,'COMPLETED');assert.equal(t.production.events.length,16);assert.equal(t.production.events.filter(x=>x.action==='submit_proof').length,3);
 assert.equal(base.status,'Open');assert.equal(t.production.events.find(x=>x.action==='record_delivery').reference,'receipt:delivery-v3');
});
test('role, tenant, assignee, state, missing evidence and stale revisions fail closed',()=>{
 assert.throws(()=>call(base,{...worker,id:'other'},'accept',0),/ASSIGNMENT/);
 assert.throws(()=>call(base,{...worker,tenantId:2},'accept',0),/TENANT/);
 assert.throws(()=>call(base,worker,'record_delivery',0,'receipt:x'),/ROLE|TRANSITION/);
 const t=call(base,worker,'accept',0).task;
 assert.throws(()=>call(t,worker,'progress',0),/REVISION|REQUEST/);
 assert.throws(()=>call(t,worker,'submit_proof',1),/TRANSITION|EVIDENCE/);
 const work=call(t,worker,'progress',1).task;
 assert.throws(()=>call(work,worker,'submit_proof',2),/EVIDENCE/);
 assert.throws(()=>call(work,worker,'submit_proof',2,'https://example.com/?token=secret'),/EVIDENCE/);
 const proof=call(work,worker,'submit_proof',2,'file:proof-v1').task;
 assert.throws(()=>call(proof,worker,'qa_pass',3,'qa:check'),/ROLE/);
 assert.throws(()=>call(proof,owner,'approve',3,'approval:x'),/TRANSITION/);
});
test('exact retry is idempotent and conflicting request id is refused',()=>{
 const b=body('accept',0),first=P.transition(base,worker,b,{now:when});
 const replay=P.transition(first.task,worker,b,{now:when});assert.equal(replay.replayed,true);assert.deepEqual(replay.task,first.task);
 assert.throws(()=>P.transition(first.task,worker,{...b,note:'Changed request.'},{now:when}),/REQUEST_CONFLICT/);
});
