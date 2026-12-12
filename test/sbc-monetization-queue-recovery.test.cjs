'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createDispatch}=require('../enterprise/sbc-square-dispatch.cjs');
const {transaction,envelope}=require('../enterprise/sbc-automation-events.cjs');
const modulePath=require.resolve('../enterprise/v56140-monetization-queue.js');
function worker(){delete require.cache[modulePath];return require(modulePath);}
const event={event_id:'fixture',type:'payment.updated',data:{object:{payment:{id:'p1',order_id:'o1',status:'COMPLETED'}}}};
const paid={ok:true,orderId:'o1',status:'PAID'};
const turn=()=>new Promise(r=>setImmediate(r));
async function drain(...workers){
 for(let i=0;i<60&&workers.some(q=>q.status().active||q.status().queued);i++)await turn();
 for(const q of workers){assert.equal(q.status().active,0);assert.equal(q.status().queued,0);}
}
function fixture(){
 const row={id:'MQ-test',tenant_id:1,event_type:'square.webhook',payload_json:JSON.stringify({event}),status:'QUEUED',attempts:0,idempotency_key:'square:fixture'};
 const state={updates:[],topics:[],rejectAck:false,closed:false,rollbacks:0,commits:0};
 const pool={query:async(sql,args)=>{
  if(sql.startsWith('CREATE'))return [];
  if(sql.includes('EXPIRED_CLAIM_REVIEW'))return [{affectedRows:0}];
  if(sql.startsWith('SELECT id,tenant_id,attempts'))return [[{...row}]];
  if(sql.includes("SET status='RUNNING'")){
   if(!['QUEUED','RETRY'].includes(row.status)||args[2]!==row.attempts||args[1]!==row.tenant_id)return [{affectedRows:0}];
   row.status='RUNNING';row.attempts++;return [{affectedRows:1}];
  }
  if(sql.startsWith('SELECT event_type,payload_json'))return [[row]];
  throw Error('Unexpected pool SQL '+sql);
 },getConnection:async()=>{
  let pending,topic;
  return {beginTransaction:async()=>{},query:async(sql,args)=>{
   if(sql.startsWith('UPDATE sbc_monetization_queue')){
    state.updates.push({sql,args});pending=args[0];return [{affectedRows:state.rejectAck?0:1}];
   }
   if(sql.startsWith('INSERT INTO sbc_revenue_event_jobs')){topic=args;return [{affectedRows:1}];}
   if(sql.startsWith('SELECT id FROM sbc_revenue_event_jobs'))return [[{id:topic[0]}]];
   throw Error('Unexpected transaction SQL '+sql);
  },commit:async()=>{state.commits++;row.status=pending;if(topic)state.topics.push(topic[2]);},rollback:async()=>{state.rollbacks++;},release(){}};
 }};
 function make(fn){const q=worker();q.configure(fn,{canWrite:()=>!state.closed});return q;}
 return {make,pool,row,state};
}
test('recovery sweeps and separate workers cannot run the same active job twice',async()=>{
 const f=fixture();let calls=0,release;
 const run=async()=>{calls++;await new Promise(r=>release=r);return paid;};
 const q=f.make(run),other=f.make(run);
 await Promise.all([q.recover(f.pool),q.recover(f.pool),other.recover(f.pool)]);
 await q.recover(f.pool);await turn();assert.equal(calls,1);assert.equal(q.status().queued,0);
 release();await drain(q,other);assert.equal(calls,1);assert.equal(f.row.status,'PROCESSED');
 assert.deepEqual(f.state.topics,['order.paid']);
});
test('payment reconciliation, malformed results and handler exceptions never acknowledge success',async()=>{
 for(const result of [{ok:false,status:'RECONCILIATION_REQUIRED'},undefined,{},new Error('sensitive failure'),{ok:true,status:'AMOUNT_MISMATCH'}]){
  const f=fixture(),q=f.make(async()=>{if(result instanceof Error)throw result;return result;});
  await q.recover(f.pool);await drain(q);
  assert.equal(f.state.updates.length,1);const [{sql,args}]=f.state.updates;
  assert.match(sql,/tenant_id=\? AND attempts=\? AND status='RUNNING' AND available_at>UTC_TIMESTAMP/);
  assert.equal(args[0],'RECONCILIATION_REQUIRED');assert(!JSON.stringify(args).includes('sensitive'));
  assert.deepEqual(f.state.topics,['payment.review']);
 }
});
test('closed writer blocks dispatch and a revoked writer cannot commit an active job',async()=>{
 const f=fixture();let calls=0;
 const q=f.make(async()=>{calls++;f.state.closed=true;return paid;});
 f.state.closed=true;await q.recover(f.pool);assert.equal(calls,0);
 f.state.closed=false;await q.recover(f.pool);await drain(q);
 assert.equal(calls,1);assert.equal(f.state.updates.length,0);assert.equal(f.row.status,'RUNNING');
});
test('unconfirmed acknowledgment rolls back and never delivers a handoff',async()=>{
 const f=fixture();f.state.rejectAck=true;const q=f.make(async()=>paid);
 await q.recover(f.pool);await drain(q);assert.equal(f.state.rollbacks,1);assert.equal(f.state.commits,0);
 assert.deepEqual(f.state.topics,[]);assert(q.status().lastFault);
});
test('only a known pre-effect failure retries and the eighth failure is terminal',async()=>{
 for(const attempt of [1,2,7,8]){
  const f=fixture(),q=f.make(async()=>({ok:false,retryableRead:true,code:'SQUARE_READ_UNAVAILABLE'}));
  f.row.attempts=attempt-1;await q.recover(f.pool);await drain(q);
  assert.equal(f.row.status,attempt===8?'FAILED':'RETRY');
  assert.equal(f.state.updates[0].args[2],[0,60,120,240,480,960,1800,1800,0][attempt]);
 }
});
test('corrupt JSON and changed event identity are held before any payment work',async()=>{
 for(const json of ['{',JSON.stringify({event:{...event,event_id:'other'}})]){
  const f=fixture();let calls=0;const q=f.make(async()=>{calls++;return paid;});
  f.row.payload_json=json;await q.recover(f.pool);await drain(q);
  assert.equal(calls,0);assert.equal(f.row.status,'RECONCILIATION_REQUIRED');
 }
});
test('untrusted tenant and cross-tenant candidates cannot reach dispatch',async()=>{
 const f=fixture();let calls=0;const q=f.make(async()=>{calls++;return paid;});
 f.row.tenant_id=2;await q.recover(f.pool);await drain(q);assert.equal(calls,0);
 await assert.rejects(q.enqueue({pool:f.pool,tenantId:2,eventType:'square.webhook',payload:{event},idempotencyKey:'square:fixture'}),/INVALID_BILLING_EVENT/);
});
test('startup and timer recovery only enqueue saved receipts, never execute directly',async()=>{
 const records=[{eventId:'fixture',payload:event,status:'RECEIVED'},{eventId:'held',status:'RECONCILIATION_REQUIRED'}];
 const pool={},jobs=[];let calls=0;
 const d=createDispatch({getPool:()=>pool,writerReady:()=>true,records:()=>records,receiptPending:()=>false,now:()=>new Date().toISOString(),save:async()=>{},
  queue:{enqueue:async job=>{jobs.push(job);return {ok:true};}},processPayment:async()=>{calls++;return paid;}});
 await Promise.all([d.recover(),d.recover()]);await d.recover();assert.equal(jobs.length,1);assert.equal(calls,0);
 assert.deepEqual(await d.execute(jobs[0]),paid);assert.equal(records[0].status,'PROCESSED');
 assert.deepEqual(await d.execute(jobs[0]),paid);assert.equal(calls,1);
 assert.equal((await d.execute({...jobs[0],payload:{event:{...event,type:'other'}}})).status,'RECONCILIATION_REQUIRED');
});
test('published topics are scoped, deterministic, and exclude provider data',()=>{
 const a=envelope(1,'call.completed','a');
 assert.deepEqual(a,envelope(1,'call.completed','a'));assert.notEqual(a.key,envelope(2,'call.completed','a').key);
 assert.throws(()=>envelope(1,'auto.charge','a'));assert.throws(()=>envelope(1,'order.paid','a@b.com'));
});
test('only rolled-back SQL deadlocks retry, an uncertain commit never does',async()=>{
 let runs=0,rollbacks=0,discards=0;
 const dead=Object.assign(Error(),{code:'ER_LOCK_DEADLOCK'});
 const pool={getConnection:async()=>({beginTransaction:async()=>{},rollback:async()=>{rollbacks++;},commit:async()=>{throw dead;},release(){},destroy(){discards++;}})};
 await assert.rejects(transaction(pool,()=>true,async()=>{if(++runs<3)throw dead;}));
 assert.equal(runs,3);assert.equal(rollbacks,3);assert.equal(discards,1);
});
