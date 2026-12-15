'use strict';
/* Read-side financial truth for legacy growth dashboards.
 * This never changes payment, order, CRM, or fulfillment records.
 * QA tests and payment-status-only orders are not recognized as customer revenue.
 */
const PAYMENT=require('./v6640-payment-evidence.cjs');
const QA_SOURCE=/^(?:owner launch qa|sbc v\d+(?:\.\d+)* full-cycle test)$/i;
function parseNotes(order){
 try{const value=typeof order?.notes==='string'?JSON.parse(order.notes):order?.notes;
  return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 }catch{return {};}
}
function isQaCustomer(customer){
 if(!customer||typeof customer!=='object')return false;
 const name=String(customer.businessName||customer.contactName||'').trim();
 const source=String(customer.source||'').trim();
 return customer.testOnly===true||customer.isTest===true||
  QA_SOURCE.test(source)||/^SBC SYSTEM TEST\b/i.test(name)||
  /^SBC Launch QA Test Customer$/i.test(name);
}
function isQaOrder(order,customer){
 if(!order||typeof order!=='object')return false;
 const notes=parseNotes(order);
 const name=String(order.customerName||'').trim();
 return /^qaorder_/i.test(String(order.id||''))||
  order.testOnly===true||order.isTestOrder===true||
  Boolean(notes.ownerCheckoutLab)||
  notes.sbcLaunchQa?.kind==='OWNER_ONLY_ONE_DOLLAR_CHECKOUT'||
  /^SBC INTERNAL QA\b/i.test(name)||
  /^SBC SYSTEM TEST\b/i.test(name)||
  /^SBC Launch QA Test Customer$/i.test(name)||
  isQaCustomer(customer);
}
function providerPaid(order,customer){
 const amount=Number(order?.price??order?.total??0);
 return Number.isFinite(amount)&&amount>0&&amount<1e9&&!isQaOrder(order,customer)&&PAYMENT.providerCapturedSquare(order);
}
// One read-side projection. Index by tenant AND identity, never by a global customer id.
const tenantOf=row=>Number(row?.tenantId??row?.tenant_id);
const text=value=>String(value??'').trim();
const key=(tenant,id)=>JSON.stringify([tenant,text(id)]);
function paidSummary(orders,customers=[],{tenantId,start,end}={}){
 const scoped=tenantId!==undefined,tenant=Number(tenantId);
 if(scoped&&(!Number.isSafeInteger(tenant)||tenant<1))throw Error('TENANT_CONTEXT_REQUIRED');
 const boundary=value=>value===undefined?null:new Date(value).getTime();
 const from=boundary(start),to=boundary(end);
 if((from!==null&&!Number.isFinite(from))||(to!==null&&!Number.isFinite(to))||(from!==null&&to!==null&&from>=to))throw Error('REVENUE_WINDOW_INVALID');
 const belongs=row=>row&&(!scoped||tenantOf(row)===tenant);
 const indexed=new Map(),duplicateCustomers=new Set();
 for(const c of (Array.isArray(customers)?customers:[]).filter(belongs)){
  const k=key(tenantOf(c),c.id);if(indexed.has(k))duplicateCustomers.add(k);else indexed.set(k,c);
 }
 const rows=(Array.isArray(orders)?orders:[]).filter(belongs);
 const paymentCounts=new Map(),orderCounts=new Map();
 const records=rows.map(o=>{
  const t=tenantOf(o),proof=PAYMENT.proofFields(o),paymentKey=proof.id?key(t,proof.id):null,orderKey=text(o.id)?key(t,o.id):null;
  if(paymentKey)paymentCounts.set(paymentKey,(paymentCounts.get(paymentKey)||0)+1);
  if(orderKey)orderCounts.set(orderKey,(orderCounts.get(orderKey)||0)+1);
  return {o,proof,paymentKey,orderKey,customerKey:key(t,o.customerId??o.customer_id)};
 });
 let ambiguousOrders=0,revenueCents=0,invalidAmountOrders=0;
 const paid=[];
 for(const {o,proof,paymentKey,orderKey,customerKey} of records){
  if((paymentKey&&paymentCounts.get(paymentKey)>1)||(orderKey&&orderCounts.get(orderKey)>1)||duplicateCustomers.has(customerKey)){ambiguousOrders++;continue;}
  if(!providerPaid(o,indexed.get(customerKey)))continue;
  const captured=Date.parse(proof.completedAt);
  if((from!==null&&captured<from)||(to!==null&&captured>=to))continue;
  const amount=Number(o.price??o.total),cents=Math.round(amount*100);
  if(!Number.isSafeInteger(cents)||cents<=0||Math.abs(amount*100-cents)>0.0001){invalidAmountOrders++;continue;}
  if(!Number.isSafeInteger(revenueCents+cents))throw Error('REVENUE_TOTAL_OUT_OF_RANGE');
  revenueCents+=cents;paid.push(o);
 }
 return {orders:paid,orderCount:paid.length,revenueCents,revenue:revenueCents/100,
  reconciliation:{ambiguousOrders,invalidAmountOrders,paymentIdentityConflicts:[...paymentCounts.values()].filter(n=>n>1).length,orderIdentityConflicts:[...orderCounts.values()].filter(n=>n>1).length,duplicateCustomerIdentities:duplicateCustomers.size},
  proof:'SBC-recorded Square capture metadata; not independent bank settlement',
  excludes:['zero-dollar QA','one-dollar launch QA','known synthetic test accounts','status-only payments','refunds','ambiguous receipt identities','invalid cent amounts']};
}
// Compare equal elapsed calendar windows without reclassifying the reconciled
// payment population. Gross captures are not margin or settlement.
function revenueWindows(summary,asOf=Date.now()){
 const profit={status:'unavailable',netProfitCents:null,reason:'Verified matched costs, fees, refunds and operating expenses are not included in this revenue projection.'};
 const unavailable={status:'unavailable',timezone:'UTC',today:null,windows:[],futureDatedCaptures:null,profit,executionAllowed:false};
 if(!Number.isSafeInteger(asOf)||asOf<0||asOf>8640000000000000||!summary||!Array.isArray(summary.orders)||summary.orderCount!==summary.orders.length||!Number.isSafeInteger(summary.revenueCents)||summary.revenueCents<0)return unavailable;
 const DAY=86400000,day=Math.floor(asOf/DAY)*DAY;
 const bucket=(from,to)=>({start:new Date(from).toISOString(),endExclusive:new Date(to).toISOString(),orders:0,capturedCents:0});
 const today=bucket(day,asOf);
 const windows=[7,30].map(days=>({days,current:bucket(day-days*DAY,day),previous:bucket(day-2*days*DAY,day-days*DAY)}));
 let total=0,futureDatedCaptures=0;
 for(const order of summary.orders){
  const at=Date.parse(PAYMENT.proofFields(order).completedAt),amount=Number(order.price??order.total),cents=Math.round(amount*100);
  if(!Number.isFinite(at)||!Number.isSafeInteger(cents)||cents<=0||Math.abs(amount*100-cents)>0.0001||!Number.isSafeInteger(total+cents))return unavailable;
  total+=cents;
  if(at>=asOf){futureDatedCaptures++;continue;}
  const add=b=>{if(at>=Date.parse(b.start)&&at<Date.parse(b.endExclusive)){b.orders++;b.capturedCents+=cents;}};
  add(today);for(const w of windows){add(w.current);add(w.previous);}
 }
 if(total!==summary.revenueCents)return unavailable;
 for(const w of windows){
  w.changeCents=w.current.capturedCents-w.previous.capturedCents;
  w.changePct=w.previous.capturedCents>0?Math.round(w.changeCents/w.previous.capturedCents*1000)/10:null;
 }
 return {status:'available',timezone:'UTC',asOf:new Date(asOf).toISOString(),today,windows,futureDatedCaptures,profit,executionAllowed:false,
  basis:'Reconciled recorded Square captures, by capture timestamp. Equal completed UTC periods; current day is partial. Not a forecast, settlement, or profit.'};
}


