'use strict';
/* SBC V66.149 -- independent HR workstation policy.
 * This is operations administration, NOT a regulated payroll engine.
 * No transfer credentials, bank details, money movement, tax withholding,
 * automated contractor classification, or elevated owner privileges.
 */
const HR_ROLE='hr_manager';
const STAFF_ROLES=new Set(['caller','account_manager','lead_researcher','fulfillment','hr_manager']);
const METHODS=new Set(['Remitly Business','Payoneer','Business bank transfer','Other owner-approved provider']);
const API_RULES=new Set([
 'GET /api/me',
 'GET /api/sbc/workforce/policy-guide',
 'GET /api/hr/overview',
 'GET /api/hr/sales-compensation',
 'GET /api/hr/drafts',
 'POST /api/hr/drafts',
 'POST /api/hr/payout-preferences',
 'GET /api/v9/time/status',
 'POST /api/v9/time/clock'
]);
const text=v=>String(v??'').trim();
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(text(v))&&Number.isFinite(Date.parse(text(v)+'T00:00:00Z'));
function tenant(n){const id=Number(n);if(!Number.isSafeInteger(id)||id<1)throw Object.assign(Error('HR_TENANT_REQUIRED'),{status:403});return id;}
function staff(users,tid){
 return (Array.isArray(users)?users:[]).filter(u=>u&&STAFF_ROLES.has(text(u.role))&&Number(u.tenantId??u.tenant_id)===tenant(tid));
}
function allowed(method,url){return require('./sbc-connect-policy-v1.cjs').allowed(text(method).toUpperCase(),text(url).split('?')[0])||API_RULES.has(text(method).toUpperCase()+' '+text(url).split('?')[0])||(/^GET \/api\/hr\/employees\/[A-Za-z0-9._-]+$|^PUT \/api\/hr\/employees\/[A-Za-z0-9._-]+\/profile$/).test(text(method).toUpperCase()+' '+text(url).split('?')[0]);}
function method(v){return METHODS.has(text(v))?text(v):null;}
function makeDraft({input={},worker,actor,tenantId,estimatedGrossPay}={}){
 const tid=tenant(tenantId),body=input||{};
 if(!worker||Number(worker.tenantId??worker.tenant_id)!==tid||!STAFF_ROLES.has(text(worker.role)))throw Object.assign(Error('HR_WORKER_NOT_FOUND'),{status:404});
 if(!actor||!['owner',HR_ROLE].includes(text(actor.role))||Number(actor.tenantId??actor.tenant_id)!==tid)throw Object.assign(Error('HR_ACCESS_DENIED'),{status:403});
 const start=text(body.periodStart),end=text(body.periodEnd);
 if(!date(start)||!date(end)||end<start||(Date.parse(end)-Date.parse(start))>90*864e5)throw Object.assign(Error('HR_INVALID_PAY_PERIOD'),{status:400});
 const hours=Number(body.hours),gross=Number(body.proposedUsd);
 if(!Number.isFinite(hours)||hours<0||hours>744||!Number.isFinite(gross)||gross<0||gross>10000)throw Object.assign(Error('HR_INVALID_DRAFT_AMOUNT'),{status:400});
 const provider=method(body.provider);
 if(!provider)throw Object.assign(Error('HR_INVALID_PAYOUT_PROVIDER'),{status:400});
 const note=text(body.note).slice(0,500);
 const baseline=Number.isFinite(Number(estimatedGrossPay))?Number(estimatedGrossPay):null;
 return {id:'hrdraft_'+require('node:crypto').randomBytes(9).toString('hex'),tenantId:tid,
  workerId:text(worker.id),workerName:text(worker.name).slice(0,130),
  periodStart:start,periodEnd:end,hours:Math.round(hours*100)/100,
  proposedUsd:Math.round(gross*100)/100,estimatedSystemGrossUsd:baseline,
  provider,note,reason:'HUMAN_DRAFT_REQUIRES_OWNER_REVIEW',status:'Pending Owner Review',
  createdBy:text(actor.id),createdAt:new Date().toISOString(),decidedAt:null,decidedBy:null,
  externalPaymentInitiated:false,paymentVerified:false};
}
function overlapsDraft(drafts,proposed){
 return (Array.isArray(drafts)?drafts:[]).some(d=>Number(d.tenantId)===Number(proposed.tenantId)&&String(d.workerId)===String(proposed.workerId)&&d.status!=='Owner Rejected'&&String(d.periodStart)<=String(proposed.periodEnd)&&String(d.periodEnd)>=String(proposed.periodStart));
}
function overview({tenantId,users,v9,actor}={}){
 const tid=tenant(tenantId),data=v9||{},list=staff(users,tid);
 const drafts=(Array.isArray(data?.hrOps?.drafts)?data.hrOps.drafts:[]).filter(d=>Number(d.tenantId)===tid);
 const prefs=data?.hrOps?.preferences||{};
 const entries=Array.isArray(data.timeEntries)?data.timeEntries:[];
 const people=list.map(u=>{
  const id=text(u.id),onboarding=data.onboarding?.[id]||{},comp=data.compensation?.[id]||{};
  const shifts=entries.filter(e=>e&&text(e.userId)===id).slice(0,2000);
  const completed=shifts.filter(e=>e.clockIn&&e.clockOut);
  const totals=completed.reduce((sum,e)=>{
   const duration=Date.parse(e.clockOut)-Date.parse(e.clockIn);
   if(!Number.isFinite(duration)||duration<0||duration>24*3600000)return sum;
   let unpaid=0,all=0;
   for(const b of (Array.isArray(e.breaks)?e.breaks:[])){
    const ms=Date.parse(b?.end)-Date.parse(b?.start);
    if(!Number.isFinite(ms)||ms<=0)continue;
    all+=ms;if(!(b.kind==='paid_lunch'&&b.paid===true))unpaid+=ms;
   }
   sum.paid+=Math.max(0,Math.round((duration-unpaid)/60000));
   sum.work+=Math.max(0,Math.round((duration-all)/60000));
   return sum;
  },{paid:0,work:0});
  return {id,name:text(u.name).slice(0,130),role:text(u.role),active:u.active!==false,
   country:text(onboarding.country||'Not recorded').slice(0,80),
   onboardingStatus:text(onboarding.status||'Not Started').slice(0,80),
   classification:'NOT_VERIFIED',
   agreedRateUsd:Number.isFinite(Number(comp.payRate))?Number(comp.payRate):null,
   payPeriod:text(comp.payPeriod||'Not configured').slice(0,30),
   completedTimeHours:Math.round(totals.paid/60*100)/100,
   completedWorkHours:Math.round(totals.work/60*100)/100,
   openShifts:shifts.filter(e=>e.clockIn&&!e.clockOut).length,
   payoutPreference:method(prefs[id]?.provider)||'Not selected',
   payoutPreferenceStatus:text(prefs[id]?.status||'Not reviewed'),
   documents:'CHECKLIST_ONLY_NO_FILES',
   taxCompliance:'REQUIRES_CLASSIFICATION_AND_COUNTRY_REVIEW'};
 });
 return {ok:true,readOnly:true,workspace:'SBC HR Department',tenantId:tid,
  actor:{role:actor?.role||'',name:text(actor?.name).slice(0,130)},
  people,counts:{staff:people.length,active:people.filter(p=>p.active).length,
   pendingDrafts:drafts.filter(d=>d.status==='Pending Owner Review').length,
   unreviewedPayoutMethods:people.filter(p=>p.payoutPreferenceStatus!=='Owner Approved').length},
  drafts:drafts.slice(0,100).map(d=>({...d})),providers:[...METHODS],
  policy:{accountManagerProposedPayCycle:'Biweekly',effectiveDate:'2026-11-27',signedTermsOverride:true,earnedPayUnaffected:true,automaticPersonnelAction:false,automaticTransfer:false,reviewDay10:true,limitations:'Confirm individual signed pay terms, actual hours and holiday treatment. This advisory policy does not change compensation or authorize a transfer.'},
  restrictions:{ownerOnly:['Create and deactivate accounts','Set compensation rates',
   'Approve or reject draft payouts','Approve payout providers','Mark actual payroll Paid','Initiate external payment'],
   delegatedHr:['View workforce roster, submitted onboarding profiles and closed time entries','Maintain profile contact and work information without altering employee attestations','Prepare payout review drafts',
    'Recommend payout provider without storing banking credentials'],
   neverAutomated:['External transfers','Tax withholding','Worker classification','Hiring or firing']},
  note:'Drafts are not wages paid or tax-compliant payroll. Time-clock hours are unapproved and may require corrections; no bank account data, tax documents, provider credentials or employee contact details are exposed in the overview. Authorized HR employee detail requests expose only operational profile fields.'};
}

