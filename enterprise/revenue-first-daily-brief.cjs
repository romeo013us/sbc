'use strict';
/* SBC Revenue First: owner-only, read-side daily sales brief.
 * No outreach, payments, CRM writes, paid AI, or marketing spend.
 */
const {scopeRevenueDb,requireTenant}=require('./v6648-revenue-tenant.cjs');
const {cleanPhone,isSuppressed}=require('./sales-caller-workspace-v6697.cjs');
const {providerCapturedSquare,proofFields}=require('./v6640-payment-evidence.cjs');
const TRUTH=require('./sbc-revenue-reporting-truth-v66142.cjs');
const TRUST=require('./sbc-trusted-research-v1.cjs');
const {isLab}=require('./v66129-owner-checkout-lab.cjs');
const {isProtectedLaunchQaOrder}=require('./v56134-god-tier-revenue.js');
const VERSION='1.0.0';
const ZONE='America/New_York';
function dayKey(value){
 const d=new Date(value);if(!Number.isFinite(d.getTime()))return null;
 return new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
}
function money(n){return Math.round(n*100)/100;}
function goodNumber(value){if(value===null||value===undefined||value===''||typeof value==='boolean')return null;const n=Number(value);return Number.isFinite(n)&&n>=0&&n<10000000?n:null;}
function verified(c){return c?.verified===true||['verified','sales ready'].includes(String(c?.verificationStatus||'').trim().toLowerCase());}
function isHumanCallCandidate(c){
 const status=String(c?.status||'lead').trim().toLowerCase();
 return c&&verified(c)&&!TRUTH.isQaCustomer(c)&&!TRUST.synthetic(c)&&!TRUST.suppressed(c)&&!isSuppressed(c)&&!['phone_hold','retired'].includes(String(c.salesQueueState||'').toLowerCase())&&!['customer','active_customer','closed','duplicate','lost','not qualified'].includes(status)&&Boolean(cleanPhone(c.phone));
}
function isQA(o){
 if(!o||o.testOnly===true||o.isTest===true||o.qaMode===true||isLab(o)||isProtectedLaunchQaOrder(o))return true;
 const value=[o.status,o.product,o.customerName,o.source,o.notes].map(x=>String(x??'')).join(' ');
 return /SBC SYSTEM TEST|SBC Launch QA|DO NOT SERVICE|owner checkout lab|QA - NO VENDOR|\binternal[ -]?test\b|\btest checkout\b/i.test(value);
}
function squareSettledAt(o){const p=o?.parsed||{},m=o?.metadata||{};let notes={};try{notes=JSON.parse(String(o?.notes||'{}'))}catch{}
 return o?.squarePaymentCompletedAt||p.squarePaymentCompletedAt||m.squarePaymentCompletedAt||notes.squarePaymentCompletedAt||null;
}
function rankLead(c,today){
 const followAt=c.followUpAt||c.followUp||null;
 const due=followAt&&Number.isFinite(Date.parse(followAt))&&dayKey(followAt)<=today;
 const temp=String(c.leadTemperature||'').toLowerCase();
 const score=(due?50:0)+(temp==='hot'?20:temp==='warm'?10:0)+(c.email?5:0)+(c.website?2:0);
 return {score,due:Boolean(due)};
}
function brief(db,{tenantId,now=new Date().toISOString(),callTarget=20,monthlyExisting=500,aiCap=25,marketingCap=75}={}){
 const t=requireTenant(tenantId),scoped=scopeRevenueDb(db,t),date=dayKey(now);
 if(!date)throw Error('VALID_NOW_REQUIRED');
 const cap=Math.max(1,Math.min(30,Math.trunc(Number(callTarget)||20)));
 const candidates=(scoped.customers||[]).filter(isHumanCallCandidate)
  .map(c=>({...rankLead(c,date),id:String(c.id||''),businessName:String(c.businessName||'').slice(0,180),
     contactName:String(c.contactName||'').slice(0,100),phone:cleanPhone(c.phone),
     businessCategory:String(c.industry||c.businessCategory||'').slice(0,100),
     lastStatus:String(c.status||'Lead').slice(0,80),followUpAt:String(c.followUpAt||c.followUp||'').slice(0,40),
     nextAction:String(c.nextAction||'').slice(0,240),
     note:'Human must independently confirm business identity, contact permission, local calling rules and relevant business need.'}))
  .sort((a,b)=>b.score-a.score||String(a.businessName).localeCompare(String(b.businessName)));
 const cutoff=Date.parse(now);
 const events=(scoped.revenueContactEvents||[]).filter(e=>dayKey(e.createdAt||e.at||e.timestamp)===date&&Date.parse(e.createdAt||e.at||e.timestamp)<=cutoff);
 const seenEvents=new Set();
 const counts={attempts:0,connections:0,conversations:0,quotes:0,appointments:0};
 for(const e of events){
  const id=String(e.id||e.eventId||e.providerEventId||'');
  if(id&&seenEvents.has(id))continue;if(id)seenEvents.add(id);
  const key=String(e.eventType||'').toUpperCase();
  if(['CALL_ATTEMPT','CONTACT_ATTEMPT'].includes(key))counts.attempts++;
  if(['CALL_CONNECTED'].includes(key))counts.connections++;
  if(key==='CONVERSATION')counts.conversations++;
  if(['QUOTE_SENT','OFFER_EXTENDED'].includes(key))counts.quotes++;
  if(['APPOINTMENT','APPOINTMENT_SET'].includes(key))counts.appointments++;
 }
 const reconciled=TRUTH.paidSummary(scoped.orders,scoped.customers,{tenantId:t});
 const paid=reconciled.orders.filter(o=>!isQA(o)&&Date.parse(proofFields(o).completedAt)<=cutoff);
 const qaCapturedCount=(scoped.orders||[]).filter(o=>providerCapturedSquare(o)&&isQA(o)).length;
 const evidenceRevenue=money(paid.reduce((n,o)=>n+(goodNumber(o.price??o.total??o.amount)||0),0));
 const paidToday=paid.filter(o=>dayKey(proofFields(o).completedAt)===date);
 const dailyRevenue=money(paidToday.reduce((n,o)=>n+(goodNumber(o.price??o.total??o.amount)||0),0));
 const actualCostKnown=paid.every(o=>goodNumber(o.actualFulfillmentCost)!==null);
 const costs=actualCostKnown?money(paid.reduce((n,o)=>n+Number(o.actualFulfillmentCost),0)):null;
 return {version:VERSION,date,tenantId:t,
   mission:'Human-led, verified, consent-aware outreach; turn CRM opportunities into paid, profitable orders.',
   calling:{target:cap,eligibleCount:candidates.length,queue:candidates.slice(0,cap),
     records:counts,remainingAttempts:Math.max(0,cap-counts.attempts),
     caution:'Contact eligibility is not legal consent or DNC clearance; no automatic calling or texting.'},
   commerce:{squareEvidencedCustomerOrders:paid.length,excludedInternalQaOrders:qaCapturedCount,squareEvidencedCustomerRevenue:evidenceRevenue,
     squareEvidencedToday:paidToday.length,squareEvidencedRevenueToday:dailyRevenue,
     observedFulfillmentCost:costs,contributionAfterObservedCost:costs===null?null:money(evidenceRevenue-costs),
     reconciliation:reconciled.reconciliation,
     caveat:'Square capture metadata in SBC records, not independent Square or bank verification. Synthetic/QA orders and ambiguous receipt identities excluded; missing costs are not guessed.'},
   budget:{existingExpenseEstimate:monthlyExisting,openaiMonthlyCeiling:aiCap,marketingMonthlyCeiling:marketingCap,
     maximumIllustrativeOutlay:monthlyExisting+aiCap+marketingCap,
     marketingAutoSpendAuthorized:false,openaiAutoSpendAuthorized:false},
   priorities:['Review verified call queue','Make manual calls and log actual outcomes','Follow up on existing quotations','Send accurate proposals and checkout links when requested','Reconcile actual payments and fulfillment cost','Use paid ads only after contribution-per-sale is measured']};
}
// Conservative operational projection; this is NOT assignment or contact authorization.
// An unassigned qualified lead is not necessarily a never-contacted lead.
function commercialExecution(db,{tenantId,now=new Date().toISOString()}={}){
 const t=requireTenant(tenantId),cutoff=Date.parse(now),date=dayKey(now);
 if(!date||!['customers','orders','users'].every(k=>Array.isArray(db?.[k])))throw Error('COMMERCIAL_SOURCE_UNAVAILABLE');
 const scoped=scopeRevenueDb(db,t);
 const people=db.users.filter(u=>Number(u?.tenantId??u?.tenant_id)===t&&u.active!==false&&(!u.expiresAt||(Number.isFinite(Date.parse(u.expiresAt))&&Date.parse(u.expiresAt)>cutoff)));
 const idCounts=new Map(),phoneCounts=new Map(),emailCounts=new Map();
 const bump=(map,key)=>{if(key)map.set(key,(map.get(key)||0)+1);};
 for(const c of scoped.customers){bump(idCounts,String(c.id??'').trim());bump(phoneCounts,cleanPhone(c.phone));bump(emailCounts,TRUST.emailKey(c.email));}
 const eligible=scoped.customers.filter(c=>{
  const id=String(c.id??'').trim(),phone=cleanPhone(c.phone),email=TRUST.emailKey(c.email);
  return id&&phone&&idCounts.get(id)===1&&phoneCounts.get(phone)===1&&(!email||emailCounts.get(email)===1)&&
   isHumanCallCandidate(c)&&TRUST.reason(c)==='ALREADY_APPROVED'&&['verified','sales ready'].includes(String(c.verificationStatus||'').trim().toLowerCase());
 });
 const managerIds=new Set(people.filter(u=>u.role==='account_manager').map(u=>String(u.id)));
 const researchers=people.filter(u=>u.role==='lead_researcher').length;
 const unassigned=eligible.filter(c=>!String(c.assignedTo??'').trim()&&!c.followUpAt&&!c.followUp);
 const assigned=eligible.filter(c=>managerIds.has(String(c.assignedTo??'')));
 const due=eligible.filter(c=>{const d=Date.parse(c.followUpAt||c.followUp);return Number.isFinite(d)&&d<=cutoff;});
 const daily=brief(db,{tenantId:t,now});
 const revenue=TRUTH.paidSummary(scoped.orders,scoped.customers,{tenantId:t});
 const captured=revenue.orders.filter(o=>!isQA(o)&&Date.parse(proofFields(o).completedAt)<=cutoff);
 const pending=captured.filter(o=>!(String(o.status)==='Delivered'&&['Delivered','Fulfilled'].includes(String(o.fulfillmentStatus??o.fulfillment_status))));
 const dailyTargetCents=60000,todayCents=Math.round(daily.commerce.squareEvidencedRevenueToday*100),recommendedResearchers=Math.ceil(managerIds.size/2),dailyNewDemand=managerIds.size*10;
 return {date,timezone:ZONE,asOf:new Date(cutoff).toISOString(),source:'TENANT_SCOPED_CRM_CACHE_NOT_DURABLE_ACCEPTANCE',
  revenue:{todayCents,dailyTargetCents,dailyGapCents:Math.max(0,dailyTargetCents-todayCents),paidToday:daily.commerce.squareEvidencedToday,reconciliation:revenue.reconciliation},
  leads:{unassignedPool:unassigned.length,assignedToActiveManagers:assigned.length,dueFollowUps:due.length,eligibleTotal:eligible.length,excludedOrUnqualified:scoped.customers.length-eligible.length,dailyNewDemand,coverageWithoutReplenishmentDays:dailyNewDemand?Math.floor(unassigned.length/dailyNewDemand):null,inventoryVerified:false},
  workforce:{activeManagers:managerIds.size,activeResearchers:researchers,recommendedResearchers,researcherGap:Math.max(0,recommendedResearchers-researchers),launchManagerGap:Math.max(0,2-managerIds.size),countsAreAccountsNotCertifiedStaff:true},
  activity:Array.isArray(db.revenueContactEvents)?daily.calling.records:null,fulfillment:{capturedOrdersWithoutRecordedDelivery:pending.length,recordedDeliveryNotIndependentProof:true},customerSatisfaction:null,recurringRevenue:null,
  automaticOutreach:false,automaticHiring:false,automaticPayment:false,liveReadinessVerified:false,
  caveat:'Cache-based planning counts only. No outreach clearance, inventory freshness proof, employee readiness certification, verified fulfillment, customer satisfaction, recurring revenue, or independent payment settlement.'};
}
module.exports={VERSION,brief,isHumanCallCandidate,isQA,verified,dayKey,commercialExecution};
