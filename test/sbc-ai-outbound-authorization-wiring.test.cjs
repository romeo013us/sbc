'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('Twilio AI dispatch runs the database authorization gate before creating a call',()=>{
 const source=read('routes/v5611-closer.js');
 const start=source.indexOf('const dispatchCall=async');
 const end=source.indexOf('global.__SBC_ELITE_CLOSER_DISPATCH_CALL=dispatchCall',start);
 const dispatch=source.slice(start,end);
 assert.ok(start>=0&&end>start,'dispatchCall must exist');
 assert.ok(dispatch.includes('dialPolicy.check(conn,tenant,normalizedPhone'));
 assert.ok(dispatch.includes('requireAiVoiceConsent:true'));
 assert.ok(dispatch.indexOf('dialPolicy.check(')<dispatch.indexOf("fetch(`https://api.twilio.com/"));
 assert.ok(dispatch.includes('dialPolicy.withLock('),'authorization and Twilio origination must share the dial lock');
});
test('Realtime bridge revalidates tenant, suppression, kill switches and AI voice consent before socket creation',()=>{
 const source=read('enterprise/sbc-ai-sales-voice-v5611.js');
 const start=source.indexOf('async handle(');
 const end=source.indexOf('const ai=new WebSocket',start);
 const handle=source.slice(start,end);
 assert.ok(handle.includes('ticketRecord.tenantId'));
 assert.ok(handle.includes('dialPolicy.check('));
 assert.ok(handle.includes('requireAiVoiceConsent:true'));
 assert.ok(handle.indexOf('dialPolicy.check(')<end-start);
});
test('in-memory CRM consent flags and owner_review cannot authorize AI voice',()=>{
 const source=read('enterprise/sbc-revenue-closer-v5611.js');
 assert.ok(!source.includes('customer.aiCallConsent'));
 assert.ok(!source.includes('customer.callConsent'));
 assert.ok(!source.includes('customer.consentToCall'));
 assert.ok(source.includes('options.voiceConsentVerified===true || options.candidateOnly===true'));
 const supervisor=read('server.js');
 assert.ok(supervisor.includes("candidateOnly:true"),'candidate discovery must not rely on CRM consent flags');
 assert.ok(source.includes('AI_CALL_CONSENT_REQUIRES_DATABASE_AUTHORIZATION'));
 assert.ok(source.includes('const strict=true;'));
 assert.ok(!source.includes("toLowerCase()!=='owner_review'"));
});
test('the consent endpoint records AI-voice consent separately from general marketing consent',()=>{
 const source=read('server.js');
 const route=source.slice(source.indexOf("app.post('/api/money-machine-2/consent'"),source.indexOf("const SBC_PRIVATE_PREVIEW_EDGE"));
 assert.ok(route.includes("sbc-ai-voice-consent-v1.cjs"));
 assert.ok(route.includes('aiVoiceConsent'));
 assert.ok(route.includes('consentVersion'));
 assert.ok(route.includes('source:b.aiVoiceConsentSource'));
});
test('automatic dispatch uses the same guarded dispatchCall entry point',()=>{
 const source=read('server.js');
 assert.ok(source.includes('global.__SBC_ELITE_CLOSER_DISPATCH_CALL(q.leadId,1)'));
 const route=read('routes/v5611-closer.js');
 assert.ok(route.includes('global.__SBC_ELITE_CLOSER_DISPATCH_CALL=dispatchCall'));
});

