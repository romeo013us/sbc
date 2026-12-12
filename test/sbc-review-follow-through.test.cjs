'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Follow=require('../enterprise/sbc-review-follow-through.cjs');
const {observe}=require('../enterprise/sbc-enterprise-watchdog.cjs');
const {envelope}=require('../enterprise/sbc-automation-events.cjs');
const {createRuntime}=require('../enterprise/sbc-autonomy-runtime-v1.cjs');
const {register}=require('../routes/sbc-autonomy360-v1.cjs');
const epoch=1797100000;
test('33 unique internal checks reuse the approved topics and predicates',()=>{
 assert.equal(Follow.rules.length,33);assert.equal(new Set(Follow.rules.map(r=>r.type)).size,33);
 for(const r of Follow.rules){
  assert.ok(Object.isFrozen(r));assert.ok(envelope(7,r.type,'unit').department);
  assert.match(r.source,/^sbc_(customers|orders|quotes|fulfillment_jobs|renewals)$/);
 }
});
test('each rule requires two separated clean observations to clear, holds unknowns and reopens on recurrence',()=>{
 for(const {type} of Follow.rules){
  const next=(old,result,add)=>Follow.transition(old,result,epoch+add,epoch,type);
  const first=next(undefined,true,0);assert.equal(first.state,'OPEN');
  const late=next(first,true,86400);assert.equal(late.state,'ESCALATED');
  const pending=next(late,false,86500);assert.equal(pending.state,'CHECKING');
  assert.deepEqual(next(pending,false,86501),pending);
  const uncertain=next(pending,null,86800);assert.equal(uncertain.state,'UNVERIFIED');
  assert.equal(next(uncertain,false,86900).state,'CHECKING');
  const closed=next(pending,false,87000);assert.equal(closed.state,'CLEARED');
  const back=next(closed,true,88000);assert.equal(back.state,'OPEN');assert.equal(back.since,epoch+88000);
  assert.throws(()=>next(late,false,1),/INVALID/);
 }
});
test('rechecks rotate fairly under load, isolate faults, and never continue after losing the writer',async()=>{
 const seen=[],pool={};let enabled=true;
 const run=Follow.createCycle({check:async(p,t,r,n)=>{
  assert.equal(p,pool);assert.equal(t,7);seen.push([r.type,n]);if(seen.length===1)throw Error('private');
  return {checked:n,changed:0,blocked:0};
 }});
 const args={pool,tenant:7,canWrite:()=>enabled,pressure:{throttled:true}};
 assert.deepEqual(await run(args),{created:0,eligible:8,held:1,remaining:2,externalCalls:0});
 for(let i=1;i<11;i++)await run(args);
 assert.deepEqual(seen,Follow.rules.map(r=>[r.type,4]));
 enabled=false;await assert.rejects(run(args),/WRITER_CLOSED/);assert.equal(seen.length,33);
 enabled=true;let calls=0;
 const lost=Follow.createCycle({check:async()=>{enabled=false;calls++;return {checked:1,changed:1,blocked:0};}});
 await assert.rejects(lost(args),/WRITER_CLOSED/);assert.equal(calls,1);
});
function sqlFixture({mismatch=false}={}){
 const e=envelope(7,'lead.stale','c1');
 let body=JSON.stringify({v:1,department:e.department}),commits=0,rollbacks=0;
 const tx={async beginTransaction(){},async commit(){commits++;},async rollback(){rollbacks++;},release(){},
  async query(sql,args){
   if(sql.startsWith('SELECT id,entity_id')){
    assert.match(sql,/tenant_id=\?.*FOR UPDATE/);assert.equal(args[0],7);
    return [[{id:e.key,entity_id:e.ref,payload_json:body,epoch,opened:epoch-86400}]];
   }
   if(sql.includes(' AS matches_rule')){
    assert.match(sql,/FROM sbc_customers c WHERE c.tenant_id=\?.*FOR UPDATE/);assert.deepEqual(args,[7,['c1']]);
    return [[{source_id:'c1',current_ref:'c1',matches_rule:1}]];
   }
   if(sql.startsWith('UPDATE sbc_revenue_event_jobs SET payload_json=')){
    assert.equal(args[0],e.key);assert.equal(args[4],7);body=args[1];return [{affectedRows:1}];
   }
   if(sql.startsWith('SELECT id,payload_json'))return [[{id:e.key,payload_json:mismatch?'bad':body}]];
   throw Error('UNEXPECTED_STATEMENT');
  }};
 return {pool:{getConnection:async()=>tx,query:async(sql,params)=>[params[1]==='lead.stale'?[{id:e.key}]:[]]},
  result:()=>({body:JSON.parse(body),commits,rollbacks})};
}
test('only a matching readback commits the recheck, with no changes to business records',async()=>{
 for(const mismatch of [false,true]){
  const f=sqlFixture({mismatch});
  const result=await Follow.createCycle()({pool:f.pool,tenant:7,canWrite:()=>true});
  assert.equal(result.held,mismatch?1:0);
  assert.equal(f.result().commits,mismatch?0:1);assert.equal(f.result().rollbacks,mismatch?1:0);
  assert.equal(f.result().body.review.state,'ESCALATED');
 }
});
test('runtime rejects provider activity and watchdog observes unresolved internal work',async()=>{
 const pool={},created={created:1,eligible:1,held:1,remaining:0,externalCalls:0};
 const runtime=createRuntime({tenant:7,getPool:()=>pool,canWrite:()=>true,clock:()=>epoch*1000,schedule:()=>1,cancel:()=>{},
  receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),
  lifecycle:async()=>created,reviews:async()=>({...created,externalCalls:1})});
 runtime.start();await runtime.tick();const s=runtime.status();runtime.stop();
 assert.equal(s.lanes.reviews.status,'blocked');assert.equal(s.businessOutcome,'review_required');
 const findings=observe(s,epoch*1000,true).findings;
 assert.equal(findings['lifecycle:WORK_HELD'],1);assert.equal(findings['reviews:HANDLER_BLOCKED'],1);
});
test('review status is owner-only, tenant fenced, read-only, aggregate and redacted',async()=>{
 let handlers,queries=0;
 const pool={async query(sql,args){
  assert.equal(args[0],7);assert.equal(args[1].length,33);assert.match(sql,/^SELECT /);queries++;
  return [[{event_type:'lead.stale',phase:'ESCALATED',total:'2',late:'1',secret:'private fixture'},
   {event_type:'quote.stalled',phase:'CLEARED',total:4,late:0}]];
 }};
 const auth=()=>{},ownerOnly=()=>{};
 const service=register({get:(url,...h)=>{if(url.endsWith('/reviews'))handlers=h;},post(){}},
  {auth,ownerOnly,tenantOf:r=>r.tenant,corporateTenant:7,getPool:()=>pool,backgroundRuntime:false,canWrite:()=>false});
 assert.deepEqual(handlers.slice(0,2),[auth,ownerOnly]);
 const call=async(tenant,role)=>{
  const res={status(n){this.code=n;return this;},setHeader(k,v){this[k]=v;},json(v){return v;}};
  const data=await handlers[2]({tenant,user:{role}},res);
  assert.equal(res['Cache-Control'],'no-store');return {code:res.code,data};
 };
 assert.equal((await call(8,'owner')).code,403);assert.equal((await call(7,'caller')).code,403);assert.equal(queries,0);
 const {data}=await call(7,'owner');
 assert.equal(data.enabled,false);assert.equal(data.counts.ESCALATED,2);assert.equal(data.counts.CLEARED,4);
 assert.equal(data.priorities.length,1);assert.equal(data.late,1);assert.doesNotMatch(JSON.stringify(data),/private fixture/);
 service.stop();
});
test('one bad source holds that review without starving other teams, but writer or connection loss stops the pass',async()=>{
 const review=require('../enterprise/sbc-automation-review.cjs');
 const held=[],seen=[];
 const pool={query:async(sql,args)=>{
  seen.push(args[1]);if(seen.length===2)throw Object.assign(Error('missing table'),{code:'ER_NO_SUCH_TABLE'});
  return [[]];
 }};
 const results=await review.discover(pool,7,()=>true,null,type=>held.push(type));
 assert.equal(results,0);assert.equal(seen.length,23);assert.deepEqual(held,[seen[1]]);
 let writes=true;
 await assert.rejects(review.discover({query:async()=>{writes=false;return [[]];}},7,()=>writes,null,()=>{}),/WRITER_CLOSED/);
 await assert.rejects(review.discover({query:async()=>{throw Object.assign(Error('offline'),{code:'ECONNRESET'});}},7,()=>true,null,()=>{}),/offline/);
});
