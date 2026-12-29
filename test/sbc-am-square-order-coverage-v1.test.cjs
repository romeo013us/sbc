'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createSquareOrderEvidenceAuthority}=require('../enterprise/sbc-am-square-order-coverage-v1.cjs');

const secret=['test','only','secret','with','sufficient','entropy','for','unit','testing'].join('-');
const scope={tenantId:7,orderId:'sbc-100',providerOrderId:'sq-order-100',expectedCents:19900,currency:'USD',locationId:'loc-1'};
const order={id:'sq-order-100',reference_id:'sbc-100',location_id:'loc-1',total_money:{amount:19900,currency:'USD'},tenders:[{type:'CARD',payment_id:'pay-1',amount_money:{amount:19900,currency:'USD'}}]};
const payment=(id,amount=19900,extra={})=>({id,order_id:'sq-order-100',location_id:'loc-1',status:'COMPLETED',source_type:'CARD',amount_money:{amount,currency:'USD'},total_money:{amount,currency:'USD'},...extra});
function provider({order:providerOrder=order,payments={},refunds={},disputes=[],pages=[]}={}){
 const calls=[];let currentOrder=providerOrder;
 return {calls,get order(){return currentOrder;},set order(value){currentOrder=value;},fetchOrder:async id=>{calls.push('order:'+id);return currentOrder.id===id?currentOrder:null;},fetchPayment:async id=>{calls.push('payment:'+id);if(!(id in payments))throw Error('missing payment');return payments[id];},
  fetchRefund:async id=>{calls.push('refund:'+id);if(!(id in refunds))throw Error('missing refund');return refunds[id];},
  fetchDisputes:async cursor=>{calls.push('disputes:'+(cursor||''));return pages.length?pages.shift():{disputes,cursor:null};}};
}
const refund=(id,paymentId,status='COMPLETED',amount=0)=>({id,payment_id:paymentId,location_id:'loc-1',status,amount_money:{amount,currency:'USD'}});
function setup(opts={}){const p=provider({payments:{'pay-1':payment('pay-1')},...opts});return {p,authority:createSquareOrderEvidenceAuthority({secret,provider:p,now:()=>Date.parse('2026-12-28T03:00:00Z')} )};}
async function run(authority,p,overrides={}){const {order:overrideOrder,...scopeOverrides}=overrides;if(overrideOrder)p.order=overrideOrder;return authority.reconcile({...scope,...scopeOverrides});}

