'use strict';

const crypto=require('node:crypto');
const VERSION='1.0.0';
const NEED_CODES=Object.freeze([
 'single_page_web_presence','multi_page_web_presence','google_business_profile_visibility',
 'custom_workflow_or_integration','social_profile_setup'
]);
const NEED_SET=new Set(NEED_CODES);
function fail(code,message){return Object.assign(new Error(message||code),{code});}
function clean(value,max){return typeof value==='string'?value.trim().slice(0,max):'';}
function redact(value){
 return clean(value,1200)
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email redacted]')
  .replace(/\b(?:\d[ -]*?){13,19}\b/g,'[number redacted]')
  .replace(/\b\d{3}-\d{2}-\d{4}\b/g,'[ssn redacted]')
  .replace(/(?:\+?1[ .-]?)?(?:\(?\d{3}\)?[ .-]?)\d{3}[ .-]?\d{4}/g,'[phone redacted]');
}
function hash(value){return crypto.createHash('sha256').update(String(value)).digest('hex');}
function createSbcAiCustomerNeedEvidenceStore({pool,enabled=false,schemaVerified=false,authorize}={}){
 const active=enabled===true&&schemaVerified===true&&pool&&typeof pool.getConnection==='function'&&typeof authorize==='function';
 async function access(input,action){
  if(!active)throw fail('CUSTOMER_NEED_STORE_DISABLED','Customer need evidence storage is disabled');
  if(!input.actor||input.actor.role!=='owner'||!clean(String(input.actor.id||''),128))throw fail('CUSTOMER_NEED_ACCESS_DENIED','An identified owner actor is required');
  const tenantId=Number(input.tenantId),customerId=clean(input.customerId,128);
  if(!Number.isSafeInteger(tenantId)||tenantId<1||!customerId)throw fail('CUSTOMER_NEED_SCOPE_REQUIRED','Verified tenant and customer scope are required');
  if(await authorize({tenantId,customerId,actor:input.actor,action})!==true)throw fail('CUSTOMER_NEED_ACCESS_DENIED','Customer need evidence access was not authorized');
  return {tenantId,customerId,actorId:clean(String(input.actor.id),128)};
 }
 async function transaction(fn){
  const connection=await pool.getConnection();
  try{await connection.beginTransaction();const value=await fn(connection);await connection.commit();return value;}
  catch(error){try{await connection.rollback();}catch(_){}throw error;}
  finally{connection.release();}
 }
 function validateNeedCodes(value){
  if(!Array.isArray(value)||value.length<1||value.length>12)throw fail('CUSTOMER_NEED_CODES_INVALID','Provide between one and twelve confirmed need codes');
  const codes=[...new Set(value.map(code=>clean(code,80)))];
  if(codes.some(code=>!NEED_SET.has(code)))throw fail('CUSTOMER_NEED_CODES_INVALID','One or more need codes are not in the approved SBC need catalog');
  return codes;
 }
 async function confirm(input={}){
  const scope=await access(input,'confirm');
  const sourceRef=clean(input.sourceRef,190),sourceType=clean(input.sourceType||'crm_inquiry',40);
  const summary=redact(input.evidenceSummary);
  const idempotencyKey=clean(input.idempotencyKey,190);
  if(!sourceRef||!summary||!idempotencyKey)throw fail('CUSTOMER_NEED_EVIDENCE_REQUIRED','Verified CRM source, evidence summary, and idempotency key are required');
  if(!['crm_inquiry','crm_conversation','owner_verified_note'].includes(sourceType))throw fail('CUSTOMER_NEED_SOURCE_INVALID','Unsupported customer need evidence source');
  const evidenceHash=hash(clean(input.evidenceSummary,1200));
  const codes=validateNeedCodes(input.needCodes);
  return transaction(async db=>{
   const results=[];
   for(const needCode of codes){
    const requestHash=hash(JSON.stringify({needCode,sourceRef,sourceType,evidenceHash}));
    try{
     const [result]=await db.execute("INSERT INTO sbc_ai_customer_need_events (tenant_id,customer_id,need_code,event_type,source_ref,source_type,evidence_summary,evidence_hash,idempotency_key,request_hash,actor_id,created_at) VALUES (?,?,?,'confirmed',?,?,?,?,?,?,?,CURRENT_TIMESTAMP(3))",
      [scope.tenantId,scope.customerId,needCode,sourceRef,sourceType,summary,evidenceHash,idempotencyKey,requestHash,scope.actorId]);
     results.push({id:String(result.insertId),needCode,status:'confirmed'});
    }catch(error){
     if(error?.code!=='ER_DUP_ENTRY')throw error;
     const [rows]=await db.execute('SELECT id,event_type,request_hash AS requestHash FROM sbc_ai_customer_need_events WHERE tenant_id=? AND customer_id=? AND need_code=? AND idempotency_key=? LIMIT 1',[scope.tenantId,scope.customerId,needCode,idempotencyKey]);
     const prior=rows?.[0];
     if(!prior||prior.requestHash!==requestHash)throw fail('CUSTOMER_NEED_IDEMPOTENCY_CONFLICT','Idempotency key was reused for different customer need evidence');
     results.push({id:String(prior.id),needCode,status:prior.event_type==='confirmed'?'already_confirmed':'revoked'});
    }
   }
   return Object.freeze({status:'confirmed',tenantId:scope.tenantId,customerId:scope.customerId,items:Object.freeze(results)});
  });
 }
 async function revoke(input={}){
  const scope=await access(input,'revoke');
  const sourceRef=clean(input.sourceRef,190),idempotencyKey=clean(input.idempotencyKey,190);
  const reason=redact(input.reason);
  const codes=validateNeedCodes(input.needCodes);
  if(!sourceRef||!idempotencyKey||!reason)throw fail('CUSTOMER_NEED_REVOCATION_REQUIRED','Source reference, reason, and idempotency key are required');
  return transaction(async db=>{
   const results=[];
   for(const needCode of codes){
    const requestHash=hash(JSON.stringify({needCode,sourceRef,reason,eventType:'revoked'}));
    try{
     const [result]=await db.execute("INSERT INTO sbc_ai_customer_need_events (tenant_id,customer_id,need_code,event_type,source_ref,source_type,evidence_summary,evidence_hash,idempotency_key,request_hash,actor_id,created_at) VALUES (?,?,?,'revoked',?,'owner_revocation',?,?,?, ?,?,CURRENT_TIMESTAMP(3))",
      [scope.tenantId,scope.customerId,needCode,sourceRef,reason,hash(reason),idempotencyKey,requestHash,scope.actorId]);
     results.push({id:String(result.insertId),needCode,status:'revoked'});
    }catch(error){
     if(error?.code!=='ER_DUP_ENTRY')throw error;
     const [rows]=await db.execute('SELECT id,event_type,request_hash AS requestHash FROM sbc_ai_customer_need_events WHERE tenant_id=? AND customer_id=? AND need_code=? AND idempotency_key=? LIMIT 1',[scope.tenantId,scope.customerId,needCode,idempotencyKey]);
     const prior=rows?.[0];
     if(!prior||prior.requestHash!==requestHash)throw fail('CUSTOMER_NEED_IDEMPOTENCY_CONFLICT','Idempotency key was reused for different revocation content');
     results.push({id:String(prior.id),needCode,status:prior.event_type});
    }
   }
   return Object.freeze({status:'revoked',tenantId:scope.tenantId,customerId:scope.customerId,items:Object.freeze(results)});
  });
 }
 async function listActive(input={}){
  const scope=await access(input,'list');
  const [rows]=await pool.execute("SELECT c.id,c.need_code AS needCode,c.source_ref AS sourceRef,c.source_type AS sourceType,c.evidence_summary AS evidenceSummary,c.evidence_hash AS evidenceHash,c.actor_id AS confirmedBy,c.created_at AS confirmedAt FROM sbc_ai_customer_need_events c WHERE c.tenant_id=? AND c.customer_id=? AND c.event_type='confirmed' AND NOT EXISTS (SELECT 1 FROM sbc_ai_customer_need_events r WHERE r.tenant_id=c.tenant_id AND r.customer_id=c.customer_id AND r.need_code=c.need_code AND r.event_type='revoked' AND r.id>c.id) AND NOT EXISTS (SELECT 1 FROM sbc_ai_customer_need_events n WHERE n.tenant_id=c.tenant_id AND n.customer_id=c.customer_id AND n.need_code=c.need_code AND n.event_type='confirmed' AND n.id>c.id) ORDER BY c.id DESC LIMIT 40",[scope.tenantId,scope.customerId]);
  return Object.freeze((Array.isArray(rows)?rows:[]).map(row=>Object.freeze({
   id:String(row.id),needCode:row.needCode,sourceRef:row.sourceRef,sourceType:row.sourceType,
   evidenceSummary:row.evidenceSummary,evidenceHash:row.evidenceHash,confirmedBy:row.confirmedBy,confirmedAt:row.confirmedAt
  })));
 }
 return Object.freeze({enabled:Boolean(active),confirm,revoke,listActive});
}
module.exports=Object.freeze({VERSION,NEED_CODES,createSbcAiCustomerNeedEvidenceStore});
