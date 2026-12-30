'use strict';
const crypto=require('node:crypto');
const {listAgentIds}=require('./sbc-ai-specialist-registry-v1.cjs');

const EVENT_TRUST=Object.freeze({
 plan_created:'system_metadata',
 context_resolved:'system_metadata',
 context_verified:'verified_context',
 context_missing:'system_metadata',
 analysis_completed:'unverified_model_draft',
 analysis_failed:'system_metadata',
 review_submitted:'unverified_model_draft',
 review_decided:'human_decision',
 review_approved:'human_decision',
 review_rejected:'human_decision',
 review_needs_information:'human_decision',
 review_approval_verified:'human_decision',
 handoff_available:'unverified_model_draft',
 handoff_blocked:'system_metadata'
});
const AGENT_IDS=new Set(listAgentIds());
function fail(code,message){return Object.assign(new Error(message||code),{code});}
function bounded(value,max,label,{required=true}={}){
 if(value===null||value===undefined){if(required)throw fail('SPECIALIST_JOURNEY_INPUT_INVALID',label+' is required');return null;}
 if(typeof value!=='string')throw fail('SPECIALIST_JOURNEY_INPUT_INVALID',label+' must be a string');
 const result=value.trim();
 if((required&&!result)||result.length>max)throw fail('SPECIALIST_JOURNEY_INPUT_INVALID',label+' is empty or exceeds its limit');
 return result||null;
}
function idList(value,maxItems,maxLength,label){
 if(value===undefined||value===null)return[];
 if(!Array.isArray(value)||value.length>maxItems)throw fail('SPECIALIST_JOURNEY_INPUT_INVALID',label+' must be a bounded array');
 return value.map(item=>bounded(item,maxLength,label));
}
function normalize(input={}){
 const tenantId=Number(input.tenantId);
 if(!Number.isSafeInteger(tenantId)||tenantId<=0)throw fail('SPECIALIST_JOURNEY_SCOPE_REQUIRED','A verified tenant ID is required');
 const customerId=bounded(input.customerId,128,'customerId');
 const correlationId=bounded(input.correlationId,128,'correlationId');
 const idempotencyKey=bounded(input.idempotencyKey,190,'idempotencyKey');
 const eventType=bounded(input.eventType,80,'eventType');
 if(!Object.prototype.hasOwnProperty.call(EVENT_TRUST,eventType))throw fail('SPECIALIST_JOURNEY_EVENT_INVALID','Unsupported specialist journey event type');
 const specialistId=bounded(input.specialistId,64,'specialistId',{required:false});
 const sourceSpecialistId=bounded(input.sourceSpecialistId,64,'sourceSpecialistId',{required:false});
 const targetSpecialistId=bounded(input.targetSpecialistId,64,'targetSpecialistId',{required:false});
 for(const value of [specialistId,sourceSpecialistId,targetSpecialistId])if(value&&!AGENT_IDS.has(value))throw fail('SPECIALIST_JOURNEY_SPECIALIST_INVALID','Unknown specialist ID');
 const reviewId=input.reviewId===null||input.reviewId===undefined?null:Number(input.reviewId);
 if(reviewId!==null&&(!Number.isSafeInteger(reviewId)||reviewId<=0))throw fail('SPECIALIST_JOURNEY_REVIEW_ID_INVALID','Review ID must be a positive integer');
 if(['review_submitted','review_decided','review_approved','review_rejected','review_needs_information','review_approval_verified'].includes(eventType)&&reviewId===null)
  throw fail('SPECIALIST_JOURNEY_REVIEW_ID_REQUIRED','A persisted review ID is required for review events');
 if(eventType==='handoff_available'&&(reviewId===null||!sourceSpecialistId||!targetSpecialistId))
  throw fail('SPECIALIST_JOURNEY_HANDOFF_LINEAGE_REQUIRED','An approved review ID and both specialist identities are required for a handoff event');
 if(['context_resolved','context_verified','context_missing','analysis_completed','analysis_failed'].includes(eventType)&&!specialistId)
  throw fail('SPECIALIST_JOURNEY_SPECIALIST_REQUIRED','A specialist identity is required for specialist execution events');
 const trustLevel=bounded(input.trustLevel,40,'trustLevel');
 if(trustLevel!==EVENT_TRUST[eventType])throw fail('SPECIALIST_JOURNEY_TRUST_LEVEL_INVALID','Trust level is fixed by the journey event type');
 const sourceRefs=idList(input.sourceRefs,30,190,'sourceRef');
 const missingInputs=idList(input.missingInputs,40,80,'missingInput');
 return Object.freeze({tenantId,customerId,correlationId,idempotencyKey,eventType,specialistId,sourceSpecialistId,targetSpecialistId,reviewId,trustLevel,sourceRefs,missingInputs});
}
function mapRow(row){
 const parse=value=>{if(Array.isArray(value))return value;if(typeof value!=='string')return[];try{const parsed=JSON.parse(value);return Array.isArray(parsed)?parsed:[];}catch(_){return[];}};
 return Object.freeze({
  eventId:String(row.id),tenantId:Number(row.tenantId),customerId:String(row.customerId),
  correlationId:String(row.correlationId),eventType:String(row.eventType),
  specialistId:row.specialistId||null,sourceSpecialistId:row.sourceSpecialistId||null,
  targetSpecialistId:row.targetSpecialistId||null,reviewId:row.reviewId===null||row.reviewId===undefined?null:String(row.reviewId),
  trustLevel:String(row.trustLevel),sourceRefs:Object.freeze(parse(row.sourceRefs)),
  missingInputs:Object.freeze(parse(row.missingInputs)),actorId:String(row.actorId),
  createdAt:row.createdAt,executionEnabled:false,externalActionsAuthorized:false
 });
}
function createSbcAiSpecialistJourneyStore({pool,enabled=false,schemaVerified=false,authorize}={}){
 const active=enabled===true&&schemaVerified===true&&pool&&typeof pool.execute==='function'&&typeof authorize==='function';
 async function access(input,action){
  if(!active)throw fail('SPECIALIST_JOURNEY_STORE_DISABLED','Specialist journey storage is disabled');
  if(!input.actor||input.actor.role!=='owner'||!bounded(String(input.actor.id||''),128,'actor.id'))throw fail('REVIEW_ACCESS_DENIED','An identified owner actor is required');
  const tenantId=Number(input.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<=0)throw fail('SPECIALIST_JOURNEY_SCOPE_REQUIRED','A verified tenant ID is required');
  const customerId=bounded(input.customerId,128,'customerId');
  if(await authorize({tenantId,customerId,actor:input.actor,action})!==true)throw fail('REVIEW_ACCESS_DENIED','Specialist journey access was not authorized');
  return{tenantId,customerId};
 }
 async function append(input={}){
  const scope=await access(input,'append');
  const data=normalize(input);
  if(scope.tenantId!==data.tenantId||scope.customerId!==data.customerId)throw fail('SPECIALIST_JOURNEY_SCOPE_MISMATCH','Journey scope changed during validation');
  const actorId=bounded(String(input.actor.id),128,'actor.id');
  const requestHash=crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
  try{
   const [result]=await pool.execute('INSERT INTO sbc_ai_specialist_journey_events (tenant_id,customer_id,correlation_id,idempotency_key,request_hash,event_type,specialist_id,source_specialist_id,target_specialist_id,review_id,trust_level,source_refs,missing_inputs,actor_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP(3))',
    [data.tenantId,data.customerId,data.correlationId,data.idempotencyKey,requestHash,data.eventType,data.specialistId,data.sourceSpecialistId,data.targetSpecialistId,data.reviewId,data.trustLevel,JSON.stringify(data.sourceRefs),JSON.stringify(data.missingInputs),actorId]);
   return Object.freeze({status:'recorded',eventId:String(result.insertId),trustLevel:data.trustLevel,executionEnabled:false,externalActionsAuthorized:false});
  }catch(error){
   if(error?.code!=='ER_DUP_ENTRY')throw error;
   const [rows]=await pool.execute('SELECT id,tenant_id AS tenantId,customer_id AS customerId,correlation_id AS correlationId,idempotency_key AS idempotencyKey,request_hash AS requestHash,event_type AS eventType,specialist_id AS specialistId,source_specialist_id AS sourceSpecialistId,target_specialist_id AS targetSpecialistId,review_id AS reviewId,trust_level AS trustLevel,source_refs AS sourceRefs,missing_inputs AS missingInputs,actor_id AS actorId,created_at AS createdAt FROM sbc_ai_specialist_journey_events WHERE tenant_id=? AND customer_id=? AND correlation_id=? AND idempotency_key=? LIMIT 1',[data.tenantId,data.customerId,data.correlationId,data.idempotencyKey]);
   const prior=rows?.[0];if(!prior)throw error;
   if(prior.requestHash!==requestHash)throw fail('SPECIALIST_JOURNEY_IDEMPOTENCY_CONFLICT','Journey idempotency key was reused for different event content');
   return Object.freeze({status:'already_recorded',eventId:String(prior.id),trustLevel:prior.trustLevel,executionEnabled:false,externalActionsAuthorized:false});
  }
 }

 async function appendInTransaction({connection,event,actor}={}){
  if(!connection||typeof connection.execute!=='function')throw fail('SPECIALIST_JOURNEY_TRANSACTION_REQUIRED','An active review transaction connection is required');
  const input={...(event||{}),actor};
  const scope=await access(input,'append');
  const data=normalize(input);
  if(scope.tenantId!==data.tenantId||scope.customerId!==data.customerId)
   throw fail('SPECIALIST_JOURNEY_SCOPE_MISMATCH','Journey scope changed during validation');
  const actorId=bounded(String(actor?.id||''),128,'actor.id');
  const requestHash=crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
  try{
   const [result]=await connection.execute('INSERT INTO sbc_ai_specialist_journey_events (tenant_id,customer_id,correlation_id,idempotency_key,request_hash,event_type,specialist_id,source_specialist_id,target_specialist_id,review_id,trust_level,source_refs,missing_inputs,actor_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP(3))',
    [data.tenantId,data.customerId,data.correlationId,data.idempotencyKey,requestHash,data.eventType,data.specialistId,data.sourceSpecialistId,data.targetSpecialistId,data.reviewId,data.trustLevel,JSON.stringify(data.sourceRefs),JSON.stringify(data.missingInputs),actorId]);
   return Object.freeze({status:'recorded',eventId:String(result.insertId),trustLevel:data.trustLevel,executionEnabled:false,externalActionsAuthorized:false});
  }catch(error){
   if(error?.code!=='ER_DUP_ENTRY')throw error;
   const [rows]=await connection.execute('SELECT id,request_hash AS requestHash,trust_level AS trustLevel FROM sbc_ai_specialist_journey_events WHERE tenant_id=? AND customer_id=? AND correlation_id=? AND idempotency_key=? LIMIT 1',[data.tenantId,data.customerId,data.correlationId,data.idempotencyKey]);
   const prior=rows?.[0];if(!prior)throw error;
   if(prior.requestHash!==requestHash)throw fail('SPECIALIST_JOURNEY_IDEMPOTENCY_CONFLICT','Journey idempotency key was reused for different event content');
   return Object.freeze({status:'already_recorded',eventId:String(prior.id),trustLevel:prior.trustLevel,executionEnabled:false,externalActionsAuthorized:false});
  }
 }
 async function list(input={}){
  const scope=await access(input,'list');
  const correlationId=bounded(input.correlationId,128,'correlationId');
  const requested=Number.isSafeInteger(input.limit)?input.limit:100,limit=Math.max(1,Math.min(requested,250));
  const [rows]=await pool.execute('SELECT id,tenant_id AS tenantId,customer_id AS customerId,correlation_id AS correlationId,event_type AS eventType,specialist_id AS specialistId,source_specialist_id AS sourceSpecialistId,target_specialist_id AS targetSpecialistId,review_id AS reviewId,trust_level AS trustLevel,source_refs AS sourceRefs,missing_inputs AS missingInputs,actor_id AS actorId,created_at AS createdAt FROM sbc_ai_specialist_journey_events WHERE tenant_id=? AND customer_id=? AND correlation_id=? ORDER BY id ASC LIMIT ?',[scope.tenantId,scope.customerId,correlationId,limit]);
  return Object.freeze((Array.isArray(rows)?rows:[]).map(mapRow));
 }
 return Object.freeze({enabled:Boolean(active),append,appendInTransaction,list});
}
module.exports=Object.freeze({VERSION:'1.0.0',EVENT_TRUST,normalize,createSbcAiSpecialistJourneyStore});