const PROFILE_TEXT=['legalName','preferredName','email','phone','address','city','region','postalCode','country','timezone','remoteLocation','paymentMethod'];
const PROFILE_CHECKS=['contractorAgreementAccepted','confidentialityAccepted','codeOfConductAccepted','remoteLocationConfirmed','headsetConfirmed'];
function employeeRecord({worker,onboarding={},actor,tenantId}={}){
 if(!actor||!['owner',HR_ROLE].includes(actor.role))throw Object.assign(Error('HR_ACCESS_DENIED'),{status:403});
 if(!worker||!STAFF_ROLES.has(worker.role)||Number(worker.tenantId??worker.tenant_id)!==tenant(tenantId))throw Object.assign(Error('HR_WORKER_NOT_FOUND'),{status:404});
 const profile={};for(const k of PROFILE_TEXT)profile[k]=text(onboarding[k]);for(const k of PROFILE_CHECKS)profile[k]=onboarding[k]===true;
 for(const k of ['status','updatedAt','ownerVerifiedAt'])profile[k]=onboarding[k]||null;profile.ownerVerified=onboarding.ownerVerified===true;
 return {ok:true,worker:{id:text(worker.id),name:text(worker.name),role:worker.role,active:worker.active!==false,...(actor.role==='owner'?{username:text(worker.username)}:{})},profile};
}
function editEmployeeProfile(old,input,role){
 if(!['owner',HR_ROLE].includes(role))throw Object.assign(Error('HR_ACCESS_DENIED'),{status:403});
 if(!input||typeof input!=='object'||Array.isArray(input)||!Object.keys(input).length)throw Object.assign(Error('HR_PROFILE_EMPTY'),{status:400});
 const next={...old};for(const [key,value] of Object.entries(input)){
  if(!PROFILE_TEXT.includes(key)||typeof value!=='string'||value.length>500)throw Object.assign(Error('HR_PROFILE_FIELD_FORBIDDEN'),{status:400});
  next[key]=value.trim();
 }
 const changed=PROFILE_TEXT.some(key=>text(old[key])!==text(next[key]));
 if(changed||old.ownerVerified!==true){next.ownerVerified=false;next.ownerVerifiedAt=null;}
 const complete=['legalName','email','phone','address','country','timezone','remoteLocation','paymentMethod'].every(k=>text(next[k]))&&PROFILE_CHECKS.every(k=>next[k]===true);
 next.status=next.ownerVerified&&complete?'Approved':complete?'Pending Owner Verification':'Incomplete';
 return next;
}

module.exports={employeeRecord,editEmployeeProfile,HR_ROLE,STAFF_ROLES,METHODS,tenant,staff,allowed,method,makeDraft,overlapsDraft,overview};
