'use strict';
const policy=require('./sbc-voice-dial-policy.cjs');
const voice=require('./sbc-call-command-live-v3.cjs');
function tenantId(value){
 const n=Number(value);
 if(!Number.isSafeInteger(n)||n<=0)throw Error('TENANT_CONTEXT_REQUIRED');
 return n;
}
async function record(input={}){
 const tenant=tenantId(input.tenantId);
 const phone=voice.phone(input.phone);
 if(!phone||!input.pool||typeof input.pool.getConnection!=='function')throw Error('AI_VOICE_CONSENT_STORAGE_UNAVAILABLE');
 if(typeof input.granted!=='boolean')throw Error('AI_VOICE_CONSENT_EVENT_REQUIRED');
 const source=String(input.source||'').trim().slice(0,120);
 const text=String(input.consentText||'').trim().slice(0,4000);
 const version=String(input.consentVersion||'').trim().slice(0,80);
 if(!source||(input.granted&& (text.length<20||!version)))throw Error('AI_VOICE_CONSENT_EVIDENCE_REQUIRED');
 const eventType=input.granted?'GRANTED':'REVOKED';
 const contactId=input.contactId==null?null:String(input.contactId).trim().slice(0,120)||null;
 const evidenceReference=input.evidenceReference==null?null:String(input.evidenceReference).trim().slice(0,255)||null;
 const actorId=input.actorId==null?null:String(input.actorId).trim().slice(0,120)||null;
 await policy.withLock(input.pool,async(conn,key,eventContext)=>{
  const [saved]=await conn.query(`INSERT INTO sbc_ai_voice_consent_ledger
   (tenant_id,contact_id,phone,channel,purpose,event_type,consent_text,consent_version,consent_source,evidence_reference,actor_id,event_order,occurred_at,created_at)
   VALUES(?,?,?,'voice','ai_sales_call',?,?,?,?,?,?,?,?,UTC_TIMESTAMP(6))`,
   [tenant,contactId,phone,eventType,text||null,version||null,source,evidenceReference,actorId,eventContext.eventOrder,eventContext.occurredAt]);
  if(saved?.affectedRows!==1)throw Error('AI_VOICE_CONSENT_WRITE_UNCONFIRMED');
 },input.granted?policy.lockName(tenant,phone):null,0,async conn=>{
  // Allocate and commit a per-phone event sequence before a grant can wait
  // behind the dial lock. Sequence gaps are safe; reordering is not.
  await conn.beginTransaction();
  try{
   await conn.query(`INSERT INTO sbc_ai_voice_consent_event_order(tenant_id,phone,event_order)
    VALUES(?,?,LAST_INSERT_ID(1))
    ON DUPLICATE KEY UPDATE event_order=LAST_INSERT_ID(event_order+1)`,[tenant,phone]);
   const [sequenceRows]=await conn.query('SELECT LAST_INSERT_ID() AS event_order');
   const eventOrder=Number(sequenceRows?.[0]?.event_order);
   const [timeRows]=await conn.query("SELECT DATE_FORMAT(UTC_TIMESTAMP(6),'%Y-%m-%d %H:%i:%s.%f') AS occurred_at");
   const occurredAt=timeRows?.[0]?.occurred_at;
   if(!Number.isSafeInteger(eventOrder)||eventOrder<1)throw Error('AI_VOICE_CONSENT_SEQUENCE_UNAVAILABLE');
   if(typeof occurredAt!=='string'||!/^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}\\.\\d{6}$/.test(occurredAt))
    throw Error('AI_VOICE_CONSENT_TIMESTAMP_UNAVAILABLE');
   await conn.commit();
   return {eventOrder,occurredAt};
  }catch(error){try{await conn.rollback();}catch{}throw error;}
 });
 return Object.freeze({tenantId:tenant,contactId,phone,channel:'voice',purpose:'ai_sales_call',eventType});
}
module.exports=Object.freeze({record});
