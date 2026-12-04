'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {POLICY,review}=require('../enterprise/sbc-workforce-performance-v2.cjs');
const sale=(id,customerId,day,grossCents,refundCents=0)=>({orderId:id,customerId,capturedAt:day+'T16:00:00Z',grossCents,refundCents,source:'NEW_CUSTOMER'});
test('policy preserves tier distinctions and separates payroll from reviews',()=>{
 assert.equal(POLICY.standard.commissionBps,900);assert.equal(POLICY.senior.commissionBps,1200);
 assert.equal(POLICY.standard.spanish,'preferred');assert.equal(POLICY.senior.spanish,'required');
 assert.equal(POLICY.standard.weeklyQuotaCents,50000);assert.equal(POLICY.senior.weeklyQuotaCents,100000);
 assert.equal(POLICY.payroll.intervalDays,14);assert.equal(POLICY.payroll.lagDays,null);
});
test('two weeks count unique net-paying new customers and refunds',()=>{
 const r=review({tier:'standard',startDate:'2026-11-30',throughDate:'2026-12-11',credits:[sale('1','a','2026-12-01',50000),sale('2','a','2026-12-02',10000),sale('3','b','2026-12-09',50000,10000),sale('4','c','2026-12-10',5000,5000)]});
 assert.equal(r.workdays,10);assert.equal(r.revenueCents,100000);assert.equal(r.newPayingCustomers,2);assert.equal(r.grade,'A');assert.equal(r.twoCustomerMilestone,'met');assert.equal(r.automaticPersonnelAction,false);
});
test('three-week senior target, dates, empty evidence and duplicate orders',()=>{
 const r=review({tier:'senior',startDate:'2026-11-30',throughDate:'2026-12-18',credits:[]});
 assert.equal(r.targetCents,300000);assert.equal(r.grade,'F');assert.equal(r.ownerReviewRequired,true);
 assert.throws(()=>review({tier:'standard',startDate:'2026-02-30',throughDate:'2026-03-04'}),/INVALID_DATE/);
 assert.throws(()=>review({tier:'standard',startDate:'2026-11-30',throughDate:'2026-12-18',credits:[sale('1','a','2026-12-01',10),sale('1','b','2026-12-02',20)]}),/DUPLICATE_ORDER/);
});

test('paid competitive trial budget covers all scheduled weekdays in the full 30 calendar days',()=>{
 const {trialPlan}=require('../enterprise/sbc-workforce-performance-v2.cjs');
 const p=trialPlan({startDate:'2026-11-30',tiers:['standard','senior'],reserveCents:145200});
 assert.equal(p.endDate,'2026-12-29');assert.equal(p.workdays,22);
 assert.equal(p.plannedBaseCents,145200);assert.equal(p.reserveShortfallCents,0);
 assert.equal(p.checkpoints.day5,'2026-12-04');assert.equal(p.checkpoints.day10,'2026-12-11');assert.equal(p.checkpoints.day15,'2026-12-18');
 assert.equal(p.enrollmentAuthorized,false);assert.equal(p.payrollInitiated,false);
 assert.equal(p.currentLongTermOpenings,2);
 assert.deepEqual(p.launchTiers,['standard','standard']);
 assert.equal(p.seniorRequiresProvenPerformance,true);
 const insufficient=trialPlan({startDate:'2026-11-30',tiers:['standard','standard'],reserveCents:120000});
 assert.equal(insufficient.reserveShortfallCents,12000);assert.equal(insufficient.reserveCoversPlannedBase,false);
});
test('trial plan never invents a payday or accepts invalid dates, tiers or reserve amounts',()=>{
 const {trialPlan}=require('../enterprise/sbc-workforce-performance-v2.cjs');
 assert.throws(()=>trialPlan({startDate:'2026-02-30',tiers:['standard']}),/INVALID_DATE/);
 assert.throws(()=>trialPlan({startDate:'2026-11-30',tiers:['standard','senior','senior']}),/INVALID_TRIAL_TIERS/);
 assert.throws(()=>trialPlan({startDate:'2026-11-30',tiers:['standard'],reserveCents:-1}),/INVALID_CREDIT_AMOUNT/);
 const p=trialPlan({startDate:'2026-11-30',tiers:['standard']});
 assert.equal(p.firstPayday,null);assert.equal(p.reserveCoversPlannedBase,null);
});

