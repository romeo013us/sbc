'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const POLICY=require('../enterprise/sbc-sales-compensation-v1.cjs');
const paid=(orderId,managerId='mgr1',grossCents=40000,costCents=16000,capturedAt='2026-11-13T15:00:00Z')=>({
 tenantId:1,orderId,managerId,grossCents,directCostCents:costCents,capturedAt,
 proofVerified:true,ownerAttested:true,source:'NEW_CUSTOMER'
});
test('standard quota gates commission on the entire eligible monthly profit',()=>{
 const below=POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard',credits:[...Array.from({length:6},(_,i)=>paid('ord'+i))]});
 assert.equal(below.revenueCents,240000);
 assert.equal(below.commissionCents,0);
 assert.equal(below.quotaCents,260000);
 const hit=POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard',credits:[...Array.from({length:7},(_,i)=>paid('ord'+i))]});
 assert.equal(hit.revenueCents,280000);
 assert.equal(hit.profitCents,168000);
 assert.equal(hit.commissionCents,16800);
 assert.equal(hit.eligible,true);
});
test('senior earns 15 percent only after reaching the senior monthly quota',()=>{
 const credits=Array.from({length:11},(_,i)=>paid('s'+i));
 const r=POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'senior',credits});
 assert.equal(r.quotaCents,433300);
 assert.equal(r.revenueCents,440000);
 assert.equal(r.profitCents,264000);
 assert.equal(r.commissionCents,39600);
});
test('tenant boundaries, inactive proof, and duplicate order credit fail closed',()=>{
 assert.throws(()=>POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard',credits:[paid('x'),{...paid('x'),tenantId:2}]}),/CREDIT_TENANT_MISMATCH/);
 assert.throws(()=>POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard',credits:[paid('x'),paid('x')]}),/DUPLICATE_SALES_CREDIT/);
 assert.throws(()=>POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard',credits:[{...paid('x'),proofVerified:false}]}),/CAPTURE_PROOF_REQUIRED/);
 assert.throws(()=>POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard',credits:[{...paid('x'),managerId:'other'}]}),/CREDIT_MANAGER_MISMATCH/);
});
test('refunds and cost overruns reduce profit and never yield negative commission',()=>{
 const r=POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard',credits:[
  {...paid('a', 'mgr1',200000,210000),refundCents:20000},
  paid('b','mgr1',100000,90000)
 ]});
 assert.equal(r.revenueCents,280000);
 assert.equal(r.profitCents,-20000);
 assert.equal(r.commissionCents,0);
});
test('month classification uses Miami date at UTC boundary',()=>{
 const credits=[paid('close','mgr1',300000,100000,'2026-12-01T03:30:00Z')];
 const november=POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard',credits});
 assert.equal(november.revenueCents,300000);
 const december=POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-12',tier:'standard',credits});
 assert.equal(december.revenueCents,0);
});
test('rejects an unrecognized tier, malformed month and bogus monetary values',()=>{
 assert.throws(()=>POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'director',credits:[]}),/INVALID_COMPENSATION_TIER/);
 assert.throws(()=>POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-13',tier:'standard',credits:[]}),/INVALID_SALES_MONTH/);
 assert.throws(()=>POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard',credits:[{...paid('x'),directCostCents:-1}]}),/INVALID_CREDIT_AMOUNT/);
});
test('daily sales objective remains a team target separate from individual quotas',()=>{
 assert.equal(POLICY.TEAM_DAILY_TARGET_CENTS,60000);
 assert.equal(POLICY.TEAM_MONTHLY_TARGET_CENTS,1300000);
 assert.equal(POLICY.TIERS.standard.hourlyCents,500);
 assert.equal(POLICY.TIERS.senior.hourlyCents,600);
});

test('explicit V2 terms use new rates while all legacy terms remain unchanged',()=>{
 const standard=POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard_v2',credits:[paid('v2','mgr1',216700,100000)]});
 assert.equal(standard.quotaCents,216700);assert.equal(standard.commissionBps,900);assert.equal(standard.commissionCents,10503);
 const senior=POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'senior_v2',credits:[paid('s2','mgr1',433300,200000)]});
 assert.equal(senior.commissionBps,1200);assert.equal(senior.commissionCents,27996);
 const below=POLICY.statement({tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard_v2',credits:[paid('below','mgr1',216699,0)]});
 assert.equal(below.eligible,false);assert.equal(below.commissionCents,0);
 assert.equal(POLICY.TIERS.standard.commissionBps,1000);assert.equal(POLICY.TIERS.senior.commissionBps,1500);
});

test('earnings progress measures Miami weeks and trailing 30 calendar days without changing payout terms',()=>{
 const credits=[
  paid('outside','mgr1',10000,0,'2026-10-30T03:59:59Z'),
  paid('start','mgr1',20000,0,'2026-10-31T04:00:00Z'),
  {...paid('week','mgr1',60000,10000,'2026-11-23T05:00:00Z'),refundCents:5000},
  paid('future','mgr1',90000,0,'2026-11-30T05:00:00Z')
 ];
 const r=POLICY.earningsProgress({tenantId:1,managerId:'mgr1',tier:'standard_v2',credits,asOf:'2026-11-29T20:00:00Z'});
 assert.equal(r.weekStart,'2026-11-23');assert.equal(r.rollingStart,'2026-10-31');
 assert.equal(r.weekRevenueCents,55000);assert.equal(r.rollingRevenueCents,75000);
 assert.equal(r.weekMinimumCents,50000);assert.equal(r.weekMinimumMet,true);
 assert.equal(r.payoutCycle,'CALENDAR_MONTH');assert.equal(r.paymentInitiated,false);
 assert.equal(r.profitCents,undefined);
 const legacy=POLICY.earningsProgress({tenantId:1,managerId:'mgr1',tier:'standard',credits,asOf:'2026-11-29T20:00:00Z'});
 assert.equal(legacy.weekMinimumCents,null);assert.equal(legacy.weekMinimumMet,null);
 assert.throws(()=>POLICY.earningsProgress({tenantId:1,managerId:'mgr1',tier:'standard_v2',credits:[credits[0],credits[0]],asOf:'2026-11-29T20:00:00Z'}),/DUPLICATE_SALES_CREDIT/);
});

test('weekly sales goals stay uncapped and stretch goals never become commission gates',()=>{
 const r=POLICY.earningsProgress({tenantId:1,managerId:'mgr1',tier:'standard_v2',credits:[paid('great','mgr1',160000,10000,'2026-11-23T05:00:00Z')],asOf:'2026-11-29T20:00:00Z'});
 assert.equal(r.goals.minimumCents,50000);assert.equal(r.goals.growthCents,100000);assert.equal(r.goals.exceptionalCents,150000);
 assert.equal(r.goals.attainmentPercent,320);assert.equal(r.goals.band,'EXCEPTIONAL');assert.equal(r.goals.remainingGrowthCents,0);assert.equal(r.goals.additionalCommissionGate,false);
 assert.equal(r.goals.commissionCapCents,null);
 const noTerms=POLICY.earningsProgress({tenantId:1,managerId:'mgr1',tier:null,credits:[],asOf:'2026-11-29T20:00:00Z'});
 assert.equal(noTerms.goals,null);
});
test('30-day proposed cycle uses scheduled weekdays, net receipts and full eligible gross profit, never creates payable money',()=>{
 const r=POLICY.previewCycle({tenantId:1,managerId:'mgr1',tier:'standard_v2',startDay:'2026-11-02',excludedDays:['2026-11-26'],asOf:'2026-12-02T05:00:00Z',credits:[
 paid('prior','mgr1',100000,0,'2026-11-02T04:59:59Z'),
 {...paid('in','mgr1',250000,80000,'2026-11-02T05:00:00Z'),refundCents:40000},
 paid('next','mgr1',90000,0,'2026-12-02T05:00:00Z')]});
 assert.equal(r.endDay,'2026-12-01');assert.equal(r.sellingDays,21);assert.equal(r.minimumCents,210000);
 assert.equal(r.revenueCents,210000);assert.equal(r.profitCents,130000);assert.equal(r.conditionalCommissionCents,11700);
 assert.equal(r.minimumMet,true);assert.equal(r.cycleEnded,true);assert.equal(r.payableCommissionCents,null);assert.equal(r.paymentInitiated,false);
 assert.throws(()=>POLICY.previewCycle({tenantId:1,managerId:'mgr1',tier:'standard_v2',startDay:'2026-11-31',credits:[]}),/INVALID_CYCLE_DATE/);
 assert.throws(()=>POLICY.previewCycle({tenantId:1,managerId:'mgr1',tier:'standard_v2',startDay:'2026-11-02',excludedDays:['2026-11-07'],credits:[]}),/INVALID_EXCLUDED_DAY/);
});
test('incomplete or below-minimum cycle is not presented as earned commission',()=>{
 const r=POLICY.previewCycle({tenantId:1,managerId:'mgr1',tier:'senior_v2',startDay:'2026-11-02',asOf:'2026-11-03T18:00:00Z',credits:[paid('one','mgr1',100000,10000,'2026-11-02T05:00:00Z')]});
 assert.equal(r.minimumMet,false);assert.equal(r.cycleEnded,false);assert.equal(r.conditionalCommissionCents,0);assert.equal(r.payableCommissionCents,null);
 assert.equal(r.fulfillmentVerified,false);assert.equal(r.signedTermsVerified,false);
});

test('cycle preview allocates rounded aggregate commission exactly, including loss orders, without payable claims',()=>{
 const asOf='2026-12-02T06:00:00Z',captured='2026-11-03T16:00:00Z';
 const input={tenantId:1,managerId:'mgr1',tier:'standard_v2',startDay:'2026-11-02',asOf,credits:[
  paid('a','mgr1',100001,0,captured),paid('b','mgr1',150000,0,captured),paid('loss','mgr1',10000,20000,captured)]};
 const r=POLICY.previewCycle(input);
 assert.equal(r.minimumMet,true);assert.equal(r.profitCents,240001);
 assert.equal(r.conditionalCommissionCents,21600);
 assert.equal(r.lines.reduce((sum,line)=>sum+line.conditionalCommissionCents,0),21600);
 assert.equal(r.lines.find(line=>line.orderId==='loss').conditionalCommissionCents,0);
 assert(r.lines.every(line=>line.payableCommissionCents===null));
 assert.deepEqual(r.lines,POLICY.previewCycle({...input,credits:input.credits.slice().reverse()}).lines);
});

const HOLD=require('../enterprise/sbc-commission-hold-v1.cjs');
test('December commission payday is February 1 Miami, not January 1',()=>{
 assert.equal(HOLD.schedule('2026-12',['2027-01-01T04:59:59Z'],'2027-01-31T23:00:00Z').payday,'2027-02-01');
 assert.equal(HOLD.schedule('2026-12',['2027-01-01T04:59:59Z'],'2027-02-01T04:59:59Z').holdElapsed,false);
 assert.equal(HOLD.schedule('2026-12',['2027-01-01T04:59:59Z'],'2027-02-01T05:00:00Z').holdElapsed,true);
});
test('late January capture carries statement past short February',()=>{
 assert.equal(HOLD.schedule('2027-01',['2027-02-01T04:59:59Z'],'2027-03-01T15:00:00Z').payday,'2027-04-01');
});
test('invalid and wrong-month evidence fails closed',()=>{
 assert.throws(()=>HOLD.schedule('2027-01',['bad'],'2027-03-01T00:00:00Z'));
 assert.throws(()=>HOLD.schedule('2027-01',['2027-02-02T00:00:00Z'],'2027-03-01T00:00:00Z'));
});
test('new signed standard hold tier keeps monthly quota gate and 9 percent of qualifying profit',()=>{
 const input={tenantId:1,managerId:'mgr1',month:'2026-11',tier:'standard_hold_v1'};
 const below=POLICY.statement({...input,credits:[paid('below','mgr1',216699,0)]});
 assert.equal(below.commissionCents,0);
 const hit=POLICY.statement({...input,credits:[paid('hit','mgr1',216700,100000)]});
 assert.equal(hit.commissionCents,10503);
 const progress=POLICY.earningsProgress({tenantId:1,managerId:'mgr1',tier:'standard_hold_v1',credits:[],asOf:'2026-11-29T20:00:00Z'});
 assert.equal(progress.goals.minimumCents,50000);assert.equal(progress.goals.growthCents,75000);
});

test('signed compensation projection never substitutes proposed terms or exposes costs',()=>{
 assert.equal(POLICY.signedTermsSummary(null),null);
 const s=POLICY.signedTermsSummary('standard_hold_v1');
 assert.equal(s.hourlyCents,500);assert.equal(s.weeklyMinimumCents,50000);
 assert.equal(s.monthlyQuotaCents,216700);assert.equal(s.commissionBps,900);
 assert.equal(s.commissionBasis,'ELIGIBLE_GROSS_PROFIT');
 assert.equal(s.holdDays,30);assert.equal(s.payoutCycle,'CALENDAR_MONTH');
 assert.equal(s.paymentInitiated,false);
 assert.throws(()=>POLICY.signedTermsSummary('unknown'),/INVALID_COMPENSATION_TIER/);
});
