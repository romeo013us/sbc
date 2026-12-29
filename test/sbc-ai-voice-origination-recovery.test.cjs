'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createSessionRegistry}=require('../enterprise/sbc-ai-voice-session-registry-v1.cjs');

test('ambiguous Twilio origination is durably marked for reconciliation, never falsely failed',async()=>{
 const calls=[];
 const conn={
  async execute(sql,args=[]){calls.push({sql,args});return [{affectedRows:1}];},
  release(){}
 };
 const registry=createSessionRegistry({pool:{getConnection:async()=>conn}});
 const result=await registry.markOriginationUnknown({id:'session-unknown',tenantId:17,error:'request timeout'});
 assert.equal(result.updated,true);
 assert.match(calls[0].sql,/status='ORIGINATION_UNKNOWN'/);
 assert.match(calls[0].sql,/status='PENDING'/);
 assert.match(calls[0].sql,/twilio_call_sid IS NULL/);
 assert.deepEqual(calls[0].args,['request timeout','session-unknown',17]);
});

test('late signed provider callback can resolve an ambiguous origination session',async()=>{
 const calls=[];
 const conn={
  async execute(sql,args=[]){calls.push({sql,args});return [{affectedRows:1}];},
  async query(sql,args=[]){calls.push({sql,args});return [[]];},
  release(){}
 };
 const registry=createSessionRegistry({pool:{getConnection:async()=>conn}});
 const result=await registry.reconcileProviderStatus({id:'session-unknown',tenantId:17,twilioCallSid:'CA'+'a'.repeat(32),status:'ringing'});
 assert.equal(result.updated,true);
 assert.match(calls[0].sql,/twilio_call_sid=COALESCE\(twilio_call_sid,\?\)/);
 assert.match(calls[0].sql,/status NOT IN \('FAILED','CANCELLED','ENDED'\)/);
});
