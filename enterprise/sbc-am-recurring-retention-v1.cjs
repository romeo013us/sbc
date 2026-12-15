'use strict';
// Existing recorded renewal schedule and Office Box order metadata only. No billing or contact.
const QA=require('./sbc-revenue-reporting-truth-v66142.cjs');
const BOX=require('./v66120-officebox-commerce-boundary.cjs');
const {day,bounds}=require('./sbc-am-daily-report-v1.cjs');
const scoped=(x,t)=>x&&Number(x.tenantId??x.tenant_id)===t&&(x.tenantId==null||x.tenant_id==null||Number(x.tenantId)===Number(x.tenant_id));
const key=x=>String(x??'').trim();
const status=x=>key(x).toLowerCase();
const cents=x=>{const s=String(x??'');if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(s))return null;const n=Math.round(Number(s)*100);return Number.isSafeInteger(n)?n:null;};
function rows(a,t){if(!Array.isArray(a)||a.length>5000)throw Error('RETENTION_COVERAGE_UNVERIFIED');const ids=new Set();for(const r of a){const id=key(r?.id);if(!scoped(r,t)||!id||ids.has(id))throw Error('RETENTION_SCOPE_UNVERIFIED');ids.add(id);}return a;}
const qa=(o,c)=>QA.isQaOrder({...o,customerName:o.customerName??o.customer_name},c)||[o,c,QA.parseNotes(o),QA.parseNotes(o).monthlyCheckout].some(x=>x&&(x.test===true||x.isTestRecord===true||x.testMode===true||x.sbcTest===true||x.sandbox===true||x.sbcLaunchQa||/^(sandbox|test|demo)$/i.test(String(x.environment||x.squareEnvironment||''))));
function review({tenantId,customers,renewals,orders,now=Date.now()}={}){
 const t=Number(tenantId);if(!Number.isSafeInteger(t)||t<1||!Number.isFinite(now)||!Array.isArray(customers)||customers.length>50000)throw Error('RETENTION_SCOPE_UNVERIFIED');
 rows(renewals,t);rows(orders,t);const today=day(now),dateMs=Date.parse(today+'T00:00:00Z');
 const byCustomer=new Map();for(const c of customers){if(!scoped(c,t))continue;const id=key(c.id);if(!id)continue;byCustomer.set(id,byCustomer.has(id)?null:c);}
 const link=r=>byCustomer.get(key(r.customer_id??r.customerId));
 const validCustomer=c=>c&&!c._recoveryProjection&&!['deleted','duplicate','archived','quarantined'].includes(status(c.status));
 const total=(sum,value)=>sum===null||value===null?null:sum+value;
 const renewal={pricingReview:0,overdue:0,dueWithin7:0,dueWithin30:0,later:0,closed:0,held:0,excluded:0,overdueCents:0,dueWithin30Cents:0,items:[]};
 for(const r of renewals){
  const c=link(r),s=status(r.status);
  if(qa(r,c)){renewal.excluded++;continue;}
  if(['renewed','completed','paid','cancelled','canceled','deleted','closed'].includes(s)){renewal.closed++;continue;}
  const due=key(r.due_date??r.dueDate),stored=cents(r.amount),meta=QA.parseNotes(r).sbcRenewal;
  // Enrolment uses a zero storage placeholder for a price the provider has not supplied.
  const unknownPrice=!!meta&&(meta.renewalAmountCents==null||meta.amountVerifiedForRenewal===false||
    !Number.isSafeInteger(meta.renewalAmountCents)||meta.renewalAmountCents!==stored);
  const amount=unknownPrice?null:stored;
  let delta=null;
  try{bounds(due);delta=(Date.parse(due+'T00:00:00Z')-dateMs)/86400000;}catch{}
  if(!validCustomer(c)||!key(r.service)||delta===null||stored===null||!['upcoming','due','overdue','contacted'].includes(s)){renewal.held++;continue;}
  if(unknownPrice)renewal.pricingReview++;
  if(delta<0){renewal.overdue++;renewal.overdueCents=total(renewal.overdueCents,amount);}
  else if(delta<=30){renewal.dueWithin30++;renewal.dueWithin30Cents=total(renewal.dueWithin30Cents,amount);if(delta<=7)renewal.dueWithin7++;}
  else renewal.later++;
  if(delta<=30)renewal.items.push({renewalId:key(r.id),customerId:key(c.id),customerName:key(c.businessName||c.contactName||c.id).slice(0,150),service:key(r.service).slice(0,150),dueDate:due,amountCents:amount,status:delta<0?'OVERDUE':'UPCOMING',contactAuthorized:false});
 }
 renewal.items.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.renewalId.localeCompare(b.renewalId));
 const fullCount=renewal.items.length;renewal.items=renewal.items.slice(0,100);renewal.itemsTruncated=fullCount>100;
 const officeBox={checkoutPending:0,review:0,excluded:0,providerVerifiedActive:null,providerVerifiedPastDue:null};
 const candidates=orders.filter(o=>{const n=QA.parseNotes(o);return BOX.officePlanLine({name:o.product})||BOX.protectedNotes(n);});
 const commercial=candidates.filter(o=>!qa(o,link(o)));
 officeBox.excluded=candidates.length-commercial.length;
 const counts=new Map();for(const o of commercial){const id=key(o.customer_id??o.customerId);counts.set(id,(counts.get(id)||0)+1);}
 for(const o of commercial){
  const c=link(o),n=QA.parseNotes(o),m=n.monthlyCheckout;
  if(validCustomer(c)&&counts.get(key(c.id))===1&&m&&['starter','business','professional','team'].includes(m.plan)&&m.cadence==='MONTHLY'&&m.currency==='USD'&&m.environment==='production'&&key(m.customerId)===key(c.id)&&Number.isSafeInteger(m.amount)&&m.amount>0&&m.amount===cents(o.price)&&status(o.status)==='pending'&&!n.officeBoxSubscriptionId){officeBox.checkoutPending++;continue;}
  officeBox.review++;
 }
 return {schema:'SBC_AM_RECURRING_RETENTION_V1',date:today,renewals:renewal,officeBox,verifiedMrrCents:null,verifiedArrCents:null,verifiedLifetimeValueCents:null,providerVerified:false,readOnly:true,paymentAuthorized:false,contactAuthorized:false,entitlementChanged:false,tasksCreated:0,aiCostCents:0,limitation:'Renewal values are scheduled obligations, not collected sales or recurring revenue. Office Box orders are recorded checkout evidence, not subscription or billing-period proof.'};
}
module.exports={review};
