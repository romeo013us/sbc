'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const policy=require('../enterprise/sbc-voice-dial-policy.cjs');
const target='+13055550147', tenant=7;
const account={id:'a1',tenant_id:tenant,phone:'3055550147',status:'Lead',assigned_to:'m1'};
function fixture({legacy=false,blocked=false,overflow=false,missing=false}={}){
 return {async query(sql,p){
  if(sql.includes('REGEXP_REPLACE')&&legacy)throw Object.assign(Error('unsupported function'),{code:'ER_SP_DOES_NOT_EXIST',errno:1305});
  if(sql.includes('FROM sbc_revenue_control'))return [[]];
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
test('unsupported JSON expression falls back to bounded history and respects spent attempts',async()=>{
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
 await assert.rejects(policy.check(conn,tenant,target),/PHONE_24H_LIMIT/);
});
