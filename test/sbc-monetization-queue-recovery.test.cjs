'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
function fixture(){
 const source=fs.readFileSync(path.join(__dirname,'../enterprise/v56140-monetization-queue.js'),'utf8');
 const m={exports:{}};new Function('module','require','process',source)(m,require,{env:{SBC_BILLING_WORKERS:'1'}});
 const queue=m.exports,updates=[],row={id:'MQ-test',tenant_id:1,event_type:'square.webhook',payload_json:'{"event":{"event_id":"fixture"}}',status:'QUEUED',attempts:0,idempotency_key:'square:fixture'};
 const pool={query:async(sql,args)=>{
  if(sql.startsWith('CREATE'))return [];
  if(sql.startsWith('SELECT'))return [[row]];
  if(sql.startsWith('UPDATE')){updates.push({sql,args});return [{affectedRows:1}];}
  throw Error('Unexpected SQL');
 }};
 return {queue,pool,updates};
}
const drain=async q=>{for(let i=0;i<30&&(q.status().active||q.status().queued);i++)await new Promise(r=>setImmediate(r));assert.equal(q.status().active,0);assert.equal(q.status().queued,0);};
test('recovery sweeps never schedule the same queued or active durable job twice',async()=>{
 const f=fixture();let calls=0,release;
 f.queue.configure(async()=>{calls++;await new Promise(r=>release=r);return {ok:true};},{canWrite:()=>true});
 await f.queue.recover(f.pool);await f.queue.recover(f.pool);await f.queue.recover(f.pool);
 assert.equal(calls,1);assert.equal(f.queue.status().queued,0);
 release();await drain(f.queue);assert.equal(calls,1);
});
test('payment reconciliation is a durable hold, not successful completion',async()=>{
 const f=fixture();f.queue.configure(async()=>({ok:false,status:'RECONCILIATION_REQUIRED',code:'SQUARE_PAYMENT_MISMATCH'}),{canWrite:()=>true});
 await f.queue.recover(f.pool);await drain(f.queue);
 assert.equal(f.updates.length,1);assert.match(f.updates[0].sql,/tenant_id/);
 assert.equal(f.updates[0].args[0],'RECONCILIATION_REQUIRED');
 assert(!f.updates[0].args.includes('PROCESSED'));
});
test('owner writer guard prevents recovery dispatch when closed',async()=>{
 const f=fixture();let calls=0;
 f.queue.configure(async()=>{calls++;return {ok:true};},{canWrite:()=>false});
 await f.queue.recover(f.pool);await drain(f.queue);assert.equal(calls,0);assert.equal(f.updates.length,0);
});
