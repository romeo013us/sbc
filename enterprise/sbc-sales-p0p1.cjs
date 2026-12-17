'use strict';
/* SBC Sales P0/P1 — permissioned booking, read-only revenue queue, safe reminder previews.
 * No outbound calls, emails, texts, paid actions or public reschedule tokens are sent here.
 * The appointment booking authority is the existing CRM + serialized MySQL saveData().
 */
const {createHash}=require('node:crypto');
const {undo}=require('./sbc-owned-state-rollback.cjs');
const {offer:canonicalOffer}=require('./sbc-website-checkout-offers.cjs');
const REVENUE_TRUTH=require('./sbc-revenue-reporting-truth-v66142.cjs');
const PAYMENT=require('./v6640-payment-evidence.cjs');
const RENEWAL_POLICY=require('./sbc-package-renewals-v20261115.cjs');
const REVENUE_GATE=require('./v56134-god-tier-revenue.js');
const FULFILLMENT_REVIEW=require('./sbc-am-fulfillment-review-v1.cjs');
const snapshot=v=>JSON.parse(JSON.stringify(v||[]));
const VALID_ROLES=new Set(['owner','account_manager']);
const DO_NOT_CONTACT=/^(?:dnc|do not call|do not contact|not interested|opt.?out|unsubscribe|lost|bad number|wrong number)$/i;
const CALLBACK_HOLDS=new Set(['spanish_callback','callback_assigned','phone_hold','retired']);
const ZOOM_TITLE='10-minute SBC website preview';
function tenantId(r){const n=Number(r?.tenantId??r?.tenant_id);return Number.isSafeInteger(n)&&n>0?n:0;}
function permittedRole(actor,tid){return Boolean(actor&&VALID_ROLES.has(String(actor.role))&&actor.active!==false&&tenantId(actor)===tenantId({tenantId:tid}));}
function sameTenant(row,tid){return tenantId(row)===tenantId({tenantId:tid});}
function accessible(customer,actor,tid){return permittedRole(actor,tid)&&sameTenant(customer,tid)&&(actor.role==='owner'||String(customer.assignedTo||customer.assigned_to||'')===String(actor.id));}
function suppressed(customer){return customer?.doNotContact===true||customer?.doNotCall===true||customer?.salesSuppressed===true||customer?.isSuppressed===true||DO_NOT_CONTACT.test(String(customer?.status||'').trim());}
function isoDate(value){const n=Date.parse(value);return Number.isFinite(n)?n:NaN;}
function dateAt(value){const n=isoDate(value);return Number.isFinite(n)?new Date(n).toISOString():'';}
function etDay(value){const d=new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(d):'';}
function validateBooking(fields,{isNew=true,at=Date.now()}={}){
 const allowed=['customerId','title','startAt','endAt','location','notes','status'];
 for(const key of Object.keys(fields||{}))if(!allowed.includes(key))throw Error('APPOINTMENT_UNEXPECTED_FIELD');
 const customerId=String(fields?.customerId||'').trim(),title=String(fields?.title||'').trim();
 const start=isoDate(fields?.startAt),end=isoDate(fields?.endAt);
 if(!customerId||customerId.length>120)throw Error('CUSTOMER_REQUIRED');
 if(!title||title.length>160)throw Error('INVALID_APPOINTMENT_TITLE');
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>24*3600000)throw Error('INVALID_APPOINTMENT_TIME');
 if(isNew&&start<at-60000)throw Error('APPOINTMENT_MUST_BE_FUTURE');
 const status=isNew?'Scheduled':String(fields?.status||'');
 if(!['Scheduled','Completed','Cancelled'].includes(status)||isNew&&fields?.status&&fields.status!=='Scheduled')throw Error('INVALID_APPOINTMENT_STATUS');
 return {customerId,title,startAt:new Date(start).toISOString(),endAt:new Date(end).toISOString(),
  location:String(fields?.location||'').trim().slice(0,255),notes:String(fields?.notes||'').trim().slice(0,3000),status};
}
function sameAssigneeConflict(records,newAppt,customer,actor,tid,excludeId=''){
 const assigned=String(customer.assignedTo||customer.assigned_to||actor.id);
 const start=isoDate(newAppt.startAt),end=isoDate(newAppt.endAt);
 return (records||[]).some(a=>sameTenant(a,tid)&&String(a.id)!==String(excludeId)&&a.status==='Scheduled'&&
  String(a.assignedTo||a.createdBy||'')===assigned&&
  Number.isFinite(isoDate(a.startAt))&&Number.isFinite(isoDate(a.endAt))&&
  start<isoDate(a.endAt)&&end>isoDate(a.startAt));
}
function authorizedCustomers({customers=[],actor,tenantId:tid}){
 if(!permittedRole(actor,tid))throw Error('NOT_AUTHORIZED');
 return (customers||[]).filter(x=>accessible(x,actor,tid));
}
function latestMeeting(appointments,customer,tid){
 return (appointments||[]).filter(a=>sameTenant(a,tid)&&String(a.customerId)===String(customer.id)&&a.status==='Scheduled'&&Number.isFinite(isoDate(a.startAt)))
  .sort((a,b)=>isoDate(a.startAt)-isoDate(b.startAt));
}
function followUpCommitment(customer,latest){
 const scheduled=customer.salesQueueState==='callback'?customer.salesNextAttemptAt:'';
 const best=[scheduled,latest?.followUpAt,latest?.callbackAt,customer.followUpAt,customer.followUp,customer.nextFollowUp]
  .map(value=>String(value||'').trim()).find(Boolean);
 if(!best)return '';
 if(/^\d{4}-\d{2}-\d{2}$/.test(best))return Number.isFinite(isoDate(best))&&new Date(isoDate(best)).toISOString().slice(0,10)===best?best:'';
 return dateAt(best);
}
function followUpDue(customer,latest,now){
 const due=followUpCommitment(customer,latest);
 return due&&(/^\d{4}-\d{2}-\d{2}$/.test(due)?due<=etDay(now):isoDate(due)<=now)?due:'';
}
// Approved storefront routes already used by the existing owner Payment Center.
// This catalog does not create payment links, charge cards or infer payment.
function closingOffers(){
 const fixed=[['quickstart','visibility'],['starter','starter'],['website-custom','custom']].map(([catalogId,slug])=>{
  const item=canonicalOffer(catalogId);
  if(!item||!Number.isSafeInteger(item.price*100))throw Error('CANONICAL_OFFER_UNAVAILABLE');
  return {catalogId,title:item.name,priceCents:item.price*100,kind:'checkout',url:'https://sbcmia.com/checkout.php?package='+slug,scope:item.features};
 });
 const quote=[
  {title:'Business Advanced',priceCents:79900,kind:'quote',url:'https://sbcmia.com/contact.php?package=Business%20Advanced',requiresOwnerScopeReview:true},
  {title:'Business Growth',priceCents:99900,kind:'quote',url:'https://sbcmia.com/contact.php?package=Business%20Growth',requiresOwnerScopeReview:true}
 ];
 const care=[
  ['SBC Website Care',7900,'https://square.link/u/gxqiOz5W'],
  ['SBC Google Business Profile Care',7900,'https://square.link/u/3q3PgBWR'],
  ['SBC Complete Local Presence Care',13900,'https://square.link/u/kT4kfeCf']
 ].map(([title,priceCents,url])=>({title,priceCents,url,kind:'subscription',explicitOptInRequired:true}));
 return [...fixed,...quote,...care].map(item=>({...item,autoCharge:false,paymentVerified:false,requiresScopeAndPriceReview:true}));
}
// Advisory only: never a quote, margin calculation, or proof of customer intent.
function revenueOffer(c){
 const r=c.leadIntelligence?.researchBrief||{};
 const verified=['Sales Ready','Verified'].includes(String(c.verificationStatus||''))&&c.researchRejected!==true;
 if(verified&&r.websitePresence==='not_found'&&r.googleBusinessPresence==='found'){
  return {play:'website',suggestedPackage:'Custom',indicativePriceCents:canonicalOffer('website-custom').price*100,reason:'Verified research found a Google Business Profile but no website. Confirm needs, scope, hosting and SSL before quoting.',
   scopeOptions:['starter','website-custom'].map(id=>{const item=canonicalOffer(id);return {catalogId:id,title:item.name,priceCents:item.price*100,requiresScopeReview:true,fit:id==='starter'?'A single page for business information, services and contact.':'Multiple pages for distinct services or a broader business presence.'};}),
   discoveryQuestions:['What would you like a new website to help your business accomplish?','Would one page meet your needs, or do separate services require multiple pages?','Do you already own a domain and have hosting or professional email?','Which information, images and contact options should be included?'],
   requiresScopeAndPriceReview:true,buyingIntentConfirmed:false,profitVerified:false};
 }
 if(verified&&r.googleBusinessPresence==='not_found'&&['found','not_found'].includes(r.websitePresence)){
  const item=canonicalOffer('quickstart');
  return {play:'visibility',suggestedPackage:item.name,indicativePriceCents:item.price*100,
   reason:'Verified research did not find a Google Business Profile. Confirm whether one exists and whether the business is eligible before recommending visibility services.',
   scopeOptions:[{catalogId:item.id,title:item.name,priceCents:item.price*100,requiresScopeReview:true,fit:'Business profile setup or cleanup and agreed branding support; no website included.'}],
   discoveryQuestions:['How do local customers find and contact your business?','Do you already have or manage a Google Business Profile?','Is your business eligible for a profile and who can authorize access?','What business information and marketing materials need updating?'],
   requiresScopeAndPriceReview:true,buyingIntentConfirmed:false,profitVerified:false};
 }
 return {play:'review',suggestedPackage:null,indicativePriceCents:null,reason:'Review the customer request and verified evidence before selecting an offer.',requiresScopeAndPriceReview:true,buyingIntentConfirmed:false,profitVerified:false};
}
// Count recorded CRM call outcomes, not dials, deals, cash or employee payroll.
function salesDnaFor(customers,callLogs,tid,now){
 const scoped=new Set(customers.filter(c=>c.isTestRecord!==true&&c.test!==true&&!REVENUE_TRUTH.isQaCustomer(c)).map(c=>String(c.id)));
 const outcomes={CONNECTED:0,NO_ANSWER:0,FOLLOW_UP_REQUESTED:0,BAD_NUMBER:0,DO_NOT_CONTACT:0,OTHER:0};
 const seen=new Set();let callRecords=0;
 for(const log of callLogs||[]){
  if(!log||!sameTenant(log,tid)||!scoped.has(String(log.customerId)))continue;
  if(log.isTestRecord===true||log.test===true||log.protectedQa===true)continue;
  const at=isoDate(log.createdAt);
  if(!Number.isFinite(at)||at>now||at<now-14*24*3600000)continue;
  const id=String(log.id||'').trim();
  if(!id||seen.has(id))continue;
  seen.add(id);
  const key=String(log.outcome||log.kind||'').trim().toUpperCase().replace(/[ -]+/g,'_');
  outcomes[Object.hasOwn(outcomes,key)?key:'OTHER']++;
  callRecords++;
 }
 return {windowDays:14,callRecords,outcomes,revenueVerified:false,meaning:'Scoped CRM outcome records with stable identifiers; not verified sales or calls placed.'};
}
// Only stored, scoped evidence; not a claim of payment, customer consent or intent verification.
function inboundReview(c,n){
 const rows=c.leadIntelligence?.customerJourney?.inquiries;
 if(!Array.isArray(rows))return null;
 const rank={checkout:0,quote:1,callback:2,information:3};
 return rows.filter(i=>i&&i.status==='Needs review'&&Object.hasOwn(rank,i.intent)&&String(i.id||'').trim()&&Number.isFinite(isoDate(i.at))&&isoDate(i.at)<=n)
  .sort((a,b)=>rank[a.intent]-rank[b.intent]||isoDate(a.at)-isoDate(b.at))[0]||null;
}
function financialProjection(orders,customers,permitted,tid,n){
 const qaCustomer=c=>c.isTestRecord===true||c.test===true||REVENUE_TRUTH.isQaCustomer(c);
 const scoped=(orders||[]).filter(o=>o&&sameTenant(o,tid));
 const qaIds=new Set(customers.filter(c=>sameTenant(c,tid)&&qaCustomer(c)).map(c=>String(c.id)));
 const excluded=o=>qaIds.has(String(o.customerId??o.customer_id))||REVENUE_TRUTH.isQaOrder(o)||REVENUE_GATE.isSystemTestOrder(o)||REVENUE_GATE.isProtectedLaunchQaOrder(o)||!!REVENUE_TRUTH.parseNotes(o).sbcLaunchQa;
 // Mark QA rather than removing it so conflicting receipt identities remain quarantined tenant-wide.
 const records=scoped.map(o=>excluded(o)?{...o,testOnly:true}:o);
 const truth=REVENUE_TRUTH.paidSummary(records,customers,{tenantId:tid});
 const paid=new Set(truth.orders),allowed=new Set(permitted.filter(c=>!qaCustomer(c)).map(c=>String(c.id)));
 const needsReview=new Map(),products=new Map();let capturedCents=0,orderCount=0;
 for(const o of scoped){
  const cid=String(o.customerId??o.customer_id);
  if(!allowed.has(cid)||excluded(o))continue;
  const proof=PAYMENT.proofFields(o),p=String(o.paymentStatus||'').toUpperCase().trim();
  if(paid.has(o)){
   const at=isoDate(proof.completedAt);
   if(at<=n&&at>=n-14*86400000){const cents=Math.round(Number(o.price??o.total)*100);capturedCents+=cents;orderCount++;const product=String(o.product||'Unclassified service').trim().slice(0,120)||'Unclassified service';const row=products.get(product)||{product,orderCount:0,capturedCents:0};row.orderCount++;row.capturedCents+=cents;products.set(product,row);}
   continue;
  }
  if(['REFUNDED','CHARGEBACK','CHARGED_BACK','VOID','VOIDED','CANCELLED','CANCELED'].includes(p)||['REFUNDED','CHARGEBACK','CHARGED_BACK','VOID','VOIDED','CANCELLED','CANCELED'].includes(proof.state))continue;
  if(PAYMENT.statusOnlyPayment(o)||PAYMENT.providerCapturedSquare(o)){
   needsReview.set(cid,(needsReview.get(cid)||0)+1);
  }
 }
 if(!Number.isSafeInteger(capturedCents))throw Error('REVENUE_TOTAL_OUT_OF_RANGE');
 return {needsReview,paidOrders:paid,captureSummary:{windowDays:14,orderCount,capturedCents,products:[...products.values()].sort((a,b)=>b.capturedCents-a.capturedCents||a.product.localeCompare(b.product)).slice(0,10),bankSettlementVerified:false,profitVerified:false,basis:'Reconciled SBC-recorded Square capture metadata for currently authorized accounts; not bank settlement, profit or individual sales attribution.'}};
}
// Customer Retention 360: project an existing, due aftercare task, not a new
// subscription or a representation that the customer's satisfaction was confirmed.
function aftercareCandidates({orders,tasks,paidOrders,tid,n,actor}){
 const scoped=orders.filter(o=>o&&sameTenant(o,tid)),providerOrders=new Map(),taskIds=new Map(),linked=new Map(),result=new Map();
 const increment=(map,k)=>{if(k)map.set(k,(map.get(k)||0)+1);};
 for(const o of scoped)increment(providerOrders,PAYMENT.proofFields(o).order);
 for(const t of tasks){
  if(!t||!sameTenant(t,tid))continue;
  increment(taskIds,String(t.id||'').trim());
  const key=String(t.journeyTaskKey||''),native=key.startsWith('handoff:')?key.slice(8):'',production=String(t.productionFollowUp?.orderId||'');
  for(const orderId of new Set([native,production].filter(Boolean))){const rows=linked.get(orderId)||[];rows.push(t);linked.set(orderId,rows);}
 }
 for(const o of scoped){
  if(!paidOrders.has(o)||!o.id||!o.customerId||o.testMode===true||o.sbcTest===true)continue;
  const proof=PAYMENT.proofFields(o),captured=isoDate(proof.completedAt);
  if(providerOrders.get(proof.order)!==1||!Number.isFinite(captured)||captured>n||/^(?:cancelled|canceled|refunded|voided|chargeback|charged_back)$/i.test(String(o.paymentStatus||'').trim()))continue;
  const plan=REVENUE_TRUTH.parseNotes(o).customerJourney;
  if(plan?.status!=='Delivered')continue;
  try{const u=new URL(plan.deliveryUrl);if(u.protocol!=='https:'||u.username||u.password)continue;}catch{continue;}
  const reviewTasks=linked.get(String(o.id))||[];
  if(reviewTasks.length!==1)continue;
  const t=reviewTasks[0],due=isoDate(t.dueAt),taskId=String(t.id||'').trim();
  if(!taskId||taskIds.get(taskId)!==1||!['open','pending','in progress'].includes(String(t.status||'').trim().toLowerCase())||!Number.isFinite(due)||due>n||
   (actor.role==='account_manager'&&String(t.assignedTo)!==String(actor.id))||
   (t.productionFollowUp?.orderId&&String(t.productionFollowUp.orderId)!==String(o.id))||
   (String(t.journeyTaskKey||'').startsWith('handoff:')&&t.journeyTaskKey!=='handoff:'+o.id))continue;
  const evidence=FULFILLMENT_REVIEW.review({order:o,tenantId:Number(tid),paid:true,qa:false,plan,tasks:reviewTasks,now:n});
  if(evidence.status!=='DELIVERY_EVIDENCE_REVIEW'||evidence.followupStatus!=='OVERDUE')continue;
  const delivered=isoDate(plan.steps.at(-1).at);
  if(delivered<captured||due<delivered)continue;
  const row={orderId:String(o.id),taskId,product:String(o.product||'Delivered service').trim().slice(0,120)||'Delivered service',playbook:plan.playbook,dueAt:new Date(due).toISOString(),deliveredAt:new Date(delivered).toISOString()};
  const rows=result.get(String(o.customerId))||[];rows.push(row);result.set(String(o.customerId),rows);
 }
 return result;
}
function aftercareAction(c,rows){
 if(!rows?.length||/\b(?:do not contact|do not call|unsubscribe|opt[ -]?out)\b/i.test([c.notes,c.accountNotes,c.followUp].filter(v=>typeof v==='string').join(' ')))return null;
 const ordered=[...rows].sort((a,b)=>a.dueAt.localeCompare(b.dueAt)||a.orderId.localeCompare(b.orderId)),first=ordered[0];
 const productGuidance={website:'If appropriate, review the existing website care, hosting or visibility needs.',print:'If appropriate, ask whether a repeat print order or related marketing materials would help.',service:'If appropriate, review the existing service renewal or a relevant add-on.'}[first.playbook];
 return {type:'CUSTOMER_AFTERCARE',priority:2.4,dueAt:first.dueAt,appointmentId:'',title:'Review delivered order & customer satisfaction',
  nextAction:'Review the existing aftercare task for '+first.product+'. Confirm satisfaction and resolve outstanding issues first; record the actual outcome. '+productGuidance+' Discuss optional paid support or a referral only with permission and confirmed scope. No automatic contact, renewal or charge.',
  aftercare:{...first,openReviews:ordered.length,satisfactionVerified:false,contactAuthorized:false,automaticCharge:false},paymentVerified:true};
}
// Internal follow-up only: neither a pending checkout nor a renewal is permission to collect.
function recoveryCandidates(c,orders,quotes,renewals,tid,n){
 const cid=String(c.id),belongs=x=>x&&sameTenant(x,tid)&&String(x.customerId??x.customer_id)===cid;
 const validAmount=v=>Number.isSafeInteger(Math.round(Number(v)*100))&&Number(v)>0&&Math.abs(Number(v)*100-Math.round(Number(v)*100))<0.0001;
 const date=x=>isoDate(x.updatedAt||x.createdAt);
 const dueAge=x=>Number.isFinite(date(x))&&date(x)<=n-24*3600000;
 const tenantOrders=orders.filter(x=>x&&sameTenant(x,tid)),mine=tenantOrders.filter(belongs);
 const unresolved=mine.find(o=>{
  if(REVENUE_TRUTH.isQaOrder(o,c)||REVENUE_GATE.isSystemTestOrder(o)||REVENUE_GATE.isProtectedLaunchQaOrder(o)||String(o.paymentStatus||'').trim().toUpperCase()!=='PENDING')return false;
  const notes=REVENUE_TRUTH.parseNotes(o);
  return notes.checkoutLinkStatus==='RECONCILIATION_REQUIRED'||o.checkoutLinkStatus==='RECONCILIATION_REQUIRED'||(notes.smartCheckoutOwnerApproved===true&&notes.smartCheckoutLinkCommitted!==true);
 });
 if(unresolved)return {type:'CHECKOUT_RECOVERY',priority:1.1,dueAt:Number.isFinite(date(unresolved))?new Date(date(unresolved)).toISOString():'',appointmentId:'',title:'Reconcile incomplete checkout',nextAction:'Review existing order and provider evidence with the owner. Never create a second checkout or request another payment while the original attempt is unresolved.',paymentVerified:false};
 const pending=mine.filter(o=>{const proof=PAYMENT.proofFields(o);return !REVENUE_TRUTH.isQaOrder(o,c)&&!REVENUE_GATE.isSystemTestOrder(o)&&!REVENUE_GATE.isProtectedLaunchQaOrder(o)&&String(o.paymentStatus||'').toUpperCase()==='PENDING'&&proof.state==='PENDING'&&proof.order&&proof.link&&!proof.id&&validAmount(o.price)&&dueAge(o)&&tenantOrders.filter(x=>String(x.id)===String(o.id)||PAYMENT.proofFields(x).order===proof.order||PAYMENT.proofFields(x).link===proof.link).length===1;}).sort((a,b)=>date(a)-date(b))[0];
 if(pending)return {type:'CHECKOUT_RECOVERY',priority:1.25,dueAt:new Date(date(pending)).toISOString(),appointmentId:'',title:'Review pending checkout',nextAction:'Check existing Square order with the owner before contacting the customer. Never create a second checkout or assume it is unpaid at the provider.',paymentVerified:false};
 // A recorded accepted quote without a linked order is an internal owner review opportunity, not payment authority.
 const accepted=quotes.filter(q=>belongs(q)&&q.status==='Won'&&typeof q.id==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(q.id)&&quotes.filter(x=>sameTenant(x,tid)&&String(x.id)===String(q.id)).length===1&&validAmount(q.total)&&(!q.validUntil||(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(q.validUntil))?Number.isFinite(isoDate(q.validUntil))&&String(q.validUntil)>=etDay(n):isoDate(q.validUntil)>n))&&!tenantOrders.some(o=>String(o.quoteId||REVENUE_TRUTH.parseNotes(o).quoteId||'')===String(q.id))).sort((a,b)=>(date(a)||0)-(date(b)||0))[0];
 const hasPendingOrder=mine.some(o=>!REVENUE_TRUTH.isQaOrder(o,c)&&!REVENUE_GATE.isSystemTestOrder(o)&&!REVENUE_GATE.isProtectedLaunchQaOrder(o)&&String(o.paymentStatus||'').trim().toUpperCase()==='PENDING');
 if(accepted&&!hasPendingOrder)return {type:'QUOTE_RECOVERY',priority:1.4,dueAt:Number.isFinite(date(accepted))?new Date(date(accepted)).toISOString():'',appointmentId:'',title:'Review accepted quote for checkout',nextAction:'Confirm the recorded acceptance and current scope, then use the existing checkout handoff for owner review. Do not assume payment or authorize fulfillment.',paymentVerified:false};
 // A linked order or ambiguous existing payment blocks quote recovery.
 const sent=quotes.filter(q=>belongs(q)&&q.status==='Sent'&&String(q.id||'').trim()&&quotes.filter(x=>sameTenant(x,tid)&&String(x.id)===String(q.id)).length===1&&validAmount(q.total)&&dueAge(q)&&(!q.validUntil||(/^\d{4}-\d{2}-\d{2}$/.test(String(q.validUntil))?String(q.validUntil)>=etDay(n):isoDate(q.validUntil)>n))&&!tenantOrders.some(o=>String(o.quoteId||REVENUE_TRUTH.parseNotes(o).quoteId||'')===String(q.id))).sort((a,b)=>date(a)-date(b))[0];
 if(sent&&!hasPendingOrder)return {type:'QUOTE_RECOVERY',priority:1.5,dueAt:new Date(date(sent)).toISOString(),appointmentId:'',title:'Review existing sent quote',nextAction:'Confirm the existing scope, quote validity and customer permission. Do not treat a sent quote as accepted or paid.',paymentVerified:false};
 const renewalReviews=[];
 for(const r of renewals){
  if(!belongs(r)||typeof r.id!=='string'||!r.id.trim()||renewals.filter(x=>sameTenant(x,tid)&&String(x.id)===String(r.id)).length!==1||RENEWAL_POLICY.isClosed(r.status)||!['UPCOMING','DUE','OVERDUE','CONTACTED','UPCOMING_OWNER_REVIEW','NEEDS_APPROVAL','FOLLOW_UP'].includes(String(r.status||'').trim().toUpperCase()))continue;
  const day=String(r.dueDate??r.due_date??r.expiresOn??'').trim();let stage=null;
  try{stage=RENEWAL_POLICY.dueStage(day,etDay(n));}catch{}
  if(stage&&!stage.ownerReviewNeeded)continue;
  renewalReviews.push({stage,day,hasRecordedAmount:validAmount(r.amount)});
 }
 renewalReviews.sort((a,b)=>(a.stage?.daysUntilDue??-Infinity)-(b.stage?.daysUntilDue??-Infinity));
 const due=renewalReviews[0];
 if(due)return {type:'RENEWAL_REVIEW',priority:2.5,dueAt:due.stage?due.day:'',appointmentId:'',title:due.stage?'Review recorded service renewal':'Verify renewal date',
  nextAction:!due.stage?'Verify provider expiry date, current service and payment history with the owner. Internal review only; do not contact or charge.':!due.hasRecordedAmount?'Confirm the provider expiry, service scope and owner-approved renewal price before discussing any charge. Do not automatically bill.':'Confirm current service, renewal terms, amount, payment history and permission before discussing renewal. Do not automatically bill.',
  renewalReview:{stage:due.stage?.stage||'DATE_UNVERIFIED',daysUntilDue:due.stage?.daysUntilDue??null,amountVerified:false,automaticCharge:false,recordsForReview:renewalReviews.length},paymentVerified:false};
 return null;
}
function demoBrief(c){
 const offer=revenueOffer(c);
 if(offer.play==='visibility')return {previewVerified:false,suggestedPriceCents:offer.indicativePriceCents,checklist:['Confirm the actual profile search, business eligibility and authorized representative.','Review the existing profile or agreed setup scope; never promise placement or rankings.','Show approved examples only; review pricing, proof and ownership with the customer.'],automaticGeneration:false};
 return {previewVerified:false,suggestedPriceCents:offer.indicativePriceCents,checklist:['Review owner-approved research and the confirmed appointment.','Confirm the customer’s needs, contact information and scope.','Open the existing private website studio; verify an actual preview before saying a website exists.','Review the package terms, hosting and SSL with the customer.'],automaticGeneration:false};
}
const RECOVERY_FOCUS=Object.freeze({all:null,callbacks:['DUE_CALLBACK','QUALIFIED_REVIEW'],checkout:['CHECKOUT_RECOVERY','QUOTE_RECOVERY'],inbound:['INBOUND_REVIEW'],meetings:['MEETING_REVIEW','MEETING_PREP'],renewals:['RENEWAL_REVIEW'],retention:['CUSTOMER_AFTERCARE'],payment:['PAYMENT_REVIEW'],research:['RESEARCHED_LEAD']});
function revenueSelection(focus,offset,limit){
 if(typeof focus!=='string'||!Object.hasOwn(RECOVERY_FOCUS,focus))throw Error('INVALID_REVENUE_FOCUS');
 const integer=(value,max)=>{if(!['number','string'].includes(typeof value)||!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value))||Number(value)>max)throw Error('INVALID_REVENUE_PAGE');return Number(value);};
 const start=integer(offset,1000000),size=integer(limit,200);
 if(size<1)throw Error('INVALID_REVENUE_PAGE');
 return {focus,offset:start,limit:size};
}
function projectActions({customers=[],appointments=[],callLogs=[],orders=[],quotes=[],renewals=[],tasks=[],actor,tenantId:tid,now=new Date().toISOString(),limit=80,focus='all',offset=0}={}){
 const n=isoDate(now);if(!Number.isFinite(n))throw Error('INVALID_NOW');
 const permitted=authorizedCustomers({customers,actor,tenantId:tid});const rows=[];
 const financial=financialProjection(orders,customers,permitted,tid,n);
 const aftercare=aftercareCandidates({orders,tasks,paidOrders:financial.paidOrders,tid,n,actor});
 for(const c of permitted){
  if(suppressed(c)||c.optedOut===true||c.isTestRecord===true||c.test===true||REVENUE_TRUTH.isQaCustomer(c)||
   CALLBACK_HOLDS.has(c.salesQueueState)||/^es(?:-|$)/i.test(String(c.preferredContactLanguage||''))||
   ['deleted','duplicate','archived'].includes(String(c.status||'').trim().toLowerCase()))continue;
  const last=(callLogs||[]).filter(log=>sameTenant(log,tid)&&String(log.customerId)===String(c.id))
    .sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')))[0];
  const outcome=String(last?.outcome||last?.kind||'').trim().replace(/_/g,' ');
  if(DO_NOT_CONTACT.test(outcome)||/^spanish callback needed$/i.test(outcome))continue;
  const meetings=latestMeeting(appointments,c,tid),past=meetings.find(a=>isoDate(a.endAt||a.startAt)<n-60*60*1000),future=meetings.find(a=>isoDate(a.startAt)>=n);
  const commitment=followUpCommitment(c,last);
  const upcomingCommitment=commitment&&!followUpDue(c,last,n)?commitment:'';
  const base={customerId:String(c.id),businessName:String(c.businessName||c.contactName||'Business').slice(0,140),assignedTo:String(c.assignedTo||c.assigned_to||''),outboundTriggered:false,offer:revenueOffer(c),
   ...(upcomingCommitment?{scheduledFollowUp:upcomingCommitment,contactBeforeCommitmentAuthorized:false}:{})};
  const paymentReviewCount=financial.needsReview.get(String(c.id))||0;
  if(paymentReviewCount){rows.push({...base,type:'PAYMENT_REVIEW',priority:-5,dueAt:'',appointmentId:'',title:'Reconcile payment evidence',nextAction:'Internal review only. Check the existing payment record with the owner; do not request another payment or release fulfillment.',paymentReviewCount});continue;}
  const inbound=inboundReview(c,n);
  if(inbound){const rank={checkout:-4,quote:-3,callback:-2,information:-1};rows.push({...base,type:'INBOUND_REVIEW',priority:rank[inbound.intent],dueAt:inbound.at,appointmentId:'',title:'Review inbound '+inbound.intent+' request',nextAction:'Verify the request and contact identity in Customer Journey before responding. This request is not proof of consent or payment.',inquiryIntent:inbound.intent});continue;}
  if(past){rows.push({...base,type:'MEETING_REVIEW',priority:0,dueAt:past.startAt,appointmentId:String(past.id),title:'Review past meeting',nextAction:'Verify attendance and outcome. Do not assume a no-show; reschedule only if the customer requests it.'});continue;}
  const due=followUpDue(c,last,n);
  if(due){rows.push({...base,type:'DUE_CALLBACK',priority:1,dueAt:due,appointmentId:'',title:'Due callback',nextAction:'Review prior notes, permissions and suppression before a manual follow-up.'});continue;}
  const recovery=recoveryCandidates(c,orders,quotes,renewals,tid,n);
  if(recovery&&recovery.priority<2){rows.push({...base,...recovery});continue;}
  if(future&&isoDate(future.startAt)<=n+48*3600000){rows.push({...base,type:'MEETING_PREP',priority:2,dueAt:future.startAt,appointmentId:String(future.id),title:'Prepare upcoming 10-minute Zoom',nextAction:'Prepare the relevant approved demonstration or discovery brief and confirm the real meeting link.',demoBrief:demoBrief(c)});continue;}
  const retention=aftercareAction(c,aftercare.get(String(c.id)));
  if(retention){rows.push({...base,...retention});continue;}
  if(recovery){rows.push({...base,...recovery});continue;}
  // Verified research gaps are outreach opportunities, NOT evidence of purchase intent.
  const research=c.leadIntelligence?.researchBrief||{};
  const verified=['Sales Ready','Verified'].includes(String(c.verificationStatus||''))&&c.researchRejected!==true;
  const hasScheduledFollowUp=Boolean(last?.followUpAt||last?.callbackAt||c.followUpAt||c.followUp||c.nextFollowUp);
  const canProspect=!hasScheduledFollowUp&&!future&&(!c.salesQueueState||['new','retry'].includes(c.salesQueueState))&&
   !(Date.parse(c.salesNextAttemptAt)>n)&&!(Date.parse(c.websiteSalesBadNumberUntil)>n);
  // Do not reclassify customers with existing commercial evidence as cold leads.
  const hasCommercialEvidence=renewals.some(r=>sameTenant(r,tid)&&String(r.customerId??r.customer_id)===String(c.id))||quotes.some(q=>sameTenant(q,tid)&&String(q.customerId??q.customer_id)===String(c.id)&&['Sent','Won'].includes(q.status))||orders.some(o=>sameTenant(o,tid)&&String(o.customerId??o.customer_id)===String(c.id)&&!REVENUE_TRUTH.isQaOrder(o,c)&&!REVENUE_GATE.isSystemTestOrder(o)&&!REVENUE_GATE.isProtectedLaunchQaOrder(o));
  // Keep warmer qualified conversations visible even when research has no public website gap.
  // Neither status nor a suggested solution confirms purchase intent or authorizes contact.
  const stage=String(c.status||'').trim().toLowerCase();
  if(canProspect&&!hasCommercialEvidence&&['qualified','interested'].includes(stage)){
   rows.push({...base,type:'QUALIFIED_REVIEW',priority:2.3,dueAt:'',appointmentId:'',title:'Qualified account needs a next step',
    nextAction:'Review the actual discussion and permission. Confirm the decision maker, need, timing and budget; record an agreed follow-up or prepare a scoped quote request. Do not infer acceptance.'});
   continue;
  }
  if(canProspect&&!hasCommercialEvidence&&verified&&['lead','prospect','new','new lead'].includes(stage)&&['website','visibility'].includes(base.offer.play)){
   rows.push({...base,contactVerified:research.ownerContactVerified===true,type:'RESEARCHED_LEAD',priority:3,dueAt:'',appointmentId:'',
    title:base.offer.play==='visibility'?'Research-backed visibility opportunity':'Research-backed website opportunity',
    nextAction:'Review evidence and calling permissions; make a manual discovery call. Buying intent is not confirmed.'});
  }
 }
 for(const row of rows)if(row.scheduledFollowUp&&row.contactBeforeCommitmentAuthorized===false)row.nextAction+=' Internal review only before the recorded future follow-up; honor the agreed commitment.';
 rows.sort((a,b)=>a.priority-b.priority||String(a.dueAt||'').localeCompare(String(b.dueAt||''))||Number(b.contactVerified===true)-Number(a.contactVerified===true)||a.businessName.localeCompare(b.businessName)||a.customerId.localeCompare(b.customerId));
 const page=revenueSelection(focus,offset,limit),types=RECOVERY_FOCUS[page.focus];
 const eligible=types?rows.filter(row=>types.includes(row.type)):rows;
 // Scope and rank BEFORE filtering and paging. Counts are always the full authorized
 // snapshot; selection counts only the chosen work queue, never forecast revenue.
 const start=Math.min(page.offset,eligible.length),selected=eligible.slice(start,start+page.limit);
 return {ok:true,generatedAt:new Date(n).toISOString(),total:rows.length,rows:selected,
  selection:{focus:page.focus,offset:start,limit:page.limit,matched:eligible.length,returned:selected.length,hasMore:start+selected.length<eligible.length},
  primaryRows:page.focus==='all'&&start===0?selected.slice(0,30):rows.slice(0,30),
  salesDna:salesDnaFor(permitted,callLogs,tid,n),closingOffers:closingOffers(),captureSummary:financial.captureSummary,
  counts:{retentionReview:rows.filter(x=>x.type==='CUSTOMER_AFTERCARE').length,checkoutRecovery:rows.filter(x=>x.type==='CHECKOUT_RECOVERY').length,quoteRecovery:rows.filter(x=>x.type==='QUOTE_RECOVERY').length,renewalReview:rows.filter(x=>x.type==='RENEWAL_REVIEW').length,paymentReviews:rows.filter(x=>x.type==='PAYMENT_REVIEW').length,inboundReviews:rows.filter(x=>x.type==='INBOUND_REVIEW').length,meetingReviews:rows.filter(x=>x.type==='MEETING_REVIEW').length,dueCallbacks:rows.filter(x=>x.type==='DUE_CALLBACK').length,meetingPrep:rows.filter(x=>x.type==='MEETING_PREP').length,newResearchLeads:rows.filter(x=>x.type==='RESEARCHED_LEAD').length,qualifiedReview:rows.filter(x=>x.type==='QUALIFIED_REVIEW').length},
  safety:{automaticOutreach:false,paidTransactions:false,notes:'Read-only suggested actions. Check real contact restrictions before any outreach.'}};
}
function safeMeetingLink(raw){try{const url=new URL(String(raw||'').trim());if(url.protocol!=='https:')return '';const h=url.hostname.toLowerCase();if(['zoom.us','us02web.zoom.us','us04web.zoom.us','meet.google.com','teams.microsoft.com'].includes(h)||h.endsWith('.zoom.us'))return url.href.slice(0,255)}catch{}return ''}
function reminderCandidates({customers=[],appointments=[],actor,tenantId:tid,now=new Date().toISOString()}={}){
 const at=isoDate(now);if(!Number.isFinite(at))throw Error('INVALID_NOW');
 const permitted=authorizedCustomers({customers,actor,tenantId:tid});const byId=new Map(permitted.map(c=>[String(c.id),c]));const rows=[];
 for(const a of appointments){if(!sameTenant(a,tid)||a.status!=='Scheduled')continue;
  const c=byId.get(String(a.customerId));if(!c||suppressed(c))continue;
  const start=isoDate(a.startAt);if(!Number.isFinite(start)||start<at)continue;
  const link=safeMeetingLink(a.meetingUrl||a.location);if(!link)continue;
  for(const hours of [24,1]){
   const target=start-hours*3600000;if(Math.abs(at-target)>15*60000)continue;
   for(const channel of ['email','sms']){
    const consent=c.appointmentReminderConsent?.[channel];
    if(consent?.verified!==true||!consent.source||!Number.isFinite(isoDate(consent.timestamp)))continue;
    const targetValue=channel==='email'?String(c.email||'').trim():String(c.phone||'').trim();
    if(channel==='email'&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(targetValue))continue;
    if(channel==='sms'&&!/^\+1[0-9]{10}$/.test(targetValue))continue;
    const key=createHash('sha256').update(`${tid}|${a.id}|${a.startAt}|${channel}|${hours}`).digest('hex');
    rows.push({appointmentId:String(a.id),customerId:String(c.id),channel,kind:`${hours}h`,status:'DRAFT_ONLY',sendEnabled:false,idempotencyKey:key,scheduledFor:new Date(target).toISOString(),hasConfirmedMeetingLink:true,requiresConsent:true});
   }
  }
 }
 return {ok:true,sendEnabled:false,mode:'PREVIEW_ONLY',rows,reason:'Provider dispatch and consent audit must be verified before enabling customer messages.'};
}
function register(app,{auth,requireTenant,db,save,writerReady=()=>false,id,now=()=>new Date().toISOString(),addActivity=()=>{},serialize:sharedSerialize,economicPreview,createCheckout,checkoutEnabled=()=>false}={}){
 let tail=Promise.resolve();
 const serialize=sharedSerialize||(fn=>{const work=tail.then(fn);tail=work.catch(()=>{});return work});
 const scope=(req,res)=>{
  let tid=0;try{tid=tenantId({tenantId:requireTenant(req)})}catch{}
  if(!tid||!permittedRole(req.user,tid)){res.status(403).json({ok:false,code:'NOT_AUTHORIZED'});return 0}
  return tid;
 };
 const getCustomer=(cid,actor,tid)=>(db.customers||[]).find(c=>String(c.id)===String(cid)&&accessible(c,actor,tid));
 const getAppointment=(aid,actor,tid)=>{const a=(db.appointments||[]).find(x=>String(x.id)===String(aid)&&sameTenant(x,tid));const c=a&&getCustomer(a.customerId,actor,tid);return c?{a,c}:null};
 const unavailable=(res)=>res.status(423).json({ok:false,code:'WRITER_UNAVAILABLE'});
 const respondError=(res,e)=>{const code=String(e?.message||e);return res.status(/UNEXPECTED_FIELD|INVALID_|CUSTOMER_REQUIRED|APPOINTMENT_MUST/.test(code)?400:503).json({ok:false,code})};
 app.get('/api/sbc/sales/actions/today',auth,(req,res)=>{const tid=scope(req,res);if(!tid)return;res.set('Cache-Control','private, no-store');try{res.json(projectActions({customers:db.customers||[],appointments:db.appointments||[],callLogs:db.callLogs||[],orders:db.orders||[],quotes:db.quotes||[],renewals:db.renewals||[],tasks:db.tasks||[],actor:req.user,tenantId:tid,now:now(),limit:req.query.limit??80,focus:req.query.focus??'all',offset:req.query.offset??0}))}catch(e){respondError(res,e)}});
 // Advisory only: this endpoint never authorizes checkout or exposes internal supplier costs.
 app.get('/api/sbc/sales/profit-preview',auth,async(req,res)=>{
  const tid=scope(req,res);if(!tid)return;
  res.set('Cache-Control','private, no-store');
  const q=req.query||{};
  if(Object.keys(q).some(k=>!['customerId','offer'].includes(k))||typeof q.customerId!=='string'||!q.customerId.trim()||q.customerId.length>120||typeof q.offer!=='string')return res.status(400).json({ok:false,code:'INVALID_PREVIEW'});
  const c=getCustomer(q.customerId,req.user,tid);if(!c)return res.status(404).json({ok:false,code:'ACCOUNT_NOT_FOUND'});
  if(suppressed(c)||c.optedOut===true||c.isTestRecord===true||c.test===true||REVENUE_TRUTH.isQaCustomer(c))return res.status(403).json({ok:false,code:'ACCOUNT_REVIEW_REQUIRED'});
  const item=canonicalOffer(q.offer);if(!item)return res.status(400).json({ok:false,code:'INVALID_OFFER'});
  if(typeof economicPreview!=='function')return res.status(503).json({ok:false,code:'ECONOMIC_PREVIEW_UNAVAILABLE'});
  try{
   const assessment=await economicPreview({tenantId:tid,items:[{id:item.id,qty:1}],price:item.price});
   const current=getCustomer(q.customerId,req.user,tid);
   if(!current||suppressed(current)||current.optedOut===true||current.isTestRecord===true||current.test===true||REVENUE_TRUTH.isQaCustomer(current))return res.status(403).json({ok:false,code:'ACCOUNT_REVIEW_REQUIRED'});
   if(!assessment||assessment.authorizationGranted!==false||assessment.estimated!==true||assessment.priceCents!==item.price*100||!['ESTIMATE_MEETS_FLOOR','BELOW_MARGIN_FLOOR','COST_REVIEW_REQUIRED','ECONOMIC_DATA_UNAVAILABLE'].includes(assessment.status))return res.status(503).json({ok:false,code:'ECONOMIC_PREVIEW_UNAVAILABLE'});
   return res.json({ok:true,customerId:String(current.id),offer:item.id,assessment:{status:assessment.status,priceCents:assessment.priceCents,requiredMarginPct:assessment.requiredMarginPct,estimated:true,authorizationGranted:false}});
  }catch{return res.status(503).json({ok:false,code:'ECONOMIC_PREVIEW_UNAVAILABLE'});}
 });
 // Owner checkout request uses existing tasks and quote authority; never creates an order or payment link.
 const checkoutAccountAllowed=c=>c&&!suppressed(c)&&c.optedOut!==true&&c.isTestRecord!==true&&c.test!==true&&!REVENUE_TRUTH.isQaCustomer(c)&&!c._recoveryProjection&&!['deleted','duplicate','archived'].includes(String(c.status||'').toLowerCase());
 const validHandoffId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v);
 // Fixed offers only, exact stored line item and total. No client-supplied pricing.
 function fixedQuoteOffer(q){
  if(!q||q.status!=='Won'||!Array.isArray(q.items)||q.items.length!==1)return null;
  const line=q.items[0];
  const item=['starter','website-custom','quickstart'].map(canonicalOffer).find(x=>x&&x.name===line?.name);
  if(!item||Number(line.qty)!==1||Number(line.unitPrice)!==item.price||Number(q.total)!==item.price||Number(q.discount||0)!==0||Number(q.tax||0)!==0)return null;
  return item;
 }
 const checkoutInFlight=new Set();
 function recordedLink(o,q,c,tid,allowUncommitted=false){
  if(!o||!sameTenant(o,tid)||String(o.customerId)!==String(c.id)||Number(o.price)!==Number(q.total)||REVENUE_TRUTH.isQaOrder(o,c)||String(o.paymentStatus)!=='Pending')return '';
  const n=REVENUE_TRUTH.parseNotes(o),proof=PAYMENT.proofFields(o);
  if(n.smartCheckoutOwnerApproved!==true||(!allowUncommitted&&(n.smartCheckoutLinkCommitted!==true||checkoutInFlight.has(String(o.id))))||String(n.quoteId)!==String(q.id)||!proof.order||!proof.link||proof.id||proof.state!=='PENDING'||n.checkoutLinkStatus==='RECONCILIATION_REQUIRED'||o.checkoutLinkStatus==='RECONCILIATION_REQUIRED')return '';
  const records=(db.squarePayments||[]).filter(r=>String(r.sbcOrderId)===String(o.id)||String(r.squareOrderId)===proof.order||String(r.squarePaymentLinkId)===proof.link);
  if(records.length!==1)return '';
  const r=records[0],url=String(n.squarePaymentLinkUrl||'');
  if(String(r.sbcOrderId)!==String(o.id)||String(r.customerId)!==String(c.id)||String(r.squareOrderId)!==proof.order||String(r.squarePaymentLinkId)!==proof.link||Number(r.amount)!==Number(o.price)||r.currency!=='USD'||r.status!=='PENDING'||r.squarePaymentId||r.paymentUrl!==url||o.paymentUrl!==url)return '';
  return /^https:\/\/square\.link\/u\/[A-Za-z0-9_-]{1,200}$/.test(url)&&!/\s/.test(url)?url:'';
 }
 function quoteHandoffs(c,tid){
  const current=isoDate(now()),rows=(db.quotes||[]).filter(q=>sameTenant(q,tid));
  if(!Number.isFinite(current))return [];
  return rows.filter(q=>{
   if(!validHandoffId(q.id)||rows.filter(x=>x.id===q.id).length!==1||String(q.customerId)!==String(c.id)||!['Sent','Won'].includes(q.status))return false;
   const cents=Math.round(Number(q.total)*100);if(!Number.isSafeInteger(cents)||cents<=0||Math.abs(Number(q.total)*100-cents)>0.0001)return false;
   const until=String(q.validUntil||'').trim();
   return !until||(/^\d{4}-\d{2}-\d{2}$/.test(until)?Number.isFinite(isoDate(until))&&until>=etDay(current):isoDate(until)>current);
  }).map(q=>{
   const linked=(db.orders||[]).filter(o=>sameTenant(o,tid)&&String(o.quoteId||REVENUE_TRUTH.parseNotes(o).quoteId||'')===String(q.id));
   const key='checkout-handoff:'+q.id;
   const prior=(db.tasks||[]).find(t=>sameTenant(t,tid)&&t.journeyTaskKey===key&&String(t.customerId)===String(c.id));
   const sole=linked.length===1&&String(linked[0].customerId)===String(c.id)&&Number(linked[0].price)===Number(q.total)&&validHandoffId(linked[0].id)?linked[0]:null;
   const url=sole?recordedLink(sole,q,c,tid):'';
   return {linkedOrderId:sole?String(sole.id):'',quoteId:q.id,quoteNumber:String(q.quoteNumber||q.id).slice(0,120),quoteStatus:q.status,priceCents:Math.round(Number(q.total)*100),state:url?'CHECKOUT_RECORDED':linked.length?'ORDER_REVIEW_REQUIRED':prior?'OWNER_REVIEW_REQUESTED':'OWNER_REVIEW_AVAILABLE',checkoutCreated:Boolean(url),checkoutUrl:url,ownerApprovalAvailable:!linked.length&&Boolean(prior)&&Boolean(fixedQuoteOffer(q))&&checkoutEnabled()===true&&writerReady()};

  });
 }
 app.get('/api/sbc/sales/checkout-handoff',auth,(req,res)=>{
  const tid=scope(req,res);if(!tid)return;res.set('Cache-Control','private, no-store');
  const q=req.query||{};if(Object.keys(q).some(k=>k!=='customerId')||!validHandoffId(q.customerId))return res.status(400).json({ok:false,code:'INVALID_HANDOFF'});
  const c=getCustomer(q.customerId,req.user,tid);if(!c)return res.status(404).json({ok:false,code:'ACCOUNT_NOT_FOUND'});
  if(!checkoutAccountAllowed(c))return res.status(403).json({ok:false,code:'ACCOUNT_REVIEW_REQUIRED'});
  return res.json({ok:true,customerId:String(c.id),readOnly:!writerReady(),quotes:quoteHandoffs(c,tid),createsPayment:false});
 });
 app.post('/api/sbc/sales/checkout-handoff',auth,async(req,res)=>serialize(async()=>{
  const tid=scope(req,res);if(!tid)return;if(!writerReady())return unavailable(res);
  const b=req.body||{};if(Object.keys(b).some(k=>!['customerId','quoteId'].includes(k))||!validHandoffId(b.customerId)||!validHandoffId(b.quoteId))return res.status(400).json({ok:false,code:'INVALID_HANDOFF'});
  const c=getCustomer(b.customerId,req.user,tid);if(!c)return res.status(404).json({ok:false,code:'ACCOUNT_NOT_FOUND'});
  if(!checkoutAccountAllowed(c))return res.status(403).json({ok:false,code:'ACCOUNT_REVIEW_REQUIRED'});
  const quote=quoteHandoffs(c,tid).find(q=>q.quoteId===b.quoteId);
  if(!quote||['ORDER_REVIEW_REQUIRED','CHECKOUT_RECORDED'].includes(quote.state))return res.status(409).json({ok:false,code:'QUOTE_OR_ORDER_REVIEW_REQUIRED'});
  const key='checkout-handoff:'+quote.quoteId;
  const prior=(db.tasks||[]).find(t=>sameTenant(t,tid)&&t.journeyTaskKey===key&&String(t.customerId)===String(c.id));
  if(prior)return res.json({ok:true,existing:true,durable:true,taskId:prior.id,checkoutCreated:false});
  const owner=(db.users||[]).find(u=>sameTenant(u,tid)&&u.role==='owner'&&u.active!==false&&(!u.expiresAt||isoDate(u.expiresAt)>isoDate(now())));
  if(!owner)return res.status(503).json({ok:false,code:'TENANT_OWNER_REQUIRED'});
  const task={id:id('task'),tenantId:tid,customerId:String(c.id),customerName:String(c.businessName||c.contactName||''),journeyTaskKey:key,type:'Customer Journey',priority:'High',status:'Open',title:'Review checkout for quote '+quote.quoteNumber,notes:'Quote '+quote.quoteId+' · recorded total $'+(quote.priceCents/100).toFixed(2)+'. Confirm current customer acceptance, scope, costs and payment evidence. Use existing owner checkout workflow; do not create a second order or charge.',assignedTo:owner.id,assignedToName:owner.name||owner.username||'Owner',createdBy:String(req.user.id),dueAt:now(),createdAt:now(),updatedAt:now()};
  const before=snapshot(db.tasks);db.tasks=[task,...(db.tasks||[])];const changed=snapshot(db.tasks);
  try{const saved=await save();if(saved?.skipped===true||saved?.ok===false||saved?.persisted===false)throw Error('HANDOFF_NOT_COMMITTED');return res.status(201).json({ok:true,durable:true,taskId:task.id,checkoutCreated:false});}
  catch{db.tasks=undo(before,changed,db.tasks||[]);return res.status(503).json({ok:false,code:'HANDOFF_NOT_COMMITTED'});}
 }));
 // Explicit owner approval, shared writer serialization, durable order before external checkout.
 app.post('/api/sbc/sales/checkout-approve',auth,async(req,res)=>serialize(async()=>{
  const tid=scope(req,res);if(!tid)return;if(req.user.role!=='owner')return res.status(403).json({ok:false,code:'OWNER_REQUIRED'});
  if(!writerReady())return unavailable(res);
  const b=req.body||{};
  if(Object.keys(b).some(k=>!['customerId','quoteId','confirmCustomerAcceptance'].includes(k))||!validHandoffId(b.customerId)||!validHandoffId(b.quoteId)||b.confirmCustomerAcceptance!==true)return res.status(400).json({ok:false,code:'INVALID_CHECKOUT_APPROVAL'});
  if(checkoutEnabled()!==true||typeof economicPreview!=='function'||typeof createCheckout!=='function')return res.status(503).json({ok:false,code:'CHECKOUT_NOT_ENABLED'});
  const c=getCustomer(b.customerId,req.user,tid);if(!c)return res.status(404).json({ok:false,code:'ACCOUNT_NOT_FOUND'});
  if(!checkoutAccountAllowed(c))return res.status(403).json({ok:false,code:'ACCOUNT_REVIEW_REQUIRED'});
  const eligible=quoteHandoffs(c,tid).find(q=>q.quoteId===b.quoteId);
  if(!eligible||eligible.state!=='OWNER_REVIEW_REQUESTED'||!eligible.ownerApprovalAvailable)return res.status(409).json({ok:false,code:'QUOTE_OR_ORDER_REVIEW_REQUIRED'});
  const q=(db.quotes||[]).find(q=>sameTenant(q,tid)&&q.id===b.quoteId),item=fixedQuoteOffer(q);
  const prior=(db.tasks||[]).find(t=>sameTenant(t,tid)&&t.journeyTaskKey==='checkout-handoff:'+b.quoteId&&String(t.customerId)===String(c.id));
  const rep=(db.users||[]).find(u=>sameTenant(u,tid)&&String(u.id)===String(prior?.createdBy)&&u.active!==false&&['owner','account_manager'].includes(u.role)&&(!u.expiresAt||isoDate(u.expiresAt)>isoDate(now())));
  if(!item||!rep||!accessible(c,rep,tid)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c.email||''))||!/^\+?[\d ()-]{8,25}$/.test(String(c.phone||'')))return res.status(409).json({ok:false,code:'CUSTOMER_OR_QUOTE_REVIEW_REQUIRED'});
  let assessment;
  try{assessment=await economicPreview({tenantId:tid,items:[{id:item.id,qty:1}],price:item.price});}catch{return res.status(503).json({ok:false,code:'ECONOMIC_PREVIEW_UNAVAILABLE'});}
  if(assessment?.status!=='ESTIMATE_MEETS_FLOOR'||assessment.authorizationGranted!==false||assessment.estimated!==true||assessment.priceCents!==item.price*100)return res.status(423).json({ok:false,code:'ECONOMIC_REVIEW_REQUIRED'});
  const live=getCustomer(b.customerId,req.user,tid),again=live&&quoteHandoffs(live,tid).find(q=>q.quoteId===b.quoteId);
  if(!writerReady()||checkoutEnabled()!==true||!checkoutAccountAllowed(live)||!accessible(live,rep,tid)||!again?.ownerApprovalAvailable||again.state!=='OWNER_REVIEW_REQUESTED'||again.priceCents!==item.price*100)return res.status(409).json({ok:false,code:'CHECKOUT_STATE_CHANGED'});
  const liveQuote=(db.quotes||[]).find(q=>sameTenant(q,tid)&&q.id===b.quoteId);
  if(fixedQuoteOffer(liveQuote)?.id!==item.id)return res.status(409).json({ok:false,code:'CHECKOUT_STATE_CHANGED'});
  const order={id:id('ord'),tenantId:tid,customerId:String(live.id),customerName:String(live.businessName||live.contactName||''),product:item.name,quantity:1,status:'New',cost:0,price:item.price,quoteId:b.quoteId,notes:JSON.stringify({v25:true,smartCheckoutOwnerApproved:true,quoteId:b.quoteId,items:[{id:item.id,name:item.name,qty:1,unitPrice:item.price}],subtotal:item.price,discount:0,tax:0,total:item.price,salesRepId:String(rep.id),salesRepName:String(rep.name||rep.username||''),ownerApprovedBy:String(req.user.id),ownerApprovedAt:now(),paymentStatus:'Pending',fulfillmentStatus:'Awaiting Customer Payment'}),salesRepId:String(rep.id),salesRepName:String(rep.name||rep.username||''),paymentUrl:'',paymentStatus:'Pending',fulfillmentStatus:'Awaiting Customer Payment',createdAt:now(),updatedAt:now()};
  const before=snapshot(db.orders);db.orders=[order,...(db.orders||[])];const changed=snapshot(db.orders);
  try{const saved=await save();if(saved?.skipped===true||saved?.ok===false||saved?.persisted===false)throw Error('ORDER_NOT_COMMITTED');}
  catch{db.orders=undo(before,changed,db.orders||[]);return res.status(503).json({ok:false,code:'ORDER_NOT_COMMITTED'});}
  const reconcile=()=>res.status(409).json({ok:false,code:'CHECKOUT_RECONCILIATION_REQUIRED',orderId:order.id,requiresReconciliation:true,paymentVerified:false});
  checkoutInFlight.add(String(order.id));
  try{
   const current=getCustomer(b.customerId,req.user,tid);
   if(!writerReady()||checkoutEnabled()!==true||!checkoutAccountAllowed(current)||!accessible(current,rep,tid)||!(db.orders||[]).some(o=>o===order))return reconcile();
   await createCheckout(order,req);
   const stored=(db.orders||[]).find(o=>sameTenant(o,tid)&&o.id===order.id),url=recordedLink(stored,liveQuote,current,tid,true);
   if(!url||!writerReady())return reconcile();
   stored.notes=JSON.stringify({...REVENUE_TRUTH.parseNotes(stored),smartCheckoutLinkCommitted:true});
   const saved=await save();if(saved?.skipped===true||saved?.ok===false||saved?.persisted===false)throw Error('LINK_NOT_COMMITTED');
   return res.status(201).json({ok:true,checkoutRecorded:true,orderId:order.id,paymentVerified:false,checkoutUrl:url});
  }catch{const stored=(db.orders||[]).find(o=>sameTenant(o,tid)&&o.id===order.id);if(stored)stored.notes=JSON.stringify({...REVENUE_TRUTH.parseNotes(stored),smartCheckoutLinkCommitted:false,checkoutLinkStatus:'RECONCILIATION_REQUIRED'});return reconcile();}finally{checkoutInFlight.delete(String(order.id));}
 }));
 app.get('/api/sbc/sales/reminders/preview',auth,(req,res)=>{const tid=scope(req,res);if(!tid)return;res.set('Cache-Control','private, no-store');try{res.json(reminderCandidates({customers:db.customers||[],appointments:db.appointments||[],actor:req.user,tenantId:tid,now:now()}))}catch(e){respondError(res,e)}});
 app.get('/api/appointments',auth,(req,res)=>{const tid=scope(req,res);if(!tid)return;const cid=String(req.query.customerId||'');const c=getCustomer(cid,req.user,tid);if(!c)return res.status(404).json({ok:false,code:'ACCOUNT_NOT_FOUND'});res.set('Cache-Control','private, no-store');return res.json({ok:true,appointments:(db.appointments||[]).filter(a=>sameTenant(a,tid)&&String(a.customerId)===cid).sort((a,b)=>String(a.startAt).localeCompare(String(b.startAt))).map(a=>({...a}))})});
 app.post('/api/appointments',auth,async(req,res)=>serialize(async()=>{
  const tid=scope(req,res);if(!tid)return;if(!writerReady())return unavailable(res);
  let b;try{b=validateBooking(req.body,{isNew:true,at:isoDate(now())})}catch(e){return respondError(res,e)}
  const c=getCustomer(b.customerId,req.user,tid);if(!c)return res.status(404).json({ok:false,code:'ACCOUNT_NOT_FOUND'});if(suppressed(c))return res.status(403).json({ok:false,code:'CONTACT_SUPPRESSED'});
  // Idempotent double-click: same account + slot + actor has one appointment.
  const existing=(db.appointments||[]).find(a=>sameTenant(a,tid)&&String(a.customerId)===b.customerId&&String(a.startAt)===b.startAt&&a.status==='Scheduled'&&a.title===b.title);
  if(existing)return res.status(200).json({ok:true,existing:true,durable:true,appointment:existing});
  if(sameAssigneeConflict(db.appointments,b,c,req.user,tid))return res.status(409).json({ok:false,code:'APPOINTMENT_SLOT_CONFLICT'});
  const rec={...b,id:id('appt'),tenantId:tid,customerName:String(c.businessName||c.contactName||''),
   assignedTo:String(c.assignedTo||c.assigned_to||req.user.id),createdBy:String(req.user.id),createdAt:now(),updatedAt:now()};
  const before=snapshot(db.appointments),previousActivities=snapshot(db.activities);db.appointments=[rec,...(db.appointments||[])];let changed;
  try{
   addActivity('appointment',`Scheduled ${rec.title} with ${rec.customerName}`,{appointmentId:rec.id,customerId:rec.customerId},tid);
   changed={appointments:snapshot(db.appointments),activities:snapshot(db.activities)};
   const saved=await save();if(saved?.skipped===true||saved?.ok===false||saved?.persisted===false)throw Error('APPOINTMENT_NOT_DURABLE');
   return res.status(201).json({ok:true,durable:true,appointment:rec,reminders:'DRAFT_ONLY_NO_MESSAGES_SENT'});
  }catch(e){db.appointments=undo(before,changed?.appointments||snapshot(db.appointments),db.appointments);db.activities=undo(previousActivities,changed?.activities||snapshot(db.activities),db.activities||[]);return res.status(503).json({ok:false,code:'APPOINTMENT_NOT_COMMITTED'})}
 }));
 app.put('/api/appointments/:id',auth,async(req,res)=>serialize(async()=>{
  const tid=scope(req,res);if(!tid)return;if(!writerReady())return unavailable(res);
  const found=getAppointment(req.params.id,req.user,tid);if(!found)return res.status(404).json({ok:false,code:'APPOINTMENT_NOT_FOUND'});
  let next;try{next=validateBooking(req.body,{isNew:false,at:isoDate(now())})}catch(e){return respondError(res,e)}
  if(next.customerId!==String(found.a.customerId))return res.status(403).json({ok:false,code:'APPOINTMENT_ACCOUNT_LOCKED'});
  if(suppressed(found.c)&&next.status!=='Cancelled')return res.status(403).json({ok:false,code:'CONTACT_SUPPRESSED'});
  if(next.status==='Scheduled'&&sameAssigneeConflict(db.appointments,next,found.c,req.user,tid,found.a.id))
   return res.status(409).json({ok:false,code:'APPOINTMENT_SLOT_CONFLICT'});
  if(next.status==='Scheduled'&&isoDate(next.startAt)<isoDate(now())-60000)return res.status(400).json({ok:false,code:'APPOINTMENT_MUST_BE_FUTURE'});
  const old=JSON.parse(JSON.stringify(found.a)),previousActivities=snapshot(db.activities),previousTasks=snapshot(db.tasks);let changed;
  Object.assign(found.a,next,{tenantId:tid,assignedTo:String(found.c.assignedTo||found.c.assigned_to||req.user.id),updatedBy:String(req.user.id),updatedAt:now()});
  if(next.startAt!==old.startAt&&next.status==='Scheduled')found.a.scheduleConfirmedAt=now();
  if(found.a.rescheduleRequest&&next.startAt!==old.startAt){
   found.a.rescheduleRequest={...found.a.rescheduleRequest,status:'Confirmed',confirmedAt:now()};
   for(const t of db.tasks||[])if(sameTenant(t,tid)&&t.journeyTaskKey==='reschedule:'+found.a.id)t.status='Completed';
  }
  try{
   addActivity('appointment',`Updated ${next.title} with ${found.c.businessName||found.c.contactName||'account'}`,{appointmentId:found.a.id,customerId:found.c.id,status:next.status},tid);
   changed={appointment:JSON.parse(JSON.stringify(found.a)),activities:snapshot(db.activities),tasks:snapshot(db.tasks)};
   const saved=await save();if(saved?.skipped===true||saved?.ok===false||saved?.persisted===false)throw Error('APPOINTMENT_NOT_DURABLE');
   return res.json({ok:true,durable:true,appointment:found.a,reminders:'DRAFT_ONLY_NO_MESSAGES_SENT'});
  }catch(e){const live=(db.appointments||[]).find(a=>a.id===old.id&&sameTenant(a,tid));if(live){const restored=undo(old,changed?.appointment||found.a,live);Object.keys(live).forEach(k=>delete live[k]);Object.assign(live,restored)}db.tasks=undo(previousTasks,changed?.tasks||snapshot(db.tasks),db.tasks||[]);db.activities=undo(previousActivities,changed?.activities||snapshot(db.activities),db.activities||[]);return res.status(503).json({ok:false,code:'APPOINTMENT_NOT_COMMITTED'})}
 }));
 // Cancellation is a reversible update; hard deletion remains owner-only, and
 // deleted appointment history is intentionally not available to account managers.
 app.delete('/api/appointments/:id',auth,async(req,res)=>serialize(async()=>{
  const tid=scope(req,res);if(!tid)return;if(req.user.role!=='owner')return res.status(403).json({ok:false,code:'OWNER_REQUIRED'});
  if(!writerReady())return unavailable(res);const found=getAppointment(req.params.id,req.user,tid);if(!found)return res.status(404).json({ok:false,code:'APPOINTMENT_NOT_FOUND'});
  const prev=snapshot(db.appointments);db.appointments=db.appointments.filter(a=>a!==found.a);const changed=snapshot(db.appointments);
  try{const result=await save();if(result?.skipped===true||result?.ok===false||result?.persisted===false)throw Error('NOT_DURABLE');return res.json({ok:true,durable:true})}catch{db.appointments=undo(prev,changed,db.appointments);return res.status(503).json({ok:false,code:'APPOINTMENT_NOT_COMMITTED'})}
 }));
 return {registered:true};
}
module.exports=Object.freeze({tenantId,permittedRole,sameTenant,accessible,suppressed,sameAssigneeConflict,validateBooking,projectActions,reminderCandidates,safeMeetingLink,register});
