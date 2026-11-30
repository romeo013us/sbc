'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../enterprise/sbc-sales-hiring-scorecard-v1.cjs');
const full={verifiedClosingHistory:20,englishRoleplay:15,spanishRoleplay:20,objectionClosing:20,crmFluency:10,accountOwnership:10,reliability:5};
test('strict hiring requires 85/100 plus verified bilingual closing and references',()=>{
 const p=H.evaluate({...full,verifiedClosingHistory:15},{referenceVerified:true,salesEvidenceVerified:true,englishLive:true,spanishLive:true,closingSimulationPassed:true});
 assert.equal(p.score,95);assert.equal(p.decision,'SHORTLIST');
 const low=H.evaluate({...full,spanishRoleplay:10},{referenceVerified:true,salesEvidenceVerified:true,englishLive:true,spanishLive:true,closingSimulationPassed:true});
 assert.equal(low.decision,'DO_NOT_ADVANCE');
});
test('strong paper score cannot bypass live bilingual demonstrations or evidence',()=>{
 const p=H.evaluate(full,{referenceVerified:false,salesEvidenceVerified:false,englishLive:true,spanishLive:false,closingSimulationPassed:true});
 assert.equal(p.score,100);assert.equal(p.decision,'HOLD_FOR_VERIFICATION');
 assert(p.missing.includes('LIVE_SPANISH_REQUIRED'));
});
test('do not use sex, age, race, national origin or other protected traits',()=>{
 const p=H.evaluate({...full,gender:'female',age:28,race:'any'},{
 referenceVerified:true,salesEvidenceVerified:true,englishLive:true,spanishLive:true,closingSimulationPassed:true
 });
 assert.equal(p.decision,'SHORTLIST');
 assert(!JSON.stringify(p).includes('female'));
});
test('reject invalid, inflated, negative and missing rubric scores',()=>{
 for(const bad of [{...full,englishRoleplay:99},{...full,reliability:-1},{...full,crmFluency:NaN},{...full,englishRoleplay:undefined}])
 assert.throws(()=>H.evaluate(bad,{}),/INVALID_SCORE/);
});
test('30-day trial checkpoints and two-of-four minimum with final review',()=>{
 const p=H.probation({weeklyCollectedCents:[70000,62000,45000,68000],weeklyQuotaCents:60000,
 verifiedSales:true,attendanceReviewed:true,ownerApproval:false});
 assert.equal(p.metWeeks,3);assert.equal(p.recommendation,'OWNER_DECISION_REQUIRED');
 const fail=H.probation({weeklyCollectedCents:[10000,10000,20000,30000],weeklyQuotaCents:60000,
 verifiedSales:true,attendanceReviewed:true,ownerApproval:false});
 assert.equal(fail.recommendation,'BELOW_PERFORMANCE_GATE');
});
test('profit forecast includes base payroll, commissions and fixed costs, not just sales',()=>{
 const p=H.forecast({monthlyRevenueCents:1300000,productGrossMarginBps:4000,
 standardManagers:1,seniorManagers:1,hoursPerWeek:30,weeksPerMonth:52/12,
 fixedOverheadCents:100000});
 assert.equal(p.monthlyRevenueCents,1300000);
 assert(p.monthlyBasePayCents>140000);
 assert(p.monthlyCommissionCents>0);
 assert(p.estimatedOperatingContributionCents<300000);
 assert.equal(p.isForecast,true);
});

