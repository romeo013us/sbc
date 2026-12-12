'use strict';
const {read:readWatchdog}=require('../enterprise/sbc-enterprise-watchdog.cjs');
const {verify:verifyBackup}=require('../enterprise/sbc-backup-integrity.cjs');
const check=(status,reason)=>({status,reason});
const count=n=>Number.isSafeInteger(n)&&n>=0;
const integer=x=>typeof x==='number'?x:typeof x==='string'&&/^\d+$/.test(x)?Number(x):NaN;
const OUTBOX='sbc_messaging_outbox_v1';
const columns=['id','tenant_id','idempotency_key','channel','recipient','payload_json','status','attempts','max_attempts','lease_token','lease_expires_at','next_attempt_at','provider_message_id','last_error','created_at','sent_at'];
async function inspectOperational(db,tenant,clock=Date.now){
 const result={
  writer:check('UNVERIFIED','AUTHENTICATED_WRITER_IDENTITY_AND_RECOVERY_REQUIRED'),
  writerLock:check('UNVERIFIED','DATABASE_LOCK_OBSERVATION_REQUIRED'),
  watchdog:check('UNVERIFIED','TENANT_WATCHDOG_EVIDENCE_REQUIRED'),
  outboxSchema:check('UNVERIFIED','OUTBOX_SCHEMA_READBACK_REQUIRED'),
  outboxHolds:check('UNVERIFIED','TENANT_OUTBOX_EVIDENCE_REQUIRED')
 };
 if(!db||!Number.isSafeInteger(tenant)||tenant<1)return result;
 try{
  const [rows]=await db.query("SELECT IS_USED_LOCK('sbc:runtime:writer:v1') AS owner");
  const owner=integer(rows?.[0]?.owner);
  result.writerLock=rows?.length===1&&count(owner)&&owner>0?check('PASS','MYSQL_NAMED_LOCK_OCCUPIED_NOT_WRITER_AUTHORIZATION'):check('FAIL','WRITER_LOCK_UNVERIFIED');
 }catch{result.writerLock=check('FAIL','WRITER_LOCK_READ_FAILED');}
 try{
  const w=await readWatchdog({pool:db,tenant,clock});
  const age=clock()-Date.parse(w.cycleAt);
  result.watchdog=w.readOnly===true&&w.state==='OBSERVED'&&w.open===0&&w.pendingRecovery===0&&Number.isFinite(age)&&age>=0&&age<=300000
   ?check('PASS','FRESH_OBSERVED_CYCLE_NO_OPEN_INCIDENTS_NOT_FULL_COVERAGE'):check('FAIL','WATCHDOG_STALE_OR_INCIDENTS');
 }catch{result.watchdog=check('FAIL','WATCHDOG_READ_FAILED');}
 try{
  const [indexes]=await db.query("SELECT INDEX_NAME AS name,NON_UNIQUE AS nonUnique,GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? GROUP BY INDEX_NAME,NON_UNIQUE HAVING COUNT(SUB_PART)=0",[OUTBOX]);
  const [fields]=await db.query("SELECT c.COLUMN_NAME AS name,t.ENGINE AS engine FROM INFORMATION_SCHEMA.COLUMNS c JOIN INFORMATION_SCHEMA.TABLES t ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME WHERE c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME=?",[OUTBOX]);
  const required=[['tenant_id,idempotency_key',0],['tenant_id,status,next_attempt_at',1],['tenant_id,status,lease_expires_at',1]];
  if(!Array.isArray(indexes)||!Array.isArray(fields)||!required.every(([cols,unique])=>indexes.some(x=>x.cols===cols&&integer(x.nonUnique)===unique))||!columns.every(name=>fields.some(f=>f.name===name&&f.engine==='InnoDB')))throw Error('SCHEMA');
  result.outboxSchema=check('PASS','OUTBOX_COLUMNS_ENGINE_AND_INDEXES_VERIFIED');
 }catch{result.outboxSchema=check('FAIL','OUTBOX_SCHEMA_UNVERIFIED');return result;}
 try{
  const [rows]=await db.query("SELECT COALESCE(SUM(status='AMBIGUOUS_HOLD'),0) AS ambiguous,COALESCE(SUM(status='DEAD_LETTER'),0) AS deadLetters,COALESCE(SUM(status='LEASED' AND (lease_expires_at IS NULL OR lease_expires_at<=UTC_TIMESTAMP(3))),0) AS expiredLeases FROM sbc_messaging_outbox_v1 WHERE tenant_id=?",[tenant]);
  const counts=Object.fromEntries(['ambiguous','deadLetters','expiredLeases'].map(k=>[k,integer(rows?.[0]?.[k])]));
  if(rows?.length!==1||!Object.values(counts).every(count))throw Error('COUNTS');
  result.outboxHolds={...check(Object.values(counts).every(n=>n===0)?'PASS':'FAIL',Object.values(counts).every(n=>n===0)?'NO_OBSERVED_OUTBOX_EXCEPTIONS':'OUTBOX_EXCEPTIONS_REQUIRE_RECONCILIATION'),counts};
 }catch{result.outboxHolds=check('FAIL','OUTBOX_COUNTS_UNVERIFIED');}
 return result;
}
async function backupObservation({root,manifestSha256,verify=verifyBackup}={}){
 const backupRestore=check('UNVERIFIED','ISOLATED_RESTORE_COVERAGE_AND_OFFSITE_EVIDENCE_REQUIRED');
 if(typeof root!=='string'||!root.startsWith('/')||!/^[a-f0-9]{64}$/.test(manifestSha256||''))return {backupIntegrity:check('UNVERIFIED','INDEPENDENT_BACKUP_PIN_REQUIRED'),backupRestore};
 try{
  const r=await verify({root,manifestSha256});
  return {backupIntegrity:r?.integrityVerified===true&&r.fresh===true&&r.restoreVerified===false?check('PASS','FRESH_PINNED_BYTES_NOT_RESTORE_PROOF'):check('FAIL','BACKUP_STALE_OR_UNVERIFIED'),backupRestore};
 }catch{return {backupIntegrity:check('FAIL','BACKUP_VERIFICATION_FAILED'),backupRestore};}
}
module.exports={inspectOperational,backupObservation};
