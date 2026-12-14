'use strict';
// Advisory policy only: signed terms, payroll transfers and personnel decisions remain separate.
const POLICY=Object.freeze({version:'2026-11-27-v2',
 standard:Object.freeze({hourlyCents:500,weeklyQuotaCents:50000,commissionBps:900,english:'required',spanish:'preferred',interviewMinimum:80}),
 senior:Object.freeze({hourlyCents:600,weeklyQuotaCents:100000,commissionBps:1200,english:'required',spanish:'required',interviewMinimum:90}),
 weeklyHours:30,academyMinimumPercent:90,academyMaxHours:8,trialCalendarDays:30,
 payroll:Object.freeze({intervalDays:14,lagDays:null,lagRequiresComplianceReview:true,earnedPayNeverPerformanceGated:true}),
 commissionCycle:'monthly',commissionBasis:'eligible gross profit',monthlyQuotaRequiresSignedTerms:true,
 checkpoints:Object.freeze({firstSaleWorkday:5,twoCustomerWorkday:10,majorReviewWorkday:15}),
 automaticPersonnelAction:false});
const STANDARD_RAMP=Object.freeze({version:'2026-12-07-training-first',effectiveStart:'2026-12-07',weeks:Object.freeze([0,50000,75000,100000]),week2StretchCents:75000,trainingTargetHours:18,trainingPlannedHours:24,automaticPersonnelAction:false,compensationChanged:false});
function rampApplies(tier,startDate){return tier==='standard'&&startDate>=STANDARD_RAMP.effectiveStart;}
function rampTarget(workdays){let total=0;for(let i=0;i<workdays;i++)total+=(STANDARD_RAMP.weeks[Math.floor(i/5)]??100000)/5;return total;}
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
function miamiDay(v){const d=new Date(v);if(!Number.isFinite(d.getTime()))throw Error('INVALID_CAPTURE_DATE');return formatter.format(d);}
function day(v){if(typeof v!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(v))throw Error('INVALID_DATE');const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)throw Error('INVALID_DATE');return d;}
function money(v){if(!Number.isSafeInteger(v)||v<0||v>100000000000)throw Error('INVALID_CREDIT_AMOUNT');return v;}
function review({tier,startDate,throughDate,credits=[]}={}){
 if(!['standard','senior'].includes(tier))throw Error('INVALID_TIER');
 const start=day(startDate),end=day(throughDate);const days=(end-start)/86400000;
 if(days<0||days>=30)throw Error('INVALID_TRIAL_RANGE');
 if(!Array.isArray(credits)||credits.length>10000)throw Error('INVALID_CREDITS');
 const accelerated=rampApplies(tier,startDate),workDates=[];
 let workdays=0,day10=null;for(let i=0;i<=days;i++){const d=new Date(+start+i*86400000);if(d.getUTCDay()!==0&&d.getUTCDay()!==6){workdays++;workDates.push(d.toISOString().slice(0,10));if(workdays===10)day10=d.toISOString().slice(0,10);}}
 const weekRevenue=[0,0,0,0,0,0];
 const seen=new Set(),customers=new Set(),early=new Set();let revenueCents=0,day10RevenueCents=0;
 for(const c of credits){if(!c||typeof c.orderId!=='string'||!c.orderId||typeof c.customerId!=='string'||!c.customerId||!['NEW_CUSTOMER','ACTIVE_UPSELL','MANUALLY_SOLD_RENEWAL'].includes(c.source))throw Error('INVALID_CREDIT');
  if(seen.has(c.orderId))throw Error('DUPLICATE_ORDER');seen.add(c.orderId);
  const date=miamiDay(c.capturedAt),gross=money(c.grossCents),refund=money(c.refundCents??0);if(refund>gross)throw Error('INVALID_CREDIT_AMOUNT');
  if(date<startDate||date>throughDate)continue;const net=gross-refund;revenueCents+=net;if(day10&&date<=day10)day10RevenueCents+=net;
  if(accelerated){const elapsed=workDates.filter(d=>d<=date).length;const index=Math.max(0,Math.floor((elapsed-1)/5));weekRevenue[index]+=net;}
  if(net>0&&c.source==='NEW_CUSTOMER'){customers.add(c.customerId);if(!day10||date<=day10)early.add(c.customerId);}
 }
 if(!Number.isSafeInteger(revenueCents))throw Error('INVALID_REVENUE_TOTAL');
 const targetCents=accelerated?rampTarget(workdays):POLICY[tier].weeklyQuotaCents*workdays/5;
 const attainment=targetCents?revenueCents/targetCents*100:null;
 // Advisory benchmark for newly signed trials; no retrospective contract change or automated action.
 const day10TargetCents=accelerated?50000:POLICY[tier].weeklyQuotaCents*2;if(accelerated)day10RevenueCents=weekRevenue[1];
 const legacy=startDate<'2026-11-29';
 const day10Due=!legacy&&day10!==null;
 const band=legacy?'LEGACY_REVIEW':!day10Due?'PENDING':accelerated?(day10RevenueCents>=75000?'EXCEPTIONAL':day10RevenueCents>=50000?'MEETS':'COACHING_REVIEW'):
  day10RevenueCents*2<day10TargetCents?'BELOW_MINIMUM':
  day10RevenueCents*4<day10TargetCents*3?'FINAL_WARNING':
  day10RevenueCents<day10TargetCents?'CONDITIONAL':
  day10RevenueCents*4<day10TargetCents*5?'MEETS':
  day10RevenueCents*2<day10TargetCents*3?'EXCEEDS':'EXCEPTIONAL';
 const day10Review={policy:accelerated?STANDARD_RAMP.version:'2026-11-29-proposed-signed-trial',throughDate:day10Due?day10:null,
  targetCents:day10TargetCents,minimumCents:accelerated?50000:day10TargetCents/2,
  collectedCents:day10Due?day10RevenueCents:null,band,ownerReviewRequired:day10Due,
  ledgerCompletenessVerified:false,automaticPersonnelAction:false,earnedPayUnaffected:true,
  limitations:accelerated?'Week two only; no first-week revenue minimum. Human coaching review, not a retention floor. Review signed terms, actual selling opportunity, holidays and ledger completeness.':'Recorded net receipts from first ten scheduled weekdays only. Confirm signed policy, actual opportunity, holidays, outages, training, refunds and ledger completeness before any owner decision.'};
 const grade=attainment===null?null:attainment>=125?'A+':attainment>=100?'A':attainment>=90?'B+':attainment>=80?'B':attainment>=60?'C':revenueCents>0?'D':'F';
 const ramp=accelerated?{version:STANDARD_RAMP.version,weeks:STANDARD_RAMP.weeks.map((target,i)=>({week:i+1,targetCents:target,stretchCents:i===1?75000:null,collectedCents:weekRevenue[i],scheduledDaysElapsed:Math.min(5,Math.max(0,workdays-i*5)),status:i===0?'TRAINING_FIRST':workdays<(i+1)*5?'IN_PROGRESS':weekRevenue[i]>=target?'MET':'COACHING_REVIEW'})),fourWeekTargetCents:225000,automaticPersonnelAction:false,compensationChanged:false}:undefined;
 return {tier,startDate,throughDate,workdays,targetCents,revenueCents,day10Review,...(ramp?{ramp}:{}),attainmentPercent:attainment===null?null:Math.round(attainment*100)/100,grade,newPayingCustomers:customers.size,newPayingCustomersByDay10:early.size,twoCustomerMilestone:accelerated?(early.size>=2?'met':'advisory_only'):early.size>=2?'met':workdays>=10?'not_met':'pending',ownerReviewRequired:true,automaticPersonnelAction:false,earnedPayUnaffected:true,limitations:'Calendar weekdays only; owner must review training, holidays, outages, lead quality and ledger completeness. Not a payroll or retention decision.'};
}
// A budget and calendar only; no worker enrollment, actual payroll, or hiring decision.
function trialPlan({startDate,tiers,reserveCents}={}){
 const start=day(startDate);
 if(!Array.isArray(tiers)||tiers.length<1||tiers.length>2||tiers.some(t=>!['standard','senior'].includes(t)))throw Error('INVALID_TRIAL_TIERS');
 const reserve=reserveCents===undefined?null:money(reserveCents);
 const workDates=[];
 for(let i=0;i<30;i++){const d=new Date(+start+i*86400000);if(d.getUTCDay()!==0&&d.getUTCDay()!==6)workDates.push(d.toISOString().slice(0,10));}
 const endDate=new Date(+start+29*86400000).toISOString().slice(0,10);
 const members=tiers.map(tier=>({tier,plannedHours:workDates.length*6,plannedBaseCents:workDates.length*6*POLICY[tier].hourlyCents,plannedRevenueTargetCents:rampApplies(tier,startDate)?rampTarget(workDates.length):workDates.length*POLICY[tier].weeklyQuotaCents/5}));
 const plannedBaseCents=members.reduce((a,m)=>a+m.plannedBaseCents,0);
 return {startDate,endDate,workdays:workDates.length,members,plannedBaseCents,reserveCents:reserve,
  reserveShortfallCents:reserve===null?null:Math.max(0,plannedBaseCents-reserve),reserveCoversPlannedBase:reserve===null?null:reserve>=plannedBaseCents,
  checkpoints:{day5:workDates[4],day10:workDates[9],day15:workDates[14],day30:endDate},
  currentLongTermOpenings:2,possibleLongTermOpenings:2,launchTiers:['standard','standard'],seniorRequiresProvenPerformance:true,firstPayday:null,payrollIntervalDays:14,
  enrollmentAuthorized:false,payrollInitiated:false,ownerReviewRequired:true,
  limitations:'Planned six-hour weekdays only; actual earned hours and applicable pay rules govern. Reserve excludes commissions, fees and other liabilities. No payday inferred until signed schedule is reviewed.'};
}
function enrollmentPlan(input={}){
 if(input.confirm!=='OWNER_CONFIRMED_PAID_TRIAL'||input.signedTermsConfirmed!==true||input.payScheduleReviewed!==true||input.fairOpportunityConfirmed!==true)throw Error('TRIAL_CONFIRMATION_REQUIRED');
 if(!Array.isArray(input.members)||input.members.length<1||input.members.length>2)throw Error('INVALID_TRIAL_TIERS');
 const seen=new Set();
 const members=input.members.map(m=>{
  if(!m||typeof m.managerId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(m.managerId))throw Error('INVALID_SALES_IDENTIFIER');
  if(seen.has(m.managerId))throw Error('DUPLICATE_TRIAL_MANAGER');seen.add(m.managerId);
  if(typeof m.agreementReference!=='string'||m.agreementReference.trim().length<12||m.agreementReference.length>180)throw Error('SIGNED_TRIAL_AGREEMENT_REQUIRED');
  return {managerId:m.managerId,tier:m.tier,agreementReference:m.agreementReference.trim()};
 });
 const plan=trialPlan({startDate:input.startDate,tiers:members.map(m=>m.tier),reserveCents:input.reserveCents});
 if(plan.reserveCoversPlannedBase!==true)throw Error('TRIAL_RESERVE_INSUFFICIENT');
 return {plan,members};
}
// Planning only. The first payday is entered from a reviewed signed schedule,
// not inferred from an employee's performance or from an unapproved wage lag.
function paySchedule(input={}){
 if(input.scheduleReviewed!==true||typeof input.agreementReference!=='string'||input.agreementReference.trim().length<12||input.agreementReference.length>180)throw Error('PAY_SCHEDULE_REVIEW_REQUIRED');
 const start=day(input.startDate),first=day(input.firstPayday);
 const endFirst=new Date(+start+13*86400000);
 const lag=(first-endFirst)/86400000;
 if(lag<1||lag>14)throw Error('INVALID_FIRST_PAYDAY');
 const fmt=d=>d.toISOString().slice(0,10);
 const periods=[];
 for(let offset=0;offset<30;offset+=14){
  periods.push({startDate:fmt(new Date(+start+offset*86400000)),endDate:fmt(new Date(+start+Math.min(offset+13,29)*86400000)),
   payday:fmt(new Date(+first+offset*86400000)),finalPartialPeriod:offset+14>30});
 }
 return {intervalDays:14,firstPayday:input.firstPayday,periods,earnedPayNeverPerformanceGated:true,
  paymentInitiated:false,complianceCertified:false,finalPayReviewRequired:true,
  limitations:'Calendar planning only. Confirm local payday, holidays, final-pay deadlines, actual hours and applicable rules before each payment. Pay earned is never conditioned on revenue.'};
}
// Recognition is nonfinancial, evidence-gated and requires a human decision.
function recognition(input={}){
 if(!['standard','senior'].includes(input.tier))throw Error('INVALID_TIER');
 const count=money(input.newPayingCustomers),week=money(input.weeklyRevenueCents),month=money(input.monthlyRevenueCents);
 const monthlyQuota=input.tier==='standard'?216700:433300;
 if(input.monthlyQuotaCents!==monthlyQuota)throw Error('INVALID_MONTHLY_QUOTA');
 const weeklyQuota=POLICY[input.tier].weeklyQuotaCents;
 const complete=input.ledgerComplete===true&&input.qualityReviewed===true&&input.qualityPassed===true;
 const eligible=[];
 if(complete){
  if(count>=1)eligible.push('RISING_STAR');
  if(week>=weeklyQuota)eligible.push('CERTIFIED_CLOSER');
  if(week*4>=weeklyQuota*5)eligible.push('REVENUE_CHAMPION');
  if(week*2>=weeklyQuota*3)eligible.push('ELITE');
  if(month>=monthlyQuota*2)eligible.push('PRESIDENTS_CLUB');
 }
 return {eligibleForOwnerReview:eligible,evidenceComplete:complete,automaticAward:false,
  automaticPromotion:false,compensationChanged:false,earnedPayUnaffected:true,
  limitations:'Recognition only. Complete reconciled sales and quality review are required. Leadership eligibility needs a separate sustained performance and coaching review.'};
}
// Proposed advancement criteria; owner approval and signed pay remain separate.
function seniorReview(input={}){
 if(!Array.isArray(input.weeklyRevenueCents)||input.weeklyRevenueCents.length!==4)throw Error('INVALID_PROMOTION_WEEKS');
 const weeks=input.weeklyRevenueCents.map(money),missing=[];
 for(const key of ['trialCompleted','academyCertified','ledgerReviewed','trialAccepted','bilingualVerified','qualityPassed','reliabilityPassed'])if(input[key]!==true)missing.push(key);
 if(weeks.some(v=>v<POLICY.standard.weeklyQuotaCents))missing.push('fourStandardTargetWeeks');
 if(weeks.filter(v=>v>=POLICY.senior.weeklyQuotaCents).length<2)missing.push('twoSeniorTargetWeeks');
 return {eligible:missing.length===0,missing,weeklyRevenueCents:weeks,criteriaVersion:'SBC_SENIOR_ADVANCEMENT_PROPOSED_V1',ownerApprovalRequired:true,automaticPromotion:false,compensationChanged:false,earnedPayUnaffected:true};
}
// Owner-reviewed actual payable minutes; no automatic deduction, wage cap or payout.
function trialPayroll(input={}){
 if(input.hoursReviewed!==true||input.signedRateConfirmed!==true)throw Error('PAYROLL_REVIEW_REQUIRED');
 if(!['standard','senior'].includes(input.tier))throw Error('INVALID_TIER');
 const start=day(input.startDate);
 if(!Number.isInteger(input.periodIndex)||input.periodIndex<0||input.periodIndex>2)throw Error('INVALID_PAY_PERIOD');
 const minutes=[input.trainingMinutes,input.otherPaidMinutes];
 if(minutes.some(v=>!Number.isSafeInteger(v)||v<0)||minutes[0]+minutes[1]>14*24*60)throw Error('INVALID_PAID_MINUTES');
 const offset=input.periodIndex*14,periodDays=Math.min(14,30-offset),total=minutes[0]+minutes[1];
 if(total>periodDays*24*60)throw Error('INVALID_PAID_MINUTES');
 const date=i=>new Date(+start+i*86400000).toISOString().slice(0,10);
 const hourlyCents=POLICY[input.tier].hourlyCents;
 return {tier:input.tier,periodIndex:input.periodIndex,periodStart:date(offset),periodEnd:date(offset+periodDays-1),
  trainingMinutes:minutes[0],otherPaidMinutes:minutes[1],totalPaidMinutes:total,hourlyCents,
  basePayCents:Math.round(total*hourlyCents/60),paymentInitiated:false,earnedPayNeverPerformanceGated:true,
  complianceCertified:false,limitations:'Straight-time USD base-pay reconciliation only; overtime, adjustments, statutory amounts, commissions, holidays and final-pay obligations must be reviewed separately. Reviewed actual minutes are not automatically verified against the time clock.'};
}
// Deterministic owner coaching: never an AI employment decision or automatic outreach.
function coaching({academy,trial,ledgerReviewed=false}={}){
 if(!academy||typeof academy.certified!=='boolean')throw Error('ACADEMY_EVIDENCE_REQUIRED');
 const actions=[];
 if(!academy.certified)actions.push(academy.ownerReviewRequired?'REVIEW_PAID_TRAINING':'COMPLETE_ACADEMY_AND_PRACTICE');
 if(!trial)actions.push('CONFIRM_TRIAL_ENROLLMENT');
 else if(trial.stage==='UPCOMING')actions.push('PREPARE_ASSIGNED_LEADS_AND_TOOLS');
 else if(trial.sellingDayAssessment?.status==='EVIDENCE_REQUIRED'){
  actions.push('VERIFY_FULL_SELLING_DAY_EVIDENCE');
  if(!ledgerReviewed)actions.push('RECONCILE_SALES_EVIDENCE');
 }
 else{
  const r=trial.review;
  if(!r)actions.push('WAIT_FOR_COMPLETED_REPORTING_DAY');
  else{
   if(!ledgerReviewed)actions.push('RECONCILE_SALES_EVIDENCE');
   if(r.day10Review?.ownerReviewRequired===true)actions.push(r.ramp?'OWNER_WEEK2_COACHING_REVIEW':'OWNER_DAY10_RETENTION_REVIEW');
   if(r.revenueCents<r.targetCents||r.twoCustomerMilestone==='not_met'||['BELOW_MINIMUM','COACHING_REVIEW'].includes(r.day10Review?.band)){
    actions.push('REVIEW_LEAD_AND_TOOL_ACCESS');
    if(ledgerReviewed&&academy.certified)actions.push('PRACTICE_DISCOVERY_AND_CLOSING');
   }else if(ledgerReviewed&&academy.certified)actions.push('REVIEW_RETENTION_AND_FOLLOW_UP_QUALITY');
  }
  if(trial.stage==='OWNER_REVIEW_DUE')actions.push('OWNER_TRIAL_REVIEW');
 }
 return {actions,ledgerOwnerReviewed:ledgerReviewed===true,automaticPersonnelAction:false,automaticOutreach:false,earnedPayUnaffected:true,ownerReviewRequired:true,source:'DETERMINISTIC_RULES_NOT_AI_GENERATED'};
}
// Separate evidence-based launch review. Legacy signed trial reports remain unchanged.
const SELLING_DAY_POLICY=Object.freeze({version:'2026-12-07-full-selling-days-v1',firstFiveTargetCents:50000,secondFiveTargetCents:50000,retentionMinimumCents:100000,thirdWeekTargetCents:75000,requiredFullDays:10,automaticPersonnelAction:false});
// The post-clearance policy cannot be evaluated from scheduled weekdays.
function unverifiedSellingDayAssessment(tier,startDate){
 if(!rampApplies(tier,startDate))return null;
 return {policy:SELLING_DAY_POLICY.version,status:'EVIDENCE_REQUIRED',fullSellingDays:null,day5:null,day10:null,collectedCents:null,firstFiveCents:null,secondFiveCents:null,targetCents:SELLING_DAY_POLICY.retentionMinimumCents,remainingCents:null,evidenceComplete:false,ownerReviewRequired:true,automaticPersonnelAction:false,earnedPayUnaffected:true,limitations:'Verified post-clearance full selling days and reconciled credit evidence are not available from the enrollment report. Calendar projections are not retention evidence.'};
}
function performanceBand(cents){money(cents);return cents>=200000?'ELITE':cents>=150000?'HIGH_PERFORMING':cents>=100000?'ESTABLISHED':cents>=75000?'DEVELOPING':cents>=50000?'MINIMUM':'BELOW_MINIMUM';}
function sellingDayReview({clearanceDate,throughDate,days=[],credits=[],evidenceComplete=false}={}){
 day(clearanceDate);day(throughDate);if(throughDate<clearanceDate)throw Error('INVALID_SELLING_RANGE');
 if(!Array.isArray(days)||days.length>366||!Array.isArray(credits)||credits.length>10000)throw Error('INVALID_SELLING_EVIDENCE');
 const seen=new Set(),eligible=[],unverified=[];
 for(const row of days){if(!row||!['FULL_SELLING','TRAINING','PARTIAL','OUTAGE','APPROVED_LEAVE','OTHER'].includes(row.kind))throw Error('INVALID_SELLING_DAY');
  day(row.date);if(seen.has(row.date))throw Error('DUPLICATE_SELLING_DATE');seen.add(row.date);
  if(row.date<clearanceDate||row.date>throughDate)continue;
  if(row.verified!==true)unverified.push(row.date);else if(row.kind==='FULL_SELLING')eligible.push(row.date);
 }
 eligible.sort();const window=eligible.slice(0,10),day10=window[9]||null,day5=window[4]||null;
 let collectedCents=0,firstFiveCents=0;const orders=new Set();
 for(const c of credits){if(!c||typeof c.orderId!=='string'||!c.orderId||typeof c.customerId!=='string'||!c.customerId||!['NEW_CUSTOMER','ACTIVE_UPSELL','MANUALLY_SOLD_RENEWAL'].includes(c.source))throw Error('INVALID_CREDIT');
  if(orders.has(c.orderId))throw Error('DUPLICATE_ORDER');orders.add(c.orderId);const d=miamiDay(c.capturedAt),gross=money(c.grossCents),refund=money(c.refundCents??0);if(refund>gross)throw Error('INVALID_CREDIT_AMOUNT');
  if(!window.includes(d))continue;const net=gross-refund;collectedCents+=net;if(d<=(day5||throughDate))firstFiveCents+=net;
 }
 if(!Number.isSafeInteger(collectedCents))throw Error('INVALID_REVENUE_TOTAL');
 const complete=evidenceComplete===true&&unverified.length===0;
 return {policy:SELLING_DAY_POLICY.version,fullSellingDays:eligible.length,day5,day10,
  firstFiveCents:complete?firstFiveCents:null,secondFiveCents:complete?collectedCents-firstFiveCents:null,
  collectedCents:complete?collectedCents:null,targetCents:100000,remainingCents:complete?Math.max(0,100000-collectedCents):null,evidenceComplete:complete,unverifiedDates:unverified,status:!complete?'EVIDENCE_REQUIRED':!day10?'PENDING':collectedCents>=100000?'MEETS_MINIMUM':'BELOW_MINIMUM',ownerReviewRequired:true,automaticPersonnelAction:false,earnedPayUnaffected:true,limitations:'Requires authorized verified selling-day evidence and reconciled receipts. No inference from calendar weekdays; no employment or payroll action.'};
}
module.exports={POLICY,STANDARD_RAMP,review,miamiDay,trialPlan,enrollmentPlan,paySchedule,recognition,seniorReview,trialPayroll,coaching,SELLING_DAY_POLICY,sellingDayReview,unverifiedSellingDayAssessment,performanceBand};
