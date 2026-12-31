'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const registry=require('../enterprise/sbc-ai-voice-session-registry-v1.cjs');

function fixture({row={id:'session-1',tenant_id:9,contact_id:'c-1',phone:'+13055550123',idempotency_key:'idem-1',twilio_call_sid:'CA123',status:'CANCEL_REQUESTED',attempt_count:0}}={}){
 const calls=[];
 const conn={
  async execute(sql,args=[]){calls.push({sql,args});return [{affectedRows:1,insertId:7}];},
  async query(sql,args=[]){calls.push({sql,args});return [[row]];},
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
 assert.match(f.calls[1].sql,/WHERE tenant_id=\? AND idempotency_key=\?/);
 assert.equal(out.status,'CANCEL_REQUESTED');
});

test('session registry rejects an idempotency key reused for a different session or phone',async()=>{
 const f=fixture({row:{id:'other-session',tenant_id:9,contact_id:'c-1',phone:'+13055550123',idempotency_key:'idem-1'}});
 const r=registry.createSessionRegistry({pool:f.pool});
 await assert.rejects(r.createPending({id:'session-1',tenantId:9,contactId:'c-1',phone:'+13055550123',idempotencyKey:'idem-1'}),/AI_VOICE_SESSION_IDEMPOTENCY_CONFLICT/);
});
test('provider completion update requires tenant and provider SID together',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.markEnded({tenantId:9,twilioCallSid:'CA123',status:'COMPLETED'});
 assert.equal(out.updated,true);
 assert.match(f.calls[0].sql,/WHERE tenant_id=\? AND twilio_call_sid=\?/);
 assert.deepEqual(f.calls[0].args,['COMPLETED',9,'CA123']);
});
test('session registry attaches provider SID without clearing an earlier cancellation request',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.attachTwilioSid({id:'session-1',tenantId:9,twilioCallSid:'CA123'});
 assert.equal(out.attached,true);
 assert.match(f.calls[0].sql,/cancellation_requested/);
 assert.match(f.calls[0].sql,/tenant_id/);
});

test('provider-confirmed termination closes a cancellation-requested session within tenant scope',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.markProviderTerminated({tenantId:9,twilioCallSid:'CA123',providerStatus:'COMPLETED'});
 assert.equal(out.updated,true);
 assert.match(f.calls[0].sql,/SET status='CANCELLED'/);
 assert.match(f.calls[0].sql,/tenant_id=\? AND twilio_call_sid=\?/);
 assert.match(f.calls[0].sql,/cancellation_requested=1/);
 assert.deepEqual(f.calls[0].args,['COMPLETED',9,'CA123']);
});
test('failed Twilio origination transitions an unstarted session to FAILED',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.markFailed({id:'session-1',tenantId:9,error:'Twilio request failed'});
 assert.equal(out.updated,true);
 assert.match(f.calls[0].sql,/SET status='FAILED'/);
 assert.match(f.calls[0].sql,/twilio_call_sid IS NULL/);
 assert.deepEqual(f.calls[0].args,['Twilio request failed','session-1',9]);
});
test('provider SID attach reports a cancellation that arrived during origination',async()=>{
 const f=fixture({row:{cancellation_requested:1,status:'CANCEL_REQUESTED'}});
 const r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.attachTwilioSid({id:'session-1',tenantId:9,twilioCallSid:'CA123'});
 assert.equal(out.attached,true);
 assert.equal(out.cancellationRequested,true);
 assert.equal(out.status,'CANCEL_REQUESTED');
 assert.match(f.calls[1].sql,/cancellation_requested/);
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

test('revocation preserves a live cancellation lease while queueing unclaimed sessions',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 await r.requestCancellation({tenantId:9,phone:'+13055550123',reason:'CONSENT_REVOKED'});
 assert.match(f.calls[0].sql,/status=CASE WHEN status='CANCEL_IN_PROGRESS' AND lease_until>UTC_TIMESTAMP\(6\) THEN 'CANCEL_IN_PROGRESS' ELSE 'CANCEL_REQUESTED' END/);
 assert.match(f.calls[0].sql,/cancellation_requested=1/);
});
test('cancellation worker claims work with a bounded lease and retry counter',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const rows=await r.claimCancellationBatch({workerId:'worker-1',limit:5,leaseSeconds:30});
 assert.equal(rows.length,1);
 assert.equal(f.calls[0].kind,'begin');
 assert.match(f.calls[1].sql,/FOR UPDATE SKIP LOCKED/);
 assert.match(f.calls[1].sql,/twilio_call_sid IS NOT NULL/);
 assert.match(f.calls[2].sql,/attempt_count=attempt_count\+1/);
 assert.match(f.calls[2].sql,/lease_token/);
});

test('session registry refuses missing pool and invalid tenant scope',async()=>{
 const r=registry.createSessionRegistry({pool:null});
 await assert.rejects(r.requestCancellation({tenantId:0,phone:'+13055550123'}),/TENANT_CONTEXT_REQUIRED/);
 await assert.rejects(r.createPending({id:'s',tenantId:9,phone:'+13055550123',idempotencyKey:'idem-s'}),/AI_VOICE_SESSION_DATABASE_UNAVAILABLE/);
});

