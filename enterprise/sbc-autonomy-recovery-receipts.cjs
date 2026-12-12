'use strict';
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const keys=['CUSTOMER_LINK_MISSING','CUSTOMER_LINK_UNUSABLE','CHECKLIST_MISSING','CHECKLIST_INVALID'];
const count=v=>Number.isSafeInteger(v)&&v>=0;
async function record({pool,tenant,report,canWrite}){
 const gate=()=>{if(!Number.isSafeInteger(tenant)||tenant<1||typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};
 gate();
 if(!report||!count(report.held)||!keys.every(k=>count(report.counts?.[k]))||keys.reduce((n,k)=>n+report.counts[k],0)!==report.held||!Array.isArray(report.issues)||report.issues.length!==Math.min(100,report.held)||report.truncated!==(report.held>100)||report.liveProviderVerified!==false||report.deliveryAuthorized!==false||report.issues.some(x=>!keys.includes(x.reason)||!/^([a-f0-9]{64})$/.test(x.orderRef)))throw Error('AGENT_EVIDENCE_UNVERIFIED');
 const next={schema:1,held:report.held,counts:Object.fromEntries(keys.map(k=>[k,report.counts[k]])),issues:report.issues.map(x=>({orderRef:x.orderRef,reason:x.reason})),truncated:report.truncated,liveProviderVerified:false,deliveryAuthorized:false};
 const read=async()=>{gate();const [rows]=await pool.query("SELECT value_json FROM sbc_agent_memory WHERE tenant_id=? AND scope_type='autonomy_recovery' AND scope_id='paid_orders' AND memory_key='recovery_evidence_v1' LIMIT 1",[tenant]);gate();if(!Array.isArray(rows)||rows.length>1)throw Error('AGENT_EVIDENCE_UNVERIFIED');return rows.length?typeof rows[0].value_json==='string'?JSON.parse(rows[0].value_json):rows[0].value_json:null;};
 const old=await read();if(isDeepStrictEqual(old,next))return {created:0,held:next.held};
 const id='recovery_'+createHash('sha256').update(String(tenant)).digest('hex');
 gate();await pool.query("INSERT INTO sbc_agent_memory (memory_id,tenant_id,scope_type,scope_id,memory_key,value_json,sensitivity,source_agent,created_at,updated_at) VALUES (?,?,'autonomy_recovery','paid_orders','recovery_evidence_v1',?,'PRIVATE','GUARDIAN',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE value_json=VALUES(value_json),updated_at=UTC_TIMESTAMP()",[id,tenant,JSON.stringify(next)]);
 if(!isDeepStrictEqual(await read(),next))throw Error('RECOVERY_READBACK_FAILED');
 return {created:1,held:next.held};
}
module.exports={record};
