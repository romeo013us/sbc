'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const consent=require('../enterprise/sbc-ai-voice-consent-v1.cjs');
const phone='+13055550147',tenantId=7;
function poolFixture(){
 const events=[];
 const conn={async query(sql,args){
  if(sql.includes('GET_LOCK')){events.push('lock');return [[{acquired:1}]];}
  if(sql.includes('RELEASE_LOCK')){events.push('unlock');return [[{released:1}]];}
  if(sql.startsWith('INSERT INTO sbc_ai_voice_consent_ledger')){
   events.push('insert');assert.equal(args[0],tenantId);assert.equal(args[2],phone);
   return [{affectedRows:1}];
  }
  throw Error('unexpected SQL '+sql);
 },async beginTransaction(){events.push('begin');},async commit(){events.push('commit');},
 async rollback(){events.push('rollback');},release(){events.push('release');}};
 return {events,pool:{getConnection:async()=>conn}};
}
test('AI voice grant requires explicit text, version, source and valid tenant/phone',async()=>{
 const f=poolFixture();
 await assert.rejects(consent.record({pool:f.pool,tenantId,phone,granted:true,source:'web_form'}),/AI_VOICE_CONSENT_EVIDENCE_REQUIRED/);
 assert.deepEqual(f.events,[]);
});
test('AI voice grant appends a scoped, evidenced ledger event under the dial lock',async()=>{
 const f=poolFixture();
 const out=await consent.record({pool:f.pool,tenantId,contactId:'a1',phone,granted:true,
  source:'web_form',consentText:'I agree to receive AI-generated sales calls from Successful By Choice.',
  consentVersion:'v1',evidenceReference:'form-submission-123',actorId:'owner-1'});
 assert.equal(out.eventType,'GRANTED');
 assert.deepEqual(f.events,['lock','begin','insert','commit','unlock','release']);
});
test('AI voice revocation appends a durable revocation event under the same lock',async()=>{
 const f=poolFixture();
 const out=await consent.record({pool:f.pool,tenantId,contactId:'a1',phone,granted:false,
  source:'customer_request',consentText:'Customer withdrew permission.',actorId:'owner-1'});
 assert.equal(out.eventType,'REVOKED');
 assert.deepEqual(f.events,['lock','begin','insert','commit','unlock','release']);
});
test('AI voice consent refuses missing database connections',async()=>{
 await assert.rejects(consent.record({tenantId,phone,granted:true,source:'web_form',
  consentText:'I agree to receive AI-generated sales calls from Successful By Choice.',consentVersion:'v1'}),
  /AI_VOICE_CONSENT_STORAGE_UNAVAILABLE/);
});
