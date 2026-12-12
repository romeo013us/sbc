'use strict';
const {createHash}=require('node:crypto');
const voice=require('./sbc-call-command-live-v3.cjs');
const digest=x=>createHash('sha256').update(x).digest('hex');
const normalized="REGEXP_REPLACE(phone,'[^0-9]','')";
function lockName(tenant,phone){
 if(!Number.isSafeInteger(tenant)||tenant<1||!phone||phone!==voice.phone(phone))throw Error('INVALID_VOICE_SCOPE');
 return 'sbc-dial-'+digest(tenant+':'+phone).slice(0,48);
}
// The lock is taken before BEGIN, so the next worker sees the committed attempt.
// Never return an uncertain advisory lock to the pool.
async function withLock(pool,fn,lock=null){
 const conn=await pool.getConnection();
 let active=false,held=false,discard=false,key;
 try{
  if(lock){
   key=typeof lock==='function'?await lock(conn):lock;
   if(!key)throw Error('CALL_SESSION_LOCK_UNAVAILABLE');
   try{
    const [rows]=await conn.query('SELECT GET_LOCK(?,0) AS acquired',[key]);
    if(rows?.[0]?.acquired===0)throw Error('ANOTHER_CALL_SESSION_ACTIVE');
    if(rows?.[0]?.acquired!==1)throw Error('CALL_SESSION_LOCK_UNAVAILABLE');
    held=true;
   }catch(err){if(err.message!=='ANOTHER_CALL_SESSION_ACTIVE')discard=true;throw err;}
  }
  await conn.beginTransaction();active=true;
  const value=await fn(conn,key);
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
async function check(conn,tenant,phone,{lock=false,customerId=null,callerId=null}={}){
 lockName(tenant,phone);
 const digits=phone.slice(1),local=/^1\d{10}$/.test(digits)?digits.slice(1):digits;
 const suffix=lock?' FOR UPDATE':'';
 const [controls]=await conn.query('SELECT global_kill,outbound_kill,sales_kill FROM sbc_revenue_control WHERE tenant_id=? LIMIT 1'+suffix,[tenant]);
 if(!Array.isArray(controls)||controls.length>1||controls.some(c=>[c.global_kill,c.outbound_kill,c.sales_kill].some(v=>v!==0)))throw Error('OUTBOUND_PAUSED');
 const [accounts]=await conn.query(`SELECT id,phone,status,assigned_to,tenant_id FROM sbc_customers
  WHERE tenant_id=? AND ${normalized} IN (?,?) LIMIT 501`+suffix,[tenant,digits,local]);
 if(!Array.isArray(accounts)||accounts.length>500)throw Error('DNC_PHONE_CHECK_INCOMPLETE');
 if(accounts.some(a=>Number(a.tenant_id)!==tenant||!a.id||voice.isSuppressed(a)))throw Error('DNC_PHONE_SUPPRESSED');
 if(customerId&&!accounts.some(a=>String(a.id)===String(customerId)&&voice.phone(a.phone)===phone))
  throw Error('DNC_PHONE_CHECK_INCOMPLETE');
 if(callerId&&!accounts.some(a=>String(a.assigned_to)===String(callerId)&&voice.phone(a.phone)===phone))
  throw Error('ACCOUNT_NOT_ASSIGNED');
 const refs=accounts.map(a=>String(a.id)).concat([phone,digits,local]);
 const [optouts]=await conn.query(`SELECT id FROM sbc_lead_consent_registry WHERE tenant_id=? AND suppressed<>0
  AND (contact_id IN (?) OR ${normalized} IN (?,?)) LIMIT 1`+suffix,[tenant,refs,digits,local]);
 const [blocked]=await conn.query(`SELECT id FROM sbc_revenue_touch_suppression WHERE tenant_id=? AND contact_id IN (?)
  AND suppressed<>0 AND LOWER(channel) IN ('voice','phone','call','calls','all','*') LIMIT 1`+suffix,[tenant,refs]);
 if(!Array.isArray(blocked)||!Array.isArray(optouts))throw Error('DNC_PHONE_CHECK_INCOMPLETE');
 if(blocked.length||optouts.length)throw Error('DNC_PHONE_SUPPRESSED');
 // Only the server's spent permits count. Abandoned token preparations do not.
 const [recent]=await conn.query(`SELECT id AS dial_id FROM sbc_activities
  WHERE tenant_id=? AND activity_type IN ('sbc_call_command_v3','sbc_legacy_voice_permit')
   AND created_at>=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 25 HOUR)
   AND (NOT JSON_VALID(COALESCE(meta_json,'')) OR (
    JSON_UNQUOTE(JSON_EXTRACT(IF(JSON_VALID(meta_json),meta_json,'{}'),'$.phone'))=?
    AND JSON_UNQUOTE(JSON_EXTRACT(IF(JSON_VALID(meta_json),meta_json,'{}'),'$.status')) IN ('DIALING','COMPLETED','DIALED')
    AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(IF(JSON_VALID(meta_json),meta_json,'{}'),'$.startedAt')),'9999')>
     DATE_FORMAT(DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 24 HOUR),'%Y-%m-%dT%H:%i:%s.%fZ')))
   LIMIT 2`,[tenant,phone]);
 if(!Array.isArray(recent))throw Error('CALL_HISTORY_UNAVAILABLE');
 if(recent.length>=2)throw Error('PHONE_24H_LIMIT');
}
async function reserveLegacy({pool,writerReady,verdict,callSid}){
 if(verdict?.allowed!==true||!/^CA[0-9a-f]{32}$/i.test(callSid)||writerReady()!==true)throw Error('VOICE_WRITER_LOCKED');
 const {to,tenantId,role,userId}=verdict;
 return withLock(pool,async conn=>{
  await check(conn,tenantId,to,{lock:true,callerId:role==='caller'?userId:null});
  if(writerReady()!==true)throw Error('VOICE_WRITER_LOCKED');
  const meta={phone:to,actorId:userId,status:'DIALED',startedAt:new Date().toISOString()};
  const [saved]=await conn.query(`INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id)
    VALUES (?,'sbc_legacy_voice_permit','Signed voice dial authorized',?,UTC_TIMESTAMP(),?)`,
    ['voice_'+digest(tenantId+':'+callSid),JSON.stringify(meta),tenantId]);
  if(saved.affectedRows!==1||writerReady()!==true)throw Error('VOICE_WRITE_UNCONFIRMED');
 },lockName(tenantId,to));
}
module.exports={check,lockName,withLock,reserveLegacy};