test('Twilio status reconciliation is tenant, session, and Call SID scoped',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.reconcileProviderStatus({id:'session-1',tenantId:9,twilioCallSid:'CA123',status:'in-progress'});
 assert.equal(out.updated,true);
 assert.equal(out.terminal,false);
 assert.ok(f.calls[0].sql.includes("WHERE id=? AND tenant_id=? AND (twilio_call_sid IS NULL OR twilio_call_sid=?) AND status NOT IN ('FAILED','CANCELLED','ENDED')"));
 assert.deepEqual(f.calls[0].args.slice(-3),['session-1',9,'CA123']);
 assert.match(f.calls[0].sql,/status NOT IN \('FAILED','CANCELLED','ENDED'\)/);
});
test('terminal Twilio callback closes a revoked session as CANCELLED',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.reconcileProviderStatus({id:'session-1',tenantId:9,twilioCallSid:'CA123',status:'completed'});
 assert.equal(out.terminal,true);
 assert.match(f.calls[0].sql,/IF\(cancellation_requested=1,'CANCELLED','ENDED'\)/);
 assert.match(f.calls[0].sql,/cancelled_at/);
});
test('Twilio status reconciliation rejects unsupported provider states',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 await assert.rejects(r.reconcileProviderStatus({id:'session-1',tenantId:9,twilioCallSid:'CA123',status:'mystery'}),/UNSUPPORTED_TWILIO_CALL_STATUS/);
 assert.equal(f.calls.length,0);
});

test('duplicate terminal provider callback is acknowledged without reopening the session',async()=>{
 const calls=[];
 const conn={
  async execute(sql,args=[]){calls.push({sql,args});return [{affectedRows:0}];},
  async query(sql,args=[]){calls.push({sql,args});return [[{status:'CANCELLED'}]];},
  release(){}
 };
 const r=registry.createSessionRegistry({pool:{getConnection:async()=>conn}});
 const out=await r.reconcileProviderStatus({id:'session-1',tenantId:9,twilioCallSid:'CA123',status:'completed'});
 assert.equal(out.updated,false);
 assert.equal(out.alreadyFinal,true);
 assert.match(calls[1].sql,/WHERE id=\? AND tenant_id=\? AND twilio_call_sid=\?/);
 assert.deepEqual(calls[1].args,['session-1',9,'CA123']);
});

test('Realtime session correlation is tenant, session, and Twilio SID scoped',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.attachRealtimeSession({id:'session-1',tenantId:9,twilioCallSid:'CA123',realtimeSessionId:'sess_abc123'});
 assert.equal(out.updated,true);
 assert.match(f.calls[0].sql,/SET realtime_session_id=/);
 assert.match(f.calls[0].sql,/WHERE id=\? AND tenant_id=\? AND twilio_call_sid=\?/);
 assert.deepEqual(f.calls[0].args,['sess_abc123','session-1',9,'CA123','sess_abc123']);
});

test('Twilio SID attachment is idempotent when a signed status callback arrived first',async()=>{
 const f=fixture({row:{cancellation_requested:0,status:'RINGING'}});
 const r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.attachTwilioSid({id:'session-1',tenantId:9,twilioCallSid:'CA123'});
 assert.equal(out.attached,true);
 assert.ok(f.calls[0].sql.includes("status IN ('PENDING','ORIGINATION_UNKNOWN','INITIATED','RINGING','IN_PROGRESS','CANCEL_REQUESTED','CANCEL_IN_PROGRESS','ENDED','CANCELLED')"));
 assert.ok(f.calls[0].sql.includes("status=CASE WHEN status IN ('ENDED','CANCELLED','FAILED') THEN status WHEN cancellation_requested=1 THEN 'CANCEL_REQUESTED' WHEN status='PENDING' THEN 'INITIATED' ELSE status END"));
});

test('terminal status callback before SID attach is preserved and does not request a second cancel',async()=>{
 const f=fixture({row:{cancellation_requested:1,status:'CANCELLED'}});
 const r=registry.createSessionRegistry({pool:f.pool});
 const out=await r.attachTwilioSid({id:'session-1',tenantId:9,twilioCallSid:'CA123'});
 assert.equal(out.attached,true);
 assert.equal(out.cancellationRequested,false);
 assert.equal(out.status,'CANCELLED');
 assert.match(f.calls[0].sql,/status IN \('PENDING','ORIGINATION_UNKNOWN','INITIATED','RINGING','IN_PROGRESS','CANCEL_REQUESTED','CANCEL_IN_PROGRESS','ENDED','CANCELLED'\)/);
 assert.match(f.calls[0].sql,/WHEN status IN \('ENDED','CANCELLED','FAILED'\) THEN status/);
});

test('direct provider termination cannot mark cancellation without a terminal status',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 await assert.rejects(r.markProviderTerminated({tenantId:9,twilioCallSid:'CA123',providerStatus:'in-progress'}),/TWILIO_TERMINAL_STATUS_REQUIRED/);
 assert.equal(f.calls.length,0);
});

test('leased cancellation completion rejects nonterminal provider state',async()=>{
 const f=fixture(),r=registry.createSessionRegistry({pool:f.pool});
 await assert.rejects(r.markCancelled({id:'session-1',tenantId:9,leaseToken:'lease',providerStatus:'in-progress'}),/TWILIO_TERMINAL_STATUS_REQUIRED/);
 assert.equal(f.calls.length,0);
});
