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
  const connection=typeof pool.getConnection==='function'?await pool.getConnection():pool;
  try{
   await connection.execute(
    'INSERT INTO sbc_external_research_cache_quota (tenant_id,customer_id,input_hash,provider_key,quota_date,request_count,packet_json,expires_at,created_at,updated_at) VALUES (?,\'\',?,?,?,LAST_INSERT_ID(1),NULL,NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE request_count = IF(request_count < ?, LAST_INSERT_ID(request_count + 1), LAST_INSERT_ID(0)),updated_at=UTC_TIMESTAMP(3)',
    [0,inputHash,provider,quotaDate,limit]
   );
   const [rows]=await connection.execute('SELECT LAST_INSERT_ID() AS reservedCount');
   return Object.freeze({allowed:Number(rows?.[0]?.reservedCount)>0,provider,limit,quotaDate});
  }finally{connection.release?.();}
 }
 return Object.freeze({version:VERSION,getCache,putCache,reserveQuota});
}
module.exports=Object.freeze({VERSION,PROVIDERS,createMysqlExternalResearchStore});
