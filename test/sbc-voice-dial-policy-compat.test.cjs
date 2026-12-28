'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const policy=require('../enterprise/sbc-voice-dial-policy.cjs');
const target='+13055550147', tenant=7;
const account={id:'a1',tenant_id:tenant,phone:'3055550147',status:'Lead',assigned_to:'m1'};
function fixture({legacy=false,blocked=false,overflow=false,missing=false}={}){
 return {async query(sql,p){
  if(sql.includes('REGEXP_REPLACE')&&legacy)throw Object.assign(Error('unsupported function'),{code:'ER_SP_DOES_NOT_EXIST',errno:1305});
  if(sql.includes('FROM sbc_revenue_control'))return [[{global_kill:0,outbound_kill:0,sales_kill:0}]];
  if(sql.includes('FROM sbc_customers'))return [overflow&& !sql.includes('REGEXP_REPLACE')?Array.from({length:10001},()=>account):[account]];
  if(sql.includes('FROM sbc_lead_consent_registry')){
   if(missing)throw Object.assign(Error('unavailable'),{code:'ER_NO_SUCH_TABLE',errno:1146});
   if(sql.includes('REGEXP_REPLACE'))return [blocked?[{id:'s1'}]:[]];
   if(sql.includes('contact_id IN'))return [[]];
   return [blocked?[{id:'s1',phone:'(305) 555-0147'}]:[]];
  }
  if(sql.includes('FROM sbc_revenue_touch_suppression'))return [[]];
  if(sql.includes('FROM sbc_activities'))return [[]];
  throw Error('unexpected query');
 }};
}
test('assigned CRM calling works on a server without REGEXP_REPLACE',async()=>{
 await policy.check(fixture({legacy:true}),tenant,target,{customerId:'a1'});
});
test('fallback still denies a suppressed phone with punctuation',async()=>{
 await assert.rejects(policy.check(fixture({legacy:true,blocked:true}),tenant,target,{customerId:'a1'}),/DNC_PHONE_SUPPRESSED/);
});
test('fallback refuses an incomplete tenant scan',async()=>{
 await assert.rejects(policy.check(fixture({legacy:true,overflow:true}),tenant,target,{customerId:'a1'}),/DNC_PHONE_CHECK_INCOMPLETE/);
});
test('missing consent storage fails closed rather than assuming no opt-out',async()=>{
 await assert.rejects(policy.check(fixture({missing:true}),tenant,target,{customerId:'a1'}),/unavailable/);
});
test('normal supported database still honors phone suppression',async()=>{
 await assert.rejects(policy.check(fixture({blocked:true}),tenant,target,{customerId:'a1'}),/DNC_PHONE_SUPPRESSED/);
});
const foundation='30.4.0-enterprise-foundation';
const registryMigration='20261006_002_v570_money_machine_2.sql';
const am={customerId:'a1',interactive:true};
function layout({history=[{version:foundation}],missingLedger=false,peer=false,denied=false,legacyOptout=false,
                 coreTenant=tenant,returned=false,allMissing=false}={}){
 const base=fixture({missing:true});
 const missing=()=>{throw Object.assign(Error('unavailable'),{code:'ER_NO_SUCH_TABLE',errno:1146});};
 let ledgerReads=0;
 return {get reads(){return ledgerReads;},async query(sql,args){
  assert.match(sql,/^SELECT /);
  assert.doesNotMatch(sql,/information_schema/i);
  if(sql.includes('FROM sbc_schema_migrations')){
   if(denied)throw Object.assign(Error('access denied'),{code:'ER_TABLEACCESS_DENIED_ERROR'});
   if(missingLedger)return missing();
   if(sql.endsWith('LIMIT 0'))return [[],Object.keys(history[0]||{version:null}).map(name=>({name}))];
   ledgerReads++;
   return [history];
  }
  if(sql.startsWith('SELECT 1 FROM ')){
   if(returned&&sql.includes('sbc_lead_consent_registry'))return [[]];
   if(peer&&sql.includes('sbc_call_state_history'))return [[]];
   return missing();
  }
  if(sql.startsWith('SELECT tenant_id FROM sbc_customers')){
   assert.deepEqual(args,[tenant]);return [[{tenant_id:coreTenant}]];
  }
  if(sql.includes('FROM sbc_consent_ledger')){
   assert.equal(args[0],tenant);assert.ok(args[1].includes(target));if(legacyOptout)assert.ok(args[1].includes('a1'));
   return [legacyOptout?[{hit:1}]:[]];
  }
  if(allMissing&&/FROM sbc_revenue_(control|touch_suppression)/.test(sql))return missing();
  return base.query(sql,args);
 }};
}
test('AM reads current, migration_id and mixed histories without catalog access',async()=>{
 for(const history of [[{version:foundation}],[{migration_id:foundation}],[{version:null,migration_id:foundation}]]){
  const conn=layout({history,allMissing:true});
  await policy.check(conn,tenant,target,am);
  assert.equal(conn.reads,1,'one ledger read per check');
  await policy.check(conn,tenant,target,{...am,lock:true});
  assert.equal(conn.reads,2,'no stale decisions between readiness and dialing');
  await assert.rejects(policy.check(conn,tenant,target,{customerId:'a1'}),/unavailable/);
 }
});
test('pre-migration CRM supports assigned and keypad checks with complete tenant and activity evidence',async()=>{
 for(const config of [{history:[]},{missingLedger:true},{history:[{migration_id:'legacy-v1'}]}]){
  const conn=layout({...config,allMissing:true});
  await policy.check(conn,tenant,target,am);
  const manual={query:(sql,p)=>sql.startsWith('SELECT id,phone,')?[[]]:conn.query(sql,p)};
  await policy.check(manual,tenant,target,{interactive:true,independent:true});
  await assert.rejects(policy.check(layout({...config,coreTenant:8}),tenant,target,am),/unavailable/);
  await assert.rejects(policy.check(layout({...config,peer:true}),tenant,target,am),/unavailable/);
 }
});
test('missing installed table, unreadable history or reappearing registry cannot clear a hold',async()=>{
 for(const config of [
  {denied:true},{returned:true},{history:[{other:'unsupported'}]},{history:[{migration_id:null}]},
  {history:Array(4097).fill({version:foundation})},
  {history:[{version:foundation},{version:registryMigration}]},
  {history:[{version:foundation,migration_id:'migrations/20261006_006_v581_agent_os_completion.sql'}]},
  {history:[{migration_id:registryMigration.slice(0,-4)}]},
  {allMissing:true,history:[{version:'20261006_001_v570_revenue_os_god_tier.sql'}]}
 ])await assert.rejects(policy.check(layout(config),tenant,target,am),/unavailable/);
});
test('earlier consent ledger revocations and saved CRM restrictions still stop direct AM calls',async()=>{
 await assert.rejects(policy.check(layout({legacyOptout:true}),tenant,target,am),/DNC_PHONE_SUPPRESSED/);
 await assert.rejects(policy.check(layout({missingLedger:true}),tenant,target,{...am,getCached:()=>({doNotCall:true})}),/DNC_PHONE_SUPPRESSED/);
});
test('optional module handling cannot hide a permission error, cached opt-out or partial coverage',async()=>{
 const base=fixture(),opts={customerId:'a1',interactive:true};
 const conn={async query(sql,args){
  if(sql.includes('FROM sbc_revenue_touch_suppression'))throw Object.assign(Error('denied'),{code:'ER_TABLEACCESS_DENIED_ERROR'});
  return base.query(sql,args);
 }};
 await assert.rejects(policy.check(conn,tenant,target,opts),/denied/);
 await assert.rejects(policy.check(base,tenant,target,{...opts,getCached:()=>({doNotCall:true})}),/DNC_PHONE_SUPPRESSED/);
 await assert.rejects(policy.check(base,tenant,target,{...opts,independent:true}),/USE_EXISTING_CONTACT/);
 await assert.rejects(policy.check(base,tenant,target,{...opts,customerId:'stale'}),/CRM_PHONE_CHANGED/);
});
test('repeated permitted calls are not blocked by an application-imposed rolling phone cap',async()=>{
 const base=fixture(),rows=[],epoch=1800000000,when=new Date(epoch*1000-1000).toISOString();
 const conn={async query(sql,args){
  if(sql.includes('JSON_VALID'))throw Object.assign(Error('collation'),{errno:1267});
  if(sql.includes('AS epoch')){assert.deepEqual(args,[tenant]);return [rows];}
  return base.query(sql,args);
 }};
 const add=(phone,status)=>rows.push({epoch,meta_json:JSON.stringify({phone,status,startedAt:when})});
 add('+13055550101','DIALING');add(target,'PREPARED');add(target,'COMPLETED');
 await policy.check(conn,tenant,target);
 add(target,'DIALED');
 await policy.check(conn,tenant,target);
 await policy.check(conn,tenant,target);
});

