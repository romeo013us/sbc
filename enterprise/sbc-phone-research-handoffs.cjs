'use strict';
// Internal research tasks only. Never changes CRM assignment, phone or contact permission.
const {createHash}=require('node:crypto');
const {phone}=require('./sbc-call-command-voice-preflight-v2.cjs');
const {planPhoneRecovery}=require('./sbc-workstation-watchdog.cjs');
const {isSuppressed}=require('./sbc-call-command-live-v3.cjs');
const scope=(x,t)=>x&&Number(x.tenantId??x.tenant_id)===t&&!(x.tenantId!=null&&x.tenant_id!=null&&Number(x.tenantId)!==Number(x.tenant_id));
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,80}$/.test(x);
const active=(u,now)=>u.active!==false&&(!u.expiresAt||(Number.isFinite(Date.parse(u.expiresAt))&&Date.parse(u.expiresAt)>now));
const eligibleStatus=x=>['new','lead','prospect','qualified','contacted','customer'].includes(String(x||'').trim().toLowerCase());
function plan({tenant,rows,customers,users,researcherId,now=Date.now()}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Array.isArray(rows)||rows.length>5000||!Array.isArray(customers)||!Array.isArray(users)||!Number.isFinite(now)||rows.some(r=>Number(r.tenant_id)!==tenant||!validId(r.id)||!validId(r.assigned_to))||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const staff=users.filter(u=>scope(u,tenant)&&active(u,now)&&validId(u.id)&&users.filter(v=>String(v?.id)===u.id).length===1);
 const researchers=staff.filter(u=>u.role==='lead_researcher'&&(!researcherId||u.id===researcherId));
 const assignee=researchers.length===1?{id:researchers[0].id,name:String(researchers[0].name||researchers[0].username||'Lead Researcher').slice(0,100)}:null;
 const managers=new Set(staff.filter(u=>u.role==='account_manager').map(u=>u.id));
 const assigned=rows.filter(r=>managers.has(r.assigned_to));
 const parity=planPhoneRecovery({tenant,rows:assigned,customers});
 const state=new Map(parity.accounts.map(a=>[a.id,a.status]));
 const aligned=new Set(assigned.filter(r=>state.get(r.id)==='ALIGNED'&&phone(r.phone)).map(r=>r.assigned_to));
 let systemHeld=0;const candidates=[];
 for(const r of assigned){
  if(state.get(r.id)!=='RESEARCH_REQUIRED'||!eligibleStatus(r.status))continue;
  const matches=customers.filter(c=>scope(c,tenant)&&String(c.id)===r.id);
  if(matches.length!==1)continue;
  const c=matches[0];if(isSuppressed(c,c)||c.smsOptOut||c.sbcSmsOptOut||c._recoveryProjection||c.test||c.isTestRecord||String(c.phone??'').trim()||String(r.phone??'').trim())continue;
  if(!aligned.has(r.assigned_to)){systemHeld++;continue;}
  candidates.push({id:r.id,managerId:r.assigned_to,name:String(c.businessName||'').trim().slice(0,180)});
 }
 return {assignee,candidates,systemHeld};
}
const key=(tenant,id)=>'phone_research_'+createHash('sha256').update(JSON.stringify([tenant,id])).digest('hex');
const open=t=>['open','pending','in progress','blocked','overdue'].includes(String(t.status||'').toLowerCase());
function taskEvidence(tasks,tenant,id,customerId){
 const matches=tasks.filter(t=>String(t?.id)===id);
 if(!matches.length)return null;
 if(matches.length!==1||!scope(matches[0],tenant)||matches[0].customerId!==customerId||matches[0].type!=='Research'||matches[0].phoneResearchHandoff!==true||matches[0].contactAuthorized!==false)throw Error('RESEARCH_TASK_CONFLICT');
 return matches[0];
}
async function cycle({pool,tenant,getDb,canWrite,serialize,save,researcherId,clock=Date.now,limit=20}){
 const gate=()=>{if(!Number.isSafeInteger(tenant)||tenant<1||typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};
 gate();if(typeof serialize!=='function'||typeof save!=='function'||typeof getDb!=='function'||!Number.isSafeInteger(limit)||limit<1||limit>20)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 return serialize(async()=>{
  gate();const db=getDb();if(!Array.isArray(db?.tasks))throw Error('AGENT_EVIDENCE_UNVERIFIED');
  const readTasks=async()=>{gate();const [rows]=await pool.query('SELECT payload FROM sbc_workspace WHERE id=1 LIMIT 2');gate();if(rows?.length!==1)throw Error('RESEARCH_TASK_READBACK_FAILED');const p=typeof rows[0].payload==='string'?JSON.parse(rows[0].payload):rows[0].payload;if(!Array.isArray(p?.tasks))throw Error('RESEARCH_TASK_READBACK_FAILED');return p.tasks;};
  const [rows]=await pool.query("SELECT id,tenant_id,assigned_to,status,phone FROM sbc_customers WHERE tenant_id=? AND TRIM(COALESCE(assigned_to,''))<>'' AND COALESCE(status,'')<>'Deleted' ORDER BY id LIMIT 5001",[tenant]);
  gate();const p=plan({tenant,rows,customers:db.customers,users:db.users,researcherId,now:clock()});
  const persisted=await readTasks();let held=p.systemHeld,remaining=0,existing=0;const created=[];
  for(const candidate of p.candidates){
   const id=key(tenant,candidate.id),local=taskEvidence(db.tasks,tenant,id,candidate.id),stored=taskEvidence(persisted,tenant,id,candidate.id);
   if(local||stored){
    if(local&&stored&&local.status===stored.status&&local.assignedTo===stored.assignedTo&&open(local)&&p.assignee&&local.assignedTo===p.assignee.id)existing++;else held++;
    continue;
   }
   if(!p.assignee||!candidate.name){held++;continue;}
   if(created.length>=limit){remaining++;continue;}
   const stamp=new Date(clock()).toISOString();
   created.push({id,tenantId:tenant,customerId:candidate.id,customerName:candidate.name,title:'Verify business phone · '+candidate.name,dueAt:new Date(clock()+86400000).toISOString(),type:'Research',priority:'High',status:'Open',notes:'Both assigned CRM sources have a blank phone field. Verify the public business phone from the official business website or business listing; record evidence URL and the date checked. If no reliable number exists, report that result. Do not call, message, overwrite CRM, change assignment or infer consent. Submit evidence for owner review.',assignedTo:p.assignee.id,assignedToName:p.assignee.name,createdBy:'sbc-phone-research-automation',createdAt:stamp,updatedAt:stamp,phoneResearchHandoff:true,contactAuthorized:false});
  }
  if(created.length){
   gate();if(getDb()!==db)throw Error('AGENT_EVIDENCE_UNVERIFIED');
   // Recheck live relational and cached state immediately before committing workspace tasks.
   const [freshRows]=await pool.query("SELECT id,tenant_id,assigned_to,status,phone FROM sbc_customers WHERE tenant_id=? AND TRIM(COALESCE(assigned_to,''))<>'' AND COALESCE(status,'')<>'Deleted' ORDER BY id LIMIT 5001",[tenant]);
   const fresh=plan({tenant,rows:freshRows,customers:db.customers,users:db.users,researcherId,now:clock()});
   const valid=new Set(fresh.candidates.map(x=>x.id));
   if(fresh.assignee?.id!==p.assignee.id||created.some(t=>!valid.has(t.customerId)||db.tasks.some(x=>x.id===t.id)))throw Error('RESEARCH_SOURCE_CHANGED');
   gate();db.tasks.unshift(...created);
   try{
    const result=await save();if(result?.skipped===true||result?.ok===false||result?.persisted===false)throw Error('RESEARCH_TASK_SAVE_UNVERIFIED');
    const verified=await readTasks();
    for(const t of created){const v=taskEvidence(verified,tenant,t.id,t.customerId);if(!v||v.assignedTo!==t.assignedTo||v.status!=='Open')throw Error('RESEARCH_TASK_READBACK_FAILED');}
   }catch(e){
    // Do not erase an uncertain committed task from memory: hold the lane and
    // compare the durable snapshot on the next sweep. Never invent a second ID.
    throw e;
   }
  }
  return {created:created.length,eligible:p.candidates.length,held,remaining,existing,systemHeld:p.systemHeld,externalCalls:0};
 });
}
module.exports={plan,cycle};
