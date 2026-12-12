'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const mq=require('../enterprise/v56140-monetization-queue.js');
const fault=code=>Object.assign(Error(code),{code});
function fixture(errors,{closeOnError=false}={}){
 let writable=true,updates=0,reads=0,handlerCalls=0;
 const pool={async query(sql){
  if(sql.startsWith('CREATE TABLE'))return [{}];
  if(sql.includes("last_error='EXPIRED_CLAIM_REVIEW'")){
   updates++;const e=errors.shift();if(e){if(closeOnError)writable=false;throw fault(e);}return [{affectedRows:1}];
  }
  if(sql.startsWith('SELECT id,tenant_id,attempts')){reads++;return [[]];}
  throw Error('UNEXPECTED_SQL');
 }};
 mq.configure(async()=>{handlerCalls++;throw Error('UNEXPECTED_HANDLER');},{canWrite:()=>writable});
 return {pool,stats:()=>({updates,reads,handlerCalls})};
}
test('expired claim recovery retries a confirmed deadlock and still scans queued jobs',async()=>{
 const f=fixture(['ER_LOCK_DEADLOCK']);await mq.recover(f.pool);
 assert.deepEqual(f.stats(),{updates:2,reads:1,handlerCalls:0});
});
test('ambiguous connection failure and lock wait are not replayed',async()=>{
 for(const code of ['ECONNRESET','ER_LOCK_WAIT_TIMEOUT','SBC_MYSQL_AMBIGUOUS_WRITE']){
  const f=fixture([code]);await assert.rejects(mq.recover(f.pool),{code});assert.deepEqual(f.stats(),{updates:1,reads:0,handlerCalls:0});
 }
});
test('writer closure prevents deadlock retry',async()=>{
 const f=fixture(['ER_LOCK_DEADLOCK'],{closeOnError:true});await assert.rejects(mq.recover(f.pool),/BILLING_WRITER_UNAVAILABLE/);
 assert.deepEqual(f.stats(),{updates:1,reads:0,handlerCalls:0});
});
test('deadlock retry has a bounded budget',async()=>{
 const f=fixture(Array(5).fill('ER_LOCK_DEADLOCK'));await assert.rejects(mq.recover(f.pool),{code:'ER_LOCK_DEADLOCK'});
 assert.deepEqual(f.stats(),{updates:4,reads:0,handlerCalls:0});
});
