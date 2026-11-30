'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const OWNER=require('../enterprise/v66149-hr-owner-workstation.cjs');
const POLICY=require('../enterprise/v66149-hr-workstation-policy.cjs');
test('Philippine account-manager contractor is included in owner HR roster, tenant-scoped',()=>{
 const users=[
  {id:'m1',name:'Manager One',role:'account_manager',tenantId:1,active:true},
  {id:'foreign',name:'Foreign Tenant',role:'account_manager',tenantId:2,active:true}
 ];
 const v9={compensation:{m1:{payRate:5,currency:'USD'}},
    onboarding:{m1:{country:'Philippines',contractorAgreementAccepted:true}}};
 const summary=OWNER.visible({tenantId:1,users,v9});
 assert.equal(summary.totalPeople,1);
 assert.equal(summary.people[0].id,'m1');
 assert.equal(summary.people[0].rate,5);
 assert.equal(summary.people[0].classification,'NOT_DETERMINED_BY_THIS_SYSTEM');
 assert.equal(POLICY.staff(users,1).length,1);
 assert(POLICY.STAFF_ROLES.has('account_manager'));
 assert(!JSON.stringify(summary).includes('Foreign Tenant'));
});
test('HR cannot classify contractor or automatically initiate pay',()=>{
 const d=POLICY.overview({tenantId:1,
  users:[{id:'m',name:'Sales Contractor',tenantId:1,role:'account_manager',active:true}],
  v9:{},actor:{role:'owner',id:'owner'}});
 assert.equal(d.people.length,1);
 assert.equal(d.people[0].classification,'NOT_VERIFIED');
 assert(d.restrictions.neverAutomated.includes('External transfers'));
 assert(d.restrictions.ownerOnly.includes('Initiate external payment'));
});

test('HR monthly ledger view sums canonical compensation without creating payroll or counting estimates as approved',()=>{
 const M=require('../enterprise/sbc-hr-compensation-v1.cjs');
 const report={termsConfigured:true,termsTier:'standard_v2',revenueCents:500000,commissionCents:18000,lockedStatement:null};
 const base=[{period_index:0,period_start:'2026-10-26',period_end:'2026-11-08',base_pay_cents:30000,status:'EXTERNAL_BASE_PAY_RECORDED',payment_hash:'x'},{period_index:1,period_start:'2026-11-09',period_end:'2026-11-22',base_pay_cents:30000,status:'APPROVED'},{period_index:2,period_start:'2026-11-23',period_end:'2026-12-06',base_pay_cents:30000,status:'APPROVED'}];
 const r=M.monthly({month:'2026-11',report,base});
 assert.equal(r.baseApprovedCents,30000);assert.equal(r.baseRecordedPaidCents,30000);assert.equal(r.commissionEstimateCents,18000);assert.equal(r.commissionApprovedCents,0);assert.equal(r.approvedUnpaidCents,30000);assert.equal(r.recordedPaidCents,30000);
 assert.equal(r.paymentInitiated,false);assert.equal(r.baseCoverageComplete,false);
 const paid=M.monthly({month:'2026-11',report:{...report,lockedStatement:{status:'PAID',commissionCents:18000,hasExternalPaymentReference:true}},base});
 assert.equal(paid.recordedPaidCents,48000);assert.equal(paid.commissionEstimateCents,null);
 assert.equal(POLICY.allowed('GET','/api/hr/sales-compensation'),true);
 assert.equal(POLICY.allowed('POST','/api/hr/sales-compensation'),false);
});

test('HR and owner UI use the same canonical payroll endpoint with mirrored assets',()=>{
 const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..');
 const read=p=>fs.readFileSync(path.join(root,p),'utf8');
 for(const name of ['hr-workstation.html','hr-department.html','hr-department.js','sbc-sales-command.html','sbc-sales-hiring-v1.js'])assert.equal(read('public/'+name),read('browser_public/'+name));
 const hr=read('public/hr-workstation.html'),owner=read('public/hr-department.js'),capacity=read('public/sbc-sales-hiring-v1.js');
 assert(hr.includes('/api/hr/sales-compensation?month='));
 assert(owner.includes('/api/hr/sales-compensation?month='));
 assert(hr.includes('id="hrSalesMonth"'));assert(read('public/hr-department.html').includes('id="hrSalesMonth"'));
 assert(capacity.includes('/api/owner/sales-command/hiring/capacity'));
 assert(read('public/sbc-sales-command.html').includes('id="capacityForm"'));
 new (require('node:vm').Script)(owner);new (require('node:vm').Script)(capacity);
 for(const script of hr.matchAll(/<script>([\s\S]*?)<\/script>/g))new (require('node:vm').Script)(script[1]);
});

test('commercial execution card is mirrored and calls only read-only owner route',()=>{
 const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
 for(const name of ['sbc-sales-command.html','sbc-sales-hiring-v1.js'])assert.equal(read('public/'+name),read('browser_public/'+name));
 const html=read('public/sbc-sales-command.html'),js=read('public/sbc-sales-hiring-v1.js');
 for(const id of ['commercialRefresh','commercialStatus','commercialRows'])assert(html.includes('id="'+id+'"'));
 assert(js.includes("fetch('/api/owner/sales-command/commercial-execution'"));
 assert(js.includes('Activity evidence unavailable'));
 new (require('node:vm').Script)(js);
});