test('enrollment validates the signed paid trial, unique members and funded base-pay commitment',()=>{
 const {enrollmentPlan}=require('../enterprise/sbc-workforce-performance-v2.cjs');
 const input={startDate:'2026-11-30',members:[{managerId:'a',tier:'standard',agreementReference:'signed-agreement-a'},{managerId:'b',tier:'senior',agreementReference:'signed-agreement-b'}],reserveCents:145200,confirm:'OWNER_CONFIRMED_PAID_TRIAL',signedTermsConfirmed:true,payScheduleReviewed:true,fairOpportunityConfirmed:true};
 const p=enrollmentPlan(input);
 assert.equal(p.plan.plannedBaseCents,145200);assert.equal(p.members.length,2);
 assert.throws(()=>enrollmentPlan({...input,reserveCents:145199}),/TRIAL_RESERVE_INSUFFICIENT/);
 assert.throws(()=>enrollmentPlan({...input,payScheduleReviewed:false}),/TRIAL_CONFIRMATION_REQUIRED/);
 assert.throws(()=>enrollmentPlan({...input,members:[input.members[0],input.members[0]]}),/DUPLICATE_TRIAL_MANAGER/);
 assert.throws(()=>enrollmentPlan({...input,members:[{...input.members[0],agreementReference:'x'}]}),/SIGNED_TRIAL_AGREEMENT_REQUIRED/);
});

test('biweekly schedule requires explicit reviewed payday and never gates earned pay on sales',()=>{
 const {paySchedule}=require('../enterprise/sbc-workforce-performance-v2.cjs');
 const input={startDate:'2026-11-30',firstPayday:'2026-12-18',scheduleReviewed:true,agreementReference:'signed-pay-schedule-01'};
 const p=paySchedule(input);
 assert.equal(p.intervalDays,14);assert.equal(p.periods[0].startDate,'2026-11-30');
 assert.equal(p.periods[0].endDate,'2026-12-13');assert.equal(p.periods[1].payday,'2027-01-01');
 assert.equal(p.periods[2].endDate,'2026-12-29');assert.equal(p.earnedPayNeverPerformanceGated,true);
 assert.equal(p.paymentInitiated,false);assert.equal(p.complianceCertified,false);
 assert.throws(()=>paySchedule({...input,scheduleReviewed:false}),/PAY_SCHEDULE_REVIEW_REQUIRED/);
 assert.throws(()=>paySchedule({...input,firstPayday:'2026-11-29'}),/INVALID_FIRST_PAYDAY/);
});
test('recognition is provisional on incomplete ledger and does not grant pay or promotion',()=>{
 const {recognition}=require('../enterprise/sbc-workforce-performance-v2.cjs');
 const input={tier:'standard',newPayingCustomers:1,weeklyRevenueCents:75000,monthlyRevenueCents:433400,monthlyQuotaCents:216700,ledgerComplete:true,qualityReviewed:true,qualityPassed:true};
 const r=recognition(input);
 assert.deepEqual(r.eligibleForOwnerReview,['RISING_STAR','CERTIFIED_CLOSER','REVENUE_CHAMPION','ELITE','PRESIDENTS_CLUB']);
 assert.equal(r.automaticAward,false);assert.equal(r.compensationChanged,false);
 assert.deepEqual(recognition({...input,ledgerComplete:false}).eligibleForOwnerReview,[]);
 assert.deepEqual(recognition({...input,qualityPassed:false}).eligibleForOwnerReview,[]);
 assert.throws(()=>recognition({...input,monthlyQuotaCents:1}),/INVALID_MONTHLY_QUOTA/);
});

