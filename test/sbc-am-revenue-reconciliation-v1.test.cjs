'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {reconcile}=require('../enterprise/sbc-am-revenue-reconciliation-v1.cjs');
const now='2026-12-14T21:00:00Z';
const order={orderId:'o1',providerOrderId:'s1',tenantId:1,expectedCents:19900};
const payment={paymentId:'p1',providerOrderId:'s1',status:'COMPLETED',currency:'USD',grossCents:10000,refundCents:1000,disputed:false,capturedAt:'2026-12-14T20:00:00Z'};
const input={tenantId:1,locationId:'loc1',asOf:now,orders:[order],snapshot:{tenantId:1,locationId:'loc1',observedAt:now,complete:true,payments:[payment]}};
test('partial capture and refund use actual provider cents, not order price',()=>{const r=reconcile(input);assert.equal(r.status,'MATCHED_SNAPSHOT');assert.equal(r.grossCents,10000);assert.equal(r.netCents,9000);assert.equal(r.partialOrders,1);assert.equal(r.paymentInitiated,false);assert.equal(r.providerVerified,false);});
test('duplicate payment or order identity blocks the entire total',()=>{for(const x of [{...input,snapshot:{...input.snapshot,payments:[payment,payment]}},{...input,orders:[order,{...order,orderId:'o2'}]}]){const r=reconcile(x);assert.equal(r.status,'HOLD');assert.equal(r.netCents,null);}});
test('unmapped, disputed, non-USD and future captures hold',()=>{for(const p of [{...payment,providerOrderId:'unknown'},{...payment,disputed:true},{...payment,currency:'EUR'},{...payment,capturedAt:'2026-12-15T00:00:00Z'},{...payment,refundCents:10001}])assert.equal(reconcile({...input,snapshot:{...input.snapshot,payments:[p]}}).status,'HOLD');});
test('pending payment is not collected; explicit QA excluded from totals',()=>{const r=reconcile({...input,orders:[order,{...order,orderId:'qa',providerOrderId:'qa-s',qa:true}],snapshot:{...input.snapshot,payments:[{...payment,status:'PENDING',refundCents:0},{...payment,paymentId:'qa-p',providerOrderId:'qa-s'}]}});assert.equal(r.netCents,0);assert.equal(r.pendingPayments,1);assert.equal(r.qaPayments,1);});
test('stale, incomplete, wrong tenant or wrong location snapshots are unavailable',()=>{for(const delta of [{complete:false},{tenantId:2},{locationId:'other'},{observedAt:'2026-12-13T00:00:00Z'}])assert.equal(reconcile({...input,snapshot:{...input.snapshot,...delta}}).netCents,null);});
test('overpayment and payment without refund evidence hold; multiple captures can match one order',()=>{for(const p of [{...payment,grossCents:20000},{...payment,refundCents:undefined}])assert.equal(reconcile({...input,snapshot:{...input.snapshot,payments:[p]}}).status,'HOLD');const r=reconcile({...input,snapshot:{...input.snapshot,payments:[payment,{...payment,paymentId:'p2',grossCents:9900,refundCents:0}]}});assert.equal(r.netCents,18900);assert.equal(r.partialOrders,0);});

test('rejects normalized calendar rollovers in evidence, preserves valid offset timestamps',()=>{
 const asOf='2026-03-02T12:00:00Z',capture={...payment,capturedAt:'2026-03-02T10:30:00-01:00'};
 const snapshot={...input.snapshot,observedAt:asOf,payments:[capture]};
 assert.equal(reconcile({...input,asOf,snapshot}).status,'MATCHED_SNAPSHOT');
 for(const bad of ['2026-02-30T12:00:00Z','2026-02-29T12:00:00Z','2026-03-01T24:00:00Z','2026-03-02 11:40:00Z']){
  assert.equal(reconcile({...input,asOf,snapshot:{...snapshot,payments:[{...payment,capturedAt:bad}]}}).netCents,null);
  assert.equal(reconcile({...input,asOf,snapshot:{...snapshot,observedAt:bad}}).status,'HOLD');
 }
});
