'use strict';
const {randomUUID}=require('node:crypto');
const {publicationKey}=require('./sbc-social-command-ledger-v1.cjs');
const LOCK='sbc_social_command_publisher_v1';
// Native publishers must share this same database server and lock. The legacy
// external publisher must be independently stopped before activation.
async function withPublisherLock(pool,work){
 const conn=await pool.getConnection();let acquired=false,discard=false;
 try{
  let rows;try{[rows]=await conn.execute('SELECT GET_LOCK(?,0) AS value',[LOCK]);}catch(e){discard=true;throw e;}
  if(rows[0]?.value!==1){if(rows[0]?.value!==0)discard=true;throw Error('LOCK_UNAVAILABLE');}
  acquired=true;
  return await work(conn);
 }finally{
  if(acquired){try{const [r]=await conn.execute('SELECT RELEASE_LOCK(?) AS value',[LOCK]);if(r[0]?.value!==1)discard=true;}catch{discard=true;}}
  if(discard)conn.destroy();else conn.release();
 }
}
function receiptImportPlan(rows){
 if(!Array.isArray(rows))throw Error('RECEIPT_ARRAY_REQUIRED');
 const slots=new Map(),ids=new Map();
 for(const r of rows){
  const k=publicationKey(r.slot,r.channel,r.account).join('|');
  if(typeof r.receipt!=='string'||!r.receipt.trim()||r.receipt.length>255||!['ACCEPTED','PROCESSING','LIVE'].includes(r.state))throw Error('INVALID_RECEIPT');
  if(r.state==='LIVE'&&!(r.readback?.independent===true&&r.readback.state==='LIVE'&&r.readback.receiptId===r.receipt&&r.readback.accountId===r.account))throw Error('READBACK_REQUIRED');
  const id=[r.channel,r.account,r.receipt].join('|');
  if(ids.has(id)&&ids.get(id)!==k)throw Error('RECEIPT_CONFLICT');
  if(slots.has(k)){const old=slots.get(k);if(old.receipt!==r.receipt||old.state!==r.state)throw Error('SLOT_CONFLICT');continue;}
  ids.set(id,k);slots.set(k,{slot:r.slot,channel:r.channel,account:r.account,receipt:r.receipt,state:r.state});
 }
 return [...slots.values()];
}
async function importReceipts({rows,connection,execute=false,authority={}}={}){
 const plan=receiptImportPlan(rows);
 if(execute!==true)return {status:'PREVIEW',count:plan.length,rows:plan};
 if(!connection||!['ownerApproved','writerReady','legacyStopped','lockHeld'].every(k=>authority[k]===true))throw Error('IMPORT_AUTHORITY_REQUIRED');
 async function checkLock(){const [r]=await connection.execute('SELECT IS_USED_LOCK(?) = CONNECTION_ID() AS value',[LOCK]);if(r[0]?.value!==1)throw Error('LOCK_UNAVAILABLE');}
 await connection.beginTransaction();let inserted=0,unchanged=0;
 try{
  await checkLock();
  for(const r of plan){
   const key=[r.slot,r.channel,r.account];
   const [existing]=await connection.execute('SELECT receipt_id,state FROM sbc_social_publications_v1 WHERE slot_key=? AND channel=? AND account_id=? FOR UPDATE',key);
   if(existing.length){if(existing[0].receipt_id!==r.receipt||!['ACCEPTED','PROCESSING','LIVE'].includes(existing[0].state))throw Error('EXISTING_RECEIPT_CONFLICT');unchanged++;continue;}
   const [result]=await connection.execute('INSERT INTO sbc_social_publications_v1 (slot_key,channel,account_id,claim_id,state,receipt_id) VALUES (?,?,?,?,?,?)',[...key,randomUUID(),r.state,r.receipt]);
   if(result.affectedRows!==1)throw Error('INSERT_UNCONFIRMED');inserted++;
  }
  await checkLock();await connection.commit();return {status:'IMPORTED',count:plan.length,inserted,unchanged};
 }catch(e){await connection.rollback();throw e;}
}
module.exports={withPublisherLock,receiptImportPlan,importReceipts};
