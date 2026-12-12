'use strict';
const {phone}=require('./sbc-call-command-voice-preflight-v2.cjs');
async function scan({pool,tenant,users,config,canRun}){
 if(typeof canRun!=='function'||canRun()!==true)throw Error('AGENT_POLICY_HOLD');
 if(!Number.isSafeInteger(tenant)||tenant<1||!pool||!Array.isArray(users))throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const staff=users.filter(u=>u?.role==='account_manager'&&u.active!==false&&Number(u.tenantId??u.tenant_id)===tenant&&u.id&&(!u.expiresAt||Date.parse(u.expiresAt)>Date.now()));
 const groups=new Map();for(const u of staff){const id=String(u.id);if(groups.has(id))throw Error('AGENT_EVIDENCE_UNVERIFIED');groups.set(id,{total:0,missing:0});}
 const [rows]=await pool.query("SELECT id,assigned_to,phone,tenant_id FROM sbc_customers WHERE tenant_id=? AND COALESCE(assigned_to,'')<>'' AND COALESCE(status,'')<>'Deleted' ORDER BY id LIMIT 5001",[tenant]);
 if(canRun()!==true)throw Error('AGENT_POLICY_HOLD');
 if(!Array.isArray(rows)||rows.length>5000||rows.some(r=>Number(r.tenant_id)!==tenant||!r.id)||new Set(rows.map(r=>String(r.id))).size!==rows.length)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 for(const r of rows){const g=groups.get(String(r.assigned_to));if(!g)continue;g.total++;if(!phone(r.phone))g.missing++;}
 const portfolios=[...groups.values()],missingPhones=portfolios.reduce((n,g)=>n+g.missing,0),allMissingPortfolios=portfolios.filter(g=>g.total>0&&g.missing===g.total).length;
 const providerBlocked=config?.configured===true&&config?.enabled===true?0:1;
 return {created:0,eligible:groups.size,held:portfolios.filter(g=>g.missing>0).length+providerBlocked,remaining:0,allMissingPortfolios,missingPhones,providerBlocked};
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
 return {...report,...incidents,held:report.held+incidents.pendingRecovery};
}
module.exports={scan,recordIncidents,cycle};
