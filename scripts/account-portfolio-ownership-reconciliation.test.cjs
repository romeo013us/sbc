'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {planAllocation}=require('../routes/account-portfolios-v1.cjs');

const manager={id:'jabez',tenantId:1,role:'account_manager',active:true,name:'Jabez Marc Batoto'};
const row=(id,overrides={})=>({id,tenant_id:1,assigned_to:'',status:'Lead',phone:'',account_notes_json:'[]',created_at:'2026-12-20 10:00:00',...overrides});
const run=(rows,customers=[])=>planAllocation({
 rows,customers,users:[manager],callLogs:[],tenantId:1,limit:100,
 purpose:'portfolio',now:Date.parse('2026-12-23T17:00:00Z')
});

test('portfolio ownership accepts active unowned prospects with missing phones and no language or research metadata',()=>{
 const rows=[row('blank-phone'),row('no-cache-phone',{phone:'3055550101'})];
 const plan=run(rows);
 assert.equal(plan.totalEligible,2);
 assert.equal(plan.totalProposed,2);
 assert.deepEqual(plan.managers[0].accountIds.slice().sort(),['blank-phone','no-cache-phone']);
 assert.equal(plan.ownershipOnly,true);
 assert.equal(plan.coverage.unassigned,2);
 assert.equal(plan.holds.CRM_RECONCILIATION_REQUIRED,undefined);
 assert.equal(plan.proposedReviewBreakdown.PHONE_MISSING,1);
});

test('portfolio ownership tolerates a stale in-memory assignment/status projection while preserving explicit DNC flags',()=>{
 const rows=[row('stale-cache'),row('dnc-note',{id:'dnc-note',account_notes_json:JSON.stringify([{outcome:'DO_NOT_CONTACT'}])})];
 const customers=[{id:'stale-cache',tenantId:1,assignedTo:'old-manager',status:'Contacted',doNotContact:false,phone:'3055550102'}];
 const plan=run(rows,customers);
 assert.equal(plan.totalEligible,1);
 assert.deepEqual(plan.managers[0].accountIds,['stale-cache']);
 assert.equal(plan.holds.CONTACT_RESTRICTED,1);
 assert.equal(plan.holds.CRM_RECONCILIATION_REQUIRED,undefined);
});

test('portfolio ownership never assigns customers, deleted records, or already-owned accounts',()=>{
 const rows=[
  row('customer',{status:'Customer'}),
  row('deleted',{status:'Deleted'}),
  row('owned',{assigned_to:'existing-manager'}),
  row('eligible')
 ];
 const plan=run(rows);
 assert.equal(plan.totalEligible,1);
 assert.deepEqual(plan.managers[0].accountIds,['eligible']);
 assert.equal(plan.coverage.assigned,1);
 assert.equal(plan.holds.EXISTING_CUSTOMER_REVIEW,1);
});
