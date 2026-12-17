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
function ownerCaptureProjection(db,tenantId,asOf=Date.now(),includeAccepted=false){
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
 const synthetic=o=>o?.isTest===true||o?.isTestRecord===true||o?.test===true||o?.testOnly===true||o?.sbcTest===true||o?.testMode===true||o?.isDemo===true||o?.demo===true||o?.sandbox===true||o?.qaMode===true||o?.protectedQa===true||Boolean(o?.sbcLaunchQa)||
  [o?.environment,o?.squareEnvironment,o?.squarePaymentEnvironment].some(value=>/^(sandbox|test|demo|development)$/i.test(text(value)));
 for(const o of orders){
  for(const id of new Set(values(o,'squareOrderId')))byProviderOrder.set(id,(byProviderOrder.get(id)||0)+1);
 }
 const paid=new Set(paidSummary(orders,customers,{tenantId:t}).orders);
 const counts={recordedCaptures:0,qaOrDemo:0,reversed:0,legacy:0,unverified:0,conflicts:0};
 let capturedCents=0,todayCents=0;const accepted=[];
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
  counts.recordedCaptures++;if(includeAccepted)accepted.push({order:o,customer,at,cents,day:localDay(at)});
 }
 if(!Number.isSafeInteger(capturedCents))return null;
 const unknown=counts.unverified+counts.conflicts+counts.legacy;
 const unavailable=(!orders.length||unknown>0)&&!counts.recordedCaptures;
 return {accepted,summary:{businessDay,observedAt:new Date(asOf).toISOString(),totalOrders:orders.length,counts,
  coverage:!orders.length?'NO_RECORDS':unknown?'PARTIAL':'CLASSIFIED',
  recordedCaptureCents:unavailable?null:capturedCents,todayCents:unavailable?null:todayCents,
  settlementCents:null,netProfitCents:null,providerVerified:false,executionAllowed:false}};
}
function ownerReconciliation(db,tenantId,asOf=Date.now()){return ownerCaptureProjection(db,tenantId,asOf)?.summary??null;}

// Revenue Intelligence 360 — aggregate only; shares the strict owner capture projection.
// Explicit category buckets avoid exposing customer names, unstructured labels or receipt IDs.
function intelligenceLabel(value,rules,missing,other){
 if(typeof value!=='string'||!value.trim())return missing;
 const v=value.trim().slice(0,200).toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
 for(const [label,pattern] of rules)if(pattern.test(v))return label;
 return other;
}
const productBucket=o=>intelligenceLabel(o?.product,[
 ['Office Box',/\boffice\s*box\b/],
 ['Website care',/\b(?:website care|web maintenance|website maintenance|website management)\b/],
 ['Visibility & local marketing',/\b(?:business visibility|google business profile|gbp|local visibility|seo|local presence|quickstart)\b/],
 ['Website builds',/\b(?:business starter|business custom|business advanced|business growth|website|web design|custom business platform)\b/],
 ['Print & signage',/\b(?:print(?:ing)?|business cards?|dtf|shirts?|signage|signs?|neon|flyers?|banners?)\b/],
 ['Email',/\b(?:email|microsoft 365|m365)\b/],
 ['Domains & hosting',/\b(?:domains?|hosting|ssl|wordpress|backup)\b/],
 ['Notary',/\bnotary\b/]
 ],'Product not recorded','Other recorded product');