// Exercise the signed legacy dial reservation, not only pure policy checks.
function legacyReservation(config={},role='owner'){
 const {recent=[],...options}=config;
 const base=layout({...options,allMissing:true}),events=[];
 const conn={async query(sql,args){
  if(sql.includes('GET_LOCK')){events.push('lock');return [[{acquired:1}]];}
  if(sql.includes('RELEASE_LOCK')){events.push('unlock');return [[{released:1}]];}
  if(sql.startsWith('INSERT INTO sbc_activities')){events.push('permit');const m=JSON.parse(args[1]);assert.equal(m.phone,target);assert.equal(m.actorId,'m1');assert.equal(m.status,'DIALED');return [{affectedRows:1}];}
  if(sql.includes('FROM sbc_activities')&&sql.includes('JSON_VALID'))return [recent];
  return base.query(sql,args);
 },async beginTransaction(){events.push('begin');},async commit(){events.push('commit');},async rollback(){events.push('rollback');},release(){events.push('release');}};
 const reserve=()=>policy.reserveLegacy({pool:{getConnection:async()=>conn},writerReady:()=>true,
  verdict:{allowed:true,to:target,tenantId:tenant,role,userId:'m1'},callSid:'CA'+'a'.repeat(32)});
 return {reserve,events};
}
test('owner legacy phone can reserve a signed manual call on a verified pre-migration CRM',async()=>{
 const f=legacyReservation();await f.reserve();assert.deepEqual(f.events,['lock','begin','permit','commit','unlock','release']);
});
test('owner legacy reservation preserves opt-outs and schema protections without an artificial 24h cap',async()=>{
 for(const [config,reason] of [[{legacyOptout:true},/DNC_PHONE_SUPPRESSED/],
  [{history:[{version:foundation},{version:registryMigration}]},/unavailable/],
  [{history:[],peer:true},/unavailable/],[{denied:true},/unavailable/]]){
  const f=legacyReservation(config);await assert.rejects(f.reserve(),reason);assert.deepEqual(f.events,['lock','begin','rollback','unlock','release']);
 }
});
test('owner legacy reservation allows a number after two recent calls when other safeguards pass',async()=>{
 const f=legacyReservation({recent:[{dial_id:'first'},{dial_id:'second'}]});
 await f.reserve();
 assert.deepEqual(f.events,['lock','begin','permit','commit','unlock','release']);
});
test('legacy non-owner reservation stays fail-closed without optional modules',async()=>{
 for(const role of ['manager','caller']){const f=legacyReservation({},role);await assert.rejects(f.reserve(),/unavailable/);assert.deepEqual(f.events,['lock','begin','rollback','unlock','release']);}
});


