'use strict';
// Private durable approval ledger. A queued approval is not a completed repair.
// Restoration itself is transactional and idempotent using the original owner request.
const {createHash}=require('node:crypto');
const {restore:restorePhone}=require('./sbc-crm-phone-recovery.cjs');
const T='sbc_crm_phone_repair_queue_v1';
const DDL="CREATE TABLE IF NOT EXISTS "+T+" (id CHAR(64) PRIMARY KEY,tenant_id BIGINT NOT NULL,owner_id VARCHAR(80) NOT NULL,payload_json JSON NOT NULL,fingerprint CHAR(64) NOT NULL,status ENUM('QUEUED','VERIFIED','HELD') NOT NULL,attempts INT UNSIGNED NOT NULL DEFAULT 0,last_error VARCHAR(80) NULL,receipt_id VARCHAR(80) NULL,created_at DATETIME(3) NOT NULL,expires_at DATETIME(3) NOT NULL,updated_at DATETIME(3) NOT NULL,KEY idx_repair_queue(tenant_id,status,created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const id=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const scope=(u,t)=>u&&Number(u.tenantId??u.tenant_id)===t&&!(u.tenantId!=null&&u.tenant_id!=null&&Number(u.tenantId)!==Number(u.tenant_id));
const active=u=>u&&u.role==='owner'&&u.active!==false&&(!u.expiresAt||Date.parse(u.expiresAt)>Date.now());
function owner(db,tenant,ownerId){const matches=Array.isArray(db?.users)?db.users.filter(u=>scope(u,tenant)&&String(u.id)===ownerId):[];return matches.length===1&&active(matches[0])?matches[0]:null;}
function gate(tenant,canWrite){if(!Number.isSafeInteger(tenant)||tenant<1||typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');}
function payload(body){
 if(!body||Object.keys(body).some(k=>!['customerId','managerId','expectedPhone','evidence','requestId','approve'].includes(k))||typeof body.customerId!=='string'||!id.test(body.customerId)||typeof body.managerId!=='string'||!id.test(body.managerId)||typeof body.expectedPhone!=='string'||!/^\+[1-9]\d{7,14}$/.test(body.expectedPhone)||typeof body.requestId!=='string'||!uuid.test(body.requestId)||body.approve!==true||typeof body.evidence!=='string'||body.evidence.trim().length<24||body.evidence.length>1200)throw Error('INVALID_PHONE_REPAIR');
 return {customerId:body.customerId,managerId:body.managerId,expectedPhone:body.expectedPhone,evidence:body.evidence.trim(),requestId:body.requestId,approve:true};
}
async function ensureSchema(pool,tenant,canWrite){gate(tenant,canWrite);await pool.query(DDL);gate(tenant,canWrite);const [rows]=await pool.query("SELECT c.COLUMN_NAME AS name,t.ENGINE AS engine FROM INFORMATION_SCHEMA.COLUMNS c JOIN INFORMATION_SCHEMA.TABLES t ON c.TABLE_SCHEMA=t.TABLE_SCHEMA AND c.TABLE_NAME=t.TABLE_NAME WHERE c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME=?",[T]);if(!['id','tenant_id','owner_id','payload_json','fingerprint','status','attempts','last_error','receipt_id','created_at','expires_at','updated_at'].every(k=>rows.some(r=>r.name===k&&r.engine==='InnoDB')))throw Error('REPAIR_QUEUE_SCHEMA_UNVERIFIED');gate(tenant,canWrite);const [indexes]=await pool.query("SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME='PRIMARY' GROUP BY INDEX_NAME",[T]);if(indexes?.length!==1||indexes[0].cols!=='id')throw Error('REPAIR_QUEUE_SCHEMA_UNVERIFIED');}
const cols="id,tenant_id,owner_id,payload_json,fingerprint,status,attempts,last_error,receipt_id,TIMESTAMPDIFF(MICROSECOND,'1970-01-01 00:00:00',expires_at) DIV 1000 AS expires_ms";
async function enqueue({pool,db,tenant,actor,body,canWrite}){
 gate(tenant,canWrite);const ownerId=String(actor?.id||'');
 if(!scope(actor,tenant)||!active(actor)||!id.test(ownerId)||!owner(db,tenant,ownerId))throw Error('OWNER_REQUIRED');
 const p=payload(body),key=hash([tenant,ownerId,p.requestId]),fingerprint=hash(p);
 await pool.query("INSERT INTO "+T+" (id,tenant_id,owner_id,payload_json,fingerprint,status,created_at,expires_at,updated_at) VALUES (?,?,?,?,?,'QUEUED',UTC_TIMESTAMP(3),DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 24 HOUR),UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE id=id",[key,tenant,ownerId,JSON.stringify(p),fingerprint]);
 gate(tenant,canWrite);const [rows]=await pool.query("SELECT "+cols+" FROM "+T+" WHERE tenant_id=? AND id=? LIMIT 2",[tenant,key]);const r=rows?.[0];
 if(rows?.length!==1||r.id!==key||Number(r.tenant_id)!==tenant||r.owner_id!==ownerId||r.fingerprint!==fingerprint||hash(payload(typeof r.payload_json==='string'?JSON.parse(r.payload_json):r.payload_json))!==fingerprint||(!['QUEUED','VERIFIED','HELD'].includes(r.status)||(r.status==='VERIFIED'&&!/^phone_repair_[a-f0-9]{64}$/.test(r.receipt_id||''))))throw Error('APPROVAL_CONFLICT');
 return {id:key,status:r.status,stored:true,restored:r.status==='VERIFIED',receiptId:r.status==='VERIFIED'?r.receipt_id:null,callingAuthorized:false,phoneVerified:false};
}
const terminal=new Set(['OWNER_REQUIRED','SOURCE_CHANGED','CONTACT_RESTRICTED','DUPLICATE_PHONE','PHONE_NOT_BLANK','INVALID_PHONE_REPAIR','PHONE_REPAIR_REPLAY_CONFLICT','APPROVAL_EXPIRED','APPROVAL_CONFLICT']);
async function cycle({pool,tenant,getDb,canWrite,clock=Date.now,limit=20,restore=restorePhone}){
 gate(tenant,canWrite);if(!Number.isSafeInteger(limit)||limit<1||limit>20||typeof getDb!=='function')throw Error('INVALID_REPAIR_QUEUE_SCOPE');
 const [rows]=await pool.query("SELECT "+cols+" FROM "+T+" WHERE tenant_id=? AND status='QUEUED' ORDER BY created_at,id LIMIT ?",[tenant,limit]);
 if(!Array.isArray(rows)||rows.length>limit||new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>Number(r.tenant_id)!==tenant||!/^[a-f0-9]{64}$/.test(r.id)||!Number.isSafeInteger(r.attempts)||r.attempts<0||r.attempts>3))throw Error('AGENT_EVIDENCE_UNVERIFIED');
 let created=0;
 for(const r of rows){
  gate(tenant,canWrite);
  // Single published writer plus compare-and-set attempt counter. Replay uses the original request ID.
  if(r.attempts<3){
   const [claim]=await pool.query("UPDATE "+T+" SET attempts=attempts+1,updated_at=UTC_TIMESTAMP(3) WHERE tenant_id=? AND id=? AND status='QUEUED' AND attempts=?",[tenant,r.id,r.attempts]);
   if(claim?.affectedRows!==1)continue;
  }
  const attempt=Math.min(3,r.attempts+1);
  let next='QUEUED',error=null,receipt=null;
  try{
   if(r.attempts>=3)throw Error('REPAIR_RETRY_LIMIT');
   if(!Number.isFinite(Number(r.expires_ms))||Number(r.expires_ms)<=clock())throw Error('APPROVAL_EXPIRED');
   const p=payload(typeof r.payload_json==='string'?JSON.parse(r.payload_json):r.payload_json),db=getDb(),actor=owner(db,tenant,r.owner_id);
   if(!actor)throw Error('OWNER_REQUIRED');
   if(hash([tenant,r.owner_id,p.requestId])!==r.id||hash(p)!==r.fingerprint)throw Error('APPROVAL_CONFLICT');
   const result=await restore({pool,db,tenant,actor,body:p,canWrite:()=>canWrite()===true&&clock()<Number(r.expires_ms)});
   if(result?.restored!==true||result.callingAuthorized!==false||result.phoneVerified!==false||!/^phone_repair_[a-f0-9]{64}$/.test(result.receiptId||''))throw Error('REPAIR_RECEIPT_UNVERIFIED');
   receipt=result.receiptId;next='VERIFIED';
  }catch(e){gate(tenant,canWrite);error=terminal.has(e.message)?e.message:attempt>=3?'REPAIR_RETRY_LIMIT':'REPAIR_OUTCOME_UNVERIFIED';if(terminal.has(e.message)||attempt>=3)next='HELD';}
  gate(tenant,canWrite);
  const [ack]=await pool.query("UPDATE "+T+" SET status=?,last_error=?,receipt_id=?,updated_at=UTC_TIMESTAMP(3) WHERE tenant_id=? AND id=? AND attempts=? AND status='QUEUED'",[next,error,receipt,tenant,r.id,attempt]);
  if(ack?.affectedRows!==1)throw Error('REPAIR_QUEUE_ACK_UNVERIFIED');
  if(next==='VERIFIED')created++;
 }
 gate(tenant,canWrite);const [counts]=await pool.query("SELECT status,COUNT(*) AS total FROM "+T+" WHERE tenant_id=? GROUP BY status",[tenant]);const totals={QUEUED:0,VERIFIED:0,HELD:0};
 for(const r of counts){const n=Number(r.total);if(!Object.hasOwn(totals,r.status)||!Number.isSafeInteger(n)||n<0)throw Error('AGENT_EVIDENCE_UNVERIFIED');totals[r.status]=n;}
 return {created,eligible:rows.length,held:totals.HELD,remaining:totals.QUEUED,verifiedTotal:totals.VERIFIED,externalCalls:0};
}
async function recent({pool,db,tenant,actor}){
 const ownerId=String(actor?.id||'');
 if(!Number.isSafeInteger(tenant)||tenant<1||!scope(actor,tenant)||!active(actor)||!owner(db,tenant,ownerId))throw Error('OWNER_REQUIRED');
 const [rows]=await pool.query("SELECT id,tenant_id,owner_id,status,attempts,last_error,receipt_id,created_at,updated_at,JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.customerId')) AS customer_id FROM "+T+" WHERE tenant_id=? AND owner_id=? ORDER BY created_at DESC,id LIMIT 50",[tenant,ownerId]);
 if(!Array.isArray(rows)||rows.length>50||rows.some(r=>Number(r.tenant_id)!==tenant||r.owner_id!==ownerId||!/^[a-f0-9]{64}$/.test(r.id)||!['QUEUED','VERIFIED','HELD'].includes(r.status)||!Number.isSafeInteger(r.attempts)||r.attempts<0||r.attempts>3||!id.test(r.customer_id||'')||(r.status==='VERIFIED'&&!/^phone_repair_[a-f0-9]{64}$/.test(r.receipt_id||''))))throw Error('AGENT_EVIDENCE_UNVERIFIED');
 return {readOnly:true,callingAuthorized:false,repairs:rows.map(r=>({id:r.id,customerId:r.customer_id,status:r.status,attempts:r.attempts,lastError:terminal.has(r.last_error)||['REPAIR_RETRY_LIMIT','REPAIR_OUTCOME_UNVERIFIED'].includes(r.last_error)?r.last_error:null,receiptId:r.status==='VERIFIED'?r.receipt_id:null,createdAt:r.created_at,updatedAt:r.updated_at}))};
}
module.exports={ensureSchema,enqueue,cycle,recent};