test('complete provider-backed order coverage issues a verifiable capture proof, not settlement proof',async()=>{
 const {p,authority}=setup();const result=await run(authority,p);
 assert.equal(result.status,'VERIFIED');assert.equal(result.orderCoverageComplete,true);
 assert.equal(result.grossCapturedCents,19900);assert.equal(result.refundCents,0);assert.equal(result.netCapturedCents,19900);
 assert.equal(result.settled,false);assert.equal(authority.verify(result.evidence,scope).valid,true);
});
test('split tenders are reconciled across every payment before issuing proof',async()=>{
 const splitOrder={...order,total_money:{amount:19900,currency:'USD'},tenders:[{type:'CARD',payment_id:'pay-1',amount_money:{amount:10000,currency:'USD'}},{type:'CARD',payment_id:'pay-2',amount_money:{amount:9900,currency:'USD'}}]};
 const {p,authority}=setup({payments:{'pay-1':payment('pay-1',10000),'pay-2':payment('pay-2',9900)}});
 const r=await run(authority,p,{order:splitOrder});assert.equal(r.status,'VERIFIED');assert.equal(r.grossCapturedCents,19900);
});
test('card tender uses its documented associated payment ID when payment_id is absent',async()=>{
 const cardOrder={...order,tenders:[{type:'CARD',id:'pay-1',amount_money:{amount:19900,currency:'USD'}}]};
 const {p,authority}=setup();
 const r=await run(authority,p,{order:cardOrder});
 assert.equal(r.status,'VERIFIED');assert.ok(p.calls.includes('payment:pay-1'));
});
test('missing or non-payment tender prevents complete order coverage',async()=>{
 const {p,authority}=setup();const r=await run(authority,p,{order:{...order,tenders:[{type:'CASH'}]}});assert.equal(r.status,'HOLD');assert.equal(r.orderCoverageComplete,false);
});
test('mixed non-card tender blocks card-only order capture proof',async()=>{
 const mixedOrder={...order,tenders:[{type:'CARD',payment_id:'pay-1'},{type:'CASH',id:'cash-tender-1',payment_id:'pay-2'}]};
 const {p,authority}=setup({payments:{'pay-1':payment('pay-1',10000),'pay-2':payment('pay-2',9900)}});
 const r=await run(authority,p,{order:mixedOrder});
 assert.equal(r.status,'HOLD');assert.equal(r.reason,'NON_CARD_TENDER_NOT_ELIGIBLE_FOR_CARD_CAPTURE_PROOF');
});
test('partial capture does not satisfy the order balance',async()=>{
 const partialOrder={...order,tenders:[{type:'CARD',payment_id:'pay-1',amount_money:{amount:10000,currency:'USD'}}]};
 const {p,authority}=setup({order:partialOrder,payments:{'pay-1':payment('pay-1',10000)}});const r=await run(authority,p);assert.equal(r.status,'REVIEW_REQUIRED');assert.equal(r.netCapturedCents,10000);
});
test('wrong tenant, order, location, currency or expected amount fails closed',async()=>{
 const {p,authority}=setup();
 for(const x of [{tenantId:0},{orderId:'other'},{providerOrderId:'other'},{locationId:'other'},{currency:'CAD'},{expectedCents:10000}])assert.notEqual((await run(authority,p,x)).status,'VERIFIED');
});
test('Square order must reference the exact SBC order ID',async()=>{const {p,authority}=setup({order:{...order,reference_id:'different-sbc-order'}});assert.equal((await run(authority,p)).status,'HOLD');});
test('tip amounts are excluded from order revenue and non-card tender is not capture proof',async()=>{
 const tipped=payment('pay-1',19900,{total_money:{amount:21900,currency:'USD'},tip_money:{amount:2000,currency:'USD'}});
 const q=setup({order:{...order,tenders:[{type:'CARD',payment_id:'pay-1',amount_money:{amount:21900,currency:'USD'}}]},payments:{'pay-1':tipped}});const r=await run(q.authority,q.p);assert.equal(r.status,'VERIFIED');assert.equal(r.grossCapturedCents,19900);
 const cash=setup({payments:{'pay-1':payment('pay-1',19900,{source_type:'CASH'})}});assert.equal((await run(cash.authority,cash.p)).status,'HOLD');
});
test('order tender amount must reconcile to the linked payment total including tip',async()=>{
 const mismatched={...order,tenders:[{type:'CARD',payment_id:'pay-1',amount_money:{amount:19899,currency:'USD'}}]};
 const {p,authority}=setup();
 const r=await run(authority,p,{order:mismatched});
 assert.equal(r.status,'HOLD');assert.equal(r.reason,'TENDER_PAYMENT_AMOUNT_MISMATCH');
});
test('payment identity and amount mismatch never issues proof',async()=>{
 for(const bad of [payment('other'),{...payment('pay-1'),order_id:'other'},{...payment('pay-1'),location_id:'other'},{...payment('pay-1'),status:'PENDING'},{...payment('pay-1'),amount_money:{amount:19900,currency:'CAD'}}]){
  const {p,authority}=setup({payments:{'pay-1':bad}});assert.notEqual((await run(authority,p)).status,'VERIFIED');
 }
});
test('completed refund reduces net capture and blocks full-payment proof',async()=>{
 const pmt=payment('pay-1',19900,{refund_ids:['ref-1'],refunded_money:{amount:1000,currency:'USD'}});
 const {p,authority}=setup({payments:{'pay-1':pmt},refunds:{'ref-1':refund('ref-1','pay-1','COMPLETED',1000)}});
 const r=await run(authority,p);assert.equal(r.status,'REVIEW_REQUIRED');assert.equal(r.refundCents,1000);assert.equal(r.netCapturedCents,18900);
});
test('pending refund holds instead of silently counting it as zero',async()=>{
 const pmt=payment('pay-1',19900,{refund_ids:['ref-1'],refunded_money:{amount:0,currency:'USD'}});
 const {p,authority}=setup({payments:{'pay-1':pmt},refunds:{'ref-1':refund('ref-1','pay-1','PENDING',1000)}});
 assert.equal((await run(authority,p)).status,'HOLD');
});
test('refund identity, payment link and reported total are checked',async()=>{
 const pmt=payment('pay-1',19900,{refund_ids:['ref-1'],refunded_money:{amount:1000,currency:'USD'}});
 for(const bad of [refund('other','pay-1','COMPLETED',1000),refund('ref-1','other','COMPLETED',1000),refund('ref-1','pay-1','COMPLETED',900)]){
  const {p,authority}=setup({payments:{'pay-1':pmt},refunds:{'ref-1':bad}});assert.equal((await run(authority,p)).status,'HOLD');
 }
});
test('dispute against any order payment blocks proof',async()=>{
 const {p,authority}=setup({disputes:[{id:'d1',location_id:'loc-1',disputed_payment:{payment_id:'pay-1'}}]});
 assert.equal((await run(authority,p)).status,'HOLD');
});
test('duplicate payment or refund identifiers fail closed',async()=>{
 const {p,authority}=setup();assert.equal((await run(authority,p,{order:{...order,tenders:[{type:'CARD',payment_id:'pay-1',amount_money:{amount:19900,currency:'USD'}},{type:'CARD',payment_id:'pay-1',amount_money:{amount:19900,currency:'USD'}}]}})).status,'HOLD');
 const pmt=payment('pay-1',19900,{refund_ids:['r1','r1'],refunded_money:{amount:0,currency:'USD'}});
 const q=setup({payments:{'pay-1':pmt}});assert.equal((await run(q.authority,q.p)).status,'HOLD');
});
test('provider failures and malformed pagination never issue proof',async()=>{
 const broken={fetchOrder:async()=>order,fetchPayment:async()=>{throw Error('down')},fetchRefund:async()=>{},fetchDisputes:async()=>({disputes:[],cursor:null})};
 const brokenAuthority=createSquareOrderEvidenceAuthority({secret,provider:broken,now:()=>Date.parse('2026-12-28T03:00:00Z')});
 assert.equal((await brokenAuthority.reconcile(scope)).status,'HOLD');
 const q=setup({pages:[{disputes:[],cursor:'same'},{disputes:[],cursor:'same'}]});assert.equal((await run(q.authority,q.p)).status,'HOLD');
});
test('proof tampering, scope substitution and expiry are rejected',async()=>{
 const {p,authority}=setup();const r=await run(authority,p);const proof=r.evidence;
 assert.equal(authority.verify({...proof,payload:{...proof.payload,netCapturedCents:1}},scope).valid,false);
 assert.equal(authority.verify(proof,{...scope,tenantId:8}).valid,false);
 assert.equal(authority.verify(proof,{}).valid,false);
 const expired=createSquareOrderEvidenceAuthority({secret,provider:p,now:()=>Date.parse('2026-12-28T04:00:00Z'),maxAgeMs:60000});
 assert.equal(expired.verify(proof,scope).valid,false);
});
test('issuer requires a server-side signing secret',()=>{
 assert.throws(()=>createSquareOrderEvidenceAuthority({secret:''}),/SECRET_REQUIRED/);
 assert.throws(()=>createSquareOrderEvidenceAuthority({secret}),/TRUSTED_SQUARE_PROVIDER_REQUIRED/);
});

test('reconcile ignores caller-supplied provider reader overrides',async()=>{
 const {p,authority}=setup();
 const r=await authority.reconcile({...scope,fetchOrder:async()=>null,fetchPayment:async()=>null,fetchRefund:async()=>null,fetchDisputes:async()=>({disputes:[{id:'forged'}]})});
 assert.equal(r.status,'VERIFIED');
 assert.ok(p.calls.includes('order:sq-order-100'));
});
