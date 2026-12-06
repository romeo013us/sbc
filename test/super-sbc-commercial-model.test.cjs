'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { scorePeriod, planCapacity } = require('../enterprise/super-sbc-commercial-model.cjs');
const paid = { id:'a', customerId:'c', channel:'am', collectedCents:49900, refundedCents:0, fulfillmentCents:17465, commissionCents:4491, processingCents:1500 };
test('one order is attributed once and exact contribution reconciles', () => {
  const result = scorePeriod([paid, {...paid}], { fixedCostsCents:10000 });
  assert.equal(result.netCollectedCents,49900);
  assert.equal(result.contributionCents,26444);
  assert.equal(result.modeledOperatingResultCents,16444);
  assert.equal(result.channels.am.netCollectedCents,49900);
  assert.equal(result.orderCount,1);
});
test('conflicting duplicate evidence is rejected', () => {
  assert.throws(()=>scorePeriod([paid,{...paid,collectedCents:1}]),/conflicting/);
});
test('missing costs are not silently assumed to be zero', () => {
  const result=scorePeriod([{...paid,fulfillmentCents:undefined}]);
  assert.equal(result.contributionCents,null);
  assert.equal(result.modeledOperatingResultCents,null);
  assert.deepEqual(result.missingCostOrderIds,['a']);
});
test('refunds reduce collected revenue and unattributed sales remain visible', () => {
  const result=scorePeriod([{...paid,channel:undefined,refundedCents:9900}]);
  assert.equal(result.netCollectedCents,40000);
  assert.equal(result.channels.unattributed.netCollectedCents,40000);
});
test('lead capacity rounds up and excludes invalid conversion assumptions', () => {
  const result=planCapacity({amCount:10,dailyTargetCents:40000,daysPerWeek:5,averageOrderCents:49900,leadConversion:0.05,qualifiedLeadsPerWeek:80});
  assert.equal(result.weeklyTargetCents,2000000);
  assert.equal(result.ordersRequired,41);
  assert.equal(result.leadsRequired,820);
  assert.equal(result.leadGap,740);
  assert.throws(()=>planCapacity({amCount:10,dailyTargetCents:40000,daysPerWeek:5,averageOrderCents:49900,leadConversion:0,qualifiedLeadsPerWeek:80}));
});
