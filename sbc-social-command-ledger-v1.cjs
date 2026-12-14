'use strict';
const {randomUUID}=require('node:crypto');
const ACCOUNTS=Object.freeze({facebook:'1473280249199334',instagram:'17841459553160540',linkedin:'146995513',google_business_profile:'locations/3970405300470441047'});
const SCHEMA=`CREATE TABLE IF NOT EXISTS sbc_social_publications_v1 (
 slot_key CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 channel VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 account_id VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 claim_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 state VARCHAR(24) NOT NULL,
 receipt_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL,
 created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
 PRIMARY KEY (slot_key, channel, account_id),
 UNIQUE KEY provider_receipt (channel, account_id, receipt_id)
) ENGINE=InnoDB`;
function publicationKey(slot,channel,account){
 if(!Object.hasOwn(ACCOUNTS,channel)||ACCOUNTS[channel]!==account)throw Error('UNAUTHORIZED_ACCOUNT');
 if(typeof slot!=='string'||!/^\d{4}-\d{2}-\d{2}\/(01|05|09|13|17|21):39$/.test(slot))throw Error('INVALID_SLOT');
 const day=slot.slice(0,10),date=new Date(day+'T00:00:00Z');
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==day)throw Error('INVALID_DATE');
 return [slot,channel,account];
}
function createLedger(db){
 if(!db||typeof db.execute!=='function')throw Error('DATABASE_REQUIRED');
 // No startup DDL. Migration must be separately authorized and verified.
 return {
 async claim(slot,channel,account){
  const key=publicationKey(slot,channel,account),id=randomUUID();
  try{
   const [r]=await db.execute("INSERT INTO sbc_social_publications_v1 (slot_key,channel,account_id,claim_id,state) VALUES (?,?,?,?,'SUBMITTING')",[...key,id]);
   if(r.affectedRows!==1)throw Error('CLAIM_NOT_CONFIRMED');
   return {claimed:true,id};
  }catch(e){if(e.code==='ER_DUP_ENTRY')return {claimed:false,reason:'EXISTING_SLOT'};throw e;}
 },
 async settle(slot,channel,account,id,state,receipt){
  const key=publicationKey(slot,channel,account);
  if(!['ACCEPTED','PROCESSING','UNKNOWN'].includes(state))throw Error('INVALID_SETTLEMENT');
  if(state!=='UNKNOWN'&&(typeof receipt!=='string'||!receipt.trim()||receipt.length>255))throw Error('RECEIPT_REQUIRED');
  if(state==='UNKNOWN'&&receipt)throw Error('UNKNOWN_WITH_RECEIPT');
  const [r]=await db.execute("UPDATE sbc_social_publications_v1 SET state=?,receipt_id=? WHERE slot_key=? AND channel=? AND account_id=? AND claim_id=? AND state='SUBMITTING'",[state,receipt||null,...key,id]);
  return {updated:r.affectedRows===1};
 },
 async verifyLive(slot,channel,account,receipt,evidence){
  const key=publicationKey(slot,channel,account);
  if(typeof receipt!=='string'||!receipt.trim()||!evidence||evidence.independent!==true||evidence.state!=='LIVE'||evidence.receiptId!==receipt||evidence.accountId!==account)throw Error('INDEPENDENT_READBACK_REQUIRED');
  const [r]=await db.execute("UPDATE sbc_social_publications_v1 SET state='LIVE' WHERE slot_key=? AND channel=? AND account_id=? AND receipt_id=? AND state IN ('ACCEPTED','PROCESSING')",[...key,receipt]);
  return {updated:r.affectedRows===1};
 },
 async read(slot,channel,account){
  const [rows]=await db.execute('SELECT slot_key,channel,account_id,state,receipt_id,created_at,updated_at FROM sbc_social_publications_v1 WHERE slot_key=? AND channel=? AND account_id=?',publicationKey(slot,channel,account));
  return rows[0]||null;
 }
 };
}
module.exports={ACCOUNTS,SCHEMA,publicationKey,createLedger};
