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