const v2Full={independentClosing:25,coldCalling:20,objectionHandling:15,spokenCommunication:10,customerDiscovery:10,accountOwnership:5,technicalAptitude:5,professionalism:5,reliability:5};
test('standard interview rubric is 100 points and does not require Spanish or prior sales verification',()=>{
 const r=H.evaluateTier('standard',v2Full,{englishLive:true,closingSimulationPassed:true});
 assert.equal(r.score,100);assert.equal(r.minimumScore,80);assert.deepEqual(r.missing,[]);
 assert.equal(r.ownerReviewRequired,true);assert.equal(r.automaticHiring,false);
});
test('senior requires live bilingual skills and demonstrated prior closing evidence',()=>{
 const r=H.evaluateTier('senior',v2Full,{englishLive:true,closingSimulationPassed:true});
 assert.equal(r.minimumScore,90);assert(r.missing.includes('LIVE_SPANISH_REQUIRED'));
 assert(r.missing.includes('VERIFIED_SALES_RESULTS_REQUIRED'));
 const complete=H.evaluateTier('senior',v2Full,{englishLive:true,spanishLive:true,closingSimulationPassed:true,salesEvidenceVerified:true,referenceVerified:true});
 assert.deepEqual(complete.missing,[]);assert.equal(complete.scoreThresholdMet,true);
});
test('tier interview validates all scores and never issues a personnel decision',()=>{
 assert.throws(()=>H.evaluateTier('director',v2Full,{}),/INVALID_TIER/);
 assert.throws(()=>H.evaluateTier('standard',{...v2Full,independentClosing:26},{}),/INVALID_SCORE/);
 assert.throws(()=>H.evaluateTier('standard',{...v2Full,coldCalling:undefined},{}),/INVALID_SCORE/);
 const r=H.evaluateTier('standard',{...v2Full,independentClosing:0},{englishLive:true,closingSimulationPassed:true});
 assert.equal(r.scoreThresholdMet,false);assert.equal(r.ownerReviewRequired,true);assert.equal(r.decision,undefined);
});

test('new-hire forecast uses signed V2 policy thresholds and rates, not legacy assumptions',()=>{
 const scenario={monthlyRevenueCents:1300000,productGrossMarginBps:4000,standardManagers:1,seniorManagers:1,hoursPerWeek:30,weeksPerMonth:52/12,fixedOverheadCents:100000};
 const r=H.forecast(scenario);
 assert.equal(r.monthlyCommissionCents,54600);
 assert.equal(r.estimatedOperatingContributionCents,222400);
 assert.equal(r.compensationPolicy,'V2_PROPOSED_SIGNED_TERMS');
 assert.equal(r.paymentInitiated,false);
 const standard={...scenario,standardManagers:1,seniorManagers:0,monthlyRevenueCents:216700};
 assert.equal(H.forecast(standard).monthlyCommissionCents,7801);
 assert.equal(H.forecast({...standard,monthlyRevenueCents:216699}).monthlyCommissionCents,0);
 const senior={...scenario,standardManagers:0,seniorManagers:1,monthlyRevenueCents:433300};
 assert.equal(H.forecast(senior).monthlyCommissionCents,20798);
 assert.equal(H.forecast({...senior,monthlyRevenueCents:433299}).monthlyCommissionCents,0);
});

test('capacity planning uses one researcher per two AMs and 40 selling days',()=>{
 const r=H.capacity({standardManagers:2,seniorManagers:0,researchers:1,fulfillment:0,availableLeads:815,leadsPerManagerDay:10,researchLeadsPerDay:16,qualifiedYieldBps:10000,weeklyResearchCostCents:9000,weeklyFulfillmentCostCents:15000,monthlyRevenueCents:1300000,productGrossMarginBps:4000,fixedOverheadCents:10000});
 assert.equal(r.recommendedResearchers,1);assert.equal(r.dailyDemand,20);assert.equal(r.dailySupply,16);assert.equal(r.leadsAfter40Days,655);assert.equal(r.runwayDays,203);assert.equal(r.alert,'HEALTHY');assert.equal(r.weeklyBasePayrollCents,39000);assert.equal(r.automaticHiring,false);
});
test('capacity shortage, qualification yield and zero burn are explicit',()=>{
 const common={standardManagers:6,seniorManagers:0,researchers:1,fulfillment:1,availableLeads:100,leadsPerManagerDay:10,researchLeadsPerDay:20,qualifiedYieldBps:5000,weeklyResearchCostCents:9000,weeklyFulfillmentCostCents:15000,monthlyRevenueCents:2600000,productGrossMarginBps:4000,fixedOverheadCents:10000};
 const r=H.capacity(common);assert.equal(r.recommendedResearchers,3);assert.equal(r.researcherGap,2);assert.equal(r.dailySupply,10);assert.equal(r.runwayDays,2);assert.equal(r.alert,'CRITICAL');assert.equal(r.shortfall40Days,1900);
 const steady=H.capacity({...common,researchers:6,availableLeads:815});assert.equal(steady.runwayDays,null);assert.equal(steady.alert,'SUSTAINABLE');
 assert.throws(()=>H.capacity({...common,qualifiedYieldBps:10001}),/INVALID_CAPACITY_INPUT/);
});
