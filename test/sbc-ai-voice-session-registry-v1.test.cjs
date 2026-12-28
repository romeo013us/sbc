'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const registry=require('../enterprise/sbc-ai-voice-session-registry-v1.cjs');

function fixture(){
 const calls=[];
 const conn={
  async execute(sql,args=[]){calls.push({sql,args});return [{affectedRows:1,insertId:7}];},
  async query(sql,args=[]){calls.push({sql,args});return [[{id:'session-1',tenant_id:9,phone:'+13055550123',twilio_call_sid:'CA123',status:'CANCEL_REQUESTED',attempt_count:0}]];},
  async beginTransaction(){calls.push({kind:'begin'});},
  async commit(){calls.push({kind:'commit'});},
  async rollback(){calls.push({kind:'rollback'});},
  release(){calls.push({kind:'release'});}
 };
 return {calls,pool:{getConnection:async()=>conn}};
}

test('session registry creates an idempotent pending record before Twilio origination',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.createPending({id:'session-1',tenantId:9,contactId:'c-1',phone:'+13055550123',idempotencyKey:'idem-1'});
 assert.equal(out.id,'session-1');
 assert.match(f.calls[0].sql,/INSERT INTO sbc_ai_voice_call_sessions/);
 assert.match(f.calls[0].sql,/ON DUPLICATE KEY/);
 assert.equal(f.calls[0].args[0],'session-1');
});

test('session registry attaches provider SID without clearing an earlier cancellation request',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.attachTwilioSid({id:'session-1',tenantId:9,twilioCallSid:'CA123'});
 assert.equal(out.attached,true);
 assert.match(f.calls[0].sql,/cancellation_requested/);
 assert.match(f.calls[0].sql,/tenant_id/);
});

test('revocation marks pending and active sessions for cancellation by tenant and phone',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.requestCancellation({tenantId:9,phone:'+13055550123',reason:'CONSENT_REVOKED'});
 assert.equal(out.requested,true);
 assert.match(f.calls[0].sql,/UPDATE sbc_ai_voice_call_sessions/);
 assert.match(f.calls[0].sql,/cancellation_requested=1/);
 assert.match(f.calls[0].sql,/tenant_id=\?/);
 assert.match(f.calls[0].sql,/phone=\?/);
});

test('cancellation worker claims work with a bounded lease and retry counter',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const rows=await r.claimCancellationBatch({workerId:'worker-1',limit:5,leaseSeconds:30});
 assert.equal(rows.length,1);
 assert.equal(f.calls[0].kind,'begin');
 assert.match(f.calls[1].sql,/FOR UPDATE SKIP LOCKED/);
 assert.match(f.calls[1].sql,/attempt_count=attempt_count\+1/);
 assert.match(f.calls[2].sql,/lease_token/);
});

test('session registry refuses missing pool and invalid tenant scope',async()=>{
 const r=registry.createSessionRegistry({pool:null});
 await assert.rejects(r.requestCancellation({tenantId:0,phone:'+13055550123'}),/TENANT_CONTEXT_REQUIRED/);
 await assert.rejects(r.createPending({id:'s',tenantId:9,phone:'+13055550123',idempotencyKey:'idem-s'}),/AI_VOICE_SESSION_DATABASE_UNAVAILABLE/);
});
