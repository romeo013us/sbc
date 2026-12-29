'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAiVoiceCancellationWorker } = require('../enterprise/sbc-ai-voice-cancellation-worker-v1.cjs');

const sid='CA'+'a'.repeat(32);

test('cancellation worker claims a lease, requests provider termination, then commits cancellation',async()=>{
 const calls=[];
 const registry={
  async claimCancellationBatch(args){calls.push(['claim',args]);return [{id:'s1',tenant_id:7,twilio_call_sid:sid,attempt_count:1,leaseToken:'lease-1'}];},
  async markCancelled(args){calls.push(['cancelled',args]);return {updated:true};},
  async markCancellationRetry(args){calls.push(['retry',args]);return {updated:true};}
 };
 let request;
 const worker=createAiVoiceCancellationWorker({pool:{getConnection(){}},accountSid:'AC'+ 'b'.repeat(32),authToken:'secret',registry,fetchImpl:async(url,opts)=>{request={url,opts};return {ok:true,status:200,json:async()=>({status:'completed'})};}});
 const out=await worker.pulse();
 assert.deepEqual(out,{processed:1,cancelled:1,retried:0,exhausted:0});
 assert.match(request.url,new RegExp(sid));
 assert.equal(request.opts.method,'POST');
 assert.equal(String(request.opts.body),'Status=completed');
 assert.equal(calls[0][0],'claim');
 assert.equal(calls[1][0],'cancelled');
 assert.equal(calls[1][1].leaseToken,'lease-1');
 assert.equal(calls[1][1].providerStatus,'COMPLETED');
 await worker.stop();
});

test('provider failure is persisted as a bounded retry and does not mark the call cancelled',async()=>{
 const calls=[];
 const registry={
  async claimCancellationBatch(){return [{id:'s2',tenant_id:8,twilio_call_sid:sid,attempt_count:2,leaseToken:'lease-2'}];},
  async markCancelled(){throw new Error('must_not_cancel');},
  async markCancellationRetry(args){calls.push(args);return {updated:true};}
 };
 const worker=createAiVoiceCancellationWorker({pool:{getConnection(){}},accountSid:'AC'+'c'.repeat(32),authToken:'secret',registry,fetchImpl:async()=>({ok:false,status:503})});
 const out=await worker.pulse();
 assert.equal(out.retried,1);
 assert.equal(calls.length,1);
 assert.equal(calls[0].id,'s2');
 assert.equal(calls[0].leaseToken,'lease-2');
 assert.match(calls[0].error,/TWILIO_CANCEL_HTTP_503/);
 assert.ok(calls[0].retrySeconds>=5);
 await worker.stop();
});

test('retry limit stops further provider requests and leaves a delayed reconciliation item',async()=>{
 let providerCalls=0, retry;
 const registry={
  async claimCancellationBatch(){return [{id:'s3',tenant_id:8,twilio_call_sid:sid,attempt_count:13,leaseToken:'lease-3'}];},
  async markCancelled(){throw new Error('must_not_cancel');},
  async markCancellationRetry(args){retry=args;return {updated:true};}
 };
 const worker=createAiVoiceCancellationWorker({pool:{getConnection(){}},accountSid:'AC'+'d'.repeat(32),authToken:'secret',registry,fetchImpl:async()=>{providerCalls++;return {ok:true,status:200,json:async()=>({status:'completed'})};}});
 const out=await worker.pulse();
 assert.equal(providerCalls,0);
 assert.equal(out.exhausted,1);
 assert.equal(retry.retrySeconds,900);
 assert.match(retry.error,/manual provider reconciliation required/);
 await worker.stop();
});

test('worker rejects malformed provider SID before issuing an HTTP request',async()=>{
 let providerCalls=0;
 const registry={
  async claimCancellationBatch(){return [{id:'s4',tenant_id:8,twilio_call_sid:'bad',attempt_count:1,leaseToken:'lease-4'}];},
  async markCancelled(){throw new Error('must_not_cancel');},
  async markCancellationRetry(args){assert.match(args.error,/INVALID_TWILIO_CALL_SID/);return {updated:true};}
 };
 const worker=createAiVoiceCancellationWorker({pool:{getConnection(){}},accountSid:'AC'+'e'.repeat(32),authToken:'secret',registry,fetchImpl:async()=>{providerCalls++;return {ok:true,status:200};}});
 const out=await worker.pulse();
 assert.equal(providerCalls,0);
 assert.equal(out.retried,1);
 await worker.stop();
});

test('HTTP success without terminal Twilio call status is not treated as cancellation success',async()=>{
 const calls=[];
 const registry={
  async claimCancellationBatch(){return [{id:'s5',tenant_id:8,twilio_call_sid:sid,attempt_count:1,leaseToken:'lease-5'}];},
  async markCancelled(){throw new Error('must_not_cancel');},
  async markCancellationRetry(args){calls.push(args);return {updated:true};}
 };
 const worker=createAiVoiceCancellationWorker({pool:{getConnection(){}},accountSid:'AC'+'f'.repeat(32),authToken:'secret',registry,fetchImpl:async()=>({ok:true,status:200,json:async()=>({status:'in-progress'})})});
 const out=await worker.pulse();
 assert.equal(out.cancelled,0);
 assert.equal(out.retried,1);
 assert.match(calls[0].error,/TWILIO_CANCEL_NOT_PROVIDER_CONFIRMED/);
 await worker.stop();
});
