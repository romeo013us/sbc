'use strict';
const {isQaOrder}=require('./sbc-revenue-reporting-truth-v66142.cjs');
const {parseNotes}=require('./v66112-officebox-postcommit.cjs');
const DAY=86400000,PLANS=['starter','business','professional','team'];
const tenantOf=r=>Number(r?.tenantId??r?.tenant_id);
const same=(r,t)=>tenantOf(r)===t&&(r?.tenantId==null||r?.tenant_id==null||Number(r.tenantId)===Number(r.tenant_id));
const id=v=>typeof v==='string'&&/^[A-Za-z0-9._:-]{1,120}$/.test(v);
function receiptEvidence(proof,consent,checkedAt){
 if(!proof||!consent||proof.plan!==consent.plan||!PLANS.includes(consent.plan)||consent.cadence!=='MONTHLY'||consent.currency!=='USD'||!Number.isSafeInteger(consent.amount)||consent.amount<=0||consent.amount>500000||!Number.isFinite(Date.parse(checkedAt)))return null;
 return {schema:1,environment:consent.environment,location:consent.location,plan:consent.plan,amountCents:consent.amount,currency:'USD',periodStart:proof.status==='ACTIVE'?proof.currentPeriodStart:null,periodEnd:proof.status==='ACTIVE'?proof.currentPeriodEnd:null,checkedAt};
}
function snapshot(rows,{tenantId,environment,location,now=Date.now(),customers=[],users=[]}={}){
 if(!Number.isSafeInteger(tenantId)||tenantId<1||environment!=='production'||!id(location)||!Number.isFinite(now)||!Array.isArray(rows)||rows.length>10000||!Array.isArray(customers)||!Array.isArray(users))throw Error('REVENUE_EVIDENCE_UNAVAILABLE');
 const accounts=new Map(),dupeAccounts=new Set(),staff=new Map(),dupeStaff=new Set();
 for(const c of customers.filter(c=>same(c,tenantId))){if(accounts.has(c.id))dupeAccounts.add(c.id);else accounts.set(c.id,c);}
 for(const u of users.filter(u=>same(u,tenantId)&&u.role==='account_manager'&&u.active!==false)){if(staff.has(u.id))dupeStaff.add(u.id);else staff.set(u.id,u);}
 const candidates=rows.filter(r=>same(r,tenantId)).map(r=>({r,n:parseNotes(r.notes)})).filter(({n})=>n.monthlyCheckout);
 // Isolate testing history before checking uniqueness of order and subscription IDs.
 const commercial=candidates.filter(({r,n})=>n.monthlyCheckout.environment==='production'&&
  !isQaOrder({...r,customerName:r.customerName??r.customer_name},accounts.get(r.customer_id))&&
  !n.sbcLaunchQa&&![r,n,n.monthlyCheckout].some(v=>v.testMode===true||v.isTest===true||v.sbcTest===true||
   v.launchQaOwnerCreated===true||v.sandbox===true||/^(sandbox|test|demo)$/i.test(v.environment||'')));
 const subCounts=new Map(),orderCounts=new Map();
 for(const {r,n} of commercial){orderCounts.set(r.id,(orderCounts.get(r.id)||0)+1);const s=n.monthlyEntitlement?.subscriptionId;if(id(s))subCounts.set(s,(subCounts.get(s)||0)+1);}
 const plans=PLANS.map(plan=>({plan,subscriptions:0,mrrCents:0})),byOwner=new Map(),counts={recordedActiveSubscriptions:0,recordedMrrCents:0,unresolved:0,excluded:0,canceled:0,pastDue:0,expired:0,renewalsWithin7Days:0,renewalsWithin30Days:0};
 const activeCustomers=new Set();let earliest=null;
 counts.excluded=candidates.length-commercial.length;
 for(const {r,n} of commercial){
  const c=accounts.get(r.customer_id),i=n.monthlyCheckout,e=n.monthlyEntitlement,p=e?.revenueEvidence;
  if(!c||c._recoveryProjection||/^(?:archived|deleted|duplicate|quarantined)$/i.test(c.status||'')||dupeAccounts.has(c.id)||!id(r.id)||orderCounts.get(r.id)!==1||!id(e?.subscriptionId)||subCounts.get(e.subscriptionId)!==1||i.customerId!==r.customer_id||i.location!==location||i.cadence!=='MONTHLY'||i.currency!=='USD'||!PLANS.includes(i.plan)||!Number.isSafeInteger(i.amount)||i.amount<=0||i.amount>500000||!id(e.eventId)||!(/^[a-f0-9]{64}$/).test(e.snapshot||'')||n.monthlyEntitlementPending){counts.unresolved++;continue;}
  const checked=Date.parse(p?.checkedAt),verified=Date.parse(e.verifiedAt);
  if(!p||p.schema!==1||p.environment!==environment||p.location!==location||p.plan!==i.plan||p.currency!=='USD'||p.amountCents!==i.amount||!Number.isFinite(checked)||!Number.isFinite(verified)||verified>checked||checked>now||now-checked>DAY){counts.unresolved++;continue;}
  if(e.status==='CANCELED'){counts.canceled++;continue;}
  if(e.status==='PAST_DUE'){counts.pastDue++;continue;}
  if(e.status==='EXPIRED'){counts.expired++;continue;}
  const start=Date.parse(p.periodStart),end=Date.parse(p.periodEnd);
  if(e.status!=='ACTIVE'||!Number.isFinite(start)||!Number.isFinite(end)||start>now||end<=start||end-start>32*DAY){counts.unresolved++;continue;}
  if(end<=now){counts.expired++;continue;}
  counts.recordedActiveSubscriptions++;counts.recordedMrrCents+=i.amount;activeCustomers.add(c.id);
  earliest=earliest===null?checked:Math.min(earliest,checked);
  if(end-now<=7*DAY)counts.renewalsWithin7Days++;if(end-now<=30*DAY)counts.renewalsWithin30Days++;
  const plan=plans.find(x=>x.plan===i.plan);plan.subscriptions++;plan.mrrCents+=i.amount;
  const u=staff.get(c.assignedTo),assigned=u&&!dupeStaff.has(u.id),key=assigned?'am:'+u.id:'unassigned';
  const group=byOwner.get(key)||{managerId:assigned?u.id:null,name:assigned?String(u.name||u.username||'Account manager').slice(0,120):'Owner / unassigned review',subscriptions:0,mrrCents:0};
  group.subscriptions++;group.mrrCents+=i.amount;byOwner.set(key,group);
 }
 return {ok:true,readOnly:true,asOf:new Date(now).toISOString(),scope:'SBC production Square monthly checkout orders only; direct Office Box Stripe subscriptions are not included.',coverage:counts.unresolved?'partial':'recorded_subset',candidateOrders:candidates.length,...counts,recordedArrCents:counts.recordedMrrCents*12,recordedActiveBusinesses:activeCustomers.size,oldestIncludedCheck:earliest===null?null:new Date(earliest).toISOString(),plans,portfolios:[...byOwner.values()],founding20:{target:20,enrolled:null,reason:'Cohort membership has not been reconciled.'},churnRate:null,cacCents:null,lifetimeValueCents:null,onboarding:null,campaignConversions:null,companyMrrCents:null,notes:['MRR is the sum of included verified monthly rates, not captured cash or bank settlement. ARR is annualized MRR, not a forecast.','Evidence older than 24 hours, expired paid periods, test orders, ambiguous records and pending acknowledgements are excluded.','Portfolio assignment is the current in-memory CRM ownership snapshot, not historical sales credit.','Missing coverage is not zero company revenue. Renewal windows are paid-through boundaries, not guaranteed payment dates.']};
}
function register(app,{auth,getContext,tenantForRead,environment,location}){
 app.get('/api/owner/officebox/revenue360',auth,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(req.user?.role!=='owner'||req.user.active===false)return res.status(403).json({ok:false,code:'OWNER_REQUIRED'});
  try{
   const tenantId=Number(tenantForRead(req));if(!Number.isSafeInteger(tenantId)||tenantId<1||Number(req.user.tenantId)!==tenantId)return res.status(403).json({ok:false,code:'TENANT_REQUIRED'});
   const ctx=getContext();if(!ctx?.mysqlPool||ctx.recoveryRequired?.()!==false)throw Error('DATABASE_UNAVAILABLE');
   const env=environment(),loc=location();if(env!=='production'||!id(loc))throw Error('PRODUCTION_PROVIDER_UNAVAILABLE');
   const [rows]=await ctx.mysqlPool.query("SELECT id,tenant_id,customer_id,customer_name,product,notes FROM sbc_orders WHERE tenant_id=? AND JSON_EXTRACT(IF(JSON_VALID(notes),notes,'{}'),'$.monthlyCheckout') IS NOT NULL ORDER BY id LIMIT 10001",[tenantId]);
   if(ctx.recoveryRequired?.()!==false)throw Error('DATABASE_UNAVAILABLE');
   return res.json(snapshot(rows,{tenantId,environment:env,location:loc,customers:ctx.db?.customers,users:ctx.db?.users}));
  }catch{return res.status(503).json({ok:false,code:'OFFICEBOX_REVENUE_EVIDENCE_UNAVAILABLE'});}
 });
}
module.exports={snapshot,receiptEvidence,register};