const industryBucket=c=>intelligenceLabel(c?.industry||c?.businessCategory,[
 ['Beauty & personal care',/\b(?:barber\w*|salons?|beauty|nails?|spa|hair)\b/],
 ['Food & hospitality',/\b(?:restaurants?|food|caf[eé]|coffee|bakery|catering|hotels?|hospitality|tacos?|pizzerias?)\b/],
 ['Automotive',/\b(?:auto\w*|cars?|tire\w*|tint\w*|mechanic\w*|body shop|detail\w*)\b/],
 ['Home & trade services',/\b(?:contractor\w*|construction|hvac|plumbing|electric\w*|landscap\w*|roof\w*|cleaning|pest control|pools?)\b/],
 ['Retail & ecommerce',/\b(?:retail|ecommerce|e commerce|store|shop|boutique)\b/],
 ['Professional services',/\b(?:accounting|tax|legal|finance|financial|insurance|consult\w*|real estate|marketing|professional services)\b/],
 ['Health & wellness',/\b(?:health|wellness|medical|dental|dentist|clinic|fitness|therapy)\b/]
 ],'Industry not recorded','Other recorded industry');
const sourceBucket=c=>intelligenceLabel(c?.source,[
 ['Project Zero',/\bproject zero\b/],
 ['Referral',/\breferral\w*\b/],
 ['Website inquiry',/\b(?:website inquiry|website lead|website form|web inquiry|web lead|sbcmia|public website|inbound website)\b/],
 ['Research / directory',/\b(?:research|google maps|directory|business listing)\b/],
 ['Social media',/\b(?:facebook|instagram|linkedin|social media|social)\b/],
 ['Outbound',/\b(?:cold call|outbound|cold outreach)\b/],
 ['Import / manual entry',/\b(?:import\w*|manual|csv)\b/],
 ['Partner / reseller',/\b(?:partner|reseller)\b/],
 ['Existing account',/\b(?:existing customer|existing account|returning customer)\b/]
 ],'Source not recorded','Other recorded source');
