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
