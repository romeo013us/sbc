'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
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
 assert.match(calls[0].sql,/ELSE 'ORIGINATION_UNKNOWN'/);
 assert.ok(calls[0].sql.includes("status IN ('PENDING','CANCEL_REQUESTED')"));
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

test('dispatcher does not treat a malformed successful Twilio response as a confirmed origination',()=>{
 const route=fs.readFileSync(require.resolve('../routes/v5611-closer.js'),'utf8');
 assert.ok(route.includes("if(!/^CA[0-9a-f]{32}$/i.test(providerSid))"));
 assert.match(route,/markOriginationUnknown\(/);
});

test('callback-first race is recognized when the origination request later times out',async()=>{
 const calls=[];
 const conn={
  async execute(sql,args=[]){calls.push({sql,args});return [{affectedRows:0}];},
  async query(sql,args=[]){calls.push({sql,args});return [[{status:'RINGING',twilio_call_sid:'CA'+'b'.repeat(32)}]];},
  release(){}
 };
 const registry=createSessionRegistry({pool:{getConnection:async()=>conn}});
 const result=await registry.markOriginationUnknown({id:'session-unknown',tenantId:17,error:'request timed out after callback'});
 assert.equal(result.alreadyReconciled,true);
 assert.equal(result.twilioCallSid,'CA'+'b'.repeat(32));
 assert.equal(result.status,'RINGING');
});

test('callback-first timeout continuation is not followed by an unconditional throw',()=>{
 const route=fs.readFileSync(require.resolve('../routes/v5611-closer.js'),'utf8');
 const start=route.indexOf('if(marked.alreadyReconciled&&marked.twilioCallSid)');
 const end=route.indexOf('const providerSid=String(j.sid||\'\')',start);
 assert.ok(start>=0&&end>start);
 assert.doesNotMatch(route.slice(start,end),/throw error;/);
});
test('malformed successful response can use an already callback-bound provider SID',()=>{
 const route=fs.readFileSync(require.resolve('../routes/v5611-closer.js'),'utf8');
 const start=route.indexOf('let providerSid=String(j.sid||\'\')');
 const end=route.indexOf('const attached=await sessionRegistry.attachTwilioSid',start);
 assert.ok(start>=0&&end>start);
 const branch=route.slice(start,end);
 assert.match(branch,/marked\.alreadyReconciled&&marked\.twilioCallSid/);
 assert.match(branch,/j=\{\.\.\.\(j\|\|\{\}\),sid:providerSid\}/);
});