function ownerRevenueIntelligence(db,tenantId,asOf=Date.now()){
 if(!Array.isArray(db?.orders)||!Array.isArray(db?.customers)||db.orders.length>50000||db.customers.length>50000)return null;
 const projection=ownerCaptureProjection(db,tenantId,asOf,true);
 if(!projection)return null;
 const {summary,accepted}=projection,t=Number(tenantId),businessDay=summary.businessDay;
 const dateFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
 const day=ms=>{const p=Object.fromEntries(dateFormatter.formatToParts(ms).map(v=>[v.type,v.value]));return p.year+'-'+p.month+'-'+p.day;};
 const shift=(value,n)=>new Date(Date.parse(value+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
 const start=shift(businessDay,-30),priorStart=shift(businessDay,-60);
 const current={start,endExclusive:businessDay,days:30,orders:0,capturedCents:0},previous={start:priorStart,endExclusive:start,days:30,orders:0,capturedCents:0};
 const maps={products:new Map(),industries:new Map(),sources:new Map()};
 const add=(map,label,cents)=>{const b=map.get(label)||{label,orders:0,capturedCents:0};b.orders++;b.capturedCents+=cents;map.set(label,b);};
 const sort=map=>[...map.values()].sort((a,b)=>b.capturedCents-a.capturedCents||b.orders-a.orders||a.label.localeCompare(b.label));
 const customers=new Map();
 for(const c of db.customers.filter(c=>Number(c?.tenantId??c?.tenant_id)===t)){
  const id=text(c.id);
  if(id)customers.set(id,customers.has(id)||c.tenantId!=null&&c.tenant_id!=null&&Number(c.tenantId)!==Number(c.tenant_id)?null:c);
 }
 for(const item of accepted){
  if(item.day>=start&&item.day<businessDay){
   current.orders++;current.capturedCents+=item.cents;
   add(maps.products,productBucket(item.order),item.cents);add(maps.industries,industryBucket(item.customer),item.cents);add(maps.sources,sourceBucket(item.customer),item.cents);
  }else if(item.day>=priorStart&&item.day<start){previous.orders++;previous.capturedCents+=item.cents;}
 }
 const currentKnown=summary.recordedCaptureCents!==null;
 if(!currentKnown){current.orders=null;current.capturedCents=null;previous.orders=null;previous.capturedCents=null;}
 const activity={status:'UNAVAILABLE',recordedOutcomes:null,outcomes:null,industries:[],unverifiedRows:null,duplicateRows:null};
 // Recorded dispositions, not calls placed. Do not compute cohort conversion rates
 // from independent call and capture populations.
 if(Array.isArray(db.callLogs)&&db.callLogs.length<=100000){
  const scope=db.callLogs.filter(r=>Number(r?.tenantId??r?.tenant_id)===t);
  const ids=new Map();
  for(const r of scope){const id=text(r.id);if(id)ids.set(id,(ids.get(id)||0)+1);}
  const outcomes={CONNECTED:0,NO_ANSWER:0,FOLLOW_UP_REQUESTED:0,BAD_NUMBER:0,DO_NOT_CONTACT:0,OTHER:0};
  const sectors=new Map();let unverifiedRows=0,duplicateRows=0,recordedOutcomes=0;
  for(const r of scope){
   const id=text(r.id),c=customers.get(text(r.customerId??r.customer_id)),stamp=text(r.createdAt),at=Date.parse(stamp);
   if(r.isTestRecord===true||r.test===true||r.protectedQa===true||r.testOnly===true||r.isTest===true||r.testMode===true||c&&(isQaCustomer(c)||c.isTestRecord===true||c.test===true||c.testMode===true||c.isDemo===true||c.demo===true))continue;
   if(!id||!c||r.tenantId!=null&&r.tenant_id!=null&&Number(r.tenantId)!==Number(r.tenant_id)||!Number.isFinite(at)||!/(?:Z|[+-]\d\d:\d\d)$/i.test(stamp)||at>asOf){unverifiedRows++;continue;}
   const d=day(at);if(d<start||d>=businessDay)continue;
   if(ids.get(id)!==1){duplicateRows++;continue;}
   const outcome=text(r.outcome||r.kind).toUpperCase().replace(/[ -]+/g,'_');
   const key=Object.hasOwn(outcomes,outcome)?outcome:'OTHER';
   outcomes[key]++;recordedOutcomes++;
   const label=industryBucket(c),b=sectors.get(label)||{label,recordedOutcomes:0,connected:0,followUpRequested:0};
   b.recordedOutcomes++;if(key==='CONNECTED')b.connected++;if(key==='FOLLOW_UP_REQUESTED')b.followUpRequested++;sectors.set(label,b);
  }
  Object.assign(activity,{status:unverifiedRows||duplicateRows?'PARTIAL':'RECORDED',recordedOutcomes,outcomes,industries:[...sectors.values()].sort((a,b)=>b.recordedOutcomes-a.recordedOutcomes||a.label.localeCompare(b.label)),unverifiedRows,duplicateRows});
 }
 return {version:'1',timezone:'America/New_York',observedAt:summary.observedAt,coverage:summary.coverage,census:{totalOrders:summary.totalOrders,...summary.counts},
  current,previous,changeCents:currentKnown?current.capturedCents-previous.capturedCents:null,
  changePercent:currentKnown&&previous.capturedCents>0?Math.round((current.capturedCents-previous.capturedCents)/previous.capturedCents*1000)/10:null,
  today:{businessDay,capturedCents:summary.todayCents,orders:currentKnown?accepted.filter(r=>r.day===businessDay).length:null},
  products:sort(maps.products),industries:sort(maps.industries),sources:sort(maps.sources),activity,
  attribution:'Current recorded CRM industry and source; not historical acquisition attribution. Product based on recorded order product text.',
  basis:'30 completed Miami calendar days compared with the preceding 30 completed days. Recorded Square capture subset only; not settlement, net income or confirmed provider readback.',
  settlementCents:null,netProfitCents:null,conversionRate:null,customerAcquisitionCostCents:null,automaticActions:false,executionAllowed:false};
}
module.exports={ownerReconciliation,ownerRevenueIntelligence,parseNotes,isQaCustomer,isQaOrder,providerPaid,paidSummary,revenueWindows};
