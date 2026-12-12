'use strict';
// A durable cursor for read-only federation audit pages. Never calls a provider
// inside a retried SQL transaction; an interrupted page may only repeat reads.
const {createHash,randomUUID}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {transaction}=require('./sbc-automation-events.cjs');
const keys=['examined','excluded','activated','pending','expired','held','externalCalls'];
const zero=()=>Object.fromEntries(keys.map(k=>[k,0]));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const scan=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const cursor=v=>typeof v==='string'&&/^[A-Za-z0-9._:-]{6,80}$/.test(v);
const lease=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const DAY=86400000,LEASE=120000,RATE=60000,MAX_PAGES=10000,LIMIT=10;
function gate(fn){if(typeof fn!=='function'||fn()!==true)throw Error('SYNC_GATE_CLOSED');}
function verifyTotals(t){
 return t&&keys.every(k=>count(t[k]))&&t.examined===t.excluded+t.activated+t.pending+t.held&&t.expired<=t.held&&t.externalCalls<=t.examined-t.excluded;
}
function validate(s){
 if(s===null)return;
 if(!s||s.schema!==1||!scan(s.scanId)||!['READY','RUNNING','COMPLETE'].includes(s.state)||!count(s.pagesCompleted)||s.pagesCompleted>MAX_PAGES||!count(s.startedAt)||!count(s.lastAttemptAt)||s.lastAttemptAt<s.startedAt||!verifyTotals(s.totals)||!(s.cursor===''||cursor(s.cursor))||s.totals.examined>s.pagesCompleted*LIMIT||
 (s.state==='RUNNING'?(!lease(s.leaseToken)||!count(s.leaseUntil)||s.leaseUntil!==s.lastAttemptAt+LEASE):(s.leaseToken!==null||s.leaseUntil!==null)))throw Error('SYNC_CHECKPOINT_EVIDENCE_UNVERIFIED');
}
function report(s,replayed=false){
 return {schema:1,scanId:s.scanId,state:s.state,pagesCompleted:s.pagesCompleted,totals:{...s.totals},startedAt:new Date(s.startedAt).toISOString(),lastAttemptAt:new Date(s.lastAttemptAt).toISOString(),replayed,readOnly:true,inventoryVerified:false,entitlementsVerified:false,paymentProviderVerified:false,productionCertified:false,activationCreated:false};
}
async function advance({store,audit,tenant,clock=Date.now,canRead,scanId,page,...options}={}){
 gate(canRead);
 if(!store||typeof store.change!=='function'||typeof audit!=='function'||!Number.isSafeInteger(tenant)||tenant<1||!scan(scanId)||!count(page)||page>=MAX_PAGES)throw Error('SYNC_CHECKPOINT_INVALID');
 const now=clock();if(!count(now)||now<1e12||now>=1e13)throw Error('SYNC_CHECKPOINT_INVALID');
 const token=randomUUID();
 const claim=await store.change(old=>{
  gate(canRead);validate(old);
  if(old&&old.scanId!==scanId&&old.state!=='COMPLETE'&&!(now-old.startedAt>DAY&&(old.state!=='RUNNING'||now>=old.leaseUntil)))throw Error('SYNC_CHECKPOINT_ACTIVE');
  if(!old||old.scanId!==scanId){
   if(page!==0)throw Error('SYNC_CHECKPOINT_PAGE_CONFLICT');
   if(old&&now<old.lastAttemptAt+RATE)throw Error('SYNC_CHECKPOINT_RATE_LIMIT');
   old={schema:1,scanId,state:'READY',pagesCompleted:0,cursor:'',startedAt:now,lastAttemptAt:now,leaseToken:null,leaseUntil:null,totals:zero()};
  }else{
   if(page<old.pagesCompleted)return {state:old,value:{replay:report(old,true)}};
   if(page!==old.pagesCompleted||old.state==='COMPLETE')throw Error('SYNC_CHECKPOINT_PAGE_CONFLICT');
   if(now<old.lastAttemptAt)throw Error('SYNC_CHECKPOINT_CLOCK_INVALID');
   if(now-old.startedAt>DAY)throw Error('SYNC_CHECKPOINT_STALE');
   if(old.state==='RUNNING'&&now<old.leaseUntil)throw Error('SYNC_CHECKPOINT_BUSY');
   if(now-old.lastAttemptAt<RATE)throw Error('SYNC_CHECKPOINT_RATE_LIMIT');
  }
  const next={...old,state:'RUNNING',lastAttemptAt:now,leaseToken:token,leaseUntil:now+LEASE};
  return {state:next,value:{cursor:next.cursor,leaseUntil:next.leaseUntil}};
 });
 if(claim.replay)return claim.replay;
 gate(canRead);
 const result=await audit({...options,tenant,clock,canRead,cursor:claim.cursor,limit:LIMIT});
 gate(canRead);
 const checked=Date.parse(result?.checkedAt),end=clock();
 if(!result||result.schema!==1||!verifyTotals(result)||result.examined>LIMIT||typeof result.completePage!=='boolean'||(result.completePage?result.nextCursor!==null:(!cursor(result.nextCursor)||result.nextCursor<=claim.cursor||result.examined!==LIMIT))||!Number.isFinite(checked)||checked<now||checked>end||result.readOnly!==true||['inventoryVerified','entitlementsVerified','paymentProviderVerified','productionCertified','activationCreated'].some(k=>result[k]!==false))throw Error('SYNC_CHECKPOINT_EVIDENCE_UNVERIFIED');
 return store.change(old=>{
  gate(canRead);validate(old);
  if(!old||old.scanId!==scanId||old.pagesCompleted!==page||old.state!=='RUNNING'||old.leaseToken!==token||clock()>=old.leaseUntil)throw Error('SYNC_CHECKPOINT_LEASE_LOST');
  const totals=Object.fromEntries(keys.map(k=>[k,old.totals[k]+result[k]]));
  const next={...old,totals,pagesCompleted:page+1,state:result.completePage?'COMPLETE':'READY',cursor:result.completePage?old.cursor:result.nextCursor,leaseToken:null,leaseUntil:null};
  validate(next);return {state:next,value:report(next)};
 });
}
function createStore(pool,tenant,canWrite){
 if(!pool||!Number.isSafeInteger(tenant)||tenant<1)throw Error('SYNC_CHECKPOINT_INVALID');
 const id='obsync_'+createHash('sha256').update(String(tenant)).digest('hex');
 const where="tenant_id=? AND memory_id=? AND scope_type='officebox_sync' AND scope_id='activation' AND memory_key='checkpoint_v1'";
 const read=async(tx,lock=false)=>{
  gate(canWrite);const [rows]=await tx.query("SELECT value_json FROM sbc_agent_memory WHERE "+where+" LIMIT 1"+(lock?' FOR UPDATE':''),[tenant,id]);gate(canWrite);
  if(!Array.isArray(rows)||rows.length!==1)throw Error('SYNC_CHECKPOINT_STORAGE_UNVERIFIED');
  const value=rows[0].value_json,parsed=typeof value==='string'?JSON.parse(value):value;validate(parsed);return parsed;
 };
 return {async change(fn){
  const committed=await transaction(pool,canWrite,async tx=>{
   gate(canWrite);
   await tx.query("INSERT INTO sbc_agent_memory (memory_id,tenant_id,scope_type,scope_id,memory_key,value_json,sensitivity,source_agent,created_at,updated_at) VALUES (?,?,'officebox_sync','activation','checkpoint_v1','null','PRIVATE','GUARDIAN',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE memory_id=memory_id",[id,tenant]);
   const old=await read(tx,true),next=fn(old);validate(next.state);
   if(!isDeepStrictEqual(old,next.state)){
    gate(canWrite);const [ack]=await tx.query("UPDATE sbc_agent_memory SET value_json=?,updated_at=UTC_TIMESTAMP() WHERE "+where,[JSON.stringify(next.state),tenant,id]);
    if(ack?.affectedRows!==1)throw Error('SYNC_CHECKPOINT_STORAGE_UNVERIFIED');
    if(!isDeepStrictEqual(await read(tx,true),next.state))throw Error('SYNC_CHECKPOINT_STORAGE_UNVERIFIED');
   }
   return next;
  });
  // A changed state after commit is not evidence for this request.
  if(!isDeepStrictEqual(await read(pool),committed.state))throw Error('SYNC_CHECKPOINT_STORAGE_UNVERIFIED');
  return committed.value;
 }};
}
module.exports={advance,createStore};