function aiVoiceFixture({controls=[{global_kill:0,outbound_kill:0,sales_kill:0}],voiceEvents=[],marketingConsent=false,missingVoiceLedger=false}={}) {
 return {async query(sql,args){
  if(sql.includes('FROM sbc_revenue_control'))return [controls];
  if(sql.includes('FROM sbc_customers'))return [[account]];
  if(sql.includes('FROM sbc_lead_consent_registry')){if(marketingConsent)assert.ok(!sql.includes('has_marketing_consent'));return [[]];}
  if(sql.includes('FROM sbc_ai_voice_consent_ledger')){
   assert.equal(Number(args[0]),tenant,'voice consent query must be tenant scoped');
   assert.ok(args.includes(target),'voice consent query must be scoped to the dialed phone');
   if(missingVoiceLedger)throw Object.assign(Error('missing AI voice consent ledger'),{code:'ER_NO_SUCH_TABLE',errno:1146});
   return [voiceEvents];
  }
  if(sql.includes('FROM sbc_revenue_touch_suppression'))return [[]];
  throw Error('unexpected AI voice authorization query: '+sql);
 }};
}
const validAiVoiceGrant={id:1,tenant_id:tenant,phone:target,channel:'voice',purpose:'ai_sales_call',event_type:'GRANTED',event_order:1,
 consent_text:'I agree to receive AI-generated sales calls from Successful By Choice.',consent_version:'v1',
 consent_source:'web_form',occurred_at:'2026-12-28 10:00:00'};
