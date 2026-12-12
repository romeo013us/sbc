'use strict';
const {phone}=require('./sbc-call-command-voice-preflight-v2.cjs');
// A cache is corroborating evidence, never permission to copy or dial a number.
function planPhoneRecovery({tenant,rows,customers}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Array.isArray(rows)||rows.length>5000||!Array.isArray(customers)||rows.some(r=>!r?.id||Number(r.tenant_id)!==tenant||!String(r.assigned_to||''))||new Set(rows.map(r=>String(r.id))).size!==rows.length)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const index=new Map(),sameTenant=c=>Number(c?.tenantId??c?.tenant_id)===tenant&&!(c.tenantId!=null&&c.tenant_id!=null&&Number(c.tenantId)!==Number(c.tenant_id));
 for(const c of customers){if(!c?.id||!sameTenant(c))continue;const id=String(c.id);index.set(id,index.has(id)?null:c);}
 const {isSuppressed}=require('./sbc-call-command-live-v3.cjs');
 const status=v=>String(v||'').trim().toLowerCase();
 const accounts=rows.map(r=>{
  const id=String(r.id),c=index.get(id),sqlRaw=String(r.phone??'').trim(),cacheRaw=String(c?.phone??'').trim(),a=phone(sqlRaw),b=phone(cacheRaw);
  let state;
  if(isSuppressed(r,c)||c&&isSuppressed(c,c))state='SUPPRESSED';
  else if(!index.has(id))state='CACHE_UNAVAILABLE';
  else if(!c)state='CACHE_AMBIGUOUS';
  else if(String(c.assignedTo??c.assigned_to??'')!==String(r.assigned_to)||status(c.status)!==status(r.status))state='RECORD_SCOPE_MISMATCH';
  else if(sqlRaw&&!a)state='INVALID_SQL_PHONE';
  else if(cacheRaw&&!b)state='INVALID_CACHE_PHONE';
  else if(a&&b&&a!==b)state='PHONE_CONFLICT';
  else if(!a&&b)state='OWNER_SOURCE_VERIFICATION_REQUIRED';
  else if(!a&&!b)state='RESEARCH_REQUIRED';
  else if(a&&!b)state='CACHE_PHONE_MISSING';
  else state='ALIGNED';
  return {id,status:state};
 });
 const ownerReviewCandidates=accounts.filter(x=>x.status==='OWNER_SOURCE_VERIFICATION_REQUIRED').length,researchCandidates=accounts.filter(x=>x.status==='RESEARCH_REQUIRED').length;
 return {readOnly:true,callingAuthorized:false,ownerReviewCandidates,researchCandidates,blockedRecords:accounts.length-ownerReviewCandidates-researchCandidates-accounts.filter(x=>x.status==='ALIGNED').length,accounts};
}
async function scan({pool,tenant,users,customers=[],config,canRun}){
 if(typeof canRun!=='function'||canRun()!==true)throw Error('AGENT_POLICY_HOLD');
 if(!Number.isSafeInteger(tenant)||tenant<1||!pool||!Array.isArray(users))throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const staff=users.filter(u=>u?.role==='account_manager'&&u.active!==false&&Number(u.tenantId??u.tenant_id)===tenant&&u.id&&(!u.expiresAt||Date.parse(u.expiresAt)>Date.now()));
 const groups=new Map();for(const u of staff){const id=String(u.id);if(groups.has(id))throw Error('AGENT_EVIDENCE_UNVERIFIED');groups.set(id,{total:0,missing:0});}
 const [rows]=await pool.query("SELECT id,assigned_to,phone,status,tenant_id FROM sbc_customers WHERE tenant_id=? AND COALESCE(assigned_to,'')<>'' AND COALESCE(status,'')<>'Deleted' ORDER BY id LIMIT 5001",[tenant]);
 if(canRun()!==true)throw Error('AGENT_POLICY_HOLD');
 if(!Array.isArray(rows)||rows.length>5000||rows.some(r=>Number(r.tenant_id)!==tenant||!r.id)||new Set(rows.map(r=>String(r.id))).size!==rows.length)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 for(const r of rows){const g=groups.get(String(r.assigned_to));if(!g)continue;g.total++;if(!phone(r.phone))g.missing++;}
 const portfolios=[...groups.values()],missingPhones=portfolios.reduce((n,g)=>n+g.missing,0),allMissingPortfolios=portfolios.filter(g=>g.total>0&&g.missing===g.total).length;
 const providerBlocked=config?.configured===true&&config?.enabled===true?0:1;
 const recovery=planPhoneRecovery({tenant,rows:rows.filter(r=>groups.has(String(r.assigned_to))),customers});
 return {created:0,eligible:groups.size,held:portfolios.filter(g=>g.missing>0).length+providerBlocked,remaining:0,allMissingPortfolios,missingPhones,providerBlocked,ownerReviewCandidates:recovery.ownerReviewCandidates,researchCandidates:recovery.researchCandidates,blockedRecords:recovery.blockedRecords};
}
const {createHash}=require('node:crypto');
const incidentKeys={PHONE_FIELDS_MISSING:'missingPhones',PROVIDER_CONFIGURATION_BLOCKED:'providerBlocked'};
const validCount=n=>Number.isSafeInteger(n)&&n>=0;
const states=new Set(['OPEN','RECOVERY_PENDING','RECOVERED','CLEAR']);
async function recordIncidents({pool,tenant,report,canRun,clock=Date.now}){
 const gate=()=>{if(typeof canRun!=='function'||canRun()!==true)throw Error('AGENT_POLICY_HOLD');};
 gate();
 const now=clock();
 if(!Number.isSafeInteger(tenant)||tenant<1||!Number.isSafeInteger(now)||now<0||!Object.values(incidentKeys).every(k=>validCount(report?.[k]))||report.providerBlocked>1)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const read=async()=>{gate();const [rows]=await pool.query("SELECT value_json FROM sbc_agent_memory WHERE tenant_id=? AND scope_type='workstation_watchdog' AND scope_id='system' AND memory_key='incidents_v1' LIMIT 1",[tenant]);gate();if(!Array.isArray(rows)||rows.length>1)throw Error('AGENT_EVIDENCE_UNVERIFIED');if(!rows.length)return null;const v=rows[0].value_json;return typeof v==='string'?JSON.parse(v):v;};
 const previous=await read();
 if(previous!==null&&(previous?.schema!==1||!previous.incidents||Object.keys(previous.incidents).length!==2||!Object.keys(incidentKeys).every(k=>{const x=previous.incidents[k];return x&&states.has(x.state)&&validCount(x.affected)&&Number.isSafeInteger(x.changedAt)&&x.changedAt<=now&&x.changedAt>=0&&(x.firstSeenAt===null||Number.isSafeInteger(x.firstSeenAt)&&x.firstSeenAt>=0&&x.firstSeenAt<=x.changedAt)&&(x.state==='OPEN'?x.affected>0&&x.firstSeenAt!==null:x.affected===0)&&(x.state==='CLEAR'?x.firstSeenAt===null:x.firstSeenAt!==null);})))throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const incidents={};
 for(const [key,field] of Object.entries(incidentKeys)){
  const old=previous?.incidents[key],affected=report[field];
  if(affected>0){
   incidents[key]=old?.state==='OPEN'&&old.affected===affected?old:{state:'OPEN',affected,firstSeenAt:old?.state==='OPEN'||old?.state==='RECOVERY_PENDING'?old.firstSeenAt:now,changedAt:now};
  }else if(old?.state==='OPEN')incidents[key]={...old,state:'RECOVERY_PENDING',affected:0,changedAt:now};
  else if(old?.state==='RECOVERY_PENDING'&&now-old.changedAt>=60000)incidents[key]={...old,state:'RECOVERED',changedAt:now};
  else incidents[key]=old||{state:'CLEAR',affected:0,firstSeenAt:null,changedAt:now};
 }
 const next={schema:1,incidents};let created=0;
 if(JSON.stringify(previous)!==JSON.stringify(next)){
  gate();const id='watchdog_'+createHash('sha256').update(String(tenant)).digest('hex');
  await pool.query("INSERT INTO sbc_agent_memory (memory_id,tenant_id,scope_type,scope_id,memory_key,value_json,sensitivity,source_agent,created_at,updated_at) VALUES (?,?,'workstation_watchdog','system','incidents_v1',?,'PRIVATE','GUARDIAN',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE value_json=VALUES(value_json),updated_at=UTC_TIMESTAMP()",[id,tenant,JSON.stringify(next)]);
  if(JSON.stringify(await read())!==JSON.stringify(next))throw Error('WATCHDOG_READBACK_FAILED');
  created=1;
 }
 const values=Object.values(incidents);
 return {created,openIncidents:values.filter(x=>x.state==='OPEN').length,pendingRecovery:values.filter(x=>x.state==='RECOVERY_PENDING').length,recoveredIncidents:values.filter(x=>x.state==='RECOVERED').length};
}
async function cycle(options){
 const report=await scan(options),incidents=await recordIncidents({...options,report});
 const calls=await require('./sbc-workstation-call-recovery.cjs').recover(options);
 return {...report,...incidents,...calls,created:incidents.created+calls.expiredPreparesRecovered,held:report.held+incidents.pendingRecovery+calls.staleDialingHolds+calls.invalidCallEvidence};
}
module.exports={scan,recordIncidents,cycle,planPhoneRecovery};
