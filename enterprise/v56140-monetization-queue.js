'use strict';
const crypto=require('crypto');
const VERSION='56.14.0-MONETIZATION-QUEUE';
const MAX_CONCURRENCY=Math.max(1,Math.min(4,Number(process.env.SBC_BILLING_WORKERS||2)));
const MAX_QUEUE=Math.max(10,Math.min(200,Number(process.env.SBC_BILLING_QUEUE_MAX||50)));
const q=[];const active=new Set(),scheduled=new Set();let handler=null,canWrite=()=>false;
function configure(fn,{canWrite:guard=()=>false}={}){handler=fn;canWrite=guard;return status();}
function status(){return {version:VERSION,maxConcurrency:MAX_CONCURRENCY,maxQueue:MAX_QUEUE,queued:q.length,active:active.size};}
async function ensureTables(pool){if(!pool)return;await pool.query(`CREATE TABLE IF NOT EXISTS sbc_monetization_queue (id VARCHAR(120) PRIMARY KEY,tenant_id BIGINT NOT NULL DEFAULT 1,event_type VARCHAR(120) NOT NULL,payload_json LONGTEXT NOT NULL,status VARCHAR(30) NOT NULL DEFAULT 'QUEUED',attempts INT NOT NULL DEFAULT 0,idempotency_key VARCHAR(180) NOT NULL,available_at DATETIME NOT NULL,created_at DATETIME NOT NULL,updated_at DATETIME NOT NULL,last_error TEXT,UNIQUE KEY uq_mq_idem(idempotency_key),INDEX idx_mq_ready(status,available_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);}
async function enqueue({pool,tenantId=1,eventType,payload,idempotencyKey}){if(!handler)throw new Error('Monetization queue handler is not configured.');if(!pool||canWrite()!==true)throw Error('BILLING_WRITER_UNAVAILABLE');if(q.length+active.size>=MAX_QUEUE)throw Object.assign(new Error('Monetization queue is at capacity.'),{code:'BILLING_QUEUE_FULL'});const idem=String(idempotencyKey||crypto.createHash('sha256').update(JSON.stringify(payload||{})).digest('hex'));const id=`MQ-${crypto.randomBytes(12).toString('hex')}`;if(pool){await ensureTables(pool);const [prior]=await pool.query('SELECT id,status FROM sbc_monetization_queue WHERE idempotency_key=? LIMIT 1',[idem]);if(prior.length)return {ok:true,duplicate:true,id:prior[0].id,status:prior[0].status};await pool.query('INSERT INTO sbc_monetization_queue(id,tenant_id,event_type,payload_json,status,attempts,idempotency_key,available_at,created_at,updated_at) VALUES (?,?,?,?,?,0,?,UTC_TIMESTAMP(),UTC_TIMESTAMP(),UTC_TIMESTAMP())',[id,tenantId,eventType,JSON.stringify(payload||{}),'QUEUED',idem]);}
schedule({id,tenantId,eventType,payload,idempotencyKey:idem,pool});pump();return {ok:true,queued:true,id,status:status()};}
function schedule(job){if(scheduled.has(job.id))return false;scheduled.add(job.id);q.push(job);return true;}
function pump(){while(active.size<MAX_CONCURRENCY&&q.length){const job=q.shift();active.add(job.id);run(job).finally(()=>{active.delete(job.id);scheduled.delete(job.id);pump();}).catch(()=>{});}}
async function run(job){
 if(!job.pool||canWrite()!==true)return;
 try{
  const result=await handler(job);
  const outcome=result?.ok===false||['RECONCILIATION_REQUIRED','AMOUNT_MISMATCH'].includes(result?.status)?'RECONCILIATION_REQUIRED':'PROCESSED';
  if(canWrite()!==true)return;
  const [ack]=await job.pool.query("UPDATE sbc_monetization_queue SET status=?,updated_at=UTC_TIMESTAMP() WHERE id=? AND tenant_id=? AND status IN ('QUEUED','RETRY')",[outcome,job.id,job.tenantId]);
  if(ack?.affectedRows!==1)throw Error('BILLING_JOB_ACK_UNCONFIRMED');
 }catch(e){
  if(canWrite()!==true)return;
  await job.pool.query("UPDATE sbc_monetization_queue SET status=CASE WHEN attempts+1>=8 THEN 'FAILED' ELSE 'RETRY' END,attempts=attempts+1,last_error=?,available_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL LEAST(30,attempts+1) MINUTE),updated_at=UTC_TIMESTAMP() WHERE id=? AND tenant_id=? AND status IN ('QUEUED','RETRY')",['BILLING_JOB_RETRY_REQUIRED',job.id,job.tenantId]).catch(()=>{});
 }
}
async function recover(pool){if(!pool||!handler||canWrite()!==true)return status();await ensureTables(pool);const [rows]=await pool.query("SELECT id,tenant_id,event_type,payload_json,status,attempts,idempotency_key FROM sbc_monetization_queue WHERE status IN ('QUEUED','RETRY') AND available_at<=UTC_TIMESTAMP() AND attempts<8 ORDER BY created_at ASC LIMIT ?",[MAX_QUEUE]);for(const r of rows){let payload={};try{payload=JSON.parse(r.payload_json||'{}')}catch{};if(q.length+active.size>=MAX_QUEUE)break;if(canWrite()!==true)break;schedule({id:r.id,tenantId:r.tenant_id,eventType:r.event_type,payload,idempotencyKey:r.idempotency_key,pool});}pump();return status();}
module.exports={VERSION,MAX_CONCURRENCY,MAX_QUEUE,configure,status,ensureTables,enqueue,recover};
