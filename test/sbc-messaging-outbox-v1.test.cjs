'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const O=require('../enterprise/sbc-messaging-outbox-v1.cjs');
const msg={idempotencyKey:'manual:one',channel:'sms',recipient:'+13055550123',payload:{text:'Synthetic test'}};
test('exact identity and payload replay are stable, changed content conflicts',()=>{
 const a=O.validate(1,msg),b=O.validate(1,msg);
 assert.equal(a.id,b.id);assert.notEqual(a.id,O.validate(2,msg).id);
 assert.notEqual(a.payloadJson,O.validate(1,{...msg,payload:{text:'changed'}}).payloadJson);
 assert.throws(()=>O.validate(1,{...msg,recipient:'123'}));
});
test('ambiguous send, expired lease and generic server errors cannot be retried',()=>{
 for(const error of [{code:'ETIMEDOUT'},{code:'ECONNRESET'},{status:503},{code:'ESOCKETTIMEDOUT'},{}])assert.equal(O.failure(error,1,3).status,'AMBIGUOUS_HOLD');
 assert.equal(O.failure({status:429,definitelyRejected:true},1,3).delay,60);
 assert.equal(O.failure({status:429,definitelyRejected:true},2,3).delay,300);
 assert.equal(O.failure({status:429,definitelyRejected:true},3,3).status,'DEAD_LETTER');
 assert.equal(O.failure({status:400,definitelyRejected:true},1,3).status,'DEAD_LETTER');
});
test('closed gate cannot touch database or provider',async()=>{
 let touched=0;const pool={query:async()=>{touched++;throw Error('unexpected')}};
 await assert.rejects(O.enqueueMessage(pool,1,msg,{canWrite:()=>false}),/WRITER_CLOSED/);
 await assert.rejects(O.processOutboxBatch(pool,1,{canWrite:()=>false,sendSms:async()=>{touched++;}}),/WRITER_CLOSED/);
 assert.equal(touched,0);
});
test('expired send lease held without provider call; missing adapters cannot claim new work',async()=>{
 let queries=[];const pool={query:async(sql,args)=>{queries.push([sql,args]);if(sql.startsWith('UPDATE'))return [{affectedRows:1}];return [[{status:'AMBIGUOUS_HOLD',total:1},{status:'QUEUED',total:2}]];}};
 const r=await O.processOutboxBatch(pool,1,{canWrite:()=>true});
 assert.equal(r.ambiguous,1);assert.equal(r.remaining,2);assert.equal(r.externalCalls,0);assert.equal(r.held,1);
 assert.match(queries[0][0],/AMBIGUOUS_HOLD/);assert.match(queries[0][0],/lease_expires_at/);
 assert.equal(queries.length,2);
});

function fixture(){
 const p=O.validate(1,msg),row={id:p.id,tenant_id:1,idempotency_key:p.key,channel:p.channel,recipient:p.recipient,payload_json:p.payloadJson,attempts:0,max_attempts:3,status:'QUEUED'};
 let sends=0,commits=0;const queries=[];
 const pool={getConnection:async()=>({beginTransaction:async()=>{},commit:async()=>{commits++;},rollback:async()=>{},release(){},query:async(sql,args)=>{
  queries.push(sql);if(sql.startsWith('SELECT'))return [row.status==='QUEUED'?[{...row}]:[]];
  assert.match(sql,/status='LEASED'/);row.status='LEASED';row.attempts++;row.token=args[0];return [{affectedRows:1}];
 }}),query:async(sql,args)=>{
  queries.push(sql);
  if(sql.includes("last_error='EXPIRED_SEND_LEASE'"))return [{affectedRows:0}];
  if(sql.startsWith('UPDATE')){assert.equal(args[5],1);assert.equal(args[6],row.id);assert.equal(args[7],row.token);row.status=args[0];row.error=args[1];row.receipt=args[2];row.delay=args[3];return [{affectedRows:1}];}
  if(sql.startsWith('SELECT id FROM'))return [row.status==='LEASED'&&args[2]===row.token?[{id:row.id}]:[]];
  return [row.status==='SENT'?[]:[{status:row.status,total:1}]];
 }};
 const run=(opts={})=>O.processOutboxBatch(pool,1,{limit:1,canWrite:()=>true,authorize:async()=>true,isSuppressed:async()=>false,sendSms:async()=>{assert.equal(commits,1);sends++;return {providerMessageId:'SM-test'};},sendEmail:async()=>{throw Error('unexpected email');},...opts});
 return {row,pool,run,queries,sends:()=>sends};
}
test('suppressed recipient is dead-lettered without any send, after durable lease',async()=>{
 const f=fixture(),r=await f.run({isSuppressed:async()=>true});
 assert.equal(f.sends(),0);assert.equal(r.externalCalls,0);assert.equal(f.row.status,'DEAD_LETTER');assert.equal(f.row.error,'CONTACT_SUPPRESSED');assert.equal(r.deadLetters,1);
});
test('accepted send records receipt; ambiguous timeout remains held across subsequent sweeps',async()=>{
 const f=fixture(),r=await f.run();assert.equal(r.created,1);assert.equal(r.externalCalls,1);assert.equal(f.row.receipt,'SM-test');assert.equal(f.row.status,'SENT');assert.equal(r.deliveryConfirmed,false);
 const g=fixture();const held=await g.run({sendSms:async()=>{throw Object.assign(Error('network timeout'),{code:'ETIMEDOUT'});}});
 assert.equal(held.ambiguous,1);assert.equal(g.row.status,'AMBIGUOUS_HOLD');const again=await g.run();assert.equal(again.externalCalls,0);assert.equal(g.sends(),0);
});
test('unverified authorization cannot send',async()=>{
 const f=fixture();const r=await f.run({authorize:async()=>false});assert.equal(r.externalCalls,0);assert.equal(f.row.status,'DEAD_LETTER');
});