// Owner read model. Reconcile the original population before excluding any
// duplicate, QA or refund rows so a shadow row cannot revive a capture.
function ownerReconciliation(db,tenantId,asOf=Date.now()){
 const t=Number(tenantId);
 if(!Number.isSafeInteger(t)||t<=0||!Number.isSafeInteger(asOf)||!Array.isArray(db?.orders)||!Array.isArray(db?.customers))return null;
 // Keep contradictory tenant aliases in the primary tenant's evidence census.
 // Dropping a shadow row before duplicate detection can revive a capture.
 const belongs=r=>tenantOf(r)===t;
 const tenantConflict=r=>r?.tenantId!=null&&r?.tenant_id!=null&&Number(r.tenantId)!==Number(r.tenant_id);
 const layers=o=>[o,o?.parsed,o?.metadata,parseNotes(o)].filter(x=>x&&typeof x==='object');
 const values=(o,field)=>layers(o).map(x=>text(x[field])).filter(Boolean);
 const evidenceConflict=o=>['squareOrderId','squarePaymentId','squarePaymentLinkId'].some(field=>new Set(values(o,field)).size>1)||
   new Set(values(o,'squarePaymentCompletedAt').map(v=>Number.isFinite(Date.parse(v))?String(Date.parse(v)):v)).size>1||
   ['currency','currencyCode','squareCurrency'].some(field=>values(o,field).some(v=>v.toUpperCase()!=='USD'));
 const reversed=o=>layers(o).some(x=>[x.paymentStatus,x.squarePaymentStatus,x.status].some(v=>/refund|charge.?back|void|revers|disput/i.test(text(v))));
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
 const day=ms=>date.formatToParts(ms).filter(p=>p.type!=='literal').reduce((o,p)=>({...o,[p.type]:p.value}),{});
 const localDay=ms=>{const d=day(ms);return d.year+'-'+d.month+'-'+d.day;};
 const businessDay=localDay(asOf);
 const orders=db.orders.filter(belongs),customers=db.customers.filter(belongs);
 const byId=new Map(),byProviderOrder=new Map();
 for(const c of customers){
  const id=text(c.id);
  if(id)byId.set(id,byId.has(id)||tenantConflict(c)?null:c);
 }
 const synthetic=o=>o?.isTest===true||o?.sbcTest===true||o?.testMode===true||o?.isDemo===true||o?.demo===true||o?.sandbox===true||
  [o?.environment,o?.squareEnvironment,o?.squarePaymentEnvironment].some(value=>/^(sandbox|test|demo|development)$/i.test(text(value)));
 for(const o of orders){
  for(const id of new Set(values(o,'squareOrderId')))byProviderOrder.set(id,(byProviderOrder.get(id)||0)+1);
 }
 const paid=new Set(paidSummary(orders,customers,{tenantId:t}).orders);
 const counts={recordedCaptures:0,qaOrDemo:0,reversed:0,legacy:0,unverified:0,conflicts:0};
 let capturedCents=0,todayCents=0;
 for(const o of orders){
  const proof=PAYMENT.proofFields(o),customer=byId.get(text(o.customerId??o.customer_id)),at=Date.parse(proof.completedAt);
  if(isQaOrder(o,customer)||synthetic(o)||synthetic(customer)||synthetic(o.parsed)||synthetic(o.metadata)||synthetic(parseNotes(o))){counts.qaOrDemo++;continue;}
  if(reversed(o)){counts.reversed++;continue;}
  if(tenantConflict(o)||evidenceConflict(o)){counts.conflicts++;continue;}
  if(o.legacy===true||o.isLegacy===true||/^legacy\b/i.test(text(o.source))){counts.legacy++;continue;}
  if(!text(o.id)||!customer||!PAYMENT.providerCapturedSquare(o)){counts.unverified++;continue;}
  if(!paid.has(o)||byProviderOrder.get(proof.order)!==1||at>asOf||
     !/(?:Z|[+-]\d\d:\d\d)$/i.test(proof.completedAt)||[o.currency,o.currencyCode,o.squareCurrency].some(x=>x!=null&&text(x).toUpperCase()!=='USD')){
   counts.conflicts++;continue;
  }
  const cents=Math.round(Number(o.price??o.total)*100);
  capturedCents+=cents;
  if(localDay(at)===businessDay)todayCents+=cents;
  counts.recordedCaptures++;
 }
 if(!Number.isSafeInteger(capturedCents))return null;
 const unknown=counts.unverified+counts.conflicts+counts.legacy;
 const unavailable=(!orders.length||unknown>0)&&!counts.recordedCaptures;
 return {businessDay,observedAt:new Date(asOf).toISOString(),totalOrders:orders.length,counts,
  coverage:!orders.length?'NO_RECORDS':unknown?'PARTIAL':'CLASSIFIED',
  recordedCaptureCents:unavailable?null:capturedCents,todayCents:unavailable?null:todayCents,
  settlementCents:null,netProfitCents:null,providerVerified:false,executionAllowed:false};
}
module.exports={ownerReconciliation,parseNotes,isQaCustomer,isQaOrder,providerPaid,paidSummary,revenueWindows};
