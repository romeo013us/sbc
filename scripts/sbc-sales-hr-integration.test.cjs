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


test('shared policy guide distinguishes signed monthly terms from proposed 30-day rules and protects roles',()=>{
 const P=require('../enterprise/sbc-workforce-policy-guide-v3.cjs');
 const am=P.guide({role:'account_manager',signedTier:'standard_v2',month:'2026-11'});
 assert.equal(am.activeTerms.quotaCents,216700);assert.equal(am.activeTerms.commissionBps,900);assert.equal(am.activeTerms.cycle,'CALENDAR_MONTH');
 assert.equal(am.proposed.standard.weeklyMinimumCents,50000);assert.equal(am.proposed.standard.commissionBps,900);assert.equal(am.proposed.active,false);
 assert.equal(am.proposed.standard.commissionCapCents,null);assert.equal(am.proposed.senior,undefined);
 assert.equal(P.guide({role:'account_manager',signedTier:null,month:'2026-11'}).activeTerms,null);
 assert.equal(P.guide({role:'hr_manager',month:'2026-11'}).proposed.senior.commissionBps,1200);
 assert.throws(()=>P.guide({role:'lead_researcher'}),/POLICY_ROLE_DENIED/);
 assert.throws(()=>P.guide({role:'account_manager',signedTier:'fake'}),/INVALID_COMPENSATION_TIER/);
 assert(POLICY.allowed('GET','/api/sbc/workforce/policy-guide'));assert(!POLICY.allowed('POST','/api/sbc/workforce/policy-guide'));
});
test('all retained workstation and Academy pages mount one shared policy guide, not independent pay rules',()=>{
 const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
 const pages=['index.html','sbc-sales-command.html','sbc-account-manager-v1.html','lead-research.html','hr-workstation.html','hr-department.html','sbc-production-workstation.html','sbc-academy360-employee-training.html','sbc-am-academy.html'];
 for(const p of pages){const html=read('public/'+p);assert(html.includes('id="sbcPolicyGuide"'),p);if(p==='index.html'){assert(html.includes('id="sbc-lazy-policy-guide"'));assert(!/<script\b[^>]*\bsrc="\/sbc-workforce-policy-guide-v3\.js/.test(html));}else assert(html.includes('/sbc-workforce-policy-guide-v3.js'),p);assert.equal(html,read('browser_public/'+p),p);}
 const js=read('public/sbc-workforce-policy-guide-v3.js');assert.equal(js,read('browser_public/sbc-workforce-policy-guide-v3.js'));new (require('node:vm').Script)(js);
 assert(js.includes('/api/me'));assert(js.includes('/api/sbc/workforce/policy-guide'));assert(!js.includes('innerHTML'));
});

test('owner policy guide preserves startup budget and lazy loads only on deliberate opening',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),root=path.resolve(__dirname,'..');
 const read=p=>fs.readFileSync(path.join(root,p),'utf8');
 const html=read('public/index.html'),loader=read('public/sbc-workstation-loader-v1.js');
 assert.equal([...html.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g)].length,76);
 assert.equal(loader,read('browser_public/sbc-workstation-loader-v1.js'));
 assert(loader.includes("'policy-guide':Object.freeze(['/sbc-workforce-policy-guide-v3.js?v=20261130'])"));
 const stub=html.match(/<script id="sbc-lazy-policy-guide">([\s\S]*?)<\/script>/)[1];
 let toggle,removed=false,loads=[];const g={open:false,querySelector:()=>({textContent:''}),addEventListener:(_,fn)=>{toggle=fn},removeEventListener:()=>{removed=true}};
 const w={state:{me:{role:'owner'}},sbcLoadWorkstation:async key=>{loads.push(key)}};
 vm.runInNewContext(stub,{window:w,document:{getElementById:()=>g}});
 await toggle();assert.deepEqual(loads,[]);
 g.open=true;w.state.me={role:'lead_researcher'};await toggle();assert.deepEqual(loads,[]);
 w.state.me={role:'owner'};await toggle();assert.deepEqual(loads,['policy-guide']);assert(removed);
});
