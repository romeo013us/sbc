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
test('only an AM with evidence of a never-installed module can use the core CRM layout',async()=>{
 const base=fixture({missing:true});
 const proof={foundation:1,installed:0,present:0};
 const conn={async query(sql,args){
  if(sql.includes('AS foundation')){
   assert.equal(args[1],'sbc_lead_consent_registry');
   assert.equal(args[0].length,2);
   return [[proof]];
  }
  return base.query(sql,args);
 }};
 const opts={customerId:'a1',interactive:true};
 await policy.check(conn,tenant,target,opts);
 await assert.rejects(policy.check(conn,tenant,target,{customerId:'a1'}),/unavailable/);
 for(const flag of ['foundation','installed','present']){
  proof[flag]^=1;
  await assert.rejects(policy.check(conn,tenant,target,opts),/unavailable/);
  proof[flag]^=1;
 }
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
