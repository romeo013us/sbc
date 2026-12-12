'use strict';
// Expire only unused preparations. A DIALING attempt can never be released
// by age alone; provider completion must establish its actual outcome.
const {transaction}=require('./sbc-automation-events.cjs');
const J="CASE WHEN JSON_VALID(meta_json) THEN meta_json ELSE '{}' END";
const field=k=>"JSON_UNQUOTE(JSON_EXTRACT("+J+", '$."+k+"'))";
const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const validTime=v=>typeof v==='string'&&iso.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString()===v;
async function recover({pool,tenant,canRun,clock=Date.now,limit=20}){
 if(!Number.isSafeInteger(tenant)||tenant<1||typeof canRun!=='function'||canRun()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
 const now=clock();if(!Number.isSafeInteger(now)||now<900000||!Number.isSafeInteger(limit)||limit<1||limit>20)throw Error('INVALID_CALL_RECOVERY_SCOPE');
 const at=new Date(now).toISOString(),stale=new Date(now-900000).toISOString();
 const r=await transaction(pool,canRun,async tx=>{
  const [rows]=await tx.query("SELECT id,tenant_id,meta_json FROM sbc_activities WHERE tenant_id=? AND activity_type='sbc_call_command_v3' AND "+field('status')+"='PREPARED' AND "+field('expiresAt')+"<=? ORDER BY created_at,id LIMIT ? FOR UPDATE SKIP LOCKED",[tenant,at,limit]);
  if(!Array.isArray(rows)||rows.length>limit||rows.some(x=>Number(x.tenant_id)!==tenant)||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('AGENT_EVIDENCE_UNVERIFIED');
  let expiredPreparesRecovered=0,invalidCallEvidence=0;
  for(const row of rows){
   let m;try{m=typeof row.meta_json==='string'?JSON.parse(row.meta_json):row.meta_json;}catch{}
   if(!m||!/^ccv3_[a-f0-9]{32}$/i.test(row.id)||Number(m.tenantId)!==tenant||!m.actorId||m.status!=='PREPARED'||!validTime(m.expiresAt)||Date.parse(m.expiresAt)>now||m.parentCallSid||m.childCallSid||m.startedAt){invalidCallEvidence++;continue;}
   if(canRun()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
   const [ack]=await tx.query("UPDATE sbc_activities SET meta_json=? WHERE tenant_id=? AND id=? AND activity_type='sbc_call_command_v3' AND "+field('status')+"='PREPARED'",[JSON.stringify({...m,status:'EXPIRED',expiredAt:at}),tenant,row.id]);
   if(ack.affectedRows!==1)throw Error('CALL_RECOVERY_READBACK_FAILED');
   expiredPreparesRecovered++;
  }
  return {expiredPreparesRecovered,invalidCallEvidence};
 });
 if(canRun()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
 const [rows]=await pool.query("SELECT COUNT(*) AS total FROM sbc_activities WHERE tenant_id=? AND activity_type='sbc_call_command_v3' AND "+field('status')+"='DIALING' AND ("+field('startedAt')+" IS NULL OR "+field('startedAt')+" NOT REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' OR "+field('startedAt')+"<=?)",[tenant,stale]);
 const staleDialingHolds=Number(rows?.[0]?.total);
 if(rows?.length!==1||!Number.isSafeInteger(staleDialingHolds)||staleDialingHolds<0)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 return {...r,staleDialingHolds,externalCalls:0,callingAuthorized:false};
}
module.exports={recover};
