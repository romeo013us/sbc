'use strict';
// HR read projection of canonical Sales Command records. No second ledger or transfer.
const CALC=require('./sbc-sales-compensation-v1.cjs');
const cents=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error('HR_INVALID_LEDGER_AMOUNT');return n;};
function monthly({month,report,base=[]}={}){
 const period=CALC.monthKey(month);
 if(!report||!Array.isArray(base)||base.length>1000)throw Error('HR_INVALID_LEDGER_SNAPSHOT');
 const seen=new Set(),basePeriods=[];let baseApprovedCents=0,baseRecordedPaidCents=0;
 for(const row of base){
  const key=String(row.period_index),start=String(row.period_start),end=String(row.period_end);
  if(seen.has(key)||!/^20\d{2}-\d{2}-\d{2}$/.test(start)||!/^20\d{2}-\d{2}-\d{2}$/.test(end)||start>end)throw Error('HR_INVALID_PAYROLL_PERIOD');
  seen.add(key);
  if(end.slice(0,7)!==period)continue;
  const amount=cents(row.base_pay_cents),status=String(row.status);
  if(status==='APPROVED')baseApprovedCents+=amount;
  else if(status==='EXTERNAL_BASE_PAY_RECORDED'&&row.payment_hash)baseRecordedPaidCents+=amount;
  else throw Error('HR_PAYROLL_STATUS_RECONCILIATION_REQUIRED');
  basePeriods.push({periodStart:start,periodEnd:end,basePayCents:amount,status,referenceRecorded:Boolean(row.payment_hash)});
 }
 const locked=report.lockedStatement;
 let commissionEstimateCents=null,commissionDraftCents=0,commissionApprovedCents=0,commissionRecordedPaidCents=0;
 if(!locked&&report.termsConfigured)commissionEstimateCents=cents(report.commissionCents);
 if(locked){
  const n=cents(locked.commissionCents);
  if(locked.status==='DRAFT')commissionDraftCents=n;
  else if(locked.status==='APPROVED')commissionApprovedCents=n;
  else if(locked.status==='PAID'&&locked.hasExternalPaymentReference)commissionRecordedPaidCents=n;
  else throw Error('HR_COMMISSION_STATUS_RECONCILIATION_REQUIRED');
 }
 const approvedUnpaidCents=baseApprovedCents+commissionApprovedCents,recordedPaidCents=baseRecordedPaidCents+commissionRecordedPaidCents;
 if(![approvedUnpaidCents,recordedPaidCents].every(Number.isSafeInteger))throw Error('HR_INVALID_LEDGER_AMOUNT');
 return {month:period,termsTier:report.termsTier??null,termsConfigured:report.termsConfigured===true,commissionHold:report.commissionHold??null,creditedRevenueCents:cents(report.revenueCents),commissionEstimateCents,commissionDraftCents,commissionApprovedCents,commissionRecordedPaidCents,baseApprovedCents,baseRecordedPaidCents,approvedUnpaidCents,recordedPaidCents,basePeriods,commissionStatus:locked?.status??(report.termsConfigured?'ESTIMATE':'SIGNED_TERMS_REQUIRED'),baseCoverageComplete:false,basePeriodBasis:'PERIOD_END_MONTH_NOT_ACCRUAL_OR_PAYMENT_DATE',paymentInitiated:false};
}
const ATTENDANCE_POLICY=Object.freeze({version:'2026-11-30-proposed',timezone:'America/New_York',accountManagerSchedule:'Monday–Friday, 10 AM–4 PM Miami; 30 scheduled hours/week, subject to signed terms',notice:'Report anticipated absence or delay before the shift when practicable; emergencies as soon as reasonably possible.',time:'Clock actual start, end and breaks; record training and approved work accurately. Never perform unrecorded work.',exceptions:'HR reviews missed clocks, lateness, approved leave, emergencies, holidays, outages and schedule changes. No automatic absence or pay deduction.',review:'Discuss repeated unexcused issues, document coaching and obtain owner review before personnel action.',pay:'Pay all earned compensation under applicable law and signed terms; attendance and sales results do not erase earned base pay.',status:'PROPOSED_REQUIRES_SIGNED_TERMS_AND_LOCAL_COMPLIANCE_REVIEW',automaticPersonnelAction:false});
module.exports={monthly,ATTENDANCE_POLICY};