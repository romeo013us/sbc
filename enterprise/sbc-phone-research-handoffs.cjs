'use strict';
// Internal research tasks only. Never changes CRM assignment, phone or contact permission.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {phone}=require('./sbc-call-command-voice-preflight-v2.cjs');
const {planPhoneRecovery}=require('./sbc-workstation-watchdog.cjs');
const {isSuppressed}=require('./sbc-call-command-live-v3.cjs');
const scope=(x,t)=>x&&Number(x.tenantId??x.tenant_id)===t&&!(x.tenantId!=null&&x.tenant_id!=null&&Number(x.tenantId)!==Number(x.tenant_id));
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,80}$/.test(x);
const active=(u,now)=>u.active!==false&&(!u.expiresAt||(Number.isFinite(Date.parse(u.expiresAt))&&Date.parse(u.expiresAt)>now));
const eligibleStatus=x=>['new','lead','prospect','qualified','contacted','customer'].includes(String(x||'').trim().toLowerCase());
// One lookup per record. Ambiguous identities stay unusable rather than
// silently picking the first or last match. Rebuild after each durable read.
function uniqueById(rows,accept=()=>true){
 const index=new Map();
 for(const row of rows){
  if(!accept(row))continue;
  const raw=row?.id;
  if(raw==null||raw==='')continue;
  const id=String(raw);
  index.set(id,index.has(id)?null:row);
 }
 return index;
}
function plan({tenant,rows,customers,users,researcherId,now=Date.now()}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Array.isArray(rows)||rows.length>5000||!Array.isArray(customers)||!Array.isArray(users)||!Number.isFinite(now)||rows.some(r=>Number(r.tenant_id)!==tenant||!validId(r.id)||!validId(r.assigned_to))||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const byUser=uniqueById(users);
 const staff=users.filter(u=>scope(u,tenant)&&active(u,now)&&validId(u.id)&&byUser.get(u.id)===u);
 const byCustomer=uniqueById(customers,c=>scope(c,tenant));
 const researchers=staff.filter(u=>u.role==='lead_researcher'&&(!researcherId||u.id===researcherId));
 const assignee=researchers.length===1?{id:researchers[0].id,name:String(researchers[0].name||researchers[0].username||'Lead Researcher').slice(0,100)}:null;
 const managers=new Set(staff.filter(u=>u.role==='account_manager').map(u=>u.id));
 const assigned=rows.filter(r=>managers.has(r.assigned_to));
 const parity=planPhoneRecovery({tenant,rows:assigned,customers});
 const state=new Map(parity.accounts.map(a=>[a.id,a.status]));
 const aligned=new Set(assigned.filter(r=>state.get(r.id)==='ALIGNED'&&phone(r.phone)).map(r=>r.assigned_to));
 let systemHeld=0;const candidates=[];
 for(const r of assigned){
  if(!['RESEARCH_REQUIRED','INVALID_SQL_PHONE'].includes(state.get(r.id))||!eligibleStatus(r.status))continue;
  const c=byCustomer.get(r.id),raw=String(r.phone??'').trim();
  if(!c||isSuppressed(c,c)||c.emailOptOut||c.smsOptOut||c.sbcSmsOptOut||c._recoveryProjection||c.test||c.isTestRecord||phone(raw)||String(c.phone??'').trim()!==raw)continue;
  if(!aligned.has(r.assigned_to)){systemHeld++;continue;}
  candidates.push({id:r.id,managerId:r.assigned_to,name:String(c.businessName||'').trim().slice(0,180)});
 }
 return {assignee,candidates,systemHeld};
}
const key=(tenant,id)=>'phone_research_'+createHash('sha256').update(JSON.stringify([tenant,id])).digest('hex');
// Manual and worksheet handoffs may use historical IDs. A customer has only
// one research lane, and a divergent snapshot cannot safely be saved.
function legacyHandoffs(tasks,tenant){
 const index=new Map();
 for(const t of tasks){
  if(!scope(t,tenant)||t.phoneResearchHandoff!==true||!validId(t.customerId)||t.id===key(tenant,t.customerId))continue;
  const list=index.get(t.customerId)||[];
  list.push(t);index.set(t.customerId,list);
 }
 return index;
}
function assertLegacyParity(local,durable){
 for(const id of new Set([...local.keys(),...durable.keys()])){
  const a=local.get(id)||[],b=durable.get(id)||[];
  if(a.length!==1||b.length!==1||!isDeepStrictEqual(JSON.parse(JSON.stringify(a[0])),b[0]))throw Error('RESEARCH_TASK_CONFLICT');
 }
}
const open=t=>['open','pending','in progress','blocked','overdue'].includes(String(t.status||'').toLowerCase());
function taskEvidence(index,tenant,id,customerId){
 if(!index.has(id))return null;
 const t=index.get(id);
 if(!scope(t,tenant)||t.customerId!==customerId||t.type!=='Research'||t.phoneResearchHandoff!==true||t.contactAuthorized!==false)throw Error('RESEARCH_TASK_CONFLICT');
 // A completed owner import occupies the same deterministic slot. It can
 // only suppress a duplicate assignment, never grant approval or count as open.
 if(t.createdBy!=='sbc-phone-research-automation'&&!(
  t.researchImportSource==='OWNER_STAGED_WORKSHEET_V1'&&validId(t.createdBy)&&
  t.status==='Completed'&&t.completionBasis==='research_evidence_owner_review'&&
  t.researchEvidence?.ownerReviewRequired===true&&t.researchEvidence?.contactAuthorized===false
 ))throw Error('RESEARCH_TASK_CONFLICT');
 return t;
}
async function cycle({pool,tenant,getDb,canWrite,serialize,save,researcherId,clock=Date.now,limit=20}){
 const gate=()=>{if(!Number.isSafeInteger(tenant)||tenant<1||typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};
 gate();if(typeof serialize!=='function'||typeof save!=='function'||typeof getDb!=='function'||!Number.isSafeInteger(limit)||limit<1||limit>20)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 return serialize(async()=>{
  gate();const db=getDb();if(!Array.isArray(db?.tasks))throw Error('AGENT_EVIDENCE_UNVERIFIED');
  const readTasks=async()=>{gate();const [rows]=await pool.query("SELECT JSON_EXTRACT(payload,'$.tasks') AS tasks FROM sbc_workspace WHERE id=1 LIMIT 2");gate();if(rows?.length!==1)throw Error('RESEARCH_TASK_READBACK_FAILED');const tasks=typeof rows[0].tasks==='string'?JSON.parse(rows[0].tasks):rows[0].tasks;if(!Array.isArray(tasks))throw Error('RESEARCH_TASK_READBACK_FAILED');return {byId:uniqueById(tasks),legacy:legacyHandoffs(tasks,tenant)};};
  const [rows]=await pool.query("SELECT id,tenant_id,assigned_to,status,phone FROM sbc_customers WHERE tenant_id=? AND TRIM(COALESCE(assigned_to,''))<>'' AND COALESCE(status,'')<>'Deleted' ORDER BY id LIMIT 5001",[tenant]);
  gate();const p=plan({tenant,rows,customers:db.customers,users:db.users,researcherId,now:clock()});
  if(!p.candidates.length)return {created:0,eligible:0,held:p.systemHeld,remaining:0,existing:0,systemHeld:p.systemHeld,externalCalls:0};
  const persisted=await readTasks(),localById=uniqueById(db.tasks),legacy=legacyHandoffs(db.tasks,tenant);
  assertLegacyParity(legacy,persisted.legacy);
  let held=p.systemHeld,remaining=0,existing=0;const created=[];
  for(const candidate of p.candidates){
   const id=key(tenant,candidate.id),local=taskEvidence(localById,tenant,id,candidate.id),stored=taskEvidence(persisted.byId,tenant,id,candidate.id);
   if(legacy.has(candidate.id)){held++;continue;}
   if(local||stored){
    if(local&&stored&&local.status===stored.status&&local.assignedTo===stored.assignedTo&&open(local)&&p.assignee&&local.assignedTo===p.assignee.id)existing++;else held++;
    continue;
   }
   if(!p.assignee||!candidate.name){held++;continue;}
   if(created.length>=limit){remaining++;continue;}
   const stamp=new Date(clock()).toISOString();
   created.push({id,tenantId:tenant,customerId:candidate.id,customerName:candidate.name,title:'Verify business phone · '+candidate.name,dueAt:new Date(clock()+86400000).toISOString(),type:'Research',priority:'High',status:'Open',notes:'Both assigned CRM sources agree on a missing or invalid phone field. Verify the public business phone from the official business website or business listing; record evidence URL and the date checked. If no reliable number exists, report that result. Do not call, message, overwrite CRM, change assignment or infer consent. Submit evidence for owner review.',assignedTo:p.assignee.id,assignedToName:p.assignee.name,createdBy:'sbc-phone-research-automation',createdAt:stamp,updatedAt:stamp,phoneResearchHandoff:true,contactAuthorized:false});
  }
  if(created.length){
   gate();if(getDb()!==db)throw Error('AGENT_EVIDENCE_UNVERIFIED');
   // Recheck live relational and cached state immediately before committing workspace tasks.
   const [freshRows]=await pool.query("SELECT id,tenant_id,assigned_to,status,phone FROM sbc_customers WHERE tenant_id=? AND TRIM(COALESCE(assigned_to,''))<>'' AND COALESCE(status,'')<>'Deleted' ORDER BY id LIMIT 5001",[tenant]);
   const fresh=plan({tenant,rows:freshRows,customers:db.customers,users:db.users,researcherId,now:clock()});
   const valid=new Map(fresh.candidates.map(x=>[x.id,x])),original=new Map(p.candidates.map(x=>[x.id,x])),currentTasks=uniqueById(db.tasks);
   if(getDb()!==db||fresh.assignee?.id!==p.assignee.id||created.some(t=>valid.get(t.customerId)?.name!==t.customerName||valid.get(t.customerId)?.managerId!==original.get(t.customerId)?.managerId||currentTasks.has(t.id)))throw Error('RESEARCH_SOURCE_CHANGED');
   const currentLegacy=legacyHandoffs(db.tasks,tenant);
   assertLegacyParity(currentLegacy,persisted.legacy);
   if(created.some(t=>currentLegacy.has(t.customerId)))throw Error('RESEARCH_SOURCE_CHANGED');
   gate();db.tasks.unshift(...created);
   try{
    const result=await save();if(result?.skipped===true||result?.ok===false||result?.persisted===false)throw Error('RESEARCH_TASK_SAVE_UNVERIFIED');
    const verified=await readTasks();
    assertLegacyParity(legacyHandoffs(db.tasks,tenant),verified.legacy);
    for(const t of created){const v=taskEvidence(verified.byId,tenant,t.id,t.customerId);if(getDb()!==db||!v||v.assignedTo!==t.assignedTo||v.status!=='Open')throw Error('RESEARCH_TASK_READBACK_FAILED');}
   }catch(e){
    // Do not erase an uncertain committed task from memory: hold the lane and
    // compare the durable snapshot on the next sweep. Never invent a second ID.
    throw e;
   }
  }
  return {created:created.length,eligible:p.candidates.length,held,remaining,existing,systemHeld:p.systemHeld,externalCalls:0};
 });
}

// Owner-approved backlog planning is separate from the autonomous AM parity lane.
// Every row must match the cached record; any prior handoff (including completed)
// is retained rather than silently creating another assignment.
function planOwnerBacklog({tenant,rows,customers,tasks,persistedTasks,managerId=null}){
 if(managerId!==null&&!validId(managerId))throw Error('RESEARCH_BACKLOG_UNVERIFIED');
 if(!Number.isSafeInteger(tenant)||tenant<1||![rows,customers,tasks,persistedTasks].every(Array.isArray)||rows.length>5000||rows.some(r=>Number(r.tenant_id)!==tenant||!validId(r.id))||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('RESEARCH_BACKLOG_UNVERIFIED');
 const byCustomer=uniqueById(customers),byTask=uniqueById(tasks),byPersisted=uniqueById(persistedTasks);
 const prior=items=>{const index=new Map();for(const t of items){if(!t?.phoneResearchHandoff||!t.customerId)continue;const id=String(t.customerId);if(scope(t,tenant)||!scope(t,Number(t.tenantId??t.tenant_id)))index.set(id,index.has(id)?null:t);}return index;};
 const local=prior(tasks),durable=prior(persistedTasks),candidates=[];let missing=0,covered=0,held=0;
 const recovery=require('./sbc-phone-recovery-v66137.cjs');
 for(const r of rows){
  if(managerId!==null&&String(r.assigned_to||'')!==managerId)continue;
  const raw=String(r.phone??'').trim();if(phone(raw))continue;missing++;
  const c=byCustomer.get(r.id),name=String(c?.businessName||'').trim(),manager=String(r.assigned_to||'');
  if(!scope(c,tenant)||!name||name.length>250||name!==String(r.business_name||'').trim()||String(c.phone??'').trim()!==raw||String(c.assignedTo||'')!==manager||String(c.status||'')!==String(r.status||'')||!eligibleStatus(r.status)||isSuppressed(r,c)||c.do_not_call||c.emailOptOut||c.smsOptOut||c.sbcSmsOptOut||c._recoveryProjection||c.test||c.isTestRecord||recovery.isHeld(c)){held++;continue;}
  if(local.has(r.id)||durable.has(r.id)||byTask.has(key(tenant,r.id))||byPersisted.has(key(tenant,r.id))){
   const l=local.get(r.id),d=durable.get(r.id);
   if(l&&d&&String(l.id)===String(d.id)&&byTask.get(String(l.id))===l&&byPersisted.get(String(d.id))===d&&l.status===d.status&&String(l.assignedTo||'')===String(d.assignedTo||''))covered++;else held++;
   continue;
  }
  candidates.push({id:r.id,name,managerId:manager,priority:manager?'High':'Normal'});
 }
 candidates.sort((a,b)=>Number(Boolean(b.managerId))-Number(Boolean(a.managerId))||a.id.localeCompare(b.id));
 return {missing,covered,held,candidates};
}

module.exports={plan,cycle,planOwnerBacklog};
