'use strict';
const crypto=require('node:crypto');
const VERSION='1.0.0';
function err(code,message){return Object.assign(new Error(message||code),{code});}
function clean(value,max){return typeof value==='string'?value.trim().slice(0,max):'';}
function redact(value){
 return clean(value,8000)
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email redacted]')
  .replace(/(?:\+?1[ .-]?)?(?:\(?\d{3}\)?[ .-]?)\d{3}[ .-]?\d{4}/g,'[phone redacted]')
  .replace(/\b\d{3}-\d{2}-\d{4}\b/g,'[ssn redacted]')
  .replace(/\b(?:\d[ -]*?){13,19}\b/g,'[number redacted]');
}
function createSbcAiConversationStore({pool,enabled=false,schemaVerified=false,authorize}={}){
 const active=enabled===true&&schemaVerified===true&&pool&&typeof pool.execute==='function'&&typeof authorize==='function';
 async function access({tenantId,customerId,conversationId,actor,action}){
  if(!active)throw err('CONVERSATION_STORE_DISABLED','Conversation storage is not enabled');
  if(!actor||actor.role!=='owner')throw err('CONVERSATION_ACCESS_DENIED','Owner authorization is required');
  const tenant=Number(tenantId);
  if(!Number.isSafeInteger(tenant)||tenant<=0)throw err('CONVERSATION_SCOPE_REQUIRED','A server-derived tenant ID is required');
  const customer=clean(String(customerId??''),128),conversation=clean(conversationId,128);
  if(!customer||!conversation)throw err('CONVERSATION_SCOPE_REQUIRED','Customer and conversation IDs are required');
  const allowed=await authorize({tenantId:tenant,customerId:customer,conversationId:conversation,actor,action});
  if(allowed!==true)throw err('CONVERSATION_ACCESS_DENIED','Conversation access was not authorized');
  return {tenantId:tenant,customerId:customer,conversationId:conversation};
 }
 async function findTurn(scope,turnId,role){
  const [rows]=await pool.execute('SELECT content_hash AS contentHash FROM sbc_ai_conversations WHERE tenant_id=? AND customer_id=? AND conversation_id=? AND turn_id=? AND speaker=? LIMIT 1',[scope.tenantId,scope.customerId,scope.conversationId,turnId,role]);
  return Array.isArray(rows)?rows[0]||null:null;
 }
 async function append(input={}){
  const scope=await access({...input,action:'append'});
  const turnId=clean(input.turnId,128),role=input.role;
  const message=redact(input.content);
  if(!turnId||!['user','assistant'].includes(role)||!message)throw err('CONVERSATION_TURN_INVALID','Turn ID, role and non-empty text are required');
  const contentHash=crypto.createHash('sha256').update(message).digest('hex');
  try{
   await pool.execute('INSERT INTO sbc_ai_conversations (tenant_id,customer_id,conversation_id,turn_id,speaker,message_text,content_hash,created_at) VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP(3))',[scope.tenantId,scope.customerId,scope.conversationId,turnId,role,message,contentHash]);
   return Object.freeze({status:'stored',turnId,role});
  }catch(error){
   if(error?.code!=='ER_DUP_ENTRY')throw error;
   const existing=await findTurn(scope,turnId,role);
   if(existing&&existing.contentHash===contentHash)return Object.freeze({status:'already_stored',turnId,role});
   throw err('CONVERSATION_IDEMPOTENCY_CONFLICT','The turn ID was already used for different content');
  }
 }
 async function history(input={}){
  const scope=await access({...input,action:'read'});
  const requested=Number.isSafeInteger(input.limit)?input.limit:20;
  const limit=Math.max(1,Math.min(requested,40));
  const [rows]=await pool.execute('SELECT turn_id AS turnId,speaker AS role,message_text AS content,created_at AS createdAt FROM sbc_ai_conversations WHERE tenant_id=? AND customer_id=? AND conversation_id=? ORDER BY created_at DESC,id DESC LIMIT ?',[scope.tenantId,scope.customerId,scope.conversationId,limit]);
  return Object.freeze((Array.isArray(rows)?rows:[]).reverse().map(row=>Object.freeze({
   turnId:row.turnId,role:row.role,content:row.content,createdAt:row.createdAt instanceof Date?row.createdAt.toISOString():row.createdAt
  })));
 }
 return Object.freeze({enabled:Boolean(active),append,history});
}
module.exports=Object.freeze({VERSION,redact,createSbcAiConversationStore});
