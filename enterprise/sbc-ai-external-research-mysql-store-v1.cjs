'use strict';
const crypto=require('node:crypto');
const VERSION='1.0.0';
const PROVIDERS=new Set(['places_search','places_details','exa','firecrawl']);
function fail(code,message){return Object.assign(new Error(message||code),{code});}
function scope(input){
 const tenantId=Number(input?.tenantId),customerId=typeof input?.customerId==='string'?input.customerId.trim():'';
 const inputHash=typeof input?.inputHash==='string'?input.inputHash.trim().toLowerCase():'';
 if(!Number.isSafeInteger(tenantId)||tenantId<1||!customerId||customerId.length>128||!/^[a-f0-9]{64}$/.test(inputHash))
  throw fail('SBC_EXTERNAL_RESEARCH_SCOPE_INVALID','A tenant, customer, and SHA-256 input hash are required');
 return {tenantId,customerId,inputHash};
}
function day(value){
 const date=new Date(value||Date.now());
 if(!Number.isFinite(date.getTime()))throw new TypeError('A valid quota timestamp is required');
 return date.toISOString().slice(0,10);
}
function packetJson(value){
 const json=JSON.stringify(value);
 if(typeof json!=='string'||Buffer.byteLength(json)>32000)throw fail('SBC_EXTERNAL_RESEARCH_CACHE_PACKET_TOO_LARGE');
 return json;
}
function createMysqlExternalResearchStore(pool){
 if(!pool||typeof pool.execute!=='function')throw new TypeError('mysql2-compatible pool with execute() is required');
 async function getCache(input){
  const key=scope(input),at=new Date(input.now||Date.now());
  if(!Number.isFinite(at.getTime()))throw new TypeError('A valid cache timestamp is required');
  const [rows]=await pool.execute(
   "SELECT packet_json AS packetJson FROM sbc_external_research_cache_quota WHERE tenant_id=? AND customer_id=? AND input_hash=? AND provider_key='cache' AND expires_at>? ORDER BY created_at DESC LIMIT 1",
   [key.tenantId,key.customerId,key.inputHash,at.toISOString().slice(0,23).replace('T',' ')]
  );
  if(!Array.isArray(rows)||!rows[0])return null;
  try{return JSON.parse(rows[0].packetJson);}catch{throw fail('SBC_EXTERNAL_RESEARCH_CACHE_CORRUPT');}
 }
 async function putCache(input){
  const key=scope(input),json=packetJson(input.packet),at=new Date(input.now||Date.now());
  if(!Number.isFinite(at.getTime()))throw new TypeError('A valid cache timestamp is required');
  const expires=new Date(at.getTime()+86400000);
  await pool.execute(
   "INSERT INTO sbc_external_research_cache_quota (tenant_id,customer_id,input_hash,provider_key,quota_date,request_count,packet_json,expires_at,created_at,updated_at) VALUES (?,?,?,'cache',?,0,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE packet_json=VALUES(packet_json),expires_at=VALUES(expires_at),updated_at=UTC_TIMESTAMP(3)",
   [key.tenantId,key.customerId,key.inputHash,day(at),json,expires.toISOString().slice(0,23).replace('T',' ')]
  );
  return true;
 }
 async function reserveQuota(input){
  const tenantId=Number(input?.tenantId),provider=typeof input?.provider==='string'?input.provider.trim().toLowerCase():'';
  const limit=Number(input?.limit),quotaDate=day(input?.now);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)throw fail('SBC_EXTERNAL_RESEARCH_SCOPE_INVALID');
  if(!PROVIDERS.has(provider))throw fail('SBC_EXTERNAL_RESEARCH_PROVIDER_INVALID');
  if(!Number.isSafeInteger(limit)||limit<1||limit>100000)throw fail('SBC_EXTERNAL_RESEARCH_QUOTA_LIMIT_INVALID');
  // Provider credentials are application-wide, so quota rows use reserved tenant_id=0 across all SBC tenants.
  const inputHash=crypto.createHash('sha256').update('provider-quota:'+provider).digest('hex');
  for(let attempt=0;attempt<8;attempt++){
   const connection=typeof pool.getConnection==='function'?await pool.getConnection():pool;
   let transactionStarted=false;
   try{
    if(typeof connection.beginTransaction!=='function')throw fail('SBC_EXTERNAL_RESEARCH_TRANSACTION_CONNECTION_REQUIRED');
    await connection.beginTransaction();transactionStarted=true;
    await connection.execute(
     "INSERT IGNORE INTO sbc_external_research_cache_quota (tenant_id,customer_id,input_hash,provider_key,quota_date,request_count) VALUES (0,'',?,?,?,0)",
     [inputHash,provider,quotaDate]
    );
    const [rows]=await connection.execute(
     "SELECT request_count FROM sbc_external_research_cache_quota WHERE tenant_id=0 AND customer_id='' AND input_hash=? AND provider_key=? AND quota_date=? FOR UPDATE",
     [inputHash,provider,quotaDate]
    );
    const current=Number(rows?.[0]?.request_count);
    if(!Number.isSafeInteger(current)||current<0)throw fail('SBC_EXTERNAL_RESEARCH_QUOTA_ROW_INVALID');
    if(current>=limit){
     await connection.commit();transactionStarted=false;
     return Object.freeze({allowed:false,provider,limit,quotaDate});
    }
    const [updated]=await connection.execute(
     "UPDATE sbc_external_research_cache_quota SET request_count=request_count+1,updated_at=UTC_TIMESTAMP(3) WHERE tenant_id=0 AND customer_id='' AND input_hash=? AND provider_key=? AND quota_date=? AND request_count < ?",
     [inputHash,provider,quotaDate,limit]
    );
    if(Number(updated?.affectedRows)!==1)throw fail('SBC_EXTERNAL_RESEARCH_QUOTA_RESERVATION_FAILED');
    await connection.commit();transactionStarted=false;
    return Object.freeze({allowed:true,provider,limit,quotaDate});
   }catch(error){
    if(transactionStarted)try{await connection.rollback();}catch{}
    const retryable=['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(error?.code);
    if(!retryable||attempt===7)throw error;
   }finally{connection.release?.();}
   await new Promise(resolve=>setTimeout(resolve,Math.min(100,10*(attempt+1))));
  }
  throw fail('SBC_EXTERNAL_RESEARCH_QUOTA_RETRY_EXHAUSTED');
 }
 return Object.freeze({version:VERSION,getCache,putCache,reserveQuota});
}
module.exports=Object.freeze({VERSION,PROVIDERS,createMysqlExternalResearchStore});