test('AI voice authorization denies when the tenant outbound-control row is missing',async()=>{
 await assert.rejects(policy.check(aiVoiceFixture({controls:[]}),tenant,target,{customerId:'a1',requireAiVoiceConsent:true}),/OUTBOUND_PAUSED/);
});
test('AI voice authorization denies when no affirmative AI-voice grant exists',async()=>{
 await assert.rejects(policy.check(aiVoiceFixture(),tenant,target,{customerId:'a1',requireAiVoiceConsent:true}),/AI_VOICE_CONSENT_REQUIRED/);
});
test('general marketing consent does not authorize an AI-generated sales call',async()=>{
 await assert.rejects(policy.check(aiVoiceFixture({marketingConsent:true}),tenant,target,{customerId:'a1',requireAiVoiceConsent:true}),/AI_VOICE_CONSENT_REQUIRED/);
});
test('AI voice authorization accepts a complete, tenant-matched, current affirmative grant',async()=>{
 await policy.check(aiVoiceFixture({voiceEvents:[validAiVoiceGrant]}),tenant,target,{customerId:'a1',requireAiVoiceConsent:true});
});
test('AI voice authorization rejects a grant belonging to another tenant',async()=>{
 await assert.rejects(policy.check(aiVoiceFixture({voiceEvents:[{...validAiVoiceGrant,tenant_id:tenant+1}]}),tenant,target,{customerId:'a1',requireAiVoiceConsent:true}),/AI_VOICE_CONSENT_REQUIRED/);
});
test('AI voice authorization rejects a latest revocation event',async()=>{
 await assert.rejects(policy.check(aiVoiceFixture({voiceEvents:[{...validAiVoiceGrant,event_type:'REVOKED'}]}),tenant,target,{customerId:'a1',requireAiVoiceConsent:true}),/AI_VOICE_CONSENT_REQUIRED/);
});
test('AI voice authorization fails closed when its evidence ledger is missing',async()=>{
 await assert.rejects(policy.check(aiVoiceFixture({missingVoiceLedger:true}),tenant,target,{customerId:'a1',requireAiVoiceConsent:true}),/missing AI voice consent ledger/);
});


test('manual owner and assigned account-manager calls do not require an AI voice grant',async()=>{
 // This fixture has no AI voice consent ledger. Any attempt to query it fails
 // as an unexpected query; human-call authorization remains on its own policy.
 await policy.check(fixture(),tenant,target,{customerId:'a1'});
 await policy.check(fixture(),tenant,target,{customerId:'a1',callerId:'m1'});
 await assert.rejects(policy.check(fixture({blocked:true}),tenant,target,
  {customerId:'a1',callerId:'m1'}),/DNC_PHONE_SUPPRESSED/);
 const malformed={async query(sql,args){
  if(sql.includes('FROM sbc_revenue_control'))return [[]];
  return fixture().query(sql,args);
 }};
 await assert.rejects(policy.check(malformed,tenant,target,{customerId:'a1',callerId:'m1'}),/OUTBOUND_PAUSED/);
});
