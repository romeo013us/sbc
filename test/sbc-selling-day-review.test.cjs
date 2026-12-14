'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sellingDayReview,performanceBand}=require('../enterprise/sbc-workforce-performance-v2.cjs');
const dates=['2026-12-10','2026-12-11','2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-21','2026-12-22','2026-12-23'];
const rows=dates.map(date=>({date,kind:'FULL_SELLING',verified:true}));
const credit=(date,grossCents,orderId='a',refundCents=0)=>({orderId,customerId:'c',source:'NEW_CUSTOMER',capturedAt:date+'T18:00:00Z',grossCents,refundCents});
const review=(days=rows,credits=[credit(dates[0],100000)],complete=true)=>sellingDayReview({clearanceDate:'2026-12-10',throughDate:'2026-12-23',days,credits,evidenceComplete:complete});
test('training, partial selling and outage days are excluded',()=>{const r=review([{date:'2026-12-07',kind:'TRAINING',verified:true},{date:'2026-12-08',kind:'PARTIAL',verified:true},{date:'2026-12-09',kind:'OUTAGE',verified:true},...rows]);assert.equal(r.fullSellingDays,10);assert.equal(r.day10,dates[9]);});
test('review is pending until ten verified full selling days',()=>{assert.equal(review(rows.slice(0,9)).status,'PENDING');});
test('missing evidence blocks a retention recommendation',()=>{assert.equal(review(rows,[],false).status,'EVIDENCE_REQUIRED');});
test('exact retention minimum and refund adjustment',()=>{assert.equal(review().status,'MEETS_MINIMUM');assert.equal(review(rows,[credit(dates[0],100000,'a',1)]).status,'BELOW_MINIMUM');});
test('sales outside ten-day window excluded and duplicate days rejected',()=>{assert.equal(review(rows,[credit('2026-12-09',100000)]).collectedCents,0);assert.throws(()=>review([...rows,rows[0]]),/DUPLICATE_SELLING_DATE/);});
test('coaching bands use exact cent boundaries',()=>{for(const [n,b] of [[49999,'BELOW_MINIMUM'],[50000,'MINIMUM'],[75000,'DEVELOPING'],[100000,'ESTABLISHED'],[150000,'HIGH_PERFORMING'],[200000,'ELITE']])assert.equal(performanceBand(n),b);});
test('never authorizes personnel action or changes earned pay',()=>{const r=review();assert.equal(r.automaticPersonnelAction,false);assert.equal(r.earnedPayUnaffected,true);});

test('new-standard trial coaching waits for verified selling days instead of old calendar checkpoints',()=>{
 const {coaching,unverifiedSellingDayAssessment}=require('../enterprise/sbc-workforce-performance-v2.cjs');
 const assessment=unverifiedSellingDayAssessment('standard','2026-12-07');
 assert.equal(assessment.status,'EVIDENCE_REQUIRED');assert.equal(assessment.fullSellingDays,null);assert.equal(assessment.collectedCents,null);assert.equal(assessment.targetCents,100000);
 const result=coaching({academy:{certified:false,ownerReviewRequired:false},trial:{tier:'standard',startDate:'2026-12-07',stage:'IN_PROGRESS',sellingDayAssessment:assessment,review:{ramp:{},revenueCents:0,targetCents:50000,day10Review:{ownerReviewRequired:true,band:'COACHING_REVIEW'}}},ledgerReviewed:true});
 assert.equal(result.actions.includes('VERIFY_FULL_SELLING_DAY_EVIDENCE'),true);
 assert.equal(result.actions.includes('COMPLETE_ACADEMY_AND_PRACTICE'),true);
 assert.equal(result.actions.includes('OWNER_WEEK2_COACHING_REVIEW'),false);
 assert.equal(result.actions.includes('OWNER_DAY10_RETENTION_REVIEW'),false);
 assert.equal(result.actions.includes('REVIEW_LEAD_AND_TOOL_ACCESS'),false);
 assert.equal(result.automaticPersonnelAction,false);assert.equal(result.earnedPayUnaffected,true);
 assert.equal(unverifiedSellingDayAssessment('standard','2026-12-01'),null);
 assert.equal(unverifiedSellingDayAssessment('senior','2026-12-07'),null);
});

test('credit follows the exact full selling dates and unknown ledger totals stay unknown',()=>{
 const skip={date:'2026-12-12',kind:'OUTAGE',verified:true};
 const credits=[credit('2026-12-12',80000),credit(dates[1],22000,'b',2000),credit(dates[7],32000,'c')];
 const r=review([...rows,skip],credits);
 assert.equal(r.firstFiveCents,20000);assert.equal(r.secondFiveCents,32000);
 assert.equal(r.status,'BELOW_MINIMUM');
 for(const k of ['collectedCents','remainingCents','firstFiveCents','secondFiveCents'])assert.equal(review(rows,credits,false)[k],null);
});
