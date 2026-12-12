'use strict';
// Durable transport boundary. SENT means provider acceptance, not delivery.
// No provider dependencies. Activation and authorization belong to the caller.
const {createHash,randomUUID}=require('node:crypto');
const {transaction}=require('./sbc-automation-events.cjs');
const T='sbc_messaging_outbox_v1';
const statuses=new Set(['QUEUED','LEASED','SENT','AMBIGUOUS_HOLD','DEAD_LETTER']);
const gate=(tenant,canWrite)=>{if(!Number.isSafeInteger(tenant)||tenant<1||typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};
const DDL=`CREATE TABLE IF NOT EXISTS ${T} (
 id VARCHAR(64) NOT NULL PRIMARY KEY,tenant_id BIGINT NOT NULL,idempotency_key VARCHAR(180) NOT NULL,
 channel ENUM('sms','email') NOT NULL,recipient VARCHAR(254) NOT NULL,payload_json JSON NOT NULL,
 status ENUM('QUEUED','LEASED','SENT','AMBIGUOUS_HOLD','DEAD_LETTER') NOT NULL DEFAULT 'QUEUED',
 attempts INT UNSIGNED NOT NULL DEFAULT 0,max_attempts INT UNSIGNED NOT NULL DEFAULT 3,
 lease_token VARCHAR(36) NULL,lease_expires_at DATETIME(3) NULL,next_attempt_at DATETIME(3) NOT NULL,
 provider_message_id VARCHAR(255) NULL,last_error VARCHAR(80) NULL,created_at DATETIME(3) NOT NULL,sent_at DATETIME(3) NULL,
 UNIQUE KEY uq_tenant_idem (tenant_id,idempotency_key),KEY idx_ready(tenant_id,status,next_attempt_at),KEY idx_lease(tenant_id,status,lease_expires_at)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`;
async function ensureSchema(pool,tenant,canWrite){
 gate(tenant,canWrite);await pool.query(DDL);gate(tenant,canWrite);
 const [rows]=await pool.query("SELECT INDEX_NAME AS name,NON_UNIQUE AS nonUnique,GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? GROUP BY INDEX_NAME,NON_UNIQUE HAVING COUNT(SUB_PART)=0",[T]);
 if(!Array.isArray(rows)||!rows.some(r=>Number(r.nonUnique)===0&&r.cols==='tenant_id,idempotency_key'))throw Error('OUTBOX_SCHEMA_UNVERIFIED');
 const [columns]=await pool.query("SELECT c.COLUMN_NAME AS name,t.ENGINE AS engine FROM INFORMATION_SCHEMA.COLUMNS c JOIN INFORMATION_SCHEMA.TABLES t ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME WHERE c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME=?",[T]);
 const required=['id','tenant_id','idempotency_key','channel','recipient','payload_json','status','attempts','max_attempts','lease_token','lease_expires_at','next_attempt_at','provider_message_id','last_error','created_at','sent_at'];
 if(!Array.isArray(columns)||!required.every(k=>columns.some(c=>c.name===k&&c.engine==='InnoDB')))throw Error('OUTBOX_SCHEMA_UNVERIFIED');
}
function validate(tenant,msg){
 if(!Number.isSafeInteger(tenant)||tenant<1||!msg||!['sms','email'].includes(msg.channel)||typeof msg.idempotencyKey!=='string'||!/^[A-Za-z0-9_.:/-]{1,180}$/.test(msg.idempotencyKey))throw Error('INVALID_OUTBOX_MESSAGE');
 const recipient=msg.recipient;
 if(typeof recipient!=='string'||recipient.length>254||(msg.channel==='sms'?!/^\+[1-9]\d{7,14}$/.test(recipient):!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)))throw Error('INVALID_OUTBOX_RECIPIENT');
 const p=msg.payload;
 if(!p||typeof p.text!=='string'||!p.text.trim()||p.text.length>16000||(msg.channel==='email'&&(typeof p.subject!=='string'||!p.subject.trim()||p.subject.length>200||/[\r\n]/.test(p.subject))))throw Error('INVALID_OUTBOX_PAYLOAD');
 const payloadJson=JSON.stringify(msg.channel==='email'?{subject:p.subject,text:p.text}:{text:p.text});
 return {id:createHash('sha256').update(JSON.stringify([tenant,msg.idempotencyKey])).digest('hex'),key:msg.idempotencyKey,channel:msg.channel,recipient,payloadJson};
}
async function enqueueMessage(pool,tenant,msg,{canWrite=()=>false}={}){
 gate(tenant,canWrite);const m=validate(tenant,msg);
 await pool.query(`INSERT INTO ${T} (id,tenant_id,idempotency_key,channel,recipient,payload_json,status,next_attempt_at,created_at) VALUES (?,?,?,?,?,?,'QUEUED',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE id=id`,[m.id,tenant,m.key,m.channel,m.recipient,m.payloadJson]);
 gate(tenant,canWrite);
 const [rows]=await pool.query(`SELECT id,channel,recipient,payload_json,status FROM ${T} WHERE tenant_id=? AND idempotency_key=? LIMIT 1`,[tenant,m.key]);
 const r=rows?.[0];let p;try{p=typeof r?.payload_json==='string'?JSON.parse(r.payload_json):r?.payload_json;}catch{}
 if(rows?.length!==1||r.id!==m.id||r.channel!==m.channel||r.recipient!==m.recipient||!statuses.has(r.status)||!p||p.text!==JSON.parse(m.payloadJson).text||p.subject!==JSON.parse(m.payloadJson).subject)throw Error('OUTBOX_IDENTITY_CONFLICT');
 return {id:m.id,status:r.status,stored:true,deliveryConfirmed:false};
}
function failure(e,attempt,max){
 const status=Number(e?.status);
 // Only an explicit, trusted adapter assertion of definitive rejection permits retry.
 if(['ETIMEDOUT','ECONNRESET','ESOCKETTIMEDOUT','ABORT_ERR'].includes(e?.code)||e?.definitelyRejected!==true)return {status:'AMBIGUOUS_HOLD',code:'PROVIDER_OUTCOME_UNKNOWN',delay:0};
 if((status===429||(status>=500&&status<=599))&&attempt<max)return {status:'QUEUED',code:'PROVIDER_REJECTED_RETRY',delay:[60,300,1800][Math.min(attempt-1,2)]};
 return {status:'DEAD_LETTER',code:'PROVIDER_REJECTED',delay:0};
}
async function processOutboxBatch(pool,tenant,{limit=20,canWrite=()=>false,sendSms,sendEmail,isSuppressed,authorize}={}){
 gate(tenant,canWrite);if(!Number.isSafeInteger(limit)||limit<1||limit>20)throw Error('INVALID_OUTBOX_LIMIT');
 // A crashed worker may have sent a message. Never automatically resend its lease.
 await pool.query(`UPDATE ${T} SET status='AMBIGUOUS_HOLD',last_error='EXPIRED_SEND_LEASE',lease_token=NULL,lease_expires_at=NULL WHERE tenant_id=? AND status='LEASED' AND lease_expires_at<=UTC_TIMESTAMP(3)`,[tenant]);
 let created=0,externalCalls=0;
 const ready=typeof authorize==='function'&&typeof isSuppressed==='function'&&typeof sendSms==='function'&&typeof sendEmail==='function';
 if(ready)for(let i=0;i<limit;i++){
  gate(tenant,canWrite);const token=randomUUID();
  const row=await transaction(pool,canWrite,async tx=>{
   const [rows]=await tx.query(`SELECT id,tenant_id,idempotency_key,channel,recipient,payload_json,attempts,max_attempts FROM ${T} WHERE tenant_id=? AND status='QUEUED' AND next_attempt_at<=UTC_TIMESTAMP(3) ORDER BY next_attempt_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`,[tenant]);
   if(!rows.length)return null;
   const r=rows[0];if(rows.length!==1||Number(r.tenant_id)!==tenant||!Number.isSafeInteger(r.attempts)||!Number.isSafeInteger(r.max_attempts)||r.attempts<0||r.max_attempts<1||r.max_attempts>3||r.attempts>=r.max_attempts)throw Error('OUTBOX_EVIDENCE_INVALID');
   const p=validate(tenant,{idempotencyKey:r.idempotency_key,channel:r.channel,recipient:r.recipient,payload:typeof r.payload_json==='string'?JSON.parse(r.payload_json):r.payload_json});
   if(p.id!==r.id)throw Error('OUTBOX_EVIDENCE_INVALID');
   const [updated]=await tx.query(`UPDATE ${T} SET status='LEASED',attempts=attempts+1,lease_token=?,lease_expires_at=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE) WHERE tenant_id=? AND id=? AND status='QUEUED'`,[token,tenant,r.id]);
   if(updated.affectedRows!==1)throw Error('OUTBOX_LEASE_CONFLICT');
   return {...p,attempts:r.attempts+1,max:r.max_attempts};
  });
  if(!row)break;
  let result={status:'DEAD_LETTER',code:'AUTHORIZATION_UNVERIFIED',delay:0},providerId=null;
  const context={tenant,id:row.id,channel:row.channel,recipient:row.recipient,payload:JSON.parse(row.payloadJson),idempotencyKey:row.key};
  try{
   gate(tenant,canWrite);
   const allowed=await authorize(context);const suppressed=await isSuppressed(context);
   if(suppressed===true)result.code='CONTACT_SUPPRESSED';
   else if(allowed===true&&suppressed===false){
    gate(tenant,canWrite);
    const [lease]=await pool.query(`SELECT id FROM ${T} WHERE tenant_id=? AND id=? AND status='LEASED' AND lease_token=? AND lease_expires_at>UTC_TIMESTAMP(3)`,[tenant,row.id,token]);
    if(lease?.length!==1||lease[0].id!==row.id)throw Error('OUTBOX_LEASE_UNVERIFIED');
    gate(tenant,canWrite);externalCalls++;
    try{
     const receipt=await (row.channel==='sms'?sendSms:sendEmail)(context);
     if(typeof receipt?.providerMessageId==='string'&&receipt.providerMessageId.trim()&&receipt.providerMessageId.length<=255){providerId=receipt.providerMessageId;result={status:'SENT',code:null,delay:0};}
     else result={status:'AMBIGUOUS_HOLD',code:'PROVIDER_RECEIPT_MISSING',delay:0};
    }catch(e){result=failure(e,row.attempts,row.max);}
   }
  }catch(e){if(canWrite()!==true)throw e;result={status:'DEAD_LETTER',code:'AUTHORIZATION_UNAVAILABLE',delay:0};}
  gate(tenant,canWrite);
  const [ack]=await pool.query(`UPDATE ${T} SET status=?,last_error=?,provider_message_id=?,next_attempt_at=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? SECOND),sent_at=IF(?='SENT',UTC_TIMESTAMP(3),NULL),lease_token=NULL,lease_expires_at=NULL WHERE tenant_id=? AND id=? AND status='LEASED' AND lease_token=?`,[result.status,result.code,providerId,result.delay,result.status,tenant,row.id,token]);
  if(ack.affectedRows!==1)throw Error('OUTBOX_ACK_UNVERIFIED');
  if(result.status==='SENT')created++;
 }
 gate(tenant,canWrite);
 const [rows]=await pool.query(`SELECT status,COUNT(*) AS total FROM ${T} WHERE tenant_id=? AND status<>'SENT' GROUP BY status`,[tenant]);
 const counts={QUEUED:0,LEASED:0,AMBIGUOUS_HOLD:0,DEAD_LETTER:0};
 for(const r of rows){const n=Number(r.total);if(!Object.hasOwn(counts,r.status)||!Number.isSafeInteger(n)||n<0)throw Error('OUTBOX_EVIDENCE_INVALID');counts[r.status]=n;}
 return {created,eligible:created+counts.QUEUED+counts.LEASED,held:counts.AMBIGUOUS_HOLD+counts.DEAD_LETTER,remaining:counts.QUEUED+counts.LEASED,ambiguous:counts.AMBIGUOUS_HOLD,deadLetters:counts.DEAD_LETTER,dispatchEnabled:ready,externalCalls,deliveryConfirmed:false};
}
module.exports={DDL,ensureSchema,validate,failure,enqueueMessage,processOutboxBatch};
