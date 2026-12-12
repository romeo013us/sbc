'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../enterprise/sbc-crm-phone-recovery.cjs');
const owner={id:'boss',tenantId:1,role:'owner',active:true};
const customer={id:'a1',tenantId:1,assignedTo:'jm',status:'Lead',phone:'3055550199'};
const body={customerId:'a1',managerId:'jm',expectedPhone:'+13055550199',evidence:'Owner confirmed against current original business contact record.',requestId:'11111111-1111-4111-8111-111111111111',approve:true};
function fixture(){
 const row={id:'a1',tenant_id:1,assigned_to:'jm',status:'Lead',phone:''},db={users:[owner,{id:'jm',tenantId:1,role:'account_manager',active:true}],customers:[{...customer}]};
 let updates=0,receipt=null,duplicates=[],commits=0,allowed=true,suppressions=[],onConsent=()=>{};
 const conn={beginTransaction:async()=>{},commit:async()=>{commits++},rollback:async()=>{},release(){},query:async(sql,args)=>{
  if(sql.includes('FROM sbc_activities'))return [receipt?[receipt]:[]];
  if(sql.includes('FROM sbc_revenue_touch_suppression'))return [suppressions];
  if(sql.includes('FROM sbc_lead_consent_registry')){onConsent();return [[]];}
  if(sql.includes('FROM sbc_customers')&&sql.includes('REGEXP_REPLACE'))return [duplicates];
  if(sql.startsWith('SELECT')&&sql.includes('FROM sbc_customers'))return [[{...row}]];
  if(sql.startsWith('UPDATE sbc_customers')){assert.match(sql,/TRIM\(COALESCE\(phone,''\)\)=''/);assert.equal(args[1],1);assert.equal(args[2],'a1');assert.equal(args[3],'jm');row.phone=args[0];updates++;return [{affectedRows:1}];}
  if(sql.startsWith('INSERT INTO sbc_activities')){receipt={meta_json:args[1]};return [{affectedRows:1}];}
  throw Error('unexpected query '+sql);
 }};
 const pool={getConnection:async()=>conn};
 return {row,db,run:(overrides={})=>R.restore({pool,db,tenant:1,actor:owner,body,canWrite:()=>allowed,...overrides}),updates:()=>updates,commits:()=>commits,duplicates,suppressions,changeOnConsent:fn=>{onConsent=fn;},disable:()=>{allowed=false;}};
}
test('restore only owner-attested blank SQL phone from matching cache, replay is idempotent',async()=>{
 const f=fixture();const result=await f.run();assert.equal(result.restored,true);assert.equal(result.callingAuthorized,false);assert.equal(result.phoneVerified,false);assert.equal(f.row.phone,customer.phone);assert.equal(f.updates(),1);assert.equal(f.commits(),1);
 assert.equal((await f.run()).duplicate,true);assert.equal(f.updates(),1);
});
test('reject non-owner, invalid scope, existing value, cache changes and duplicated destination',async()=>{
 const f=fixture();await assert.rejects(f.run({actor:{...owner,role:'account_manager'}}),/OWNER_REQUIRED/);
 f.row.phone='3055550100';await assert.rejects(f.run(),/PHONE_NOT_BLANK/);f.row.phone='';
 f.db.customers[0].phone='3055550100';await assert.rejects(f.run(),/SOURCE_CHANGED/);f.db.customers[0].phone=customer.phone;
 f.duplicates.push({id:'another'});await assert.rejects(f.run(),/DUPLICATE_PHONE/);f.duplicates.pop();
 f.db.customers[0].doNotContact=true;await assert.rejects(f.run(),/CONTACT_RESTRICTED/);assert.equal(f.updates(),0);
});
test('closed gate prevents mutation',async()=>{const f=fixture();f.disable();await assert.rejects(f.run(),/WRITER_CLOSED/);assert.equal(f.updates(),0);});

test('durable suppression and in-flight changes prevent repair',async()=>{
 const f=fixture();f.suppressions.push({suppressed:1});await assert.rejects(f.run(),/CONTACT_RESTRICTED/);assert.equal(f.updates(),0);
 f.suppressions.pop();f.changeOnConsent(()=>{f.db.customers[0].phone='+13055550199';});
 await assert.rejects(f.run(),/SOURCE_CHANGED/);assert.equal(f.updates(),0);
});
