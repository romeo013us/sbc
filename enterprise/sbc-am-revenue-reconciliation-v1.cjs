'use strict';
// Compare normalized, caller-supplied snapshots. Never fetch, pay, credit or mutate.
const ident=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v);
const cents=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000000000;
function stamp(v){
 // Validate the local calendar day before applying the UTC offset. Date.parse rolls Feb 30 forward.
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(v))return NaN;
 const date=v.slice(0,10),midnight=Date.parse(date+'T00:00:00Z');
 if(!Number.isFinite(midnight)||new Date(midnight).toISOString().slice(0,10)!==date)return NaN;
 return Date.parse(v);
}
function reconcile({tenantId,locationId,asOf,orders,snapshot}={}){
 const base={schema:'SBC_AM_REVENUE_RECONCILIATION_V1',readOnly:true,providerVerified:false,paymentInitiated:false,commissionAuthorized:false,settlementCents:null,aiCostCents:0};
 const hold=reason=>({...base,status:'HOLD',reason,grossCents:null,refundCents:null,netCents:null});
 const now=stamp(asOf),observed=stamp(snapshot?.observedAt);
 if(!Number.isSafeInteger(tenantId)||tenantId<1||!ident(locationId)||!Number.isFinite(now)||!Number.isFinite(observed)||observed>now||now-observed>3600000||snapshot?.tenantId!==tenantId||snapshot?.locationId!==locationId||snapshot?.complete!==true||!Array.isArray(orders)||orders.length>10000||!Array.isArray(snapshot.payments)||snapshot.payments.length>10000)return hold('SNAPSHOT_SCOPE_OR_FRESHNESS_UNVERIFIED');
 const byProvider=new Map(),orderIds=new Set(),paymentIds=new Set(),sums=new Map();
 for(const o of orders){
  if(o?.tenantId!==tenantId||!ident(o.orderId)||!ident(o.providerOrderId)||!cents(o.expectedCents)||o.expectedCents===0||orderIds.has(o.orderId)||byProvider.has(o.providerOrderId)|| (o.qa!==undefined&&typeof o.qa!=='boolean'))return hold('ORDER_IDENTITY_OR_AMOUNT_CONFLICT');
  orderIds.add(o.orderId);byProvider.set(o.providerOrderId,o);
 }
 let gross=0,refund=0,pendingPayments=0,qaPayments=0;
 for(const p of snapshot.payments){
  if(!ident(p?.paymentId)||!ident(p.providerOrderId)||paymentIds.has(p.paymentId))return hold('PAYMENT_IDENTITY_CONFLICT');
  paymentIds.add(p.paymentId);
  const o=byProvider.get(p.providerOrderId);
  if(!o||p.currency!=='USD'||p.disputed!==false||!cents(p.grossCents)||!cents(p.refundCents)||p.refundCents>p.grossCents)return hold('PAYMENT_EVIDENCE_CONFLICT');
  if(!['COMPLETED','PENDING','APPROVED','CANCELED','FAILED'].includes(p.status))return hold('PAYMENT_STATUS_UNKNOWN');
  if(p.status!=='COMPLETED'){if(p.refundCents!==0)return hold('NON_CAPTURE_REFUND_CONFLICT');if(!o.qa&&['PENDING','APPROVED'].includes(p.status))pendingPayments++;continue;}
  const at=stamp(p.capturedAt);
  if(!Number.isFinite(at)||at>observed||p.grossCents===0)return hold('CAPTURE_TIMESTAMP_OR_AMOUNT_INVALID');
  const sum=(sums.get(o.orderId)||0)+p.grossCents;
  if(!Number.isSafeInteger(sum)||sum>o.expectedCents)return hold('CAPTURE_EXCEEDS_ORDER');
  sums.set(o.orderId,sum);
  if(o.qa){qaPayments++;continue;}
  gross+=p.grossCents;refund+=p.refundCents;
  if(!Number.isSafeInteger(gross)||!Number.isSafeInteger(refund))return hold('TOTAL_OVERFLOW');
 }
 let partialOrders=0,unpaidOrders=0;
 for(const o of orders){if(o.qa)continue;const paid=sums.get(o.orderId)||0;if(!paid)unpaidOrders++;else if(paid<o.expectedCents)partialOrders++;}
 return {...base,status:'MATCHED_SNAPSHOT',grossCents:gross,refundCents:refund,netCents:gross-refund,partialOrders,unpaidOrders,pendingPayments,qaPayments,observedAt:snapshot.observedAt,limitation:'Caller-supplied normalized snapshot only; source authenticity, completeness, bank settlement and employee sales attribution are not independently verified.'};
}
module.exports={reconcile};
