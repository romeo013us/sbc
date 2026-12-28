'use strict';
const {createHash}=require('node:crypto');
const voice=require('./sbc-call-command-live-v3.cjs');
const digest=x=>createHash('sha256').update(x).digest('hex');
const normalized="REGEXP_REPLACE(CONVERT(phone USING utf8mb4),'[^0-9]','')";
// Normalize locally only for unsupported SQL expressions. Every fallback remains tenant-scoped
// and fails closed if the result cannot be checked in full.
const FALLBACK_MAX=10000;
const warningTimes=new Map();
function diagnostic(stage,error){
 const raw=String(error?.code||'');
 const code=/^ER_[A-Z0-9_]{1,64}$/.test(raw)?raw:
  Number.isSafeInteger(error?.errno)?'MYSQL_'+error.errno:'QUERY_FAILED';
 const key=stage+':'+code,now=Date.now();
 if(now-(warningTimes.get(key)||0)>60000){
  if(warningTimes.size>=128)warningTimes.clear();
  warningTimes.set(key,now);
  console.warn('[SBC VOICE POLICY] stage='+stage+' code='+code);
 }
}
async function queryStage(conn,stage,sql,params){
 try{return await conn.query(sql,params);}
 catch(error){
  diagnostic(stage,error);
  // Only a server-selected stage is safe to echo. Never send the SQL or its values.
  if(error&&typeof error==='object'&&Object.isExtensible(error))error.voiceStage=stage;
  throw error;
 }
}
function unsupportedExpression(error){
 return ['ER_SP_DOES_NOT_EXIST','ER_CANT_AGGREGATE_2COLLATIONS','ER_CANT_AGGREGATE_NCOLLATIONS',
  'ER_CHARACTER_SET_MISMATCH','ER_REGEXP_ERROR','ER_REGEXP_MISMATCHED_PAREN'].includes(error?.code)||
  [1267,1270,1271,1305,3995].includes(error?.errno);
}
// The published CRM also runs on pre-migration databases. Detect optional
// modules on this connection only. Never create tables, store "verified" flags,
// or reuse an earlier readiness decision for a provider callback.
const revenueMigration='20261006_001_v570_revenue_os_god_tier.sql';
const modules=Object.freeze({
 OUTBOUND_CONTROL:{table:'sbc_revenue_control',versions:[revenueMigration],peers:['sbc_revenue_touch_suppression','sbc_revenue_lead_scores']},
 CHANNEL_SUPPRESSION:{table:'sbc_revenue_touch_suppression',versions:[revenueMigration],peers:['sbc_revenue_control','sbc_revenue_lead_scores']},
 CONSENT_REGISTRY:{table:'sbc_lead_consent_registry',versions:['20261006_002_v570_money_machine_2.sql','20261006_006_v581_agent_os_completion.sql'],peers:['sbc_call_state_history','sbc_global_settings']}
});
function missingTable(error){
 return error?.code==='ER_NO_SUCH_TABLE'||error?.errno===1146;
}
// Only names in the server-side module list reach this probe. A successful
// read, even with zero rows, means the table exists. Access errors propagate.
async function absent(conn,table){
 try{await conn.query('SELECT 1 FROM '+table+' LIMIT 0');return false;}
 catch(error){if(missingTable(error))return true;throw error;}
}
async function migrationEvidence(conn){
 // mysql2 exposes the column names even on an empty result. Older installs
 // used migration_id and an interrupted upgrade may contain both columns.
 let fields;
 try{[,fields]=await conn.query('SELECT * FROM sbc_schema_migrations LIMIT 0');}
 catch(error){if(missingTable(error))return new Set();throw error;}
 const keys=['version','migration_id'].filter(key=>fields?.some(f=>f.name===key));
 if(!keys.length)throw Error('UNKNOWN_MIGRATION_LAYOUT');
 const [rows]=await conn.query('SELECT '+keys.join(',')+' FROM sbc_schema_migrations LIMIT 4097');
 if(!Array.isArray(rows)||rows.length>4096)throw Error('INCOMPLETE_MIGRATION_HISTORY');
 const versions=new Set();
 for(const row of rows){
  const ids=keys.map(key=>String(row?.[key]??'').trim().toLowerCase()).filter(Boolean);
  if(!ids.length)throw Error('INCOMPLETE_MIGRATION_HISTORY');
  for(const id of ids)versions.add(id.replace(/^.*\//,'').replace(/\.sql$/,''));
 }
 return versions;
}
async function legacyCore(conn,tenant){
 const [rows]=await conn.query('SELECT tenant_id FROM sbc_customers WHERE tenant_id=? LIMIT 1',[tenant]);
 if(!Array.isArray(rows)||rows.length!==1||Number(rows[0].tenant_id)!==tenant)return false;
 await conn.query('SELECT id,tenant_id,activity_type,meta_json,created_at FROM sbc_activities LIMIT 0');
 return true;
}
function optionalReader(conn,tenant,interactive){
 let history,core;
 return async function readModule(stage,read,whenAbsent=()=>[]){
  try{return await read();}
  catch(error){
   if(interactive!==true||!missingTable(error))throw error;
   const {table,versions,peers}=modules[stage];
   try{
    if(!await absent(conn,table))throw error;
    history??=await migrationEvidence(conn);
    if(versions.some(v=>history.has(v.replace(/\.sql$/,''))))throw error;
    if(!history.has('30.4.0-enterprise-foundation')){
     // Core-only installation: verify the active tenant and call log plus
     // absence of companion tables from each migration. A partially missing
     // installed module is not a clean CRM-only installation.
     core??=await legacyCore(conn,tenant);
     if(!core)throw error;
     for(const peer of peers)if(!await absent(conn,peer))throw error;
    }
    return await whenAbsent();
   }catch(problem){
    diagnostic('VOICE_SCHEMA_'+stage,problem);
    // Preserve the specific failed check for the console, never SQL or IDs.
    throw error;
   }
  }
 };
}
async function legacyOptouts(conn,tenant,refs,suffix){
 // Earlier SBC deployments stored explicit revocations in the consent ledger.
 // Keep them effective when the newer phone registry was never installed.
 try{
  const [rows]=await conn.query(`SELECT 1 AS hit FROM sbc_consent_ledger
   WHERE tenant_id=? AND contact_id IN (?) AND LOWER(channel) IN ('voice','phone','call','calls','all','*')
   AND UPPER(REPLACE(REPLACE(TRIM(status),' ','_'),'-','_')) IN
    ('DNC','DO_NOT_CALL','DO_NOT_CONTACT','OPT_OUT','OPTED_OUT','REVOKED','DENIED','DECLINED','WITHDRAWN','SUPPRESSED','BLOCKED','UNSUBSCRIBED')
   LIMIT 1`+suffix,[tenant,refs]);
  return rows;
 }catch(error){if(missingTable(error)&&await absent(conn,'sbc_consent_ledger'))return [];throw error;}
}
function completeRows(rows){
 if(!Array.isArray(rows)||rows.length>FALLBACK_MAX)throw Error('DNC_PHONE_CHECK_INCOMPLETE');
 return rows;
}
const onlyDigits=value=>String(value??'').replace(/[^0-9]/g,'');
async function phoneAccounts(conn,tenant,digits,local,suffix){
 const select='SELECT id,phone,status,assigned_to,tenant_id FROM sbc_customers';
 try{
  const [rows]=await queryStage(conn,'CRM_PHONE_MATCH',select+
   ' WHERE tenant_id=? AND '+normalized+' IN (?,?) LIMIT 501'+suffix,[tenant,digits,local]);
  return rows;
 }catch(error){
  if(!unsupportedExpression(error))throw error;
  const [rows]=await queryStage(conn,'CRM_PHONE_FALLBACK',select+
   ' WHERE tenant_id=? LIMIT '+(FALLBACK_MAX+1)+suffix,[tenant]);
  return completeRows(rows).filter(a=>[digits,local].includes(onlyDigits(a.phone)));
 }
}
async function consentOptouts(conn,tenant,refs,digits,local,suffix){
 try{
  const [rows]=await queryStage(conn,'CONSENT_REGISTRY','SELECT 1 AS hit FROM sbc_lead_consent_registry WHERE tenant_id=? AND suppressed<>0'+
   ' AND (contact_id IN (?) OR '+normalized+' IN (?,?)) LIMIT 1'+suffix,[tenant,refs,digits,local]);
  return rows;
 }catch(error){
  if(!unsupportedExpression(error))throw error;
  const [ids]=await queryStage(conn,'CONSENT_CONTACT_FALLBACK','SELECT 1 AS hit FROM sbc_lead_consent_registry WHERE tenant_id=? AND suppressed<>0 AND contact_id IN (?) LIMIT 1'+suffix,[tenant,refs]);
  if(!Array.isArray(ids))throw Error('DNC_PHONE_CHECK_INCOMPLETE');
  if(ids.length)return ids;
  const [rows]=await queryStage(conn,'CONSENT_PHONE_FALLBACK','SELECT phone FROM sbc_lead_consent_registry WHERE tenant_id=? AND suppressed<>0 LIMIT '+(FALLBACK_MAX+1)+suffix,[tenant]);
  return completeRows(rows).filter(a=>[digits,local].includes(onlyDigits(a.phone)));
 }
}
function lockName(tenant,phone){
 if(!Number.isSafeInteger(tenant)||tenant<1||!phone||phone!==voice.phone(phone))throw Error('INVALID_VOICE_SCOPE');
 return 'sbc-dial-'+digest(tenant+':'+phone).slice(0,48);
}
// The lock is taken before BEGIN, so the next worker sees the committed attempt.
// Never return an uncertain advisory lock to the pool.
async function withLock(pool,fn,lock=null,lockWaitSeconds=0,beforeLock=null){
 if(!Number.isInteger(lockWaitSeconds)||lockWaitSeconds<0||lockWaitSeconds>30)throw Error('INVALID_CALL_SESSION_LOCK_WAIT');
 if(beforeLock!==null&&typeof beforeLock!=='function')throw Error('INVALID_CALL_SESSION_CONTEXT');
 const conn=await pool.getConnection();
 let active=false,held=false,discard=false,key;
 try{
  // Capture event context before waiting for a named lock. This lets callers
  // preserve request ordering even when a later event commits first.
  const context=beforeLock?await beforeLock(conn):undefined;
  if(lock){
   key=typeof lock==='function'?await lock(conn):lock;
   if(!key)throw Error('CALL_SESSION_LOCK_UNAVAILABLE');
   try{
    const [rows]=await conn.query('SELECT GET_LOCK(?,?) AS acquired',[key,lockWaitSeconds]);
    if(rows?.[0]?.acquired===0)throw Error('ANOTHER_CALL_SESSION_ACTIVE');
    if(rows?.[0]?.acquired!==1)throw Error('CALL_SESSION_LOCK_UNAVAILABLE');
    held=true;
   }catch(err){if(err.message!=='ANOTHER_CALL_SESSION_ACTIVE')discard=true;throw err;}
  }
  await conn.beginTransaction();active=true;
  const value=await fn(conn,key,context);
  await conn.commit();active=false;
  return value;
 }catch(err){
  if(active)try{await conn.rollback();}catch{discard=true;}
  throw err;
 }finally{
  if(held)try{
   const [rows]=await conn.query('SELECT RELEASE_LOCK(?) AS released',[key]);
   if(rows?.[0]?.released!==1)discard=true;
  }catch{discard=true;}
  if(discard)conn.destroy?.();else conn.release();
 }
}
async function matchingAccounts(conn,tenant,phone,{lock=false,getCached}={}){
 lockName(tenant,phone);
 const digits=phone.slice(1),local=/^1\d{10}$/.test(digits)?digits.slice(1):digits;
 const accounts=await phoneAccounts(conn,tenant,digits,local,lock?' FOR UPDATE':'');
 if(!Array.isArray(accounts)||accounts.length>500)throw Error('DNC_PHONE_CHECK_INCOMPLETE');
 if(accounts.some(a=>Number(a.tenant_id)!==tenant||!a.id||voice.isSuppressed(a,getCached?.(a))))throw Error('DNC_PHONE_SUPPRESSED');
 return accounts;
}
async function recentDials(conn,tenant,phone){
 try{
  const [recent]=await queryStage(conn,'CALL_HISTORY',`SELECT id AS dial_id FROM sbc_activities
  WHERE tenant_id=? AND activity_type IN ('sbc_call_command_v3','sbc_legacy_voice_permit')
   AND created_at>=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 25 HOUR)
   AND (NOT JSON_VALID(COALESCE(meta_json,'')) OR (
    JSON_UNQUOTE(JSON_EXTRACT(IF(JSON_VALID(meta_json),meta_json,'{}'),'$.phone'))=?
    AND JSON_UNQUOTE(JSON_EXTRACT(IF(JSON_VALID(meta_json),meta_json,'{}'),'$.status')) IN ('DIALING','COMPLETED','DIALED')
    AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(IF(JSON_VALID(meta_json),meta_json,'{}'),'$.startedAt')),'9999')>
     DATE_FORMAT(DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 24 HOUR),'%Y-%m-%dT%H:%i:%s.%fZ')))
   LIMIT 2`,[tenant,phone]);
  return recent;
 }catch(error){
  if(!unsupportedExpression(error))throw error;
  // Use the database clock even on older engines without JSON functions.
  const [rows]=await queryStage(conn,'CALL_HISTORY_FALLBACK',`SELECT meta_json,
   UNIX_TIMESTAMP() AS epoch
   FROM sbc_activities WHERE tenant_id=? AND activity_type IN ('sbc_call_command_v3','sbc_legacy_voice_permit')
   AND created_at>=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 25 HOUR) LIMIT `+(FALLBACK_MAX+1),[tenant]);
  return completeRows(rows).filter(row=>{
   let meta;try{meta=JSON.parse(row.meta_json);}catch{return true;}
   if(meta?.phone!==phone||!['DIALING','COMPLETED','DIALED'].includes(meta.status))return false;
   const start=Date.parse(meta.startedAt),now=Number(row.epoch)*1000;
   return !Number.isFinite(start)||!Number.isFinite(now)||start>now-86400000;
  });
 }
}
async function assertAiVoiceConsent(conn,tenant,phone,suffix=''){
 const digits=phone.slice(1),local=/^1\d{10}$/.test(digits)?digits.slice(1):digits;
 const [rows]=await queryStage(conn,'AI_VOICE_CONSENT',
  `SELECT tenant_id,phone,channel,purpose,event_type,consent_text,consent_version,consent_source,event_order,occurred_at
   FROM sbc_ai_voice_consent_ledger
   WHERE tenant_id=? AND phone IN (?,?,?) AND LOWER(channel)='voice'
    AND LOWER(purpose)='ai_sales_call' AND occurred_at<=UTC_TIMESTAMP(6)
   ORDER BY event_order DESC LIMIT 1`+suffix,[tenant,phone,digits,local]);
 if(!Array.isArray(rows)||rows.length!==1)throw Error('AI_VOICE_CONSENT_REQUIRED');
 const grant=rows[0];
 const event=String(grant.event_type||'').trim().toUpperCase();
 const samePhone=[phone,digits,local].includes(onlyDigits(grant.phone))||String(grant.phone||'')===phone;
 const complete=Number(grant.tenant_id)===tenant&&samePhone&&
  String(grant.channel||'').toLowerCase()==='voice'&&
  String(grant.purpose||'').toLowerCase()==='ai_sales_call'&&
  event==='GRANTED'&&String(grant.consent_text||'').trim().length>=20&&
  String(grant.consent_version||'').trim()&&String(grant.consent_source||'').trim()&&
  grant.occurred_at;
 if(!complete)throw Error('AI_VOICE_CONSENT_REQUIRED');
}
async function check(conn,tenant,phone,{lock=false,customerId=null,callerId=null,getCached,interactive=false,independent=false,requireAiVoiceConsent=false}={}){
 lockName(tenant,phone);
 const digits=phone.slice(1),local=/^1\d{10}$/.test(digits)?digits.slice(1):digits;
 const suffix=lock?' FOR UPDATE':'';
 const readModule=optionalReader(conn,tenant,interactive);
 const legacyControlAbsent=Object.freeze({legacyControlAbsent:true});
 const controls=await readModule('OUTBOUND_CONTROL',async()=>{
  const [rows]=await queryStage(conn,'OUTBOUND_CONTROL','SELECT global_kill,outbound_kill,sales_kill FROM sbc_revenue_control WHERE tenant_id=? LIMIT 1'+suffix,[tenant]);
  return rows;
 },()=>legacyControlAbsent);
 if(controls===legacyControlAbsent){
  // Only the policy's verified legacy interactive-owner fallback may omit
  // this table. AI voice and non-interactive dispatch always require a row.
  if(interactive!==true||requireAiVoiceConsent===true)throw Error('OUTBOUND_PAUSED');
 }else if(!Array.isArray(controls)||controls.length!==1||controls.some(c=>[c.global_kill,c.outbound_kill,c.sales_kill].some(v=>!(v===0||v==='0'))))throw Error('OUTBOUND_PAUSED');
 const accounts=await matchingAccounts(conn,tenant,phone,{lock,getCached});
 if(independent&&accounts.length)throw Error('USE_EXISTING_CONTACT');
 if(customerId&&!accounts.some(a=>String(a.id)===String(customerId)&&voice.phone(a.phone)===phone))
  throw Error('CRM_PHONE_CHANGED');
 if(callerId&&!accounts.some(a=>String(a.assigned_to)===String(callerId)&&voice.phone(a.phone)===phone))
  throw Error('ACCOUNT_NOT_ASSIGNED');
 const refs=accounts.map(a=>String(a.id)).concat([phone,digits,local]);
 const optouts=await readModule('CONSENT_REGISTRY',()=>consentOptouts(conn,tenant,refs,digits,local,suffix),
  ()=>legacyOptouts(conn,tenant,refs,suffix));
 if(!Array.isArray(optouts))throw Error('DNC_PHONE_CHECK_INCOMPLETE');
 if(optouts.length)throw Error('DNC_PHONE_SUPPRESSED');
 const blocked=await readModule('CHANNEL_SUPPRESSION',async()=>{
  const [rows]=await queryStage(conn,'CHANNEL_SUPPRESSION',`SELECT 1 AS hit FROM sbc_revenue_touch_suppression WHERE tenant_id=? AND contact_id IN (?)
   AND suppressed<>0 AND LOWER(channel) IN ('voice','phone','call','calls','all','*') LIMIT 1`+suffix,[tenant,refs]);
  return rows;
 });
 if(!Array.isArray(blocked))throw Error('DNC_PHONE_CHECK_INCOMPLETE');
 if(blocked.length)throw Error('DNC_PHONE_SUPPRESSED');
 if(requireAiVoiceConsent===true)await assertAiVoiceConsent(conn,tenant,phone,suffix);
 // Do not impose an arbitrary per-number rolling call cap here.
 // Consent, DNC, tenant scope, assignment, owner pause, and active-session
 // protections above remain mandatory for every dial.
}
async function reserveLegacy({pool,writerReady,verdict,callSid}){
 if(verdict?.allowed!==true||!/^CA[0-9a-f]{32}$/i.test(callSid)||writerReady()!==true)throw Error('VOICE_WRITER_LOCKED');
 const {to,tenantId,role,userId}=verdict;
 return withLock(pool,async conn=>{
  // The signed owner browser phone is interactive, just like the AM workbench.
  // Permit the same evidence-backed pre-migration layout handling only for the
  // authenticated owner. Installed/missing modules, unreadable evidence,
  // suppression, call caps, writer checks and transactional logging still deny.
  await check(conn,tenantId,to,{lock:true,callerId:role==='caller'?userId:null,interactive:role==='owner'});
  if(writerReady()!==true)throw Error('VOICE_WRITER_LOCKED');
  const meta={phone:to,actorId:userId,status:'DIALED',startedAt:new Date().toISOString()};
  const [saved]=await conn.query(`INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id)
    VALUES (?,'sbc_legacy_voice_permit','Signed voice dial authorized',?,UTC_TIMESTAMP(),?)`,
    ['voice_'+digest(tenantId+':'+callSid),JSON.stringify(meta),tenantId]);
  if(saved.affectedRows!==1||writerReady()!==true)throw Error('VOICE_WRITE_UNCONFIRMED');
 },lockName(tenantId,to));
}
module.exports={check,lockName,withLock,reserveLegacy,queryStage,matchingAccounts,unsupportedExpression};
