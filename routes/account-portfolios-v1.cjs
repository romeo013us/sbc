'use strict';
/* SBC Account Portfolios V1 — owner-controlled, persistent CRM account ownership.
 * Future hires/assignments use account_manager; existing caller assignments are historical and retained.
 */
const {randomUUID,createHash}=require('node:crypto');
const {requireTenantContext}=require('../enterprise/tenant-context.cjs');
const {positiveTenantId}=require('../enterprise/repositories/customer-repository.cjs');
const AccountManagerReadiness=require('../enterprise/sbc-account-manager-readiness-v6.cjs');
const SBCVoicePreflightV2=require('../enterprise/sbc-call-command-voice-preflight-v2.cjs');
const Routing=require('../enterprise/sbc-call-routing-v1.cjs');
const Revenue=require('../enterprise/sbc-revenue-reporting-truth-v66142.cjs');
const ProductionFollowup=require('../enterprise/sbc-production-followup.cjs');
const SmartAssignment=require('../enterprise/sbc-smart-lead-assignment.cjs');
const STATUS_BLOCKED=new Set(['do not call','do not contact','dnc','opt out','unsubscribe','lost','bad number','wrong number','deleted']);
const isSpanishLanguage=value=>{const v=String(value||'').trim().toLowerCase().replace(/_/g,'-');return v==='es'||v.startsWith('es-')||v==='spanish'||v.startsWith('spanish ')||v.startsWith('spanish-')||v==='español'||v.startsWith('español ')||v.startsWith('español-')||v==='espanol'||v.startsWith('espanol ')||v.startsWith('espanol-');};
const fail=(res,status,code)=>res.status(status).json({ok:false,code});
function safeTenant(req){
 const tenant=positiveTenantId(requireTenantContext().tenantId);
 for(const v of [req.tenantId,req.user?.tenantId]){
  if(v!==undefined&&v!==null&&positiveTenantId(v)!==tenant)throw Error('TENANT_CONTEXT_MISMATCH');
 }
 return tenant;
}
function safeId(value){
 const id=String(value||'').trim();
 if(!id||id.length>80||!/^[\w.:-]+$/.test(id))throw Error('ACCOUNT_ID_INVALID');
 return id;
}
function manager(ctx,id,tenant){
 const m=(ctx.db?.users||[]).find(u=>String(u.id)===id);
 if(!m||m.active===false||m.role!=='account_manager')throw Error('MANAGER_NOT_ACTIVE');
 if(positiveTenantId(m.tenantId??m.tenant_id)!==tenant)throw Error('MANAGER_TENANT_FORBIDDEN');
 return m;
}
function validateDueDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('FOLLOW_UP_DATE_INVALID');
 const t=Date.parse(value+'T00:00:00.000Z');
 if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==value)throw Error('FOLLOW_UP_DATE_INVALID');
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const day=['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
 if(value<day||t>Date.parse(day+'T00:00:00.000Z')+366*86400000*3)throw Error('FOLLOW_UP_DATE_INVALID');
 return value;
}
const stamp=()=>new Date().toISOString().slice(0,19).replace('T',' ');
function eventData(id,type,message,meta,tenant){
 const at=stamp();return {sql:'INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id) VALUES (?,?,?,?,?,?)',
  params:['act_'+randomUUID().replace(/-/g,''),type,message,JSON.stringify({customerId:id,...meta}),at,tenant]};
}
async function withTx(ctx,callback){
 const conn=await ctx.mysqlPool.getConnection();
 let inTx=false;
 try{
  await conn.beginTransaction();inTx=true;
  const value=await callback(conn);
  if(value?.status&&value.status!==200){await conn.rollback();inTx=false;return value;}
  if(value?.readOnly===true){await conn.rollback();inTx=false;return value;}
  await conn.commit();inTx=false;
  return value;
 }catch(error){
  if(inTx)try{await conn.rollback();}catch(_){}
  throw error;
 }finally{try{conn.release()}catch(_){}}
}
// Index once per census. Preserve tenant-scoped per-account provider history.
function indexAllocationLogs(callLogs,tenantId){
 const logs=new Map();
 for(const l of callLogs){
  if(!l||typeof l!=='object')throw Error('ALLOCATION_SCOPE');
  if(Number(l.tenantId??l.tenant_id)!==Number(tenantId))continue;
  const id=String(l.customerId||'');if(!logs.has(id))logs.set(id,[]);logs.get(id).push(l);
 }
 return logs;
}
// Read-only allocation suggestions: authoritative SQL ownership plus matching
// tenant CRM evidence. Never transfer, assign, grant social access or contact.
function planAllocation({rows,customers,users,callLogs,tenantId,limit=25,now=Date.now(),purpose='sales',smartPriority=null}){
 const ownershipReview=purpose==='prospect_review',portfolio=purpose==='portfolio';if(!['sales','prospect_review','portfolio'].includes(purpose))throw Error('ALLOCATION_PURPOSE');
 const tid=Number(tenantId),validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(x);
 if(!Number.isSafeInteger(tid)||tid<1||!Number.isInteger(limit)||limit<1||limit>100||!Number.isFinite(now)||!Array.isArray(rows)||rows.length>5000||!Array.isArray(customers)||!Array.isArray(users)||!Array.isArray(callLogs))throw Error('ALLOCATION_SCOPE');
 if(rows.some(r=>!validId(r.id)||Number(r.tenant_id)!==tid)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('ALLOCATION_SCOPE');
 const same=x=>Number(x?.tenantId??x?.tenant_id)===tid&&!(x.tenantId!=null&&x.tenant_id!=null&&Number(x.tenantId)!==Number(x.tenant_id));
 const unique=(list)=>{const index=new Map();for(const x of list){if(!same(x)||!validId(x.id))continue;index.set(x.id,index.has(x.id)?null:x);}return index;};
 const staff=unique(users),cache=unique(customers),managers=new Map(),holds={};
 const hold=code=>{holds[code]=(holds[code]||0)+1;};
 const status=x=>String(x||'').trim().toLowerCase();
 const phone=x=>{let p=String(x||'').trim().replace(/[\s().-]/g,'');if(/^\d{10}$/.test(p))p='+1'+p;else if(/^1\d{10}$/.test(p))p='+'+p;return /^\+[1-9]\d{7,14}$/.test(p)?p:'';};
 const today=queueDay(now);
 for(const [id,u] of staff)if(u?.role==='account_manager'&&u.active!==false)managers.set(id,{id,name:String(u.name||u.username||id).slice(0,130),currentAccounts:0,overdue:0,projectedAccounts:0,accountIds:[],spanishApproved:Routing.isSpanishApproved(u)});
 const history=indexAllocationLogs(callLogs,tid);
 const candidates=[],languageReview=[];
 const coverage={total:rows.length,excluded:0,active:0,assigned:0,unassigned:0,assignedPhoneMissing:0,assignedPhoneInvalid:0,assignedPhoneConflict:0,assignedCacheUnresolved:0,assignedPhoneAligned:0,held:0,eligible:0};
 for(const r of rows){
  const st=status(r.status),assigned=String(r.assigned_to||'');
  if(['deleted','archived','duplicate'].includes(st)){coverage.excluded++;continue;}
  coverage.active++;
  if(assigned){
   coverage.assigned++;
   const contact=cache.get(r.id);
   if(!String(r.phone??'').trim())coverage.assignedPhoneMissing++;
   else if(!phone(r.phone))coverage.assignedPhoneInvalid++;
   else if(!contact||String(contact.assignedTo??contact.assigned_to??'')!==assigned||status(contact.status)!==st)coverage.assignedCacheUnresolved++;
   else if(phone(r.phone)!==phone(contact.phone))coverage.assignedPhoneConflict++;
   else coverage.assignedPhoneAligned++;
   const m=managers.get(assigned);if(m){m.currentAccounts++;m.projectedAccounts++;if(r.follow_up&&String(r.follow_up).slice(0,10)<today)m.overdue++;}continue;}
  coverage.unassigned++;
  let c=cache.get(r.id);
  const cacheAmbiguous=!c&&cache.has(r.id);
  const cacheAligned=!!c&&String(c.assignedTo??c.assigned_to??'')===assigned&&status(c.status)===st;
  if(!cacheAligned){
   // For portfolio ownership, the locked tenant-scoped MySQL row is the
   // ownership source of truth. A missing/stale in-memory projection must not
   // strand an otherwise active unowned prospect. Preserve any available
   // suppression flags from a stale projection; SQL notes and call history
   // are independently checked below. Duplicate cache identities remain held.
   if(!portfolio||cacheAmbiguous){hold('CRM_RECONCILIATION_REQUIRED');continue;}
   c={...(c||{}),id:r.id,tenantId:tid,assignedTo:'',status:STATUS_BLOCKED.has(status(c?.status))?c.status:st,
    phone:c?.phone??r.phone,accountNotes:c?.accountNotes??r.account_notes_json,
    businessName:c?.businessName??r.business_name,source:c?.source??r.source};
  }
  if(st==='customer'){hold('EXISTING_CUSTOMER_REVIEW');continue;}
  // Ownership allocation is deliberately separate from contact/working readiness.
  // Prefer ready prospects; operational research/language/activity flags never hold ownership.
  // Do not infer contact consent or change any source evidence, suppression or routing.
  if(portfolio){
   const sqlQaIdentity={...c,businessName:r.business_name??'',source:r.source??''};
   if(!['lead','prospect','contacted','qualified','proposal'].includes(st)||STATUS_BLOCKED.has(st)||STATUS_BLOCKED.has(status(c.status))||Routing.hasDnc(c)||c.optedOut===true||c.isTestRecord===true||c.test===true||Revenue.isQaCustomer(c)||Revenue.isQaCustomer(sqlQaIdentity)){hold('CONTACT_RESTRICTED');continue;}
   const logs=history.get(r.id)||[];
   let notes;try{notes=typeof r.account_notes_json==='string'?JSON.parse(r.account_notes_json):r.account_notes_json||[];}catch{notes=null;}
   if((Array.isArray(notes)&&notes.some(n=>n?.outcome==='DO_NOT_CONTACT'))||logs.some(l=>String(l.outcome||'').trim().toLowerCase()==='do not call')){hold('CONTACT_RESTRICTED');continue;}
   const evidence=queueEvidence(r,c,logs,tid,now),lang=String(c.preferredContactLanguage||'').trim().toLowerCase();
   const spanish=isSpanishLanguage(lang)||['spanish_callback','callback_assigned'].includes(String(c.salesQueueState||''));
   let reason=evidence.eligible?'READY':evidence.reason;
   // Ownership review is not permission to contact. Unknown-language research and
   // incomplete marketing verification must not prevent an owner from assigning
   // an otherwise active, non-Spanish relationship. Phone, suppression, DNC,
   // tenant and Spanish-routing protections remain mandatory.
   if(!spanish&&['','unknown'].includes(lang)&&['READY','RESEARCH_UNVERIFIED'].includes(reason))reason='LANGUAGE_REVIEW';
   if(!String(r.phone??'').trim())reason='PHONE_MISSING';
   else if(!phone(r.phone))reason='PHONE_INVALID';
   else if(phone(r.phone)!==phone(c.phone))reason='PHONE_CONFLICT';
   else if(Date.parse(c.websiteSalesBadNumberUntil||'')>now||reason==='PHONE_RESEARCH_REQUIRED')reason='PHONE_RESEARCH_REQUIRED';
   else if(spanish)reason='SPANISH_QUEUE';
   else if(st==='proposal')reason='RELATIONSHIP_REVIEW';
   const ready=evidence.eligible&&reason==='READY';
   const rank=ready?0:reason==='PHONE_MISSING'||reason==='PHONE_INVALID'||reason==='PHONE_CONFLICT'||reason==='PHONE_RESEARCH_REQUIRED'?4:spanish?3:['en','','unknown'].includes(lang)&&['LANGUAGE_REVIEW','RESEARCH_UNVERIFIED'].includes(reason)?1:2;
   const brief=c.leadIntelligence?.researchBrief;
   candidates.push({id:r.id,ready,rank,reason,gap:brief?.websitePresence==='not_found'&&brief?.googleBusinessPresence==='found',created:String(r.created_at||'')});
   continue;
  }
  if(STATUS_BLOCKED.has(st)||['opt-out','closed','not qualified'].includes(st)||Routing.hasDnc(c)||c.optedOut===true||c.isTestRecord===true||c.test===true||Revenue.isQaCustomer(c)||Date.parse(c.websiteSalesBadNumberUntil||'')>now){hold('CONTACT_RESTRICTED');continue;}
  if(String(c.preferredContactLanguage||'').toLowerCase()==='es'||['spanish_callback','callback_assigned'].includes(String(c.salesQueueState||''))){hold('SPANISH_QUEUE');continue;}
  if(c.salesLanguageReviewPending===true&&!ownershipReview){hold('LANGUAGE_UNCONFIRMED');continue;}
  if(String(c.preferredContactLanguage||'').toLowerCase()!=='en'&&(!ownershipReview||!['','unknown'].includes(String(c.preferredContactLanguage||'').trim().toLowerCase()))){
   hold('LANGUAGE_UNCONFIRMED');
   if(['','unknown'].includes(String(c.preferredContactLanguage||'').trim().toLowerCase())&&['lead','prospect','contacted'].includes(st)&&Routing.eligibleForEnglish(c,history.get(r.id)||[],tid,new Date(now))){
    const revision=createHash('sha256').update(JSON.stringify([tid,r.id,st,r.assigned_to||'',r.phone||'',String(c.businessName||''),c.preferredContactLanguage||'',c.salesQueueState||'',c.verificationStatus||'',c.phone||'',c.updatedAt||''])).digest('hex');
    languageReview.push({id:r.id,businessName:String(c.businessName||r.id).slice(0,220),language:'unknown',revision,phoneAligned:Boolean(phone(r.phone)&&phone(r.phone)===phone(c.phone)),researchVerified:['Verified','Sales Ready'].includes(String(c.verificationStatus||''))&&c.researchRejected!==true});
   }
   continue;
  }
  if(!String(r.phone??'').trim()){hold('PHONE_MISSING');continue;}
  if(!phone(r.phone)){hold('PHONE_INVALID');continue;}
  if(phone(r.phone)!==phone(c.phone)){hold('PHONE_CONFLICT');continue;}
  if(!['lead','prospect','contacted'].includes(st)||!Routing.eligibleForEnglish(c,history.get(r.id)||[],tid,new Date(now))){hold('CONTACT_RESTRICTED');continue;}
  if(c.researchRejected===true||(!ownershipReview&&!['Verified','Sales Ready'].includes(String(c.verificationStatus||'')))){hold('RESEARCH_UNVERIFIED');continue;}
  // Keep owner preview and automatic allocation aligned with the durable AM queue.
   const evidence=queueEvidence(r,c,history.get(r.id)||[],tid,now,ownershipReview);
   if(!evidence.eligible){hold(evidence.reason);continue;}
   const brief=c.leadIntelligence?.researchBrief;
  const languageNeedsReview=ownershipReview&&['','unknown'].includes(String(c.preferredContactLanguage||'').trim().toLowerCase());
  candidates.push({id:r.id,ready:!ownershipReview?true:languageNeedsReview?false:queueEvidence(r,c,history.get(r.id)||[],tid,now).eligible,reason:languageNeedsReview?'LANGUAGE_REVIEW':undefined,gap:brief?.websitePresence==='not_found'&&brief?.googleBusinessPresence==='found',smartGap:brief?.websitePresence==='not_found',confirmed:c.preferredContactLanguage==='en',created:String(r.created_at||'')});
 }
 candidates.sort((a,b)=>Number(b.ready)-Number(a.ready)||(portfolio?(a.rank-b.rank):0)||(smartPriority?Number(b.confirmed)-Number(a.confirmed):0)||(smartPriority==='oldest'?(a.created||'9999').localeCompare(b.created||'9999'):smartPriority==='identified_need'?Number(b.smartGap)-Number(a.smartGap):smartPriority==='standard'?0:Number(b.gap)-Number(a.gap))||a.id.localeCompare(b.id));
 const eligibleManagers=[...managers.values()];
 const proposedReviewIds=[],proposedReviewBreakdown={};
 for(const c of candidates.slice(0,limit)){
  const m=eligibleManagers.slice().sort((a,b)=>a.projectedAccounts-b.projectedAccounts||a.overdue-b.overdue||a.id.localeCompare(b.id))[0];
  if(!m)break;m.accountIds.push(c.id);m.projectedAccounts++;if(!c.ready){proposedReviewIds.push(c.id);if(portfolio)proposedReviewBreakdown[c.reason]=(proposedReviewBreakdown[c.reason]||0)+1;}
 }
 coverage.held=Object.values(holds).reduce((n,v)=>n+v,0);
 coverage.eligible=candidates.length;
 languageReview.sort((a,b)=>Number(b.phoneAligned&&b.researchVerified)-Number(a.phoneAligned&&a.researchVerified)||a.id.localeCompare(b.id));
 return {languageReview:{total:languageReview.length,items:languageReview.slice(0,100),callingAuthorized:false},coverage,policyVersion:'SBC_ALLOCATION_V1',status:eligibleManagers.length?'review_required':'no_active_managers',executionAllowed:false,proposedReviewIds,...(portfolio?{ownershipOnly:true,proposedReviewBreakdown}:{}),totalEligible:candidates.length,totalProposed:eligibleManagers.reduce((n,m)=>n+m.accountIds.length,0),managers:eligibleManagers.sort((a,b)=>a.id.localeCompare(b.id)),holds,limitation:portfolio?'Portfolio ownership is independent of phone, language, prior activity and research readiness. Spanish routing, contact suppression and provider calling rules are unchanged. No outreach is authorized.':'Relative CRM workload is not staff capacity or availability. Confirm English capability, availability and existing portfolio obligations before any owner-approved assignment. Spanish callbacks remain in their dedicated workflow. No contact or social permission is inferred.'};
}

 // A prospect is available for review only when durable CRM evidence and current
 // routing agree. Miami business-day boundaries prevent same-shift recycling.
 const queueDayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
 const queueDay=value=>{const d=new Date(value);if(!Number.isFinite(+d))return '';return queueDayFormatter.format(d);};

 // Read-only activity evidence: independent of language, phone and contact holds.
 // Manual outcomes are not provider calls. Never infer work from a CRM stage alone.
 function portfolioActivity(row,logs,events,providerComplete,now=Date.now()){
  const id=String(row.id),tenant=Number(row.tenant_id),manager=String(row.assigned_to||'');
  let complete=providerComplete===true&&Array.isArray(logs),notes;
  const found=[],calls=[];
  const add=(at,outcome,source,actor,isCall=false)=>{
   const time=Date.parse(at||'');
   if(!Number.isFinite(time)||time>now){complete=false;return;}
   const record={at:new Date(time).toISOString(),day:queueDay(time),outcome,source,byAssignedManager:actor&&manager?String(actor)===manager:null};
   found.push(record);if(isCall)calls.push(record);
  };
  const manual={CONNECTED:'Spoke with business',NO_ANSWER:'No answer',LEFT_MESSAGE:'Left message',NOT_INTERESTED:'Not interested',FOLLOW_UP_REQUESTED:'Follow-up requested',BAD_NUMBER:'Bad number',DO_NOT_CONTACT:'Do not contact'};
  try{notes=typeof row.account_notes_json==='string'?JSON.parse(row.account_notes_json):row.account_notes_json||[];}catch{notes=null;}
  if(!Array.isArray(notes)||notes.some(n=>!n||typeof n!=='object'||Array.isArray(n)))complete=false;
  else for(const n of notes){if(Object.hasOwn(manual,n.outcome))add(n.createdAt,manual[n.outcome],'manager',n.authorId);}
  const legacy=Routing.lastAttempt({id},logs,tenant);
  if(legacy)add(legacy.endedAt||legacy.updatedAt||legacy.createdAt,String(legacy.outcome&&legacy.outcome!=='Pending'?legacy.outcome:legacy.status||'Call recorded').slice(0,80),'call_log',legacy.actorId||legacy.userId||legacy.callerId,true);
  const labels={completed:'Call completed','no-answer':'No answer',busy:'Busy',failed:'Call failed',canceled:'Call canceled',initiated:'Call initiated',ringing:'Ringing','in-progress':'Call connected'};
  for(const e of Array.isArray(events)?events:[]){
   if(Number(e.tenant_id)!==tenant)continue;
   let m;try{m=typeof e.meta_json==='string'?JSON.parse(e.meta_json):e.meta_json;}catch{complete=false;continue;}
   if(!m||Number(m.tenantId)!==tenant||String(m.customerId||'')!==id)continue;
   if(!/^CA[a-f0-9]{32}$/i.test(String(m.childCallSid||''))||!Object.hasOwn(labels,m.providerStatus))continue;
   add(m.endedAt||m.lastProviderEventAt||m.answeredAt||m.ringingAt||m.initiatedAt||m.startedAt||m.createdAt,labels[m.providerStatus],'provider',m.actorId,true);
  }
  const latest=list=>list.sort((a,b)=>b.at.localeCompare(a.at)||(a.source==='manager'?-1:b.source==='manager'?1:0))[0]||null;
  return {complete,last:latest(found),lastCall:latest(calls)};
 }
 function queueEvidence(row,c,logs,tenantId,now=Date.now(),ownershipReview=false){
  const held=reason=>({eligible:false,reason});
  const st=String(row?.status||'').trim().toLowerCase(),today=queueDay(now);
  if(!today||!row||!c||Number(row.tenant_id)!==Number(tenantId)||Number(c.tenantId??c.tenant_id)!==Number(tenantId)||String(row.id)!==String(c.id)||String(row.assigned_to||'')!==String(c.assignedTo??c.assigned_to??'')||st!==String(c.status||'').trim().toLowerCase())return held('CRM_RECONCILIATION_REQUIRED');
  if(!['lead','prospect','contacted','qualified'].includes(st)||Routing.hasDnc(c)||c.optedOut===true||c.isTestRecord===true||c.test===true||Revenue.isQaCustomer(c))return held('CONTACT_RESTRICTED');
  const phone=SBCVoicePreflightV2.phone(row.phone);
  if(!phone||phone!==SBCVoicePreflightV2.phone(c.phone))return held('PHONE_RESEARCH_REQUIRED');
  // AM work-queue visibility is language-simple by owner policy: confirmed Spanish is routed separately; blank and every non-Spanish value remain eligible. Language research is not a calling blocker.
  if(c.researchRejected===true||(!ownershipReview&&!['Verified','Sales Ready'].includes(String(c.verificationStatus||''))))return held('RESEARCH_UNVERIFIED');
  if(Date.parse(c.websiteSalesBadNumberUntil||'')>now)return held('PHONE_RESEARCH_REQUIRED');
  let notes=[];try{notes=typeof row.account_notes_json==='string'?JSON.parse(row.account_notes_json):row.account_notes_json||[];}catch{return held('INTERACTION_EVIDENCE_UNREADABLE');}
  if(!Array.isArray(notes)||notes.some(n=>!n||typeof n!=='object'))return held('INTERACTION_EVIDENCE_UNREADABLE');
  const interactions=notes.filter(n=>n.source==='MANUAL_MANAGER_REPORTED'||['CONNECTED','NO_ANSWER','LEFT_MESSAGE','NOT_INTERESTED','FOLLOW_UP_REQUESTED','BAD_NUMBER','DO_NOT_CONTACT'].includes(n.outcome));
  if(interactions.some(n=>!Number.isFinite(Date.parse(n.createdAt||''))||Date.parse(n.createdAt)>now))return held('INTERACTION_EVIDENCE_UNREADABLE');
  interactions.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
  const last=interactions[0],provider=Routing.lastAttempt(c,logs,tenantId);
  if(provider&&!Number.isFinite(Date.parse(provider.endedAt||provider.updatedAt||provider.createdAt||'')))return held('INTERACTION_EVIDENCE_UNREADABLE');
  if((last&&queueDay(last.createdAt)===today)||(provider&&queueDay(provider.endedAt||provider.updatedAt||provider.createdAt)===today))return held('ALREADY_WORKED_TODAY');
  const due=row.follow_up?String(row.follow_up instanceof Date?row.follow_up.toISOString():row.follow_up).slice(0,10):'';
  if(due&&(!/^\d{4}-\d{2}-\d{2}$/.test(due)||due>today))return held('FUTURE_FOLLOWUP');
  if(last&&['BAD_NUMBER','DO_NOT_CONTACT','NOT_INTERESTED'].includes(last.outcome))return held(last.outcome==='NOT_INTERESTED'?'NOT_INTERESTED':'CONTACT_RESTRICTED');
  if(last&&['CONNECTED','FOLLOW_UP_REQUESTED'].includes(last.outcome)&&!due)return held('RELATIONSHIP_REVIEW');
  if(!Routing.eligibleForEnglish(c,logs,tenantId,new Date(now)))return held('ROUTING_HOLD');
  return {eligible:true,reason:due?'FOLLOWUP_DUE':'READY'};
 }
 function replenishmentPlan({rows,customers,users,callLogs,tenantId,managerId,now=Date.now(),lowWater=15,target=50}){
  if(!Number.isInteger(lowWater)||!Number.isInteger(target)||lowWater<1||target<lowWater||target>100)throw Error('REPLENISHMENT_POLICY_INVALID');
  // Validate the entire bounded tenant snapshot, never a truncated scan.
  const baseline=planAllocation({rows,customers,users,callLogs,tenantId,limit:100,now});
  const manager=baseline.managers.find(m=>m.id===managerId);
  if(!manager)throw Error('MANAGER_NOT_ACTIVE');
  const cache=new Map();for(const c of customers){if(Number(c?.tenantId??c?.tenant_id)!==Number(tenantId))continue;const id=String(c.id);cache.set(id,cache.has(id)?null:c);}
  let usable=0;const held={};
  const allocationHistory=indexAllocationLogs(callLogs,tenantId);
  const fresh=[];
  for(const r of rows){
   if(String(r.assigned_to||'')!==managerId&&String(r.assigned_to||'')!=='')continue;
   const e=queueEvidence(r,cache.get(String(r.id)),allocationHistory.get(String(r.id))||[],tenantId,now);
   if(String(r.assigned_to||'')===managerId){if(e.eligible)usable++;else held[e.reason]=(held[e.reason]||0)+1;}
   else if(e.eligible)fresh.push(r);
  }
  const capacity=null;
  const requested=usable<lowWater?Math.max(0,target-usable):0;
  const limit=requested;
  const plan=limit?planAllocation({rows:fresh,customers,users:users.filter(u=>String(u.id)===managerId),callLogs,tenantId,limit,now}):null;
  const accountIds=plan?.managers.find(m=>m.id===managerId)?.accountIds||[];
  return {usable,lowWater,target,requested,accountIds,shortfall:requested-accountIds.length,held,allocationHolds:baseline.holds,capacity};
 }


 // One tenant census for the shared owner dashboards. No reservation or write.
 function portfolioSupply({rows,customers,users,callLogs,tenantId,now=Date.now(),lowWater=15,target=50}){
  if(!Number.isInteger(lowWater)||!Number.isInteger(target)||lowWater<1||target<lowWater||target>100)throw Error('REPLENISHMENT_POLICY_INVALID');
  if(!Array.isArray(callLogs)||callLogs.length>100000||!Array.isArray(customers)||customers.length>50000||!Array.isArray(users)||users.length>1000)throw Error('ALLOCATION_SCOPE');
  const baseline=planAllocation({rows,customers,users,callLogs,tenantId,limit:100,now});
  if(baseline.managers.length>50)throw Error('RESEARCH_SUPPLY_STAFF_LIMIT');
  const tid=Number(tenantId),cache=new Map(),logs=indexAllocationLogs(callLogs,tenantId),staff=new Map();
  for(const v of customers){
   if(Number(v?.tenantId??v?.tenant_id)!==tid||v.tenantId!=null&&v.tenant_id!=null&&Number(v.tenantId)!==Number(v.tenant_id))continue;
   const id=String(v.id);cache.set(id,cache.has(id)?null:v);
  }

  for(const m of baseline.managers)staff.set(m.id,{managerId:m.id,usable:0,lowWater,target,assigned:0});
  const fresh=[];
  for(const r of rows){
   const assigned=String(r.assigned_to||''),p=staff.get(assigned);
   if(assigned&&!p)continue;
   if(p)p.assigned++;
   const e=queueEvidence(r,cache.get(String(r.id)),logs.get(String(r.id))||[],tid,now);
   if(!e.eligible)continue;
   if(p)p.usable++;else fresh.push(r);
  }
  // Preserve the narrower canonical allocation eligibility, including language and research guards.
  const eligibleUnassigned=planAllocation({rows:fresh,customers,users,callLogs,tenantId,limit:100,now}).totalEligible;
  const plans=[...staff.values()].map(p=>{
   const capacity=null,requested=p.usable<lowWater?Math.max(0,target-p.usable):0;
   return {managerId:p.managerId,usable:p.usable,lowWater,target,capacity,requested,shortfall:Math.max(0,requested-Math.min(requested,eligibleUnassigned))};
  });
  return {plans,eligibleUnassigned,readOnly:true,assignmentAuthorized:false};
 }

function register(app,{auth,getContext}){
 const context=(req,res,write=false)=>{
  const ctx=getContext();
  if(!req.user||req.user.active===false||!['owner','caller','account_manager'].includes(req.user.role))return {denied:fail(res,403,'ACCOUNT_ACCESS_DENIED')};
  let tenant;
  try{tenant=safeTenant(req)}catch(_){return {denied:fail(res,403,'TENANT_CONTEXT_REQUIRED')}}
  if(write&&(typeof ctx.recoveryRequired!=='function'||ctx.recoveryRequired()))
   return {denied:fail(res,423,'MYSQL_RECOVERY_REQUIRED')};
  if(!ctx.mysqlPool||typeof ctx.mysqlPool.getConnection!=='function')
   return {denied:fail(res,503,'MYSQL_UNAVAILABLE')};
  return {ctx,tenant};
 };

 // Phase 14: shared qualified inventory forecast; no assignment or research task creation.
 app.get('/api/v6606/crm/account-portfolios/research-supply',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res);if(x.denied)return;
  if(req.user.role!=='owner'||Number(req.user.tenantId??req.user.tenant_id)!==x.tenant)return fail(res,403,'OWNER_REQUIRED');
  if(typeof x.ctx.recoveryRequired!=='function'||x.ctx.recoveryRequired())return fail(res,503,'RESEARCH_SUPPLY_UNAVAILABLE');
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query('SELECT id,business_name,assigned_to,status,phone,follow_up,tenant_id,account_notes_json FROM sbc_customers WHERE tenant_id=? ORDER BY id ASC LIMIT 5001',[x.tenant]);
   const db=x.ctx.db,now=Date.now(),args={rows,customers:db.customers,users:db.users,callLogs:db.callLogs,tenantId:x.tenant,now};
   const supply=portfolioSupply(args),stock=supply.eligibleUnassigned,plans=supply.plans;
   let phoneBacklog=null;
   try{
    const [stored]=await conn.query("SELECT JSON_EXTRACT(payload,'$.tasks') AS tasks FROM sbc_workspace WHERE id=1 LIMIT 2");
    if(stored.length!==1)throw Error('TASK_EVIDENCE_UNAVAILABLE');
    const persistedTasks=typeof stored[0].tasks==='string'?JSON.parse(stored[0].tasks):stored[0].tasks;
    phoneBacklog=require('../enterprise/sbc-phone-research-handoffs.cjs').planOwnerBacklog({tenant:x.tenant,rows,customers:db.customers,tasks:db.tasks,persistedTasks});
   }catch{}
   const result=require('../enterprise/sbc-am-research-supply-v1.cjs').forecast({plans,eligibleUnassigned:stock,phoneBacklog,researchDailyTarget:16});
   return res.json({ok:true,data:{...result,observedAt:new Date(now).toISOString()}});
  }catch{return fail(res,503,'RESEARCH_SUPPLY_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 // Owner-only diagnostic; never modifies CRM or grants calling rights.
 app.get('/api/v6606/crm/account-portfolios/workstation-parity/:managerId',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res);if(x.denied)return;
  if(req.user.role!=='owner'||req.user.active===false)return fail(res,403,'OWNER_REQUIRED');
  let uid;
  try{uid=safeId(req.params.managerId);manager(x.ctx,uid,x.tenant)}catch{return fail(res,403,'MANAGER_SCOPE_DENIED')}
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query(
    "SELECT id,business_name,phone,status,assigned_to,follow_up,tenant_id,account_notes_json FROM sbc_customers WHERE tenant_id=? AND assigned_to=? AND COALESCE(status,'') <> 'Deleted' ORDER BY created_at DESC,id ASC LIMIT 5000",
    [x.tenant,uid]);
   const audit=require('../enterprise/sbc-workstation-parity.cjs');
   return res.json({ok:true,data:audit({rows,customers:x.ctx.db?.customers,tenantId:x.tenant,managerId:uid})});
  }catch{return fail(res,503,'WORKSTATION_PARITY_UNAVAILABLE')}
  finally{try{conn?.release()}catch(_){}}
 });

 // Authoritative CRM ownership view for Account Manager workstations.
 // It deliberately does not grant Social Studio or telephony privileges.
 app.get('/api/v6606/crm/account-portfolios/mine',auth,async(req,res)=>{
  const x=context(req,res);if(x.denied)return;
  if(!['owner','account_manager','caller'].includes(req.user.role)||req.user.active===false)
   return fail(res,403,'ACCOUNT_MANAGER_SESSION_REQUIRED');
  const uid=String(req.user.id||''),ownerView=req.user.role==='owner';
  const u=(x.ctx.db?.users||[]).find(row=>String(row.id)===uid&&
   Number(row.tenantId??row.tenant_id)===x.tenant&&row.role===req.user.role&&row.active!==false);
  if(!u)return fail(res,403,'ACCOUNT_MANAGER_SESSION_REQUIRED');
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [records]=await conn.query(
    "SELECT id,business_name,phone,status,assigned_to,follow_up,tenant_id,account_notes_json FROM sbc_customers WHERE tenant_id=?"+(ownerView?"":" AND assigned_to=?")+" AND COALESCE(status,'') <> 'Deleted' ORDER BY created_at DESC,id ASC LIMIT 5000",
    ownerView?[x.tenant]:[x.tenant,uid]);
   if(!Array.isArray(records)||records.some(row=>Number(row.tenant_id)!==x.tenant||
    (!ownerView&&String(row.assigned_to||'')!==uid)))throw Error('CRM_ACCOUNT_ASSIGNMENT_MISMATCH');
   const parity=ownerView?{accounts:[],health:null}:require('../enterprise/sbc-workstation-parity.cjs')({rows:records,customers:Array.isArray(x.ctx.db?.customers)?x.ctx.db.customers:[],tenantId:x.tenant,managerId:uid});
   const parityById=new Map(parity.accounts.map(a=>[a.id,a.status]));
   // One bounded query for the already authorized portfolio, never one request per account.
   let activityComplete=false,providerById=new Map();
   if(req.user.role!=='caller'&&records.length){
    try{
     const json="CASE WHEN JSON_VALID(meta_json) THEN meta_json ELSE '{}' END";
     const [events]=await conn.query("SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? AND JSON_UNQUOTE(JSON_EXTRACT("+json+", '$.customerId')) IN ("+records.map(()=>'?').join(',')+") ORDER BY created_at DESC LIMIT 50001",[x.tenant,'sbc_call_command_v3',...records.map(r=>String(r.id))]);
     if(Array.isArray(events)){
      activityComplete=events.length<=50000;
      const assignedIds=new Set(records.map(r=>String(r.id)));
      for(const e of events.slice(0,50000)){
       try{
        const m=typeof e.meta_json==='string'?JSON.parse(e.meta_json):e.meta_json,id=String(m?.customerId||'');
        if(Number(e.tenant_id)!==x.tenant||Number(m?.tenantId)!==x.tenant||!assignedIds.has(id)){activityComplete=false;continue;}
        if(!providerById.has(id))providerById.set(id,[]);providerById.get(id).push(e);
       }catch{activityComplete=false;}
      }
     }
    }catch{/* Missing activity evidence must not hide assigned CRM accounts. */}
   }
   const activityNow=Date.now();
   const accounts=records.map(row=>{
    const cached=(x.ctx.db?.customers||[]).find(c=>String(c.id)===String(row.id)&&
     Number(c.tenantId??c.tenant_id)===x.tenant);
    const doNotContact=STATUS_BLOCKED.has(String(row.status||'').trim().toLowerCase())||
     cached?.doNotContact===true||cached?.doNotCall===true||cached?.salesSuppressed===true;
    const spanishAssigned=cached?.salesQueueState==='callback_assigned'&&String(cached?.salesCallbackAssignedTo||'')===uid&&Routing.isSpanishApproved(req.user);
    const queue=req.user.role==='account_manager'?queueEvidence(row,cached,x.ctx.db?.callLogs||[],x.tenant):null;
    const spanishHeld=queue&&!spanishAssigned&&(isSpanishLanguage(cached?.preferredContactLanguage)||['spanish_callback','callback_assigned'].includes(String(cached?.salesQueueState||'')));
    return {id:String(row.id),businessName:String(row.business_name||'').slice(0,220),
     phone:String(row.phone||'').slice(0,80),phoneStatus:!String(row.phone||'').trim()?'missing':SBCVoicePreflightV2.phone(row.phone)?'recorded':'invalid',status:String(row.status||'').slice(0,60),
     managerId:ownerView?String(row.assigned_to||''):uid,followUp:row.follow_up||null,doNotContact,phoneReconciliationStatus:parityById.get(String(row.id))||'CACHE_UNAVAILABLE',
     preferredContactLanguage:isSpanishLanguage(cached?.preferredContactLanguage)?'es':cached?.preferredContactLanguage==='en'?'en':String(cached?.preferredContactLanguage||''),
     salesQueueState:['spanish_callback','callback_assigned'].includes(String(cached?.salesQueueState||''))?cached.salesQueueState:'',
     spanishCallbackCallable:cached?.salesQueueState==='callback_assigned'&&String(cached?.salesCallbackAssignedTo||'')===uid&&Routing.isSpanishApproved(req.user),
     callQueueEligible:queue&&!spanishAssigned?queue.eligible:undefined,
     callQueueReason:queue?(spanishAssigned?'SPANISH_ASSIGNED':spanishHeld&&!['CONTACT_RESTRICTED','CRM_RECONCILIATION_REQUIRED','PHONE_RESEARCH_REQUIRED'].includes(queue.reason)?'SPANISH_HANDOFF':queue.reason):undefined,
     ...(req.user.role!=='caller'?{activity:portfolioActivity(row,x.ctx.db?.callLogs,providerById.get(String(row.id))||[],activityComplete,activityNow)}:{}),
     productionFollowups:req.user.role==='account_manager'?ProductionFollowup.forAccount(x.ctx.db?.tasks,x.tenant,String(row.id),uid):[],
     timeline:[]};
   });
   // Account Managers see every usable-phone record except confirmed Spanish contacts and Spanish handoffs. Language blanks are intentionally not a blocker.
   // Keep excluded relationships in the owner CRM; this is a workstation visibility filter, not deletion.
   const managerWorkset=req.user.role==='account_manager'?accounts.filter(a=>a.phoneStatus==='recorded'&&!isSpanishLanguage(a.preferredContactLanguage)&&!['spanish_callback','callback_assigned'].includes(a.salesQueueState)):accounts;
   const portfolioSummary=req.user.role==='account_manager'?{assignedRelationshipCount:records.length,englishReadyCount:managerWorkset.length,languageReviewCount:0,phoneResearchCount:accounts.filter(a=>a.phoneStatus==='missing'||a.phoneStatus==='invalid').length,spanishExcludedCount:accounts.filter(a=>a.preferredContactLanguage==='es'||['spanish_callback','callback_assigned'].includes(a.salesQueueState)).length}:null;
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,data:{tenantId:x.tenant,accounts:managerWorkset,portfolioSummary,source:ownerView?'AUTHORITATIVE_OWNER_CRM':'AUTHORITATIVE_CRM_ASSIGNMENT',
    socialPermissionsNotInferred:true,legacyCallerReadOnly:req.user.role==='caller',phoneHealth:parity.health,...(req.user.role==='account_manager'?{workday:{...require('../enterprise/sbc-am-workday-360.cjs').closeout(managerWorkset,queueDay(activityNow)),provider:require('../enterprise/sbc-am-workday-360.cjs').providerAttempts([...providerById.values()].flat(),{tenant:x.tenant,actorId:uid,accountIds:managerWorkset.map(a=>a.id),day:queueDay(activityNow),now:activityNow,complete:activityComplete&&records.length<5000})}}:{})}});
  }catch{return fail(res,503,'ACCOUNT_PORTFOLIO_MINE_UNAVAILABLE')}
  finally{try{conn?.release()}catch(_){}}
 });

 // V2 authenticated preflight: read-only. No Twilio tokens or outbound calls.
 app.get('/api/v6606/crm/account-portfolios/:id/call-preflight',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res);if(x.denied)return;
  if(!['owner','account_manager'].includes(req.user.role)||req.user.active===false)
   return fail(res,403,'CALL_COMMAND_ROLE_DENIED');
  let id;try{id=safeId(req.params.id)}catch{return fail(res,400,'ACCOUNT_ID_INVALID')}
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query(
    'SELECT id,phone,status,assigned_to,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1',
    [x.tenant,id]);
   if(!Array.isArray(rows)||rows.length!==1)return fail(res,404,'ACCOUNT_NOT_FOUND');
   const row=rows[0],actor=String(req.user.id||'');
   if(req.user.role==='account_manager'){
    const staff=(x.ctx.db?.users||[]).find(u=>String(u.id)===actor&&
     Number(u.tenantId??u.tenant_id)===x.tenant&&u.role==='account_manager'&&u.active!==false);
    if(!staff||String(row.assigned_to||'')!==actor)return fail(res,403,'ACCOUNT_NOT_ASSIGNED');
   }
   const cached=(x.ctx.db?.customers||[]).find(c=>String(c.id)===id&&
    Number(c.tenantId??c.tenant_id)===x.tenant);
   // The CRM currently lacks authoritative outreach-consent / DNC screening
   // records. Never infer them from untrusted browser fields or a phone number.
   const flags={doNotContact:cached?.doNotContact===true,
    doNotCall:cached?.doNotCall===true,salesSuppressed:cached?.salesSuppressed===true};
   const result=SBCVoicePreflightV2.preflight({account:row,user:req.user,tenantId:x.tenant,flags});
   return res.json({...result,accountId:id,verified:false,
    nextStep:'Complete server-verified calling authorization, DNC screening, time zone and Twilio/logging integration.'});
  }catch{return fail(res,503,'CALL_PREFLIGHT_UNAVAILABLE')}
  finally{try{conn?.release()}catch{}}
 });

 // V6 owner-only evidence: compares independent CRM vs Social ownership.
 // Never mutates staff, customers, social permissions, products or orders.
 app.get('/api/v6606/crm/account-portfolios/launch-readiness',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res);if(x.denied)return;
  if(req.user.role!=='owner'||req.user.active===false)
   return fail(res,403,'OWNER_REQUIRED');
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [crmRows]=await conn.query(
    'SELECT id,assigned_to,status,tenant_id FROM sbc_customers WHERE tenant_id=? ORDER BY id ASC LIMIT ?',
    [x.tenant,5001]);
   let socialRows=null,socialFailure;
   try{
    [socialRows]=await conn.query(
     'SELECT customer_id,manager_id,tenant_id FROM sbc_account_ownership_v1 WHERE tenant_id=? ORDER BY customer_id ASC LIMIT ?',
     [x.tenant,5001]);
   }catch(e){
    socialFailure=({ER_NO_SUCH_TABLE:'SOCIAL_SCHEMA_MISSING',ER_BAD_FIELD_ERROR:'SOCIAL_SCHEMA_MISMATCH',ER_TABLEACCESS_DENIED_ERROR:'SOCIAL_READ_DENIED',ER_DBACCESS_DENIED_ERROR:'SOCIAL_READ_DENIED'})[e?.code]||'SOCIAL_READ_UNAVAILABLE';
   }
   const audit=AccountManagerReadiness({
    crmRows,socialRows,socialFailure,users:x.ctx.db?.users||[],tenantId:x.tenant,observedAt:Date.now()
   });
   return res.json({ok:true,audit,readOnly:true,source:audit.status==='PARTIAL'?'LIVE_CRM_DB_SNAPSHOT_SOCIAL_UNAVAILABLE':'LIVE_CRM_AND_SOCIAL_DB_SNAPSHOT',
    permission:'OWNER_ONLY',writes:0});
  }catch{return fail(res,503,'ACCOUNT_MANAGER_READINESS_UNAVAILABLE')}
  finally{try{conn?.release()}catch(_){ }}
 });
 app.get('/api/v6606/crm/account-portfolios/allocation-preview',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res);if(x.denied)return;
  if(req.user.role!=='owner'||req.user.active===false)return fail(res,403,'OWNER_REQUIRED');
  const q=req.query||{},raw=q.limit??'25';
  if(Object.keys(q).some(k=>k!=='limit')||typeof raw!=='string'||!(/^(?:[1-9]|[1-9][0-9]|100)$/.test(raw)))return fail(res,400,'ALLOCATION_LIMIT_INVALID');
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query('SELECT id,assigned_to,status,phone,follow_up,tenant_id,account_notes_json,business_name,source FROM sbc_customers WHERE tenant_id=? ORDER BY id ASC LIMIT ?',[x.tenant,5001]);
   const db=x.ctx.db||{};
   const plan=planAllocation({rows,customers:db.customers||[],users:db.users||[],callLogs:db.callLogs||[],tenantId:x.tenant,limit:Number(raw),purpose:'portfolio'});
   return res.json({ok:true,readOnly:true,plan});
  }catch{return fail(res,503,'ALLOCATION_PREVIEW_UNAVAILABLE')}
  finally{try{conn?.release()}catch{}}
 });
 app.get('/api/v6606/crm/account-portfolios/summary',auth,async(req,res)=>{
  const x=context(req,res);
  if(x.denied)return;
  if(req.user.role!=='owner')return fail(res,403,'OWNER_REQUIRED');
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [records]=await conn.query("SELECT COALESCE(assigned_to,'') AS manager_id,status,COUNT(*) AS account_count,SUM(CASE WHEN follow_up < CURDATE() THEN 1 ELSE 0 END) AS overdue_count FROM sbc_customers WHERE tenant_id=? GROUP BY assigned_to,status",[x.tenant]);
   if(!Array.isArray(records))throw Error('PORTFOLIO_DB_READ_FAILED');
   const summary=new Map(),users=(x.ctx.db?.users||[]).filter(u=>(u.role==='account_manager'||u.role==='caller')&&u.active!==false&&Number(u.tenantId??u.tenant_id)===x.tenant);
   
   for(const u of users)summary.set(String(u.id),{id:String(u.id),name:(u.role==='caller'?'Legacy Sales Caller — ':'')+String(u.name||u.username||u.id).slice(0,130),accounts:0,customers:0,prospects:0,overdue:0});
   let unassigned=0;
   for(const c of records){
    const id=String(c.manager_id||'');
    const count=Number(c.account_count||0),overdue=Number(c.overdue_count||0);
    if(!id){unassigned+=count;continue;}
    if(!summary.has(id))summary.set(id,{id,name:'Inactive or historical account manager',accounts:0,customers:0,prospects:0,overdue:0});
    const m=summary.get(id);
    m.accounts+=count;if(String(c.status||'').toLowerCase()==='customer')m.customers+=count;else m.prospects+=count;
    m.overdue+=overdue;
   }
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,managers:[...summary.values()].sort((a,b)=>a.name.localeCompare(b.name)),unassigned,total:unassigned+[...summary.values()].reduce((n,m)=>n+m.accounts,0),readOnly:true});
  }catch(_){return fail(res,503,'PORTFOLIO_SUMMARY_UNAVAILABLE')}
  finally{try{conn?.release()}catch(_){}}
 });


 // Lead Batch Lifecycle: return cold worked records, retaining CRM history.
 const Batch=require('../enterprise/sbc-am-batch-lifecycle.cjs');
 const root='/api/v6606/crm/account-portfolios';
 const batchLedger=async(conn,tenant)=>{
  const [events]=await conn.query("SELECT activity_type,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type IN ('am_batch_requested','am_batch_request_fulfilled','account_assigned') ORDER BY created_at DESC,id DESC LIMIT 5001",[tenant]);
  if(!Array.isArray(events)||events.length>5000||events.some(e=>Number(e.tenant_id)!==tenant))throw Error('BATCH_REQUEST_LEDGER_UNAVAILABLE');
  return Batch.pendingRequests(events);
 };
 app.get(root+'/batch-requests',auth,async(req,res)=>{
  const x=context(req,res);if(x.denied)return;
  if(!['owner','account_manager'].includes(req.user.role))return fail(res,403,'ACCOUNT_MANAGER_ROLE_REQUIRED');
  let conn;
  try{conn=await x.ctx.mysqlPool.getConnection();const pending=await batchLedger(conn,x.tenant);
   const items=pending.filter(r=>req.user.role==='owner'||r.managerId===String(req.user.id)).map(r=>({...r,managerName:String((x.ctx.db?.users||[]).find(u=>String(u.id)===r.managerId&&Number(u.tenantId??u.tenant_id)===x.tenant)?.name||r.managerId)}));
   res.setHeader('Cache-Control','no-store');return res.json({ok:true,data:{items}});
  }catch{return fail(res,503,'BATCH_REQUESTS_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 app.post(root+'/batch-request',auth,async(req,res)=>{
  const x=context(req,res,true);if(x.denied)return;
  if(req.user.role!=='account_manager')return fail(res,403,'ACCOUNT_MANAGER_ROLE_REQUIRED');
  try{
   const uid=safeId(req.user.id),amount=Number(req.body?.amount??50);manager(x.ctx,uid,x.tenant);
   if(!Number.isInteger(amount)||amount<1||amount>100)return fail(res,400,'INVALID_BATCH_SIZE');
   const value=await withTx(x.ctx,async conn=>{
    const [locked]=await conn.query('SELECT id FROM sbc_customers WHERE tenant_id=? ORDER BY id ASC LIMIT 1 FOR UPDATE',[x.tenant]);
    if(!Array.isArray(locked)||!locked.length)throw Error('BATCH_INVENTORY_UNAVAILABLE');
    const existing=(await batchLedger(conn,x.tenant)).find(r=>r.managerId===uid);
    if(existing)return {status:200,readOnly:true,request:existing};
    const request={requestId:'batch_'+randomUUID(),managerId:uid,requestedAt:new Date().toISOString(),amount};
    const ev=eventData('', 'am_batch_requested','Account manager requested a fresh lead batch',request,x.tenant);
    const [saved]=await conn.query(ev.sql,ev.params);
    if(saved?.affectedRows!==1||x.ctx.recoveryRequired())throw Error('BATCH_REQUEST_NOT_PERSISTED');
    return {status:200,request};
   });
   res.setHeader('Cache-Control','no-store');return res.json({ok:true,data:{durable:true,request:value.request}});
  }catch{return fail(res,503,'BATCH_REQUEST_SAVE_FAILED')}
 });
 app.post(root+'/release-worked',auth,async(req,res)=>{
  const x=context(req,res,true);if(x.denied)return;
  if(!['owner','account_manager'].includes(req.user.role))return fail(res,403,'ACCOUNT_MANAGER_ROLE_REQUIRED');
  let uid,ids,preview;
  try{
   uid=safeId(req.user.role==='owner'?req.body?.managerId:req.user.id);manager(x.ctx,uid,x.tenant);
   preview=req.body?.preview===true;
   if(req.body?.accountIds!==undefined){
    if(!Array.isArray(req.body.accountIds)||!req.body.accountIds.length||req.body.accountIds.length>500)throw Error('INVALID_BATCH_SIZE');
    ids=[...new Set(req.body.accountIds.map(safeId))];
   }
  }catch(e){return fail(res,400,String(e.message||e))}
  try{
   const value=await withTx(x.ctx,async conn=>{
    const [rows]=await conn.query('SELECT id,assigned_to,status,follow_up,tenant_id,account_notes_json FROM sbc_customers WHERE tenant_id=? AND assigned_to=?'+(ids?' AND id IN ('+ids.map(()=>'?').join(',')+')':'')+' ORDER BY id ASC LIMIT 5001 FOR UPDATE',[x.tenant,uid,...(ids||[])]);
    if(!Array.isArray(rows)||rows.length>5000||rows.some(r=>Number(r.tenant_id)!==x.tenant||String(r.assigned_to)!==uid))throw Error('BATCH_SCOPE_UNAVAILABLE');
    if(!rows.length)return {status:200,readOnly:true,items:[]};
    const db=x.ctx.db||{},cache=new Map(),events=new Map(),actor=manager(x.ctx,uid,x.tenant);
    for(const c of db.customers||[]){if(Number(c.tenantId??c.tenant_id)!==x.tenant)continue;const id=String(c.id);cache.set(id,cache.has(id)?null:c);}
    const j="CASE WHEN JSON_VALID(meta_json) THEN meta_json ELSE '{}' END";
    const [history]=await conn.query("SELECT activity_type,meta_json,tenant_id,created_at FROM sbc_activities WHERE tenant_id=? AND activity_type IN ('account_assigned','account_transferred','sbc_call_command_v3') AND JSON_UNQUOTE(JSON_EXTRACT("+j+", '$.customerId')) IN ("+rows.map(()=>'?').join(',')+") ORDER BY created_at DESC LIMIT 15001",[x.tenant,...rows.map(r=>String(r.id))]);
    if(!Array.isArray(history)||history.length>15000||history.some(e=>Number(e.tenant_id)!==x.tenant))throw Error('BATCH_HISTORY_UNAVAILABLE');
    for(const e of history){let m;try{m=typeof e.meta_json==='string'?JSON.parse(e.meta_json):e.meta_json;}catch{throw Error('BATCH_HISTORY_UNREADABLE');}const id=String(m?.customerId||'');if(!events.has(id))events.set(id,{assignments:[],provider:[]});events.get(id)[e.activity_type==='sbc_call_command_v3'?'provider':'assignments'].push(e);}
    const protectedIds=new Set();
    for(const key of ['quotes','orders','appointments','tasks','renewals']){
     for(const item of Array.isArray(db[key])?db[key]:[]){
      if(item.tenantId!=null||item.tenant_id!=null){if(Number(item.tenantId??item.tenant_id)!==x.tenant)continue;}
      if(['cancelled','canceled','closed','completed','done','expired','lost','declined','rejected'].includes(String(item.status||'').trim().toLowerCase()))continue;
      const id=String(item.customerId??item.customer_id??item.accountId??item.account_id??'');if(id)protectedIds.add(id);
     }
    }
    const items=[];
    for(const row of rows){
     const id=String(row.id),c=cache.get(id),e=events.get(id)||{};
     const reason=Batch.releaseReason({row,customer:c,managerId:uid,tenantId:x.tenant,assignments:e.assignments,provider:e.provider,logs:db.callLogs||[],protectedAccount:protectedIds.has(id),spanishApproved:Routing.isSpanishApproved(actor)});
     if(!reason)continue;
     items.push({id,reason});
     if(preview)continue;
     if(x.ctx.recoveryRequired())throw Error('MYSQL_RECOVERY_REQUIRED');
     const [changed]=await conn.query("UPDATE sbc_customers SET assigned_to='',updated_at=? WHERE tenant_id=? AND id=? AND assigned_to=?",[stamp(),x.tenant,id,uid]);
     if(changed?.affectedRows!==1)throw Error('BATCH_RELEASE_CONFLICT');
     const ev=eventData(id,'am_batch_lead_returned','Worked lead returned to owner inventory',{fromManagerId:uid,toManagerId:'',actorId:String(req.user.id),reason,returnedAt:new Date().toISOString()},x.tenant);
     const [audit]=await conn.query(ev.sql,ev.params);if(audit?.affectedRows!==1)throw Error('BATCH_RELEASE_AUDIT_FAILED');
    }
    if(x.ctx.recoveryRequired())throw Error('MYSQL_RECOVERY_REQUIRED');
    return {status:200,readOnly:preview||!items.length,items};
   });
   if(!preview){const returned=new Set(value.items.map(i=>i.id));
    for(const c of x.ctx.db?.customers||[])if(Number(c.tenantId??c.tenant_id)===x.tenant&&returned.has(String(c.id))&&String(c.assignedTo??c.assigned_to)===uid){c.assignedTo='';c.assignedToName='';if(Object.hasOwn(c,'assigned_to'))c.assigned_to='';}
   }
   const counts={};for(const i of value.items)counts[i.reason]=(counts[i.reason]||0)+1;
   res.setHeader('Cache-Control','no-store');return res.json({ok:true,data:{durable:!preview,preview,returned:preview?0:value.items.length,eligible:value.items.length,items:value.items,counts}});
  }catch{return fail(res,503,'BATCH_RELEASE_UNAVAILABLE')}
 });
 // Authenticated, opt-in self-replenishment. Never transfers existing ownership,
 // changes contact permissions, places calls or creates a parallel research queue.
 app.post('/api/v6606/crm/account-portfolios/replenish',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res,true);if(x.denied)return;
  const uid=String(req.user.id||'');
  if(req.user.role!=='account_manager')return fail(res,403,'ACCOUNT_MANAGER_ROLE_REQUIRED');
  if(process.env.SBC_RUNTIME_ROLE!=='writer'||!String(process.env.SBC_AM_AUTO_REPLENISH_SCOPE||'').split(',').map(s=>s.trim()).includes(x.tenant+':'+uid))return fail(res,423,'REPLENISHMENT_NOT_ENABLED');
  if(req.body&&Object.keys(req.body).length)return fail(res,400,'REPLENISHMENT_BODY_FORBIDDEN');
  try{
   const target=manager(x.ctx,safeId(uid),x.tenant);
   if(x.ctx.db?.settings?.automationEnabled===false)return fail(res,423,'AUTOMATION_PAUSED');
   const result=await withTx(x.ctx,async conn=>{
    const [rows]=await conn.query('SELECT id,assigned_to,status,phone,follow_up,tenant_id,account_notes_json FROM sbc_customers WHERE tenant_id=? ORDER BY id ASC LIMIT ? FOR UPDATE',[x.tenant,5001]);
    const db=x.ctx.db||{};
    const p=replenishmentPlan({rows,customers:db.customers||[],users:db.users||[],callLogs:db.callLogs||[],tenantId:x.tenant,managerId:uid});
    if(!p.accountIds.length)return {status:200,readOnly:true,...p};
    const at=stamp();
    for(const id of p.accountIds){
     if(x.ctx.recoveryRequired()||x.ctx.db?.settings?.automationEnabled===false)throw Error('REPLENISHMENT_WRITER_HOLD');
     const [updated]=await conn.query("UPDATE sbc_customers SET assigned_to=?,updated_at=? WHERE tenant_id=? AND id=? AND (assigned_to IS NULL OR assigned_to='')",[uid,at,x.tenant,id]);
     if(updated?.affectedRows!==1)throw Error('REPLENISHMENT_CONFLICT');
     const ev=eventData(id,'account_assigned','SBC automatic qualified lead replenishment',{purpose:'sales_replenishment',fromManagerId:'',toManagerId:uid,actorId:uid,assignedAt:at},x.tenant);
     const [audit]=await conn.query(ev.sql,ev.params);
     if(audit?.affectedRows!==1)throw Error('REPLENISHMENT_AUDIT_UNCONFIRMED');
     const [confirmed]=await conn.query('SELECT id,assigned_to,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? FOR UPDATE',[x.tenant,id]);
     if(!Array.isArray(confirmed)||confirmed.length!==1||String(confirmed[0].id)!==id||Number(confirmed[0].tenant_id)!==x.tenant||String(confirmed[0].assigned_to)!==uid)throw Error('REPLENISHMENT_ASSIGNMENT_UNCONFIRMED');
    }
    if(x.ctx.recoveryRequired()||x.ctx.db?.settings?.automationEnabled===false)throw Error('REPLENISHMENT_WRITER_HOLD');
    return {status:200,...p};
   });
   for(const c of x.ctx.db?.customers||[])if(result.accountIds.includes(String(c.id))&&Number(c.tenantId??c.tenant_id)===x.tenant){c.assignedTo=uid;c.assignedToName=String(target.name||target.username||uid);}
   return res.json({ok:true,data:{durable:true,assigned:result.accountIds.length,usable:result.usable,shortfall:result.shortfall,lowWater:result.lowWater,target:result.target,contactAuthorized:false}});
  }catch{return fail(res,503,'REPLENISHMENT_UNAVAILABLE')}
 });

 // Website payment choices are arithmetic-only previews, not checkout or financing activation.
 app.get('/api/v6606/crm/account-portfolios/website-payment-preview',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res);if(x.denied)return;
  if(!['owner','account_manager'].includes(req.user.role))return fail(res,403,'WEBSITE_PAYMENT_PREVIEW_ROLE_REQUIRED');
  const q=req.query||{};
  if(Object.keys(q).some(k=>!['packageId','months'].includes(k))||typeof q.packageId!=='string'||typeof q.months!=='string'||!['4','6'].includes(q.months))return fail(res,400,'WEBSITE_PAYMENT_PREVIEW_INVALID');
  try{return res.json({ok:true,preview:require('../enterprise/sbc-website-payment-options-draft.cjs').preview(q.packageId,Number(q.months))});}
  catch{return fail(res,400,'WEBSITE_PAYMENT_PREVIEW_INVALID')}
 });
 // Targeted live inventory preview; uses the exact same candidate query and planner as the locked assignment.
 app.get('/api/v6606/crm/account-portfolios/smart-batch-preview',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res);if(x.denied)return;
  if(req.user.role!=='owner')return fail(res,403,'OWNER_REQUIRED');
  let target,amount,filters;
  try{
   const q=req.query||{};
   if(Object.keys(q).some(k=>!['managerId','amount','industry','state','language','priority','excludeWorked','requireValidNumber'].includes(k))||!['true','false'].includes(q.excludeWorked)||!['true','false'].includes(q.requireValidNumber))throw Error('SMART_FILTER_INVALID');
   amount=Number(q.amount);if(!Number.isInteger(amount)||amount<1||amount>100)throw Error('INVALID_BATCH_SIZE');
   target=manager(x.ctx,safeId(q.managerId),x.tenant);
   filters=SmartAssignment.configuration({industry:q.industry,state:q.state,language:q.language,priority:q.priority,excludeWorked:q.excludeWorked==='true',requireValidNumber:q.requireValidNumber==='true'});
  }catch(e){return fail(res,/TENANT_FORBIDDEN/.test(e.message)?403:400,e.message)}
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query("SELECT id,assigned_to,status,follow_up,tenant_id,phone,account_notes_json,business_name,industry,address,lead_intelligence_json,created_at FROM sbc_customers WHERE tenant_id=? AND (assigned_to IS NULL OR assigned_to='') AND LOWER(TRIM(status)) IN ('lead','prospect','contacted') ORDER BY created_at ASC,id ASC LIMIT ?",[x.tenant,5001]);
   const db=x.ctx.db||{};
   if(rows.length>5000)throw Error('SMART_INVENTORY_UNAVAILABLE');
   const workedIds=await SmartAssignment.loadWorked(conn,rows,x.tenant,db,filters.excludeWorked);
   const preview=SmartAssignment.targetPlan({rows,customers:db.customers||[],users:[target],callLogs:db.callLogs||[],tenantId:x.tenant,managerId:String(target.id),amount,filters,workedIds,planAllocation});
   return res.json({ok:true,readOnly:true,source:'LIVE_MYSQL',observedAt:new Date().toISOString(),preview});
  }catch{return fail(res,503,'SMART_PREVIEW_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 app.post('/api/v6606/crm/account-portfolios/assign-batch',auth,async(req,res)=>{
  const x=context(req,res,true);if(x.denied)return;
  if(req.user.role!=='owner')return fail(res,403,'OWNER_REQUIRED');
  let target,ids,amount,purpose,batchRequestId,smart,previewToken;
  try{
   if(!req.body||typeof req.body!=='object'||Array.isArray(req.body))throw Error('INVALID_ASSIGNMENT');
   target=manager(x.ctx,safeId(req.body.managerId),x.tenant);
    if(req.body.batchRequestId!==undefined){batchRequestId=safeId(req.body.batchRequestId);if(!/^batch_[a-f0-9-]{36}$/.test(batchRequestId))throw Error('INVALID_BATCH_REQUEST');}
   purpose=req.body.purpose??(req.body.accountIds!==undefined?'explicit':'sales');
   if(req.body.accountIds!==undefined){
    if(purpose!=='explicit'||req.body.smart!==undefined||req.body.previewToken!==undefined)throw Error('INVALID_ASSIGNMENT_PURPOSE');
    if(!Array.isArray(req.body.accountIds)||!req.body.accountIds.length||req.body.accountIds.length>100)throw Error('INVALID_BATCH_SIZE');
    ids=req.body.accountIds.map(safeId);
    if(new Set(ids).size!==ids.length)throw Error('DUPLICATE_ACCOUNT_ID');
    amount=ids.length;
   }else{
    if(!['sales','relationships','prospect_review','portfolio'].includes(purpose))throw Error('INVALID_ASSIGNMENT_PURPOSE');
    if(req.body.smart!==undefined){smart=SmartAssignment.configuration(req.body.smart);previewToken=req.body.previewToken;if(!/^[a-f0-9]{64}$/.test(String(previewToken||''))||purpose!==(smart.language==='english_preferred'?'prospect_review':'sales'))throw Error('SMART_PREVIEW_REQUIRED');}
    amount=Number(req.body.amount??25);
    if(!Number.isInteger(amount)||amount<1||amount>100)throw Error('INVALID_BATCH_SIZE');
   }
  }catch(e){
   const code=String(e.message||e);
   return fail(res,/TENANT_FORBIDDEN/.test(code)?403:400,code);
  }
  // Legacy non-smart review buttons use the same ownership-first behavior; targeted smart previews keep their exact filter contract.
  const portfolioMode=!smart&&['portfolio','prospect_review'].includes(purpose);
  try{
   const result=await withTx(x.ctx,async conn=>{
    let selected,holds=null,reviewRequired=0,reviewBreakdown=null;
     if(batchRequestId){
      const [locked]=await conn.query('SELECT id FROM sbc_customers WHERE tenant_id=? ORDER BY id ASC LIMIT 1 FOR UPDATE',[x.tenant]);
      if(!Array.isArray(locked)||!locked.length)throw Error('BATCH_INVENTORY_UNAVAILABLE');
      const pending=(await batchLedger(conn,x.tenant)).find(r=>r.requestId===batchRequestId&&r.managerId===String(target.id));
      if(!pending||purpose==='relationships')return {status:409,code:'BATCH_REQUEST_NOT_PENDING'};
     }
    if(ids){
     const holders=ids.map(()=>'?').join(',');
     [selected]=await conn.query('SELECT id,assigned_to,status,follow_up,tenant_id FROM sbc_customers WHERE tenant_id=? AND id IN ('+holders+') ORDER BY id ASC FOR UPDATE',[x.tenant,...ids]);
     if(!Array.isArray(selected)||selected.length!==ids.length)return {status:404,code:'ACCOUNT_NOT_FOUND'};
    }else{
     // Lock the same bounded population the preview evaluates. A truncated
     // scan cannot establish a genuine shortfall or a safe allocation.
     const customersOnly=purpose==='relationships';
     const scope=customersOnly?"='customer'":portfolioMode?"IN ('lead','prospect','contacted','qualified','proposal')":"IN ('lead','prospect','contacted')";
     const [candidates]=await conn.query("SELECT id,assigned_to,status,follow_up,tenant_id,phone,account_notes_json,business_name,source"+(smart?',industry,address,lead_intelligence_json,created_at':'')+" FROM sbc_customers WHERE tenant_id=? AND (assigned_to IS NULL OR assigned_to='') AND LOWER(TRIM(status)) "+scope+" ORDER BY created_at ASC,id ASC LIMIT ? FOR UPDATE",[x.tenant,5001]);
     if(!Array.isArray(candidates)||candidates.some(c=>Number(c.tenant_id)!==x.tenant||String(c.assigned_to||'')!==''))throw Error('ACCOUNT_DB_READ_FAILED');
     if(candidates.length>5000)return {status:409,code:'ACCOUNT_SCAN_LIMIT_EXCEEDED'};
     const db=x.ctx.db||{};
     if(customersOnly){
      const cached=new Map();
      for(const c of db.customers||[]){
       if(Number(c?.tenantId??c?.tenant_id)!==x.tenant)continue;
       const key=String(c.id);
       cached.set(key,cached.has(key)?null:c);
      }
      selected=candidates.filter(row=>{
       const c=cached.get(String(row.id));
       return c&&Number(c.tenant_id??c.tenantId)===x.tenant&&String(row.status).trim().toLowerCase()==='customer'&&
        String(c.status).trim().toLowerCase()==='customer'&&!String(c.assignedTo??c.assigned_to??'')&&
        !Routing.hasDnc(c)&&!c.optedOut&&!c.isTestRecord&&!c.test&&!Revenue.isQaCustomer(c)&&!Revenue.isQaCustomer({...c,businessName:row.business_name??'',source:row.source??''});
      }).slice(0,amount);
     }else if(smart){
      const workedIds=await SmartAssignment.loadWorked(conn,candidates,x.tenant,db,smart.excludeWorked);
      const p=SmartAssignment.targetPlan({rows:candidates,customers:db.customers||[],users:[target],callLogs:db.callLogs||[],tenantId:x.tenant,managerId:String(target.id),amount,filters:smart,workedIds,planAllocation});
      if(p.previewToken!==previewToken)return {status:409,code:'SMART_PREVIEW_CHANGED_REFRESH'};
      const index=new Map(candidates.map(c=>[c.id,c]));selected=p.items.map(i=>index.get(i.id));holds=p.holds;reviewRequired=p.items.filter(i=>i.reviewRequired).length;
     }else{
      const plan=planAllocation({rows:candidates,customers:db.customers||[],users:[target],callLogs:db.callLogs||[],tenantId:x.tenant,limit:amount,purpose:portfolioMode?'portfolio':purpose});
      const index=new Map(candidates.map(c=>[c.id,c]));
      selected=plan.managers.flatMap(m=>m.accountIds).map(id=>index.get(id));
      holds=plan.holds;reviewRequired=plan.proposedReviewIds.length;if(portfolioMode)reviewBreakdown=plan.proposedReviewBreakdown;
     }
    }
    if(!Array.isArray(selected))throw Error('ACCOUNT_DB_READ_FAILED');
    if(selected.some(c=>String(c.assigned_to||'')!==''))return {status:409,code:'ACCOUNT_ALREADY_ASSIGNED'};
    if(selected.some(c=>STATUS_BLOCKED.has(String(c.status||'').toLowerCase())))return {status:409,code:'ACCOUNT_CONTACT_SUPPRESSED'};
    const at=stamp();
    for(const c of selected){
     const [updated]=await conn.query("UPDATE sbc_customers SET assigned_to=?,updated_at=? WHERE tenant_id=? AND id=? AND (assigned_to IS NULL OR assigned_to='')",[String(target.id),at,x.tenant,String(c.id)]);
     if(updated?.affectedRows!==1)throw Error('ACCOUNT_ASSIGNMENT_READBACK_FAILED');
     const event=eventData(String(c.id),'account_assigned','SBC account assigned to manager',
      {purpose,...(smart?{smartFilters:smart,smartPreviewToken:previewToken}:{}),...(portfolioMode?{ownershipOnly:true}:{}),fromManagerId:'',toManagerId:String(target.id),actorId:String(req.user.id||''),assignedAt:at},x.tenant);
     const [audit]=await conn.query(event.sql,event.params);
     if(audit?.affectedRows!==1)throw Error('ACCOUNT_ASSIGNMENT_AUDIT_UNCONFIRMED');
    }
    if(x.ctx.recoveryRequired())throw Error('MYSQL_RECOVERY_REQUIRED');
    if(batchRequestId&&selected.length){
      const ev=eventData('','am_batch_request_fulfilled','Owner assigned requested lead batch',{requestId:batchRequestId,managerId:String(target.id),assigned:selected.length,actorId:String(req.user.id),fulfilledAt:new Date().toISOString()},x.tenant);
      const [audit]=await conn.query(ev.sql,ev.params);if(audit?.affectedRows!==1)throw Error('BATCH_REQUEST_FULFILLMENT_FAILED');
     }
     return {status:200,holds,reviewRequired,reviewBreakdown,assigned:selected.length,ids:selected.map(c=>String(c.id)),managerId:String(target.id),managerName:String(target.name||target.username||target.id)};
   });
   if(result.status!==200)return fail(res,result.status,result.code);
   const assignedIds=new Set(result.ids);
   for(const c of x.ctx.db?.customers||[]){
    if(assignedIds.has(String(c.id))&&Number(c.tenantId??c.tenant_id)===x.tenant){
     c.assignedTo=result.managerId;c.assignedToName=result.managerName;
    }
   }
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,durable:true,purpose,contactAuthorized:false,reviewRequired:result.reviewRequired,...(portfolioMode?{ownershipOnly:true,salesReady:result.assigned-result.reviewRequired,reviewBreakdown:result.reviewBreakdown}:{}),holds:result.holds,assigned:result.assigned,requested:amount,shortfall:Math.max(0,amount-result.assigned),accountIds:result.ids,managerId:result.managerId,managerName:result.managerName});
  }catch(_){return fail(res,503,'ACCOUNT_ASSIGNMENT_FAILED')}
 });
 app.post('/api/v6606/crm/account-portfolios/:id/transfer',auth,async(req,res)=>{
  const x=context(req,res,true);if(x.denied)return;
  if(req.user.role!=='owner')return fail(res,403,'OWNER_REQUIRED');
  let id,target,expected,reason;
  try{
   id=safeId(req.params.id);target=manager(x.ctx,safeId(req.body?.managerId),x.tenant);
   expected=safeId(req.body?.expectedManagerId);
   reason=String(req.body?.reason||'').trim();
   if(reason.length<12||reason.length>500)throw Error('TRANSFER_REASON_REQUIRED');
   if(expected===String(target.id))throw Error('ACCOUNT_MANAGER_UNCHANGED');
  }catch(e){const code=String(e.message||e);return fail(res,/TENANT_FORBIDDEN/.test(code)?403:400,code)}
  try{
   const result=await withTx(x.ctx,async conn=>{
    const [rows]=await conn.query('SELECT id,assigned_to,status,follow_up,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1 FOR UPDATE',[x.tenant,id]);
    if(!Array.isArray(rows)||rows.length!==1)return {status:404,code:'ACCOUNT_NOT_FOUND'};
    if(String(rows[0].assigned_to||'')!==expected)return {status:409,code:'ACCOUNT_MANAGER_CHANGED'};
    const at=stamp();
    const [updated]=await conn.query('UPDATE sbc_customers SET assigned_to=?,updated_at=? WHERE tenant_id=? AND id=? AND assigned_to=?',[String(target.id),at,x.tenant,id,expected]);
    if(updated?.affectedRows!==1)throw Error('ACCOUNT_TRANSFER_READBACK_FAILED');
    const event=eventData(id,'account_transferred','SBC account manager transferred',
     {fromManagerId:expected,toManagerId:String(target.id),reason,actorId:String(req.user.id||''),transferredAt:at},x.tenant);
    await conn.query(event.sql,event.params);
    return {status:200,managerId:String(target.id),managerName:String(target.name||target.username||target.id)};
   });
   if(result.status!==200)return fail(res,result.status,result.code);
   const c=(x.ctx.db?.customers||[]).find(c=>String(c.id)===id&&Number(c.tenantId??c.tenant_id)===x.tenant);
   if(c){c.assignedTo=result.managerId;c.assignedToName=result.managerName}
   return res.json({ok:true,durable:true,id,managerId:result.managerId,fromManagerId:expected});
  }catch(_){return fail(res,503,'ACCOUNT_TRANSFER_FAILED')}
 });
 // Phase 9 — canonical CRM follow-up date, no second task store.
 const Followup=require('../enterprise/sbc-am-followup-v1.cjs');
 const CallbackWork=require('../enterprise/sbc-callback-coverage-v1.cjs');
 const CallbackNotices=require('../enterprise/sbc-callback-notifications-v1.cjs');
 async function readCallbackRosters(conn,tenant,uid=null){
  const [rows]=await conn.query("SELECT id,tenant_id,meta_json FROM sbc_activities WHERE tenant_id=? AND activity_type=?"+(uid===null?'':" AND JSON_UNQUOTE(JSON_EXTRACT(CASE WHEN JSON_VALID(meta_json) THEN meta_json ELSE '{}' END,'$.managerId'))=?")+" ORDER BY id ASC LIMIT 2001",uid===null?[tenant,'callback_roster_360']:[tenant,'callback_roster_360',uid]);
  return CallbackWork.rosterIndex(rows,tenant);
 }
 app.post('/api/v6606/crm/account-portfolios/callback-schedule',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');const x=context(req,res,true);if(x.denied)return;
  if(req.user.role!=='owner')return fail(res,403,'OWNER_ONLY');
  let uid;try{uid=safeId(req.body?.managerId);manager(x.ctx,uid,x.tenant)}catch{return fail(res,403,'CALLBACK_ROSTER_SCOPE_DENIED')}
  try{
   const result=await withTx(x.ctx,async conn=>{
    const rosters=await readCallbackRosters(conn,x.tenant,uid);let schedule;
    try{schedule=CallbackWork.rosterChange(req.body,rosters.get(uid),Followup.day(Date.now()))}catch(e){return {status:409,code:e.message}}
    if(x.ctx.recoveryRequired())throw Error('CALLBACK_ROSTER_WRITE_LOCKED');
    // A deterministic activity primary key rejects simultaneous writes for the
    // same revision; no schema migration or mutable payroll settings.
    const key='act_'+createHash('sha256').update(JSON.stringify([x.tenant,uid,schedule.effectiveDate,schedule.revision,'callback_roster_360'])).digest('hex').slice(0,32);
    const meta={managerId:uid,...schedule,actorId:String(req.user.id),recordedAt:new Date().toISOString()};
    const [saved]=await conn.query('INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id) VALUES (?,?,?,?,?,?)',[key,'callback_roster_360','Owner recorded future callback schedule',JSON.stringify(meta),stamp(),x.tenant]);
    if(saved?.affectedRows!==1||x.ctx.recoveryRequired())throw Error('CALLBACK_ROSTER_SAVE_FAILED');
    return {status:200,schedule};
   });
   if(result.status!==200)return fail(res,result.status,result.code);
   return res.json({ok:true,durable:true,schedule:result.schedule,compensationChanged:false,contactAuthorized:false});
  }catch(e){return fail(res,e?.code==='ER_DUP_ENTRY'?409:503,e?.code==='ER_DUP_ENTRY'?'CALLBACK_ROSTER_REVISION_CONFLICT':'CALLBACK_ROSTER_SAVE_FAILED')}
 });
 function followupActor(x,req){
  if(req.user.role==='owner')return req.user;
  if(req.user.role!=='account_manager')throw Error('FOLLOWUP_SCOPE_DENIED');
  return manager(x.ctx,String(req.user.id||''),x.tenant);
 }
 app.get('/api/v6606/crm/account-portfolios/followup-queue',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res);if(x.denied)return;
  let actor;try{actor=followupActor(x,req)}catch{return fail(res,403,'FOLLOWUP_SCOPE_DENIED')}
  const uid=actor.role==='owner'?null:String(actor.id);
  let conn;try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query('SELECT id,business_name,status,assigned_to,follow_up,tenant_id,account_notes_json FROM sbc_customers WHERE tenant_id=?'+(uid===null?'':' AND assigned_to=?')+' ORDER BY id ASC LIMIT 5001',uid===null?[x.tenant]:[x.tenant,uid]);
   const rosters=await readCallbackRosters(conn,x.tenant,uid);
   const data=Followup.build({rows,customers:x.ctx.db?.customers,users:x.ctx.db?.users,tenantId:x.tenant,managerId:uid,rosters});
   if(uid!==null){
    const [delegated]=await conn.query("SELECT id,business_name,status,assigned_to,follow_up,tenant_id,account_notes_json FROM sbc_customers WHERE tenant_id=? AND assigned_to<>? AND follow_up IS NOT NULL AND JSON_CONTAINS(JSON_EXTRACT(CASE WHEN JSON_VALID(account_notes_json) THEN account_notes_json ELSE '[]' END,'$[*].callbackWork.delegateId'),JSON_QUOTE(?)) ORDER BY id ASC LIMIT 501",[x.tenant,uid,uid]);
    data.delegatedCallbacks=Followup.delegatedTasks({rows:delegated,customers:x.ctx.db?.customers,users:x.ctx.db?.users,tenantId:x.tenant,actor});
   }
   if(actor.role==='owner'){
    const evidence={users:x.ctx.db?.users||[],timeEntries:x.ctx.db?.settings?.v9?.timeEntries,tenantId:x.tenant};
    data.callbackWorkReview=CallbackWork.workReview({rows,...evidence});
    data.unlinkedCallbackWorkReview=CallbackWork.unlinkedWorkReview({linked:data.callbackWorkReview,...evidence,rosters});
   }
   data.callbackNotifications=await CallbackNotices.receiptView(conn,CallbackNotices.actorView({view:data,actor,users:x.ctx.db?.users,tenantId:x.tenant}),x.tenant);
   return res.json({ok:true,data});
  }catch{return fail(res,503,'FOLLOWUP_QUEUE_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 app.post('/api/v6606/crm/account-portfolios/:id/callback-coverage',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res,true);if(x.denied)return;
  let actor,id;try{actor=followupActor(x,req);id=safeId(req.params.id)}catch{return fail(res,403,'CALLBACK_SCOPE_DENIED')}
  try{
   const result=await withTx(x.ctx,async conn=>{
    const [rows]=await conn.query('SELECT id,assigned_to,status,follow_up,account_notes_json,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1 FOR UPDATE',[x.tenant,id]);
    if(!Array.isArray(rows)||rows.length!==1)return {status:404,code:'ACCOUNT_NOT_FOUND'};
    const row=rows[0],due=Followup.dueDate(row.follow_up);
    if(actor.role!=='owner'&&String(row.assigned_to)!==String(actor.id)&&!CallbackWork.delegation(row,actor,x.tenant,x.ctx.db?.users))return {status:403,code:'CALLBACK_SCOPE_DENIED'};
    const customers=(x.ctx.db?.customers||[]).filter(c=>String(c.id)===id&&Number(c.tenantId??c.tenant_id)===x.tenant);
    // Reuse canonical follow-up eligibility, not a new outbound permission system.
    const rosters=await readCallbackRosters(conn,x.tenant);
    const view=Followup.build({rows,customers,users:x.ctx.db?.users,tenantId:x.tenant,managerId:actor.role==='owner'||String(row.assigned_to)!==String(actor.id)?null:String(actor.id),rosters});
    if(view.items.length!==1||!due)return {status:409,code:'CALLBACK_INTERNAL_REVIEW_REQUIRED'};
    let work;try{work=CallbackWork.transition({row,date:due,brief:view.items[0].callbackBrief,actor,tenantId:x.tenant,body:req.body,users:x.ctx.db.users,timeEntries:x.ctx.db.settings?.v9?.timeEntries,roster:CallbackWork.rosterFor(rosters,String(row.assigned_to||''),due),rosters})}
    catch(e){return {status:e.message==='CALLBACK_SCOPE_DENIED'?403:409,code:String(e.message)};}
    const previous=typeof row.account_notes_json==='string'?JSON.parse(row.account_notes_json):row.account_notes_json||[];
    if(!Array.isArray(previous)||x.ctx.recoveryRequired())throw Error('CALLBACK_WRITE_LOCKED');
    const record={id:'anote_'+randomUUID().replace(/-/g,''),customerId:id,authorId:String(actor.id),authorName:String(actor.name||actor.username||'SBC team').slice(0,160),createdAt:work.recordedAt,note:'Callback coverage: '+work.state,source:'CALLBACK_COVERAGE_360',outcome:'CALLBACK_COVERAGE_RECORDED',callbackWork:work};
    const notes=[record,...previous].slice(0,100);
    const [updated]=await conn.query('UPDATE sbc_customers SET account_notes_json=?,updated_at=? WHERE tenant_id=? AND id=? AND assigned_to=?',[JSON.stringify(notes),stamp(),x.tenant,id,work.managerId]);
    if(updated?.affectedRows!==1)throw Error('CALLBACK_SAVE_FAILED');
    const ev=eventData(id,'callback_coverage_recorded','Callback coverage decision recorded',work,x.tenant);
    const [saved]=await conn.query(ev.sql,ev.params);
    if(saved?.affectedRows!==1||x.ctx.recoveryRequired())throw Error('CALLBACK_SAVE_FAILED');
    return {status:200,work,notes};
   });
   if(result.status!==200)return fail(res,result.status,result.code);
   const cache=(x.ctx.db?.customers||[]).filter(c=>String(c.id)===id&&Number(c.tenantId??c.tenant_id)===x.tenant&&String(c.assignedTo??c.assigned_to??'')===result.work.managerId);
   if(cache.length===1)cache[0].accountNotes=result.notes;
   return res.json({ok:true,durable:true,work:result.work,contactSent:false,paymentInitiated:false});
  }catch{return fail(res,503,'CALLBACK_SAVE_FAILED')}
 });
 app.post('/api/v6606/crm/account-portfolios/:id/follow-up-complete',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res,true);if(x.denied)return;
  let actor,id;try{actor=followupActor(x,req);id=safeId(req.params.id)}catch{return fail(res,403,'FOLLOWUP_SCOPE_DENIED')}
  try{
   const result=await withTx(x.ctx,async conn=>{
    const [rows]=await conn.query('SELECT id,assigned_to,status,follow_up,account_notes_json,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1 FOR UPDATE',[x.tenant,id]);
    if(!Array.isArray(rows)||rows.length!==1)return {status:404,code:'ACCOUNT_NOT_FOUND'};
    const matches=(x.ctx.db?.customers||[]).filter(c=>String(c.id)===id&&Number(c.tenantId??c.tenant_id)===x.tenant);
    let receipt;try{receipt=Followup.completion({row:rows[0],customer:matches.length===1?matches[0]:null,actor,tenantId:x.tenant,body:req.body,users:x.ctx.db?.users})}
    catch(e){return {status:e.message==='FOLLOWUP_SCOPE_DENIED'?403:409,code:String(e.message)};}
    if(x.ctx.recoveryRequired())throw Error('FOLLOWUP_WRITE_LOCKED');
    let oldNotes;try{oldNotes=typeof rows[0].account_notes_json==='string'?JSON.parse(rows[0].account_notes_json):rows[0].account_notes_json||[];}catch{return {status:503,code:'ACCOUNT_NOTES_UNREADABLE'};}
    if(!Array.isArray(oldNotes)||oldNotes.some(n=>!n||typeof n!=='object'))return {status:503,code:'ACCOUNT_NOTES_UNREADABLE'};
    const record={id:'anote_'+randomUUID().replace(/-/g,''),customerId:id,authorId:receipt.actorId,authorName:String(actor.name||actor.username||'SBC team').slice(0,160),createdAt:receipt.completedAt,note:'Follow-up resolved ('+receipt.previousDate+'): '+receipt.note,source:'FOLLOWUP_COMPLETION',outcome:'FOLLOW_UP_COMPLETED',callbackCompletedBy:receipt.callbackCompletedBy,assignedManagerId:receipt.assignedManagerId,callbackWork:receipt.callbackWork};
    const notes=[record,...oldNotes].slice(0,100);
    const [updated]=await conn.query('UPDATE sbc_customers SET account_notes_json=?,status=?,follow_up=?,updated_at=? WHERE tenant_id=? AND id=? AND assigned_to=?',[JSON.stringify(notes),rows[0].status,null,stamp(),x.tenant,id,receipt.managerId]);
    if(updated?.affectedRows!==1)throw Error('FOLLOWUP_SAVE_FAILED');
    const ev=eventData(id,'account_follow_up_completed','Account follow-up resolved by authorized human',receipt,x.tenant);
    const [saved]=await conn.query(ev.sql,ev.params);
    if(saved?.affectedRows!==1||x.ctx.recoveryRequired())throw Error('FOLLOWUP_SAVE_FAILED');
    return {status:200,receipt,notes};
   });
   if(result.status!==200)return fail(res,result.status,result.code);
   const cache=(x.ctx.db?.customers||[]).filter(c=>String(c.id)===id&&Number(c.tenantId??c.tenant_id)===x.tenant&&String(c.assignedTo??c.assigned_to??'')===result.receipt.managerId);
   if(cache.length===1){cache[0].followUp=null;cache[0].followUpAt=null;cache[0].accountNotes=result.notes;}
   return res.json({ok:true,durable:true,id,followUp:null,...result.receipt});
  }catch{return fail(res,503,'FOLLOWUP_SAVE_FAILED')}
 });
 app.post('/api/v6606/crm/account-portfolios/:id/follow-up',auth,async(req,res)=>{
  const x=context(req,res,true);if(x.denied)return;
  let id,dueDate,purpose;
  try{
   id=safeId(req.params.id);dueDate=validateDueDate(req.body?.dueDate);
   purpose=String(req.body?.purpose||'').trim();
   if(purpose.length<12||purpose.length>500)throw Error('FOLLOW_UP_PURPOSE_REQUIRED');
  }catch(e){return fail(res,400,String(e.message||e))}
  try{
   const result=await withTx(x.ctx,async conn=>{
    const [rows]=await conn.query('SELECT id,assigned_to,status,follow_up,account_notes_json,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1 FOR UPDATE',[x.tenant,id]);
    if(!Array.isArray(rows)||rows.length!==1)return {status:404,code:'ACCOUNT_NOT_FOUND'};
    const c=rows[0],assigned=String(c.assigned_to||'');
    if(req.user.role!=='owner'&&assigned!==String(req.user.id||''))return {status:403,code:'ACCOUNT_NOT_ASSIGNED'};
    if(STATUS_BLOCKED.has(String(c.status||'').toLowerCase()))return {status:409,code:'ACCOUNT_CONTACT_SUPPRESSED'};
    const cached=(x.ctx.db?.customers||[]).find(z=>String(z.id)===id&&Number(z.tenantId??z.tenant_id)===x.tenant);
    if(cached&&(cached.doNotContact||cached.salesSuppressed||cached.doNotCall))return {status:409,code:'ACCOUNT_CONTACT_SUPPRESSED'};
    let previous;try{previous=typeof c.account_notes_json==='string'?JSON.parse(c.account_notes_json):c.account_notes_json||[];}catch{return {status:503,code:'ACCOUNT_NOTES_UNREADABLE'};}
    if(!Array.isArray(previous)||previous.some(n=>!n||typeof n!=='object'))return {status:503,code:'ACCOUNT_NOTES_UNREADABLE'};
    const at=stamp(),record={id:'anote_'+randomUUID().replace(/-/g,''),customerId:id,authorId:String(req.user.id||''),authorName:String(req.user.name||req.user.username||'SBC team').slice(0,160),createdAt:new Date().toISOString(),note:purpose,followUp:dueDate,source:'FOLLOWUP_SCHEDULE',outcome:'FOLLOW_UP_SCHEDULED'};
    const notes=[record,...previous].slice(0,100);
    const [updated]=await conn.query('UPDATE sbc_customers SET account_notes_json=?,status=?,follow_up=?,updated_at=? WHERE tenant_id=? AND id=? AND assigned_to=?',[JSON.stringify(notes),c.status,dueDate,at,x.tenant,id,assigned]);
    if(updated?.affectedRows!==1)throw Error('FOLLOW_UP_SAVE_FAILED');
    const event=eventData(id,'account_follow_up_scheduled','Account manager scheduled a follow-up',
      {dueDate,purpose,assignedTo:assigned,actorId:String(req.user.id||''),scheduledAt:at},x.tenant);
    await conn.query(event.sql,event.params);
    return {status:200,assignedTo:assigned,notes};
   });
   if(result.status!==200)return fail(res,result.status,result.code);
   const c=(x.ctx.db?.customers||[]).find(z=>String(z.id)===id&&Number(z.tenantId??z.tenant_id)===x.tenant);
   if(c){c.followUp=dueDate;c.followUpAt=dueDate;c.accountNotes=result.notes}
   return res.json({ok:true,durable:true,id,followUp:dueDate,purpose,assignedTo:result.assignedTo,contactSent:false});
  }catch(_){return fail(res,503,'FOLLOW_UP_SAVE_FAILED')}
 });
 app.get('/api/v6606/crm/account-portfolios/:id/history',auth,async(req,res)=>{
  const x=context(req,res);
  if(x.denied)return;
  let id;try{id=safeId(req.params.id)}catch(e){return fail(res,400,String(e.message||e))}
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query('SELECT id,assigned_to,status,follow_up,account_notes_json,tenant_id,business_name,contact_name,email,phone,website,industry,address,notes,source,website_status,lead_intelligence_json FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1',[x.tenant,id]);
   if(!Array.isArray(rows)||rows.length!==1)return fail(res,404,'ACCOUNT_NOT_FOUND');
   const c=rows[0];
   if(req.user.role!=='owner'&&String(c.assigned_to||'')!==String(req.user.id||''))return fail(res,403,'ACCOUNT_NOT_ASSIGNED');
   let notes;
   try{notes=c.account_notes_json?JSON.parse(c.account_notes_json):[]}
   catch(_){return fail(res,503,'ACCOUNT_NOTES_UNREADABLE')}
   if(!Array.isArray(notes))return fail(res,503,'ACCOUNT_NOTES_UNREADABLE');
   let research={};
   if(['owner','account_manager'].includes(req.user.role)){
    let intelligence={};try{const raw=typeof c.lead_intelligence_json==='string'?JSON.parse(c.lead_intelligence_json):c.lead_intelligence_json;if(raw&&typeof raw==='object'&&!Array.isArray(raw))intelligence=raw;}catch{}
    const brief=intelligence.researchBrief&&typeof intelligence.researchBrief==='object'?intelligence.researchBrief:{};
    const website=String(c.website||'').trim(),status=String(c.website_status||'').trim();
    const websiteAssessment=website?'recorded_website':brief.websitePresence==='not_found'?'research_reported_not_found':'unverified';
    let googleBusinessUrl='';try{const u=new URL(String(brief.googleBusinessUrl||''));if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&((['www.google.com','google.com'].includes(u.hostname)&&u.pathname.startsWith('/maps'))||u.hostname==='maps.google.com'||u.hostname==='maps.app.goo.gl'))googleBusinessUrl=u.href.slice(0,1000);}catch{}
    research={research:{source:String(c.source||'').slice(0,160),notes:String(c.notes||'').slice(0,5000),
     sourceNotes:String(intelligence.sourceResearchNotes||'').slice(0,2000),verificationNotes:String(intelligence.verificationNotes||'').slice(0,2000),
     websiteAssessment,recordedWebsiteStatus:status.slice(0,120),googleBusinessUrl,
     googleBusinessPresence:['found','not_found'].includes(brief.googleBusinessPresence)?brief.googleBusinessPresence:'unverified',
     bookingPlatform:typeof intelligence.bookingPlatform==='string'?intelligence.bookingPlatform.trim().slice(0,120):'',
     opportunityType:typeof intelligence.opportunityType==='string'?intelligence.opportunityType.trim().slice(0,120):'',
     evidenceDate:String(brief.checkedAt||brief.evidenceDate||'').slice(0,50)}};
   }
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,id,assignedTo:String(c.assigned_to||''),status:String(c.status||''),
    followUp:c.follow_up||null,...(['owner','account_manager'].includes(req.user.role)?{callbackBrief:Followup.lastCallbackBrief(c,Followup.dueDate(c.follow_up))}:{}),...research,
    ...(['owner','account_manager'].includes(req.user.role)?{profile:{businessName:String(c.business_name||'').slice(0,220),contactName:String(c.contact_name||'').slice(0,200),email:String(c.email||'').slice(0,320),phone:String(c.phone||'').slice(0,80),website:String(c.website||'').slice(0,500),industry:String(c.industry||'').slice(0,160),address:String(c.address||'').slice(0,500)}}:{}),
    notes:notes.filter(n=>n&&typeof n==='object').slice(0,25).map(n=>({
      id:String(n.id||''),authorName:String(n.authorName||'SBC team').slice(0,160),
      createdAt:String(n.createdAt||'').slice(0,45),note:String(n.note||'').slice(0,3000),outcome:String(n.outcome||'').slice(0,60)
    }))});
  }catch(_){return fail(res,503,'ACCOUNT_HISTORY_UNAVAILABLE')}
  finally{try{conn?.release()}catch(_){}}
 });
 app.post('/api/v6606/crm/account-portfolios/:id/note',auth,async(req,res)=>{
  const x=context(req,res,true);if(x.denied)return;
  let id,note;
  try{
   id=safeId(req.params.id);
   if(typeof req.body?.note!=='string')throw Error('ACCOUNT_NOTE_REQUIRED');
   note=req.body.note.trim();
   if(note.length<12||note.length>3000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note))
    throw Error('ACCOUNT_NOTE_INVALID');
  }catch(e){return fail(res,400,String(e.message||e))}
  try{
   const result=await withTx(x.ctx,async conn=>{
    const [records]=await conn.query('SELECT id,assigned_to,status,follow_up,account_notes_json,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1 FOR UPDATE',[x.tenant,id]);
    if(!Array.isArray(records)||records.length!==1)return {status:404,code:'ACCOUNT_NOT_FOUND'};
    const assigned=String(records[0].assigned_to||'');
    if(req.user.role!=='owner'&&assigned!==String(req.user.id||''))return {status:403,code:'ACCOUNT_NOT_ASSIGNED'};
    let previous;
    try{previous=records[0].account_notes_json?JSON.parse(records[0].account_notes_json):[]}
    catch(_){throw Error('ACCOUNT_NOTES_UNREADABLE')}
    if(!Array.isArray(previous)||previous.some(x=>!x||typeof x!=='object'))throw Error('ACCOUNT_NOTES_UNREADABLE');
    const createdAt=new Date().toISOString();
    const record={
      id:'anote_'+randomUUID().replace(/-/g,''),customerId:id,
      authorId:String(req.user.id||''),authorName:String(req.user.name||req.user.username||'SBC Account Manager').slice(0,160),
      note,createdAt
    };
    const notes=[record,...previous].slice(0,100),at=stamp();
    const [saved]=await conn.query('UPDATE sbc_customers SET account_notes_json=?,updated_at=? WHERE tenant_id=? AND id=? AND assigned_to=?',[JSON.stringify(notes),at,x.tenant,id,assigned]);
    if(saved?.affectedRows!==1)throw Error('ACCOUNT_NOTE_NOT_PERSISTED');
    const ev=eventData(id,'account_note','Account manager recorded an account interaction',
      {noteId:record.id,actorId:record.authorId,assignedTo:assigned,createdAt},x.tenant);
    await conn.query(ev.sql,ev.params);
    return {status:200,record,notes};
   });
   if(result.status!==200)return fail(res,result.status,result.code);
   const c=(x.ctx.db?.customers||[]).find(c=>String(c.id)===id&&Number(c.tenantId??c.tenant_id)===x.tenant);
   if(c)c.accountNotes=result.notes;
   return res.json({ok:true,durable:true,id,note:result.record,contactSent:false});
  }catch(_){return fail(res,503,'ACCOUNT_NOTE_SAVE_FAILED')}
 });

 // Owner or assigned manager may record qualification, not fabricate quotes or payment.
 app.post('/api/v6606/crm/account-portfolios/:id/stage',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res,true);if(x.denied)return;
  if(!['owner','account_manager'].includes(req.user.role)||req.user.active===false)return fail(res,403,'ACCOUNT_MANAGER_ROLE_REQUIRED');
  const stages=new Set(['Lead','Prospect','Contacted','Qualified','Interested','Follow Up']);
  let id,requestId,expectedStatus,stage,note,fingerprint;
  try{
   id=safeId(req.params.id);requestId=String(req.body?.requestId||'');
   expectedStatus=String(req.body?.expectedStatus||'');stage=String(req.body?.stage||'');
   if(!/^sbc-stage-[a-f0-9]{32}$/.test(requestId)||!stages.has(stage)||expectedStatus.length>60||!expectedStatus||stage===expectedStatus)throw Error('ACCOUNT_STAGE_INVALID');
   if(typeof req.body?.note!=='string')throw Error('ACCOUNT_NOTE_REQUIRED');
   note=req.body.note.trim();if(note.length<12||note.length>1000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note))throw Error('ACCOUNT_NOTE_INVALID');
   fingerprint=createHash('sha256').update(JSON.stringify([expectedStatus,stage,note])).digest('hex');
  }catch(e){return fail(res,400,String(e.message||e))}
  try{
   const result=await withTx(x.ctx,async conn=>{
    const [rows]=await conn.query('SELECT id,assigned_to,status,follow_up,account_notes_json,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1 FOR UPDATE',[x.tenant,id]);
    if(!Array.isArray(rows)||rows.length!==1)return {status:404,code:'ACCOUNT_NOT_FOUND'};
    const row=rows[0],actor=String(req.user.id||''),assigned=String(row.assigned_to||'');
    if(req.user.role!=='owner'&&(!(x.ctx.db?.users||[]).some(u=>String(u.id)===actor&&Number(u.tenantId??u.tenant_id)===x.tenant&&u.role==='account_manager'&&u.active!==false)||assigned!==actor))return {status:403,code:'ACCOUNT_NOT_ASSIGNED'};
    let previous;try{previous=row.account_notes_json?JSON.parse(row.account_notes_json):[]}catch{return {status:503,code:'ACCOUNT_NOTES_UNREADABLE'}}
    if(!Array.isArray(previous)||previous.some(n=>!n||typeof n!=='object'))return {status:503,code:'ACCOUNT_NOTES_UNREADABLE'};
    const prior=previous.find(n=>n.requestId===requestId);
    if(prior){if(prior.fingerprint!==fingerprint)return {status:409,code:'ACCOUNT_STAGE_IDEMPOTENCY_CONFLICT'};return {status:200,readOnly:true,duplicate:true,stage:String(row.status||'')};}
    const cached=(x.ctx.db?.customers||[]).find(z=>String(z.id)===id&&Number(z.tenantId??z.tenant_id)===x.tenant);
    if(!stages.has(String(row.status||''))||cached?.doNotContact===true||cached?.doNotCall===true||cached?.salesSuppressed===true)return {status:409,code:'ACCOUNT_STAGE_RESTRICTED'};
    if(String(row.status)!==expectedStatus)return {status:409,code:'ACCOUNT_STAGE_CHANGED'};
    if(stage==='Follow Up'&&!row.follow_up)return {status:409,code:'ACCOUNT_FOLLOW_UP_DATE_REQUIRED'};
    const createdAt=new Date().toISOString(),record={id:'anote_'+randomUUID().replace(/-/g,''),customerId:id,requestId,fingerprint,authorId:actor,authorName:String(req.user.name||req.user.username||'SBC Account Manager').slice(0,160),createdAt,note:'Stage: '+expectedStatus+' → '+stage+' · '+note,source:'MANUAL_STAGE_REVIEW'};
    const notes=[record,...previous].slice(0,100);
    const [saved]=await conn.query('UPDATE sbc_customers SET account_notes_json=?,status=?,follow_up=?,updated_at=? WHERE tenant_id=? AND id=? AND assigned_to=?',[JSON.stringify(notes),stage,row.follow_up||null,stamp(),x.tenant,id,assigned]);
    if(saved?.affectedRows!==1)throw Error('ACCOUNT_STAGE_NOT_PERSISTED');
    const event=eventData(id,'account_stage_review','Account qualification stage updated',{requestId,from:expectedStatus,to:stage,actorId:actor,assignedTo:assigned,createdAt},x.tenant);await conn.query(event.sql,event.params);
    return {status:200,duplicate:false,stage,notes};
   });
   if(result.status!==200)return fail(res,result.status,result.code);
   if(!result.duplicate){const cached=(x.ctx.db?.customers||[]).find(z=>String(z.id)===id&&Number(z.tenantId??z.tenant_id)===x.tenant);if(cached){cached.status=result.stage;cached.accountNotes=result.notes;}}
   return res.json({ok:true,durable:true,id,stage:result.stage,duplicate:result.duplicate,contactSent:false,paymentChanged:false});
  }catch{return fail(res,503,'ACCOUNT_STAGE_SAVE_FAILED')}
 });

 // V7 one-step account outcome: owner or *currently assigned* Account Manager.
 // This records a manually reported interaction. It does not dial, text, email,
 // create a quote, change social permissions, or automatically contact customers.
 app.post('/api/v6606/crm/account-portfolios/:id/interaction',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  const x=context(req,res,true);if(x.denied)return;
  if(!['owner','account_manager'].includes(req.user.role)||req.user.active===false)
   return fail(res,403,'ACCOUNT_MANAGER_ROLE_REQUIRED');
  let id,requestId,outcome,note,dueDate=null,fingerprint,callbackBrief=null;
  try{
   id=safeId(req.params.id);
   requestId=String(req.body?.requestId||'');
   if(!/^sbc-action-[a-f0-9]{32}$/.test(requestId))throw Error('ACCOUNT_INTERACTION_REQUEST_INVALID');
   outcome=String(req.body?.outcome||'');
   if(!['CONNECTED','NO_ANSWER','LEFT_MESSAGE','NOT_INTERESTED','FOLLOW_UP_REQUESTED','BAD_NUMBER','DO_NOT_CONTACT'].includes(outcome))
    throw Error('ACCOUNT_OUTCOME_INVALID');
   if(typeof req.body?.note!=='string')throw Error('ACCOUNT_INTERACTION_NOTE_REQUIRED');
   note=req.body.note.trim();
   if(!note.length||note.length>1000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note))
    throw Error('ACCOUNT_INTERACTION_NOTE_INVALID');
   if(req.body?.dueDate!==undefined&&req.body?.dueDate!==null&&req.body?.dueDate!==''){
    if(!['CONNECTED','FOLLOW_UP_REQUESTED'].includes(outcome))throw Error('ACCOUNT_OUTCOME_DATE_FORBIDDEN');
    dueDate=validateDueDate(req.body.dueDate);
   }
   if(outcome==='FOLLOW_UP_REQUESTED'&&!dueDate)throw Error('ACCOUNT_FOLLOW_UP_DATE_REQUIRED');
   if(req.body.callbackBrief!=null){if(outcome!=='FOLLOW_UP_REQUESTED'||!dueDate)throw Error('CALLBACK_BRIEF_INVALID');callbackBrief=Followup.callbackBrief(req.body.callbackBrief,dueDate);}
   fingerprint=createHash('sha256').update(JSON.stringify(callbackBrief?[outcome,note,dueDate,callbackBrief]:[outcome,note,dueDate])).digest('hex');
  }catch(error){return fail(res,400,String(error.message||error))}
  try{
   const result=await withTx(x.ctx,async conn=>{
    const [records]=await conn.query(
     'SELECT id,assigned_to,status,follow_up,account_notes_json,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1 FOR UPDATE',
     [x.tenant,id]);
    if(!Array.isArray(records)||records.length!==1)return {status:404,code:'ACCOUNT_NOT_FOUND'};
    const c=records[0],assigned=String(c.assigned_to||''),actor=String(req.user.id||'');
    if(req.user.role!=='owner'){
     const worker=(x.ctx.db?.users||[]).find(u=>String(u.id)===actor&&
      Number(u.tenantId??u.tenant_id)===x.tenant&&u.role==='account_manager'&&u.active!==false);
     if(!worker||assigned!==actor)return {status:403,code:'ACCOUNT_NOT_ASSIGNED'};
    }
    let previous;
    try{previous=c.account_notes_json?JSON.parse(c.account_notes_json):[]}
    catch{return {status:503,code:'ACCOUNT_NOTES_UNREADABLE'}}
    if(!Array.isArray(previous)||previous.some(n=>!n||typeof n!=='object'))
     return {status:503,code:'ACCOUNT_NOTES_UNREADABLE'};
    const prior=previous.find(n=>n.requestId===requestId);
    if(prior){
     if(prior.fingerprint!==fingerprint)return {status:409,code:'ACCOUNT_INTERACTION_IDEMPOTENCY_CONFLICT'};
     return {status:200,readOnly:true,duplicate:true,outcome:prior.outcome,accountStatus:String(c.status||''),
      followUp:c.follow_up||null,recordedAt:prior.createdAt,researchRequired:prior.outcome==='BAD_NUMBER'};
    }
    const cached=(x.ctx.db?.customers||[]).find(z=>String(z.id)===id&&
     Number(z.tenantId??z.tenant_id)===x.tenant);
    if(STATUS_BLOCKED.has(String(c.status||'').trim().toLowerCase())||
     cached?.doNotContact===true||cached?.doNotCall===true||cached?.salesSuppressed===true)
     return {status:409,code:'ACCOUNT_CONTACT_SUPPRESSED'};
    const nextStatus=outcome==='DO_NOT_CONTACT'?'Do Not Call':
     outcome==='BAD_NUMBER'?'Bad Number':outcome==='NOT_INTERESTED'?'Not Interested':String(c.status||'');
    const nextDue=['DO_NOT_CONTACT','BAD_NUMBER','NOT_INTERESTED'].includes(outcome)?null:(dueDate||c.follow_up||null);
    const now=new Date(),createdAt=now.toISOString();
    const retryNotBefore=outcome==='BAD_NUMBER'?new Date(now.getTime()+15*86400000).toISOString().slice(0,10):null;
    const record={id:'anote_'+randomUUID().replace(/-/g,''),customerId:id,
     requestId,fingerprint,outcome,createdAt,authorId:actor,
     authorName:String(req.user.name||req.user.username||'SBC Account Manager').slice(0,160),
     note,followUp:dueDate,retryNotBefore,...(callbackBrief?{callbackBrief}:{}),source:'MANUAL_MANAGER_REPORTED'};
    const notes=[record,...previous].slice(0,100),at=stamp();
    const [saved]=await conn.query(
     'UPDATE sbc_customers SET account_notes_json=?,status=?,follow_up=?,updated_at=? WHERE tenant_id=? AND id=? AND assigned_to=?',
     [JSON.stringify(notes),nextStatus,nextDue,at,x.tenant,id,assigned]);
    if(saved?.affectedRows!==1)throw Error('ACCOUNT_INTERACTION_NOT_PERSISTED');
    const activity=eventData(id,'account_manual_interaction','Account Manager manually recorded interaction outcome',
     {requestId,recordId:record.id,outcome,followUp:dueDate,assignedTo:assigned,
      actorId:actor,createdAt,retryNotBefore,...(callbackBrief?{callbackBrief}:{}),manualEntry:true,contactSent:false,phoneCallPlaced:false},
     x.tenant);
    await conn.query(activity.sql,activity.params);
    return {status:200,duplicate:false,record,notes,outcome,accountStatus:nextStatus,
     followUp:nextDue,recordedAt:createdAt,researchRequired:outcome==='BAD_NUMBER',retryNotBefore};
   });
   if(result.status!==200)return fail(res,result.status,result.code);
   if(!result.duplicate){
    const cached=(x.ctx.db?.customers||[]).find(c=>String(c.id)===id&&
     Number(c.tenantId??c.tenant_id)===x.tenant);
    if(cached){
     cached.status=result.accountStatus;cached.followUp=result.followUp;cached.followUpAt=result.followUp;
     cached.accountNotes=result.notes;
     if(result.outcome==='DO_NOT_CONTACT')cached.doNotContact=true;
     if(result.outcome==='BAD_NUMBER')cached.salesSuppressed=true;
    }
   }
   return res.json({ok:true,durable:true,duplicate:result.duplicate,id,
    outcome:result.outcome,status:result.accountStatus,followUp:result.followUp,recordedAt:result.recordedAt,
    researchRequired:result.researchRequired,retryNotBefore:result.retryNotBefore||null,
    contactSent:false,phoneCallPlaced:false,autoRetryScheduled:false});
  }catch{return fail(res,503,'ACCOUNT_INTERACTION_SAVE_FAILED')}
 });

}
module.exports=register;
module.exports.planAllocation=planAllocation;
module.exports.queueEvidence=queueEvidence;
module.exports.replenishmentPlan=replenishmentPlan;
module.exports.portfolioSupply=portfolioSupply;

module.exports.portfolioActivity=portfolioActivity;
