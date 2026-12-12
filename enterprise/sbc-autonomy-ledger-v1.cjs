'use strict';
const crypto=require('node:crypto');
const TABLE='sbc_autonomy_jobs_v1',MAX_ATTEMPTS=8;
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_:/.-]{1,225}$/.test(v);
function identity(j){
 if(!Number.isSafeInteger(j?.tenantId)||j.tenantId<1||typeof j.day!=='string'||!/^20\d\d-\d\d-\d\d$/.test(j.day)||!Number.isFinite(Date.parse(j.day+'T00:00:00Z'))||new Date(j.day+'T00:00:00Z').toISOString().slice(0,10)!==j.day||!['facebook','instagram','linkedin','google'].includes(j.platform)||! /^(AM|PM|[01][0-9]|2[0-3])$/.test(j.slot)||!validId(j.providerId))throw Error('INVALID_AUTONOMY_IDENTITY');
 return crypto.createHash('sha256').update(JSON.stringify([j.tenantId,'MARKETING_RECEIPT',j.day,j.platform,j.slot,j.providerId])).digest('hex');
}
function receiptDecision(j,r){
 identity(j);
 if(!r||Number(r.tenant_id)!==j.tenantId||r.day_et!==j.day||r.platform!==j.platform||r.slot!==j.slot||r.provider_id!==j.providerId)return {status:'RECONCILE',reason:'RECEIPT_IDENTITY_MISMATCH'};
 if(!r.verified_at||!r.published_at||!r.permalink)return {status:'RETRY',reason:'PROVIDER_READBACK_PENDING'};
 const verified=Date.parse(r.verified_at),published=Date.parse(r.published_at);
 if(!Number.isFinite(verified)||!Number.isFinite(published)||published>verified||typeof r.permalink!=='string'||!/^https:\/\//.test(r.permalink))return {status:'RECONCILE',reason:'INVALID_PERSISTED_PROOF'};
 return {status:'VERIFIED',reason:'CANONICAL_RECEIPT_READBACK',evidence:{source:'sbc_marketing_slot_receipts',providerId:j.providerId,verifiedAt:new Date(verified).toISOString(),publishedAt:new Date(published).toISOString()}};
}
function retryDelay(attempt){return Math.min(3600,60*2**Math.min(6,Math.max(0,attempt-1)));}
async function runReadback(j,store){
 let d;try{d=receiptDecision(j,await store.readReceipt(j));}catch{d={status:'RETRY',reason:'READBACK_UNAVAILABLE'};}
 if(d.status==='RETRY'&&j.attempt>=MAX_ATTEMPTS)d={status:'DEAD_LETTER',reason:d.reason};
 if(!await store.finish(j,d))return {status:'LEASE_LOST'};
 return d;
}
async function recoverLateProof(j,store){
 const d=receiptDecision(j,await store.readReceipt(j));if(d.status!=='VERIFIED')return false;
 return (await store.finishTerminal(j,d))===true;
}
function createStore(pool,{canWrite=()=>false}={}){
 const permit=()=>{if(canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};
 async function enqueue(j){permit();const key=identity(j);
 await pool.query('INSERT INTO '+TABLE+' (tenant_id,job_key,action,day_et,platform,slot,provider_id) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE job_key=job_key',[j.tenantId,key,'MARKETING_RECEIPT',j.day,j.platform,j.slot,j.providerId]);return key;}
 async function claim(tenantId){permit();if(!Number.isSafeInteger(tenantId)||tenantId<1)throw Error('INVALID_TENANT');
 const [rows]=await pool.query('SELECT * FROM '+TABLE+" WHERE tenant_id=? AND action='MARKETING_RECEIPT' AND attempts<? AND ((status IN ('QUEUED','RETRY') AND next_attempt_at<=UTC_TIMESTAMP(3)) OR (status='RUNNING' AND lease_until<=UTC_TIMESTAMP(3))) ORDER BY next_attempt_at,job_key LIMIT 1",[tenantId,MAX_ATTEMPTS]);
 if(!rows.length)return null;const row=rows[0],lease=crypto.randomUUID();permit();
 const [result]=await pool.query('UPDATE '+TABLE+" SET status='RUNNING',attempts=attempts+1,lease_token=?,lease_until=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 60 SECOND),updated_at=UTC_TIMESTAMP(3) WHERE tenant_id=? AND job_key=? AND action='MARKETING_RECEIPT' AND attempts<? AND ((status IN ('QUEUED','RETRY') AND next_attempt_at<=UTC_TIMESTAMP(3)) OR (status='RUNNING' AND lease_until<=UTC_TIMESTAMP(3)))",[lease,tenantId,row.job_key,MAX_ATTEMPTS]);
 if(result.affectedRows!==1)return null;return {tenantId,key:row.job_key,day:row.day_et,platform:row.platform,slot:row.slot,providerId:row.provider_id,attempt:Number(row.attempts)+1,lease};}
 async function finish(j,d){permit();if(identity(j)!==j.key)throw Error('AUTONOMY_KEY_MISMATCH');const [r]=await pool.query('UPDATE '+TABLE+" SET status=?,reason=?,evidence_json=?,next_attempt_at=DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? SECOND),lease_token=NULL,lease_until=NULL,updated_at=UTC_TIMESTAMP(3) WHERE tenant_id=? AND job_key=? AND status='RUNNING' AND lease_token=? AND lease_until>UTC_TIMESTAMP(3)",[d.status,d.reason,JSON.stringify(d.evidence||null),retryDelay(j.attempt),j.tenantId,j.key,j.lease]);return r.affectedRows===1;}
 async function readReceipt(j){const [r]=await pool.query('SELECT tenant_id,day_et,platform,slot,provider_id,verified_at,published_at,permalink FROM sbc_marketing_slot_receipts WHERE tenant_id=? AND day_et=? AND platform=? AND slot=? LIMIT 1',[j.tenantId,j.day,j.platform,j.slot]);return r[0]||null;}
 async function finishTerminal(j,d){permit();if(d.status!=='VERIFIED')return false;
 const [r]=await pool.query('UPDATE '+TABLE+" SET status='VERIFIED',reason='LATE_CANONICAL_RECEIPT_READBACK',evidence_json=?,lease_token=NULL,lease_until=NULL,updated_at=UTC_TIMESTAMP(3) WHERE tenant_id=? AND job_key=? AND status IN ('DEAD_LETTER','RECONCILE')",[JSON.stringify(d.evidence),j.tenantId,identity(j)]);
 return r.affectedRows===1;
 }
 async function cycle(tenantId,day){permit();if(!Number.isSafeInteger(tenantId)||tenantId<1)throw Error('INVALID_TENANT');
 const [slots]=await pool.query('SELECT day_et,platform,slot,provider_id FROM sbc_marketing_slot_receipts WHERE tenant_id=? AND day_et=? AND provider_id IS NOT NULL ORDER BY platform,slot LIMIT 100',[tenantId,day]);
 for(const r of slots)await enqueue({tenantId,day:r.day_et,platform:r.platform,slot:r.slot,providerId:r.provider_id});
 permit();await pool.query('UPDATE '+TABLE+" SET status='DEAD_LETTER',reason='LEASE_EXPIRED_AT_ATTEMPT_LIMIT',lease_token=NULL,lease_until=NULL,updated_at=UTC_TIMESTAMP(3) WHERE tenant_id=? AND status='RUNNING' AND attempts>=? AND lease_until<=UTC_TIMESTAMP(3)",[tenantId,MAX_ATTEMPTS]);
 const outcomes=[];for(let i=0;i<20;i++){const j=await claim(tenantId);if(!j)break;outcomes.push((await runReadback(j,{readReceipt,finish})).status);}
 permit();const [late]=await pool.query('SELECT j.day_et,j.platform,j.slot,j.provider_id FROM '+TABLE+" j INNER JOIN sbc_marketing_slot_receipts r ON r.tenant_id=j.tenant_id AND r.day_et=j.day_et AND r.platform=j.platform AND r.slot=j.slot AND r.provider_id=j.provider_id WHERE j.tenant_id=? AND j.day_et=? AND j.status IN ('DEAD_LETTER','RECONCILE') AND r.verified_at IS NOT NULL AND r.published_at IS NOT NULL AND r.permalink IS NOT NULL ORDER BY j.updated_at LIMIT 20",[tenantId,day]);
 let recovered=0;for(const row of late){if(await recoverLateProof({tenantId,day:row.day_et,platform:row.platform,slot:row.slot,providerId:row.provider_id},{readReceipt,finishTerminal}))recovered++;}
 return {observedSlots:slots.length,outcomes,recovered,externalCalls:0,publicationPerformed:false};}
 async function summary(tenantId,day){const [r]=await pool.query('SELECT status,COUNT(*) AS count FROM '+TABLE+' WHERE tenant_id=? AND day_et=? GROUP BY status',[tenantId,day]);return Object.fromEntries(r.map(x=>[x.status,Number(x.count)]));}
 async function backlog(tenantId){
  if(!Number.isSafeInteger(tenantId)||tenantId<1)throw Error('INVALID_TENANT');
  const [rows]=await pool.query("SELECT status,COUNT(*) AS count FROM "+TABLE+" WHERE tenant_id=? AND action='MARKETING_RECEIPT' AND status NOT IN ('VERIFIED','SUPERSEDED') GROUP BY status",[tenantId]);
  if(!Array.isArray(rows))throw Error('AGENT_EVIDENCE_UNVERIFIED');
  const result={};for(const row of rows){const n=Number(row.count);if(row.count==null||!Number.isSafeInteger(n)||n<0||typeof row.status!=='string'||Object.hasOwn(result,row.status))throw Error('AGENT_EVIDENCE_UNVERIFIED');result[row.status]=n;}return result;
 }
 return {enqueue,claim,finish,readReceipt,cycle,summary,backlog};
}
module.exports={identity,receiptDecision,retryDelay,runReadback,recoverLateProof,createStore};
