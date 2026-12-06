'use strict';
const channels = new Set(['am','self_service','office_box','hosting_renewal','repeat_order','partner','unattributed']);
const costKeys = ['fulfillmentCents','commissionCents','processingCents'];
function nonnegative(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(`${name} must be a nonnegative integer`);
  return value;
}
function safe(value) {
  if (!Number.isSafeInteger(value)) throw new RangeError('integer overflow');
  return value;
}
function optionalCost(value, name) { return value == null ? null : nonnegative(value,name); }
function scorePeriod(orders, {fixedCostsCents=null}={}) {
  if (!Array.isArray(orders)) throw new TypeError('orders must be an array');
  const fixed = optionalCost(fixedCostsCents,'fixedCostsCents');
  const seen = new Map(), customers = new Set(), missingCostOrderIds = [], totals = {};
  let netCollectedCents=0, knownContribution=0;
  for (const order of orders) {
    if (!order || typeof order.id !== 'string' || !order.id.trim()) throw new TypeError('stable order id required');
    const row = {id:order.id, customerId:order.customerId ?? null, channel:order.channel ?? 'unattributed', collectedCents:nonnegative(order.collectedCents,'collectedCents'), refundedCents:nonnegative(order.refundedCents,'refundedCents')};
    if (!channels.has(row.channel)) throw new TypeError('unrecognized channel');
    if (row.customerId !== null && (typeof row.customerId !== 'string' || !row.customerId.trim())) throw new TypeError('invalid customer id');
    for (const key of costKeys) row[key]=optionalCost(order[key],key);
    const signature=JSON.stringify(row);
    if (seen.has(row.id)) {
      if (seen.get(row.id)!==signature) throw new Error(`conflicting duplicate order: ${row.id}`);
      continue;
    }
    seen.set(row.id,signature);
    if (row.customerId && row.collectedCents>0) customers.add(row.customerId);
    const net=safe(row.collectedCents-row.refundedCents);
    netCollectedCents=safe(netCollectedCents+net);
    const bucket=totals[row.channel] ??= {orderCount:0,netCollectedCents:0};
    bucket.orderCount++; bucket.netCollectedCents=safe(bucket.netCollectedCents+net);
    if (costKeys.some(key=>row[key]===null)) missingCostOrderIds.push(row.id);
    else knownContribution=safe(knownContribution+safe(net-row.fulfillmentCents-row.commissionCents-row.processingCents));
  }
  const contributionCents=missingCostOrderIds.length ? null : knownContribution;
  return {orderCount:seen.size, payingCustomerCount:customers.size, netCollectedCents, contributionCents, fixedCostsCents:fixed, modeledOperatingResultCents:fixed===null||contributionCents===null?null:safe(contributionCents-fixed), channels:totals, missingCostOrderIds};
}
function planCapacity({amCount,dailyTargetCents,daysPerWeek,averageOrderCents,leadConversion,qualifiedLeadsPerWeek}) {
  for (const [name,value] of Object.entries({amCount,dailyTargetCents,daysPerWeek,averageOrderCents,qualifiedLeadsPerWeek})) nonnegative(value,name);
  if (daysPerWeek<1||daysPerWeek>7||averageOrderCents===0||!Number.isFinite(leadConversion)||leadConversion<=0||leadConversion>1) throw new RangeError('invalid capacity assumptions');
  const weeklyTargetCents=safe(amCount*dailyTargetCents*daysPerWeek);
  const ordersRequired=safe(Math.ceil(weeklyTargetCents/averageOrderCents));
  const leadsRequired=safe(Math.ceil(ordersRequired/leadConversion));
  return {weeklyTargetCents,ordersRequired,leadsRequired,qualifiedLeadsPerWeek,leadGap:Math.max(0,leadsRequired-qualifiedLeadsPerWeek)};
}
module.exports={scorePeriod,planCapacity};