test('AI voice-only consent changes do not overwrite general marketing consent or suppression',()=>{
 const source=read('server.js');
 const start=source.indexOf("app.post('/api/money-machine-2/consent'");
 const end=source.indexOf("const SBC_PRIVATE_PREVIEW_EDGE",start);
 const route=source.slice(start,end);
 assert.ok(start>=0&&end>start,'consent endpoint must exist');
 assert.ok(route.includes('const hasMarketing=Object.prototype.hasOwnProperty.call(b,\'hasMarketingConsent\')'));
 assert.ok(route.includes('const hasSuppression=Object.prototype.hasOwnProperty.call(b,\'suppressed\')'));
 assert.ok(route.includes('if(mysqlPool&&(hasMarketing||hasSuppression))'),
  'legacy marketing registry must not be touched for an AI-voice-only update');
 assert.ok(route.includes('suppressed=IF(?,VALUES(suppressed),suppressed)'),
  'omitting the suppression field must preserve the existing suppression state');
 assert.ok(route.includes('has_marketing_consent=IF(?,VALUES(has_marketing_consent),has_marketing_consent)'),
  'omitting the marketing field must preserve the existing marketing-consent state');
});

test('AI call origination persists a pending session before Twilio and handles revoke race after SID attach',()=>{
 const source=read('routes/v5611-closer.js');
 const start=source.indexOf('const dispatchCall=async');
 const end=source.indexOf('global.__SBC_ELITE_CLOSER_DISPATCH_CALL=dispatchCall',start);
 const dispatch=source.slice(start,end);
 const pending=dispatch.indexOf('sessionRegistry.createPending(');
 const provider=dispatch.indexOf('Calls.json');
 const attach=dispatch.indexOf('sessionRegistry.attachTwilioSid(');
 assert.ok(pending>=0&&provider>pending,'durable PENDING row must precede provider origination');
 assert.ok(attach>provider,'Twilio SID must be attached after provider creation');
 assert.ok(dispatch.includes('sessionRegistry.markFailed('),'failed provider origination must finalize its pending row');
 assert.ok(dispatch.includes('TWILIO_ORIGINATION_OUTCOME_UNKNOWN_SESSION_REQUIRES_RECONCILIATION'),'ambiguous provider outcomes must remain durable for reconciliation');
 assert.ok(dispatch.includes('definitiveRejection'),'only definitive provider rejection may mark a session FAILED');
 assert.ok(dispatch.includes('attached.cancellationRequested'),'revocation during provider origination must be detected');
 assert.ok(dispatch.includes('sessionRegistry.markProviderTerminated('),'provider-confirmed termination must be persisted');
});

test('Twilio callback route acknowledges already-final sessions before mutating in-memory state',()=>{
 const route=read('routes/v5611-closer.js');
 const start=route.indexOf("app.post('/api/v5611/closer/twilio/status'");
 const end=route.indexOf("app.post('/api/v5611/closer/call-outcome'",start);
 const callback=route.slice(start,end);
 const finalGuard=callback.indexOf("if(reconciled.alreadyFinal)return res.type('text/xml').send('<Response></Response>');");
 const memoryMutation=callback.indexOf("session.status=status.toUpperCase()");
 assert.ok(finalGuard>=0);
 assert.ok(memoryMutation>finalGuard);
});

test('Twilio signature validation rejects malformed signature lengths without throwing',()=>{
 const source=read('routes/v5611-closer.js');
 assert.ok(source.includes('expectedBytes.length===providedBytes.length&&crypto.timingSafeEqual(expectedBytes,providedBytes)'));
});

test('AI voice consent revocation enqueues tenant-and-phone scoped cancellation work',()=>{
 const source=read('server.js');
 const start=source.indexOf("app.post('/api/money-machine-2/consent'");
 const end=source.indexOf("const SBC_PRIVATE_PREVIEW_EDGE",start);
 const route=source.slice(start,end);
 const record=route.indexOf("require('./enterprise/sbc-ai-voice-consent-v1.cjs').record(");
 const revoke=route.indexOf('requestCancellation(');
 assert.ok(record>=0,'AI voice consent must be recorded first');
 assert.ok(revoke>record,'revocation must enqueue cancellation only after the durable ledger event');
 assert.match(route,/b\.aiVoiceConsent===false/,'only an explicit revoke should enqueue cancellation');
 assert.match(route,/tenantId,phone:consentEvent\.phone/,'cancellation must use the normalized ledger phone and authenticated tenant');
});
