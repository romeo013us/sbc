'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../enterprise/sbc-sales-champions-360.cjs');
const credit=(orderId,grossCents,capturedAt='2026-12-08T16:00:00Z',extra={})=>({tenantId:1,managerId:'m1',orderId,grossCents,directCostCents:0,capturedAt,proofVerified:true,ownerAttested:true,source:'NEW_CUSTOMER',...extra});
const base={tenantId:1,managerId:'m1',asOf:'2026-12-13T20:00:00Z'};
test('weekly thresholds are highest only, uncapped recognition and not payable',()=>{
 const r=C.progress({...base,credits:[credit('a',150000)]});
 assert.equal(r.level,'Platinum');assert.equal(r.nextLevel,'Diamond');assert.equal(r.remainingCents,50000);
 assert.equal(r.weekRevenueCents,150000);assert.equal(r.paymentInitiated,false);assert.equal(r.bonusProgramActive,false);assert.equal(r.payableBonusCents,null);
 assert.equal(C.bonusPreview(150000,20000).proposedTierBonusCents,6000);
});
test('refunds, future records and Miami week boundary do not inflate rankings',()=>{
 const r=C.progress({...base,credits:[credit('a',75000,'2026-12-07T04:59:59Z'),credit('b',100000,'2026-12-07T05:00:00Z',{refundCents:25000}),credit('c',900000,'2026-12-14T05:00:00Z')]});
 assert.equal(r.weekRevenueCents,75000);assert.equal(r.level,'Silver');assert.equal(r.bestCompletedWeekCents,75000);
});
test('canonical credit proof, tenant, manager and duplicate checks fail closed',()=>{
 for(const change of [{tenantId:2},{managerId:'m2'},{proofVerified:false},{ownerAttested:false}])assert.throws(()=>C.progress({...base,credits:[credit('x',75000,undefined,change)]}));
 assert.throws(()=>C.progress({...base,credits:[credit('x',75000),credit('x',75000)]}),/DUPLICATE/);
});
test('no previous record is not zero, no fabricated competitor or payable award',()=>{
 const r=C.progress({...base,credits:[]});assert.equal(r.bestCompletedWeekCents,null);assert.equal(r.level,null);assert.equal(r.leaderboard,null);assert.equal(r.payableBonusCents,null);
});
test('bonus previews fail closed when contribution is unknown or insufficient',()=>{
 assert.equal(C.bonusPreview(100000,null).withinIllustrativeBudget,false);
 assert.equal(C.bonusPreview(100000,2999).withinIllustrativeBudget,false);
 assert.equal(C.bonusPreview(100000,3000).withinIllustrativeBudget,true);
 assert.equal(C.bonusPreview(100000,3000).payableBonusCents,null);
});