test('Senior advancement needs four completed weeks, demonstrated Senior capacity, certification and explicit quality review',()=>{
 const {seniorReview}=require('../enterprise/sbc-workforce-performance-v2.cjs');
 const base={trialCompleted:true,academyCertified:true,ledgerReviewed:true,trialAccepted:true,bilingualVerified:true,qualityPassed:true,reliabilityPassed:true,weeklyRevenueCents:[50000,100000,50000,100000]};
 const result=seniorReview(base);
 assert.equal(result.eligible,true);assert.equal(result.automaticPromotion,false);assert.equal(result.compensationChanged,false);
 for(const key of ['trialCompleted','academyCertified','ledgerReviewed','trialAccepted','bilingualVerified','qualityPassed','reliabilityPassed'])assert.equal(seniorReview({...base,[key]:false}).eligible,false,key);
 assert.equal(seniorReview({...base,weeklyRevenueCents:[49999,150000,50000,100000]}).eligible,false);
 assert.equal(seniorReview({...base,weeklyRevenueCents:[50000,50000,50000,100000]}).eligible,false);
 assert.throws(()=>seniorReview({...base,weeklyRevenueCents:[50000]}),/INVALID_PROMOTION_WEEKS/);
});

test('trial payroll reconciliation uses enrolled tier and reviewed actual paid minutes, including training, never sales quota',()=>{
 const {trialPayroll}=require('../enterprise/sbc-workforce-performance-v2.cjs');
 const input={tier:'standard',startDate:'2026-11-30',periodIndex:0,trainingMinutes:480,otherPaidMinutes:3120,hoursReviewed:true,signedRateConfirmed:true};
 const p=trialPayroll(input);
 assert.equal(p.periodStart,'2026-11-30');assert.equal(p.periodEnd,'2026-12-13');assert.equal(p.totalPaidMinutes,3600);assert.equal(p.basePayCents,30000);
 assert.equal(p.paymentInitiated,false);assert.equal(p.earnedPayNeverPerformanceGated,true);
 assert.equal(trialPayroll({...input,tier:'senior'}).basePayCents,36000);
 assert.equal(trialPayroll({...input,trainingMinutes:600,otherPaidMinutes:3600}).basePayCents,35000);
 assert.equal(trialPayroll({...input,periodIndex:2,trainingMinutes:0,otherPaidMinutes:720}).periodEnd,'2026-12-29');
 assert.throws(()=>trialPayroll({...input,periodIndex:2}),/INVALID_PAID_MINUTES/);
 assert.throws(()=>trialPayroll({...input,hoursReviewed:false}),/PAYROLL_REVIEW_REQUIRED/);
 assert.throws(()=>trialPayroll({...input,trainingMinutes:-1}),/INVALID_PAID_MINUTES/);
 assert.throws(()=>trialPayroll({...input,periodIndex:3}),/INVALID_PAY_PERIOD/);
});

test('coaching prioritizes training and evidence review rather than blaming employees for incomplete records',()=>{
 const {coaching}=require('../enterprise/sbc-workforce-performance-v2.cjs');
 const academy={certified:false,ownerReviewRequired:true};
 assert.deepEqual(coaching({academy,trial:null}).actions,['REVIEW_PAID_TRAINING','CONFIRM_TRIAL_ENROLLMENT']);
 const trial={stage:'IN_PROGRESS',review:{workdays:10,revenueCents:0,targetCents:100000,newPayingCustomers:0,twoCustomerMilestone:'not_met'}};
 const incomplete=coaching({academy:{certified:true},trial});
 assert(incomplete.actions.includes('RECONCILE_SALES_EVIDENCE'));assert(incomplete.actions.includes('REVIEW_LEAD_AND_TOOL_ACCESS'));
 assert.equal(incomplete.automaticPersonnelAction,false);assert.equal(incomplete.earnedPayUnaffected,true);
 const confirmed=coaching({academy:{certified:true},trial,ledgerReviewed:true});
 assert(confirmed.actions.includes('PRACTICE_DISCOVERY_AND_CLOSING'));assert(confirmed.actions.includes('REVIEW_LEAD_AND_TOOL_ACCESS'));
 assert.equal(confirmed.automaticOutreach,false);
});

