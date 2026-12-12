'use strict';
const crypto=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {isDeepStrictEqual}=require('node:util');
const events=require('./sbc-automation-events.cjs');
const VERSION='56.14.1-MONETIZATION-QUEUE';
const bounded=(v,min,max,fallback)=>Number.isSafeInteger(Number(v))?Math.min(max,Math.max(min,Number(v))):fallback;
const MAX_CONCURRENCY=bounded(process.env.SBC_BILLING_WORKERS,1,4,2);
const MAX_QUEUE=bounded(process.env.SBC_BILLING_QUEUE_MAX,10,200,50);
const MAX_ATTEMPTS=8;
const q=[],active=new Set(),scheduled=new Set(),initialized=new WeakMap(),sweeps=new WeakMap();
let handler=null,canWrite=()=>false,tenant=1,lastFault=null;
const writable=pool=>Boolean(pool&&handler&&canWrite(pool)===true);
function configure(fn,{canWrite:guard=()=>false,tenantId=1}={}){
 if(typeof fn!=='function'||!Number.isSafeInteger(tenantId)||tenantId<1||scheduled.size)throw Error('INVALID_QUEUE_CONFIGURATION');
 handler=fn;canWrite=guard;tenant=tenantId;return status();
}
function status(){
 return {version:VERSION,maxConcurrency:MAX_CONCURRENCY,maxQueue:MAX_QUEUE,queued:q.length,active:active.size,lastFault};
}
async function ensureTables(pool){
 if(!writable(pool))throw Error('BILLING_WRITER_UNAVAILABLE');
 if(!initialized.has(pool)){
  const ready=pool.query(`CREATE TABLE IF NOT EXISTS sbc_monetization_queue (id VARCHAR(120) PRIMARY KEY,tenant_id BIGINT NOT NULL DEFAULT 1,event_type VARCHAR(120) NOT NULL,payload_json LONGTEXT NOT NULL,status VARCHAR(30) NOT NULL DEFAULT 'QUEUED',attempts INT NOT NULL DEFAULT 0,idempotency_key VARCHAR(180) NOT NULL,available_at DATETIME NOT NULL,created_at DATETIME NOT NULL,updated_at DATETIME NOT NULL,last_error TEXT,UNIQUE KEY uq_mq_idem(idempotency_key),INDEX idx_mq_ready(status,available_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  initialized.set(pool,ready);
  try{await ready;}catch(err){initialized.delete(pool);throw err;}
 }
 return initialized.get(pool);
}
function identity(tenantId,eventType,payload){
 const id=payload?.event?.event_id;
 if(tenantId!==tenant||eventType!=='square.webhook'||typeof id!=='string'||!id.trim()||id.length>200||
    id!==id.trim()||typeof payload.event.type!=='string'||!payload.event.type.trim())throw Error('INVALID_BILLING_EVENT');
 // Retain the original corporate keys. Do not disclose another tenant's row
 // through the legacy database-wide unique index.
 if(tenantId===1&&id.length<=173)return 'square:'+id;
 return 'sbc-v2:'+crypto.createHash('sha256').update(JSON.stringify([tenantId,eventType,id])).digest('hex');
}
async function enqueue({pool,tenantId,eventType,payload,idempotencyKey}){
 const key=identity(tenantId,eventType,payload);
 if(idempotencyKey!=='square:'+payload.event.event_id)throw Error('INVALID_BILLING_IDENTITY');
 const json=JSON.stringify(payload),id='MQ-'+crypto.randomBytes(12).toString('hex');
 await ensureTables(pool);
 if(!writable(pool))throw Error('BILLING_WRITER_UNAVAILABLE');
 try{
  const [insert]=await pool.query(`INSERT INTO sbc_monetization_queue
   (id,tenant_id,event_type,payload_json,status,attempts,idempotency_key,available_at,created_at,updated_at)
   VALUES (?,?,?,?,'QUEUED',0,?,UTC_TIMESTAMP(),UTC_TIMESTAMP(),UTC_TIMESTAMP())`,[id,tenantId,eventType,json,key]);
  if(insert?.affectedRows!==1)throw Error('BILLING_INSERT_UNCONFIRMED');
 }catch(err){
  if(err.code!=='ER_DUP_ENTRY')throw err;
  const [rows]=await pool.query(`SELECT id,status,event_type,payload_json,idempotency_key FROM sbc_monetization_queue
   WHERE tenant_id=? AND idempotency_key=? LIMIT 1`,[tenantId,key]);
  const r=rows[0];
  if(!r||r.idempotency_key!==key||r.event_type!==eventType||!isDeepStrictEqual(JSON.parse(r.payload_json),JSON.parse(json)))
   throw Error('BILLING_IDENTITY_CONFLICT');
  return {ok:true,duplicate:true,id:r.id,status:r.status};
 }
 // A full memory buffer leaves the persisted row for the next bounded sweep.
 const admitted=schedule(pool,{id,tenant_id:tenantId,attempts:0});
 return {ok:true,queued:true,id,deferred:!admitted,status:status()};
}
function schedule(pool,row){
 if(!writable(pool)||scheduled.size>=MAX_QUEUE||scheduled.has(row.id)||Number(row.tenant_id)!==tenant)return false;
 scheduled.add(row.id);q.push({pool,id:row.id,tenantId:tenant,attempts:Number(row.attempts)});
 pump();return true;
}
function pump(){
 while(active.size<MAX_CONCURRENCY&&q.length){
  const job=q.shift();active.add(job.id);
  run(job).catch(()=>{lastFault={code:'BILLING_DISPATCH_UNCONFIRMED',at:new Date().toISOString()};})
   .finally(()=>{active.delete(job.id);scheduled.delete(job.id);pump();});
 }
}
function outcome(result,attempt){
 if(result?.retryableRead===true&&result.ok===false&&result.code==='SQUARE_READ_UNAVAILABLE'){
  return attempt>=MAX_ATTEMPTS?['FAILED','RETRY_LIMIT','payment.review']:['RETRY','SQUARE_READ_UNAVAILABLE'];
 }
 if(result?.ok===false||['RECONCILIATION_REQUIRED','AMOUNT_MISMATCH'].includes(result?.status))
  return ['RECONCILIATION_REQUIRED','PAYMENT_REVIEW','payment.review'];
 if(result?.ignored===true)return ['PROCESSED',null];
 if(result?.ok!==true||!result.orderId||!['PAID','FAILED','CANCELED','PENDING','APPROVED'].includes(result.status))
  return ['RECONCILIATION_REQUIRED','UNVERIFIED_RESULT','payment.review'];
 if(result.testMode===true)return ['PROCESSED',null];
 return ['PROCESSED',null,result.status==='PAID'?'order.paid':result.status==='FAILED'?'payment.failed':null];
}
async function run({pool,id,tenantId,attempts}){
 if(!writable(pool)||tenantId!==tenant||!Number.isSafeInteger(attempts)||attempts<0||attempts>=MAX_ATTEMPTS)return;
 // The attempt is a monotonic fencing token. A stale candidate or competing
 // process must win this conditional update before executing any business code.
 const [claim]=await retryQueueStatement(pool,()=>pool.query(`UPDATE sbc_monetization_queue SET status='RUNNING',attempts=attempts+1,
  available_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE),updated_at=UTC_TIMESTAMP(),last_error=NULL
  WHERE id=? AND tenant_id=? AND attempts=? AND status IN ('QUEUED','RETRY') AND available_at<=UTC_TIMESTAMP()`,[id,tenantId,attempts]));
 if(claim?.affectedRows!==1||!writable(pool))return;
 const attempt=attempts+1;
 const [rows]=await pool.query(`SELECT event_type,payload_json,idempotency_key FROM sbc_monetization_queue
  WHERE id=? AND tenant_id=? AND attempts=? AND status='RUNNING' AND available_at>UTC_TIMESTAMP()`,[id,tenantId,attempt]);
 if(rows?.length!==1||!writable(pool))return;
 const row=rows[0];
 let decision,ref=id;
 try{
  const payload=JSON.parse(row.payload_json);
  if(identity(tenantId,row.event_type,payload)!==row.idempotency_key)throw Error('IDENTITY_MISMATCH');
  const result=await handler({pool,id,tenantId,eventType:row.event_type,idempotencyKey:row.idempotency_key,payload,attempt});
  decision=outcome(result,attempt);
  if(decision[2]==='order.paid'||decision[2]==='payment.failed')ref=String(result.orderId);
 }catch{
  // A thrown handler may already have changed money or delivery state.
  decision=['RECONCILIATION_REQUIRED','AMBIGUOUS_EXECUTION','payment.review'];
 }
 if(!writable(pool))return;
 const [state,reason,topic]=decision;
 await events.transaction(pool,()=>writable(pool),async tx=>{
  const [ack]=await tx.query(`UPDATE sbc_monetization_queue SET status=?,last_error=?,
   available_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? SECOND),updated_at=UTC_TIMESTAMP()
   WHERE id=? AND tenant_id=? AND attempts=? AND status='RUNNING' AND available_at>UTC_TIMESTAMP()`,
   [state,reason,state==='RETRY'?Math.min(1800,60*2**attempts):0,id,tenantId,attempt]);
  if(ack?.affectedRows!==1)throw Error('BILLING_JOB_ACK_UNCONFIRMED');
  if(topic)await events.append(tx,tenantId,topic,ref);
 });
}
// Only a server-confirmed deadlock rolls back an autocommit SQL statement.
 // Never retry an uncertain connection failure or the business handler itself.
async function retryQueueStatement(pool,statement){
 for(let attempt=0;;attempt++){
  if(!writable(pool))throw Error('BILLING_WRITER_UNAVAILABLE');
  try{return await statement();}
  catch(err){
   if(err.code!=='ER_LOCK_DEADLOCK'||attempt>=3)throw err;
   await delay(10*2**attempt+Math.floor(Math.random()*12));
  }
 }
}
async function sweep(pool){
 await ensureTables(pool);
 if(!writable(pool))return status();
 // Expiry is ambiguous, so never execute its handler again without review.
 await retryQueueStatement(pool,()=>pool.query(`UPDATE sbc_monetization_queue SET status='RECONCILIATION_REQUIRED',
  last_error='EXPIRED_CLAIM_REVIEW',updated_at=UTC_TIMESTAMP()
  WHERE tenant_id=? AND status='RUNNING' AND available_at<=UTC_TIMESTAMP() LIMIT ?`,[tenant,MAX_QUEUE]));
 if(!writable(pool)||scheduled.size>=MAX_QUEUE)return status();
 const [rows]=await pool.query(`SELECT id,tenant_id,attempts FROM sbc_monetization_queue
  WHERE tenant_id=? AND status IN ('QUEUED','RETRY') AND available_at<=UTC_TIMESTAMP()
  AND attempts<8 ORDER BY available_at,created_at,id LIMIT ?`,[tenant,MAX_QUEUE]);
 for(const row of rows){if(scheduled.size>=MAX_QUEUE||!writable(pool))break;schedule(pool,row);}
 return status();
}
async function recover(pool){
 if(!writable(pool))return status();
 if(!sweeps.has(pool))sweeps.set(pool,sweep(pool).finally(()=>sweeps.delete(pool)));
 return sweeps.get(pool);
}
module.exports={VERSION,MAX_CONCURRENCY,MAX_QUEUE,configure,status,ensureTables,enqueue,recover};
