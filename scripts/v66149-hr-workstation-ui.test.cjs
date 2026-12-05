'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const S=require('./v66150-stage-hr-ui.cjs');
const root=path.resolve(__dirname,'..');
const src=fs.readFileSync(path.join(root,'public/v10.js'),'utf8'),
 mirror=fs.readFileSync(path.join(root,'browser_public/v10.js'),'utf8');
assert.equal(src,mirror,'Workforce users UI mirrors identical');
const out=S.patchV10(src);
assert.equal(S.patchV10(out),out);
assert(out.includes(S.MARK));
assert.match(out,/<option value="hr_manager"[^\n]*?>HR &amp; Workforce<\/option>/);
assert(out.includes('value="hr_manager"'));
assert(out.includes('/hr-workstation.html'));
new vm.Script(out,{filename:'owner-workforce-hr-role.js'});
if(process.argv.includes('--staged'))assert.equal(out,src,'HR manager user role missing in compiled UI');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
assert(app.includes('SBC_V66149_HR_DEPARTMENT_SHORTCUT'),'canonical owner HR department remains accessible');
const html=fs.readFileSync(path.join(root,'public/hr-workstation.html'),'utf8'),
 htmlMirror=fs.readFileSync(path.join(root,'browser_public/hr-workstation.html'),'utf8');
assert.equal(html,htmlMirror,'independent HR manager browser mirror required');
for(const text of ['HR Department Sign In','/api/hr/overview','/api/hr/drafts',
 '/api/hr/payout-preferences','providerChoice','Owner Approval Queue',
 'No transfer or bank account collection','data-draft'])assert(html.includes(text),text);
assert(!html.includes('/api/v9/payroll/run'),'HR cannot run privileged payroll');
assert(!html.includes('localStorage')&&!html.includes('sessionStorage'),'never store employee data clientside');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
assert.equal(scripts.length,1);new vm.Script(scripts[0],{filename:'hr-manager-workstation.js'});
console.log('PASS V66.150: existing owner HR intact, HR manager creation + independent login, owner-only approval UI and no secrets');

for(const label of ['sbcHiringOnboardingPolicy','classification clearance','seven calendar days','itemized final amounts','does not write or approve an HR record'])assert(html.includes(label),label);

const HR=require('../enterprise/v66149-hr-workstation-policy.cjs');
const member={id:'am1',name:'Example employee',role:'account_manager',tenantId:1};
const record={legalName:'Example',email:'employee@example.test',status:'Pending Owner Verification',contractorAgreementAccepted:true,paymentAccountLast4:'1234',notes:'private',updatedAt:'2026-12-04T00:00:00Z'};
const detail=HR.employeeRecord({worker:member,onboarding:record,actor:{role:'hr_manager'},tenantId:1});
assert.equal(detail.profile.email,'employee@example.test');
assert.equal(detail.profile.contractorAgreementAccepted,true);
assert.equal(detail.profile.paymentAccountLast4,undefined);
assert.equal(detail.profile.notes,undefined);
assert.throws(()=>HR.employeeRecord({worker:{...member,tenantId:2},onboarding:record,actor:{role:'hr_manager'},tenantId:1}),/HR_WORKER_NOT_FOUND/);
assert.throws(()=>HR.employeeRecord({worker:member,onboarding:record,actor:{role:'account_manager'},tenantId:1}),/HR_ACCESS_DENIED/);
assert.equal(HR.allowed('GET','/api/hr/employees/am1'),true);
assert.equal(HR.allowed('PUT','/api/hr/employees/am1/profile'),true);
assert.equal(HR.allowed('POST','/api/hr/employees/am1/verify'),false);
const updated=HR.editEmployeeProfile(record,{email:'new@example.test'},'hr_manager');
assert.equal(updated.email,'new@example.test');assert.equal(updated.contractorAgreementAccepted,true);
assert.equal(updated.ownerVerified,false);
assert.throws(()=>HR.editEmployeeProfile(record,{ownerVerified:true},'hr_manager'),/HR_PROFILE_FIELD_FORBIDDEN/);
assert.throws(()=>HR.editEmployeeProfile(record,{contractorAgreementAccepted:false},'hr_manager'),/HR_PROFILE_FIELD_FORBIDDEN/);
assert(html.includes('data-employee-open'));assert(html.includes('/api/hr/employees/'));assert(html.includes('hrEmployeeEditor'));
