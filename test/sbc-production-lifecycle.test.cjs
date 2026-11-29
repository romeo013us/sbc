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

test('scoped production route verifies captured customer order, delivery, replay and save rollback',async()=>{
 const R=require('../routes/sbc-production-lifecycle.cjs'),routes={},am={id:'am1',role:'account_manager',tenantId:1,active:true},db={users:[owner,worker,am,{id:'other',tenantId:1,role:'fulfillment',active:true},{id:'foreign',tenantId:2,role:'fulfillment',active:true}],tasks:[{...base},{...base,id:'other-job',assignedTo:'other'},{...base,id:'foreign-job',tenantId:2,assignedTo:'foreign'}]};
 let writes=0,readOnly=false,failSave=false,delivery=false,paid=true;
 R.register({get:(p,a,h)=>routes['GET '+p]=h,post:(p,a,h)=>routes['POST '+p]=h},{auth(){},getDb:()=>db,tenantForRead:req=>req.user.tenantId,ownership:t=>t.tenantId,unique:(rows,id)=>{const found=rows.filter(x=>x.id===id);return found.length===1?found[0]:null;},writerReady:()=>!readOnly,readReady:()=>true,serialize:async fn=>fn(),save:async()=>{if(failSave)throw Error('offline');writes++;},verifyPaidOrder:async(t,c,o)=>paid&&t===1&&c==='c1'&&o==='order-1',verifyDelivery:async(t,o)=>delivery&&t===1&&o==='order-1',resolveFollowupManager:async(t,c)=>t===1&&c==='c1'?am:null});
 const req=async(method,actor,payload={},id='job')=>{let code=200,out;await routes[method+' /api/production-workstation/lifecycle'+(method==='POST'?'/:id':'')]({user:actor,params:{id},body:payload},{setHeader(){},status(v){code=v;return this},json(v){out=v;return this}});return {code,out}};
 assert.deepEqual((await req('GET',worker)).out.tasks.map(t=>t.id),['job']);
 assert.equal((await req('POST',worker,body('accept',0))).code,409);
 assert.equal((await req('POST',worker,body('accept',0),'other-job')).code,404);
 assert.equal((await req('POST',owner,body('link_order',0,undefined,'foreign-order'))).code,409);
 readOnly=true;assert.equal((await req('POST',owner,body('link_order',0,undefined,'order-1'))).code,423);readOnly=false;
 failSave=true;assert.equal((await req('POST',owner,body('link_order',0,undefined,'order-1'))).code,503);assert.equal(db.tasks[0].production,undefined);failSave=false;
 const link=body('link_order',0,undefined,'order-1');assert.equal((await req('POST',owner,link)).code,200);assert.equal(db.tasks[0].production.orderId,'order-1');
 assert.equal((await req('POST',owner,link)).out.replayed,true);assert.equal(writes,1);
 paid=false;assert.equal((await req('POST',worker,body('accept',1))).code,409);paid=true;
 for(const [actor,action,ref] of [[worker,'accept',''],[worker,'progress',''],[worker,'submit_proof','file:design'],[owner,'qa_pass','qa:passed'],[owner,'approve','approval:record']]){
  const rev=db.tasks[0].production.revision;assert.equal((await req('POST',actor,body(action,rev,undefined,ref))).code,200);
 }
 const rev=db.tasks[0].production.revision;
 assert.equal((await req('POST',owner,body('record_delivery',rev,undefined,'receipt:1'))).code,409);
 delivery=true;const deliveryBody=body('record_delivery',rev,undefined,'receipt:1');
 failSave=true;assert.equal((await req('POST',owner,deliveryBody)).code,503);assert.equal(db.tasks.filter(t=>t.productionFollowUp).length,0);assert.equal(db.tasks[0].production.phase,'APPROVED');failSave=false;
 const delivered=await req('POST',owner,deliveryBody);assert.equal(delivered.code,200);
 const handoff=db.tasks.find(t=>t.productionFollowUp);
 assert.equal(handoff.assignedTo,'am1');assert.equal(handoff.status,'Open');assert.equal(handoff.productionFollowUp.contactAuthorized,false);assert.equal(delivered.out.followupTaskId,handoff.id);assert.equal(delivered.out.contactSent,false);
 assert.equal((await req('POST',owner,deliveryBody)).out.replayed,true);assert.equal(db.tasks.filter(t=>t.productionFollowUp).length,1);
 failSave=true;assert.equal((await req('POST',owner,body('record_followup',rev+1,undefined,'crm:review'))).code,503);assert.equal(db.tasks.find(t=>t.id===handoff.id).status,'Open');failSave=false;
 assert.equal((await req('POST',owner,body('record_followup',rev+1,undefined,'crm:review'))).code,200);assert.equal(db.tasks.find(t=>t.id===handoff.id).status,'Completed');
 assert.equal((await req('POST',owner,body('complete',rev+2))).code,200);
 assert.equal(db.tasks[0].status,'Completed');assert.equal((await req('GET',owner)).out.tasks.find(t=>t.id==='job').phase,'COMPLETED');
});