test('day 10 review measures exact first-ten-workday receipts without allowing later sales to erase the checkpoint',()=>{
 const r=review({tier:'standard',startDate:'2026-11-30',throughDate:'2026-12-14',credits:[sale('a','a','2026-12-10',50000,1),sale('b','b','2026-12-14',100000)]});
 assert.equal(r.day10Review.throughDate,'2026-12-11');
 assert.equal(r.day10Review.collectedCents,49999);
 assert.equal(r.day10Review.targetCents,100000);
 assert.equal(r.day10Review.minimumCents,50000);
 assert.equal(r.day10Review.band,'BELOW_MINIMUM');
 assert.equal(r.day10Review.ownerReviewRequired,true);
 assert.equal(r.day10Review.automaticPersonnelAction,false);
 assert.equal(r.day10Review.earnedPayUnaffected,true);
});
test('day 10 bands use exact cents and retain the full quota as expectation for both tiers',()=>{
 for(const [tier,factor] of [['standard',1],['senior',2]]){
  for(const [amount,band] of [[0,'BELOW_MINIMUM'],[49999,'BELOW_MINIMUM'],[50000,'FINAL_WARNING'],[74999,'FINAL_WARNING'],[75000,'CONDITIONAL'],[99999,'CONDITIONAL'],[100000,'MEETS'],[124999,'MEETS'],[125000,'EXCEEDS'],[149999,'EXCEEDS'],[150000,'EXCEPTIONAL']]){
   const r=review({tier,startDate:'2026-11-30',throughDate:'2026-12-11',credits:[sale('a','a','2026-12-10',amount*factor)]});
   assert.equal(r.day10Review.band,band,tier+' '+amount);
  }
 }
});
test('day 10 checkpoint is pending before ten completed scheduled weekdays and does not infer evidence completeness',()=>{
 const r=review({tier:'standard',startDate:'2026-11-30',throughDate:'2026-12-10',credits:[]});
 assert.equal(r.day10Review.band,'PENDING');
 assert.equal(r.day10Review.collectedCents,null);
 assert.equal(r.day10Review.ownerReviewRequired,false);
 assert.equal(r.day10Review.ledgerCompletenessVerified,false);
});
test('day 10 benchmark does not retroactively change earlier trial agreements',()=>{
 const r=review({tier:'standard',startDate:'2026-11-16',throughDate:'2026-11-27',credits:[]});
 assert.equal(r.day10Review.band,'LEGACY_REVIEW');
 assert.equal(r.day10Review.ownerReviewRequired,false);
});
test('coaching explicitly calls for day 10 retention review while still requiring verified company-side opportunity',()=>{
 const r=review({tier:'standard',startDate:'2026-11-30',throughDate:'2026-12-11',credits:[]});
 const out=require('../enterprise/sbc-workforce-performance-v2.cjs').coaching({academy:{certified:true},trial:{stage:'IN_PROGRESS',review:r},ledgerReviewed:false});
 assert(out.actions.includes('OWNER_DAY10_RETENTION_REVIEW'));
 assert(out.actions.includes('RECONCILE_SALES_EVIDENCE'));
 assert(out.actions.includes('REVIEW_LEAD_AND_TOOL_ACCESS'));
 assert.equal(out.automaticPersonnelAction,false);
});

test('new Standard launch ramp has no first-week revenue minimum and independent weekly targets',()=>{
 const r1=review({tier:'standard',startDate:'2026-12-07',throughDate:'2026-12-11'});
 assert.equal(r1.targetCents,0);assert.equal(r1.grade,null);assert.equal(r1.ramp.weeks[0].status,'TRAINING_FIRST');
 const r2=review({tier:'standard',startDate:'2026-12-07',throughDate:'2026-12-18',credits:[sale('a','a','2026-12-11',20000),sale('b','b','2026-12-18',50000)]});
 assert.equal(r2.targetCents,50000);assert.equal(r2.day10Review.collectedCents,50000);assert.equal(r2.day10Review.targetCents,50000);assert.equal(r2.day10Review.band,'MEETS');assert.equal(r2.ramp.weeks[1].stretchCents,75000);
 const r4=review({tier:'standard',startDate:'2026-12-07',throughDate:'2027-01-01'});assert.equal(r4.targetCents,225000);assert.equal(r4.ramp.weeks[2].targetCents,75000);assert.equal(r4.ramp.weeks[3].targetCents,100000);assert.equal(r4.ramp.automaticPersonnelAction,false);
 const old=review({tier:'standard',startDate:'2026-11-30',throughDate:'2026-12-11'});assert.equal(old.targetCents,100000);assert.equal(old.ramp,undefined);
 const senior=review({tier:'senior',startDate:'2026-12-07',throughDate:'2026-12-11'});assert.equal(senior.targetCents,100000);
});
