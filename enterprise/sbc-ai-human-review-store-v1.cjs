'use strict';
const crypto=require('node:crypto');
const VERSION='1.0.0';
const STATUSES=Object.freeze(['pending','approved','rejected','needs_information','expired']);
const DECISIONS=Object.freeze(['approved','rejected','needs_information']);
const RISKS=Object.freeze(['low','medium','high','critical']);
function fail(code,message){return Object.assign(new Error(message||code),{code});}
function clean(value,max){return typeof value==='string'?value.trim().slice(0,max):'';}
function redactText(value){
 return clean(value,8000)
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email redacted]')
  .replace(/\b(?:\d[ -]*?){13,19}\b/g,'[number redacted]')
  .replace(/\b\d{3}-\d{2}-\d{4}\b/g,'[ssn redacted]')
  .replace(/(?:\+?1[ .-]?)?(?:\(?\d{3}\)?[ .-]?)\d{3}[ .-]?\d{4}/g,'[phone redacted]');
}
function redactDeep(value){
 if(typeof value==='string')return redactText(value);
 if(Array.isArray(value))return value.map(redactDeep);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,redactDeep(item)]));
 return value;
}
function jsonObject(value,maxBytes){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError('structured review data must be an object');
 const raw=JSON.stringify(value);
 if(Buffer.byteLength(raw,'utf8')>maxBytes)throw new RangeError('review data exceeds the allowed size');
 const encoded=JSON.stringify(redactDeep(value));
 if(Buffer.byteLength(encoded,'utf8')>maxBytes)throw new RangeError('redacted review data exceeds the allowed size');
 return JSON.parse(encoded);
}
function normalizeSubmission(input={}){
 const idempotencyKey=clean(input.idempotencyKey,190);
 const taskType=clean(input.taskType,80),sourceRef=clean(input.sourceRef,190);
 const title=redactText(clean(input.title,180)),recommendation=redactText(clean(input.recommendation,4000));
 const rationale=redactText(clean(input.rationale,6000));
 if(!idempotencyKey||!taskType||!sourceRef||!title||!recommendation||!rationale)throw fail('REVIEW_SUBMISSION_INVALID','Idempotency key, task type, source reference, title, recommendation and rationale are required');
 const risk=input.risk||'medium';if(!RISKS.includes(risk))throw fail('REVIEW_RISK_INVALID','Unsupported review risk');
 const missingInformation=Array.isArray(input.missingInformation)?input.missingInformation.map(x=>redactText(clean(x,300))).filter(Boolean).slice(0,20):[];
 const evidence=Array.isArray(input.evidence)?input.evidence.slice(0,20).map(x=>jsonObject(x,1200)):[];
 const proposedPlan=jsonObject(input.proposedPlan||{},12000);
 const expiresAt=input.expiresAt?new Date(input.expiresAt):null;
 if(expiresAt&&!Number.isFinite(expiresAt.getTime()))throw fail('REVIEW_EXPIRY_INVALID','Review expiry must be a valid timestamp');
 return {idempotencyKey,taskType,sourceRef,title,recommendation,rationale,risk,missingInformation,evidence,proposedPlan,expiresAt:expiresAt?expiresAt.toISOString():null};
}
function createSbcAiHumanReviewStore({pool,enabled=false,schemaVerified=false,authorize,journeyStore,reviewTelemetry}={}){
 const active=enabled===true&&schemaVerified===true&&pool&&typeof pool.getConnection==='function'&&typeof authorize==='function';
 async function access(input,action){
  if(!active)throw fail('REVIEW_STORE_DISABLED','Human Review Center storage is disabled');
  if(!input.actor||input.actor.role!=='owner'||!clean(String(input.actor.id||''),128))throw fail('REVIEW_ACCESS_DENIED','An identified owner actor is required');
  const tenantId=Number(input.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<=0)throw fail('REVIEW_SCOPE_REQUIRED','A server-derived tenant ID is required');
  const customerId=clean(String(input.customerId??''),128);
  if(!customerId)throw fail('REVIEW_SCOPE_REQUIRED','A verified customer ID is required');
  const allowed=await authorize({tenantId,customerId,actor:input.actor,action});
  if(allowed!==true)throw fail('REVIEW_ACCESS_DENIED','Human review access was not authorized');
  return {tenantId,customerId};
 }
 async function transaction(fn){
  const connection=await pool.getConnection();
  try{await connection.beginTransaction();const result=await fn(connection);await connection.commit();return result;}
  catch(error){try{await connection.rollback();}catch(_){}throw error;}
  finally{connection.release();}
 }
 function mapRow(row){
  const parse=value=>{if(typeof value!=='string')return value||[];try{return JSON.parse(value);}catch(_){return [];}};
  return Object.freeze({id:String(row.id),tenantId:Number(row.tenantId),customerId:row.customerId,status:row.status,
   taskType:row.taskType,sourceRef:row.sourceRef,title:row.title,recommendation:row.recommendation,rationale:row.rationale,
   risk:row.risk,missingInformation:parse(row.missingInformation),evidence:parse(row.evidence),proposedPlan:parse(row.proposedPlan),
   createdAt:row.createdAt,expiresAt:row.expiresAt,decidedAt:row.decidedAt||null,decisionNote:row.decisionNote||null});
 }
 async function tenantAccess(input,action){
  if(!active)throw fail('REVIEW_STORE_DISABLED','Human Review Center storage is disabled');
  if(!input.actor||input.actor.role!=='owner'||!clean(String(input.actor.id||''),128))throw fail('REVIEW_ACCESS_DENIED','An identified owner actor is required');
  const tenantId=Number(input.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<=0)throw fail('REVIEW_SCOPE_REQUIRED','A server-derived tenant ID is required');
  const allowed=await authorize({tenantId,customerId:null,actor:input.actor,action});
  if(allowed!==true)throw fail('REVIEW_ACCESS_DENIED','Tenant review access was not authorized');
  return {tenantId};
 }
 async function submit(input={}){
  const scope=await access(input,'submit');
  const data=normalizeSubmission(input);
  const requestHash=crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
  return transaction(async db=>{
   try{
    const [result]=await db.execute("INSERT INTO sbc_ai_human_reviews (tenant_id,customer_id,idempotency_key,request_hash,status,task_type,source_ref,title,recommendation,rationale,risk,missing_information,evidence,proposed_plan,expires_at,created_at,updated_at) VALUES (?,?,?,?,'pending',?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3))",
     [scope.tenantId,scope.customerId,data.idempotencyKey,requestHash,data.taskType,data.sourceRef,data.title,data.recommendation,data.rationale,data.risk,JSON.stringify(data.missingInformation),JSON.stringify(data.evidence),JSON.stringify(data.proposedPlan),data.expiresAt]);
    return Object.freeze({status:'submitted',reviewId:String(result.insertId),reviewStatus:'pending'});
   }catch(error){
    if(error?.code!=='ER_DUP_ENTRY')throw error;
    const [rows]=await db.execute('SELECT id,status,task_type AS taskType,source_ref AS sourceRef,request_hash AS requestHash FROM sbc_ai_human_reviews WHERE tenant_id=? AND customer_id=? AND idempotency_key=? LIMIT 1',[scope.tenantId,scope.customerId,data.idempotencyKey]);
    const prior=rows?.[0];if(!prior)throw error;
    if(prior.requestHash!==requestHash)throw fail('REVIEW_IDEMPOTENCY_CONFLICT','Review idempotency key was reused for different review content');
    return Object.freeze({status:'already_submitted',reviewId:String(prior.id),reviewStatus:prior.status});
   }
  });
 }
 async function list(input={}){
  const scope=await access(input,'list');
  const status=input.status||'pending';if(!STATUSES.includes(status))throw fail('REVIEW_STATUS_INVALID','Unsupported review status');
  const requested=Number.isSafeInteger(input.limit)?input.limit:25,limit=Math.max(1,Math.min(requested,100));
  const [rows]=await pool.execute('SELECT id,tenant_id AS tenantId,customer_id AS customerId,status,task_type AS taskType,source_ref AS sourceRef,title,recommendation,rationale,risk,missing_information AS missingInformation,evidence,proposed_plan AS proposedPlan,created_at AS createdAt,expires_at AS expiresAt,decided_at AS decidedAt,decision_note AS decisionNote FROM sbc_ai_human_reviews WHERE tenant_id=? AND customer_id=? AND status=? AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP(3)) ORDER BY created_at ASC,id ASC LIMIT ?',[scope.tenantId,scope.customerId,status,limit]);
  return Object.freeze((Array.isArray(rows)?rows:[]).map(mapRow));
 }
 async function listTenant(input={}){
  const scope=await tenantAccess(input,'list_tenant');
  const status=input.status||'pending';if(!STATUSES.includes(status))throw fail('REVIEW_STATUS_INVALID','Unsupported review status');
  const requested=Number.isSafeInteger(input.limit)?input.limit:25,limit=Math.max(1,Math.min(requested,100));
  const [rows]=await pool.execute('SELECT id,tenant_id AS tenantId,customer_id AS customerId,status,task_type AS taskType,source_ref AS sourceRef,title,recommendation,rationale,risk,missing_information AS missingInformation,evidence,proposed_plan AS proposedPlan,created_at AS createdAt,expires_at AS expiresAt,decided_at AS decidedAt,decision_note AS decisionNote FROM sbc_ai_human_reviews WHERE tenant_id=? AND status=? AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP(3)) ORDER BY created_at ASC,id ASC LIMIT ?',[scope.tenantId,status,limit]);
  return Object.freeze((Array.isArray(rows)?rows:[]).map(mapRow));
 }
 async function getApprovedSpecialistDraft(input={}){
  const scope=await access(input,'read_approved_specialist');
  const reviewId=clean(String(input.reviewId??''),32);
  if(!/^\d+$/.test(reviewId))throw fail('REVIEW_ID_INVALID','A valid review ID is required');
  const [rows]=await pool.execute("SELECT id,tenant_id AS tenantId,customer_id AS customerId,status,task_type AS taskType,source_ref AS sourceRef,title,recommendation,rationale,risk,missing_information AS missingInformation,evidence,proposed_plan AS proposedPlan,created_at AS createdAt,expires_at AS expiresAt,decided_at AS decidedAt,decision_note AS decisionNote FROM sbc_ai_human_reviews WHERE id=? AND tenant_id=? AND customer_id=? AND status='approved' AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP(3)) LIMIT 1",[reviewId,scope.tenantId,scope.customerId]);
  const row=rows?.[0];
  if(!row)throw fail('REVIEW_APPROVED_DRAFT_NOT_FOUND','No unexpired approved review exists in this exact tenant and customer scope.');
  const item=mapRow(row);
  if(!item.proposedPlan?.specialistHandoff||item.proposedPlan.specialistHandoff.trustLevel!=='unverified_model_draft')
   throw fail('REVIEW_SPECIALIST_DRAFT_INVALID','The approved review does not contain a valid unverified specialist handoff.');
  return item;
 }
 async function decide(input={}){
  const decision=input.decision;
  if(!DECISIONS.includes(decision))throw fail('REVIEW_DECISION_INVALID','Decision must be approved, rejected, or needs_information');
  const scope=await access(input,'decide:'+decision);
  const reviewId=clean(String(input.reviewId??''),32);
  if(!/^\d+$/.test(reviewId))throw fail('REVIEW_ID_INVALID','A valid review ID is required');
  const note=clean(input.note,2000);
  if(decision!=='approved'&&!note)throw fail('REVIEW_NOTE_REQUIRED','A reason is required for rejection or an information request');
  const result=await transaction(async db=>{
   const [rows]=await db.execute('SELECT id,status,task_type AS taskType,source_ref AS sourceRef,proposed_plan AS proposedPlan,CASE WHEN expires_at IS NOT NULL AND expires_at<=CURRENT_TIMESTAMP(3) THEN 1 ELSE 0 END AS isExpired FROM sbc_ai_human_reviews WHERE id=? AND tenant_id=? AND customer_id=? FOR UPDATE',[reviewId,scope.tenantId,scope.customerId]);
   const review=rows?.[0];if(!review)throw fail('REVIEW_NOT_FOUND','Review item was not found in this tenant and customer scope');
   if(review.status!=='pending')throw fail('REVIEW_NOT_PENDING','Only pending review items can receive a decision');
   if(Number(review.isExpired)===1){
    await db.execute("UPDATE sbc_ai_human_reviews SET status='expired',decision_note='Automatically expired before human decision',decided_by='system:expiry',decided_at=CURRENT_TIMESTAMP(3),updated_at=CURRENT_TIMESTAMP(3) WHERE id=? AND tenant_id=? AND customer_id=? AND status='pending'",[reviewId,scope.tenantId,scope.customerId]);
    await db.execute('INSERT INTO sbc_ai_human_review_audit (review_id,tenant_id,customer_id,actor_id,event_type,decision_note,created_at) VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP(3))',[reviewId,scope.tenantId,scope.customerId,'system:expiry','system_expired','Review expired before a human decision']);
    return Object.freeze({reviewId,status:'expired',decisionRecorded:false,actionExecuted:false,requiresSeparateAuthorization:true});
   }
   const [updated]=await db.execute('UPDATE sbc_ai_human_reviews SET status=?,decision_note=?,decided_by=?,decided_at=CURRENT_TIMESTAMP(3),updated_at=CURRENT_TIMESTAMP(3) WHERE id=? AND tenant_id=? AND customer_id=? AND status=\'pending\'',[decision,note||null,clean(String(input.actor.id||''),128),reviewId,scope.tenantId,scope.customerId]);
   if(Number(updated.affectedRows)!==1)throw fail('REVIEW_DECISION_CONFLICT','Review item changed before the decision was recorded');
   await db.execute('INSERT INTO sbc_ai_human_review_audit (review_id,tenant_id,customer_id,actor_id,event_type,decision_note,created_at) VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP(3))',[reviewId,scope.tenantId,scope.customerId,clean(String(input.actor.id||''),128),'human_decision:'+decision,note||null]);
   let proposedPlan=review.proposedPlan;
   if(typeof proposedPlan==='string'){try{proposedPlan=JSON.parse(proposedPlan);}catch(_){proposedPlan={};}}
   const handoff=proposedPlan?.specialistHandoff;
   if(handoff&&journeyStore?.enabled===true){
    if(typeof journeyStore.appendInTransaction!=='function')throw fail('REVIEW_JOURNEY_TRANSACTION_UNAVAILABLE','Atomic specialist journey audit is unavailable');
    await journeyStore.appendInTransaction({connection:db,actor:input.actor,event:{
     tenantId:scope.tenantId,customerId:scope.customerId,correlationId:handoff.correlationId,
     idempotencyKey:'review-decided:'+reviewId+':'+decision,eventType:'review_'+decision,
     specialistId:handoff.targetSpecialistId||handoff.sourceSpecialistId||null,
     sourceSpecialistId:handoff.sourceSpecialistId||null,targetSpecialistId:handoff.targetSpecialistId||null,
     reviewId:Number(reviewId),trustLevel:'human_decision',sourceRefs:Array.isArray(handoff.sourceRefs)?handoff.sourceRefs:[],
     missingInputs:Array.isArray(handoff.missingTargetInputs)?handoff.missingTargetInputs:[]
    }});
   }
   return Object.freeze({reviewId,status:decision,decisionRecorded:true,actionExecuted:false,requiresSeparateAuthorization:true});
  });
  if(result?.decisionRecorded===true&&typeof reviewTelemetry==='function'){
   const decisionEvent={approved:'review_approved',rejected:'review_rejected',needs_information:'review_needs_information'}[decision];
   try{await reviewTelemetry(decisionEvent);}
   catch(error){console.warn('[SBC_AI_FLAT_TELEMETRY] committed Human Review decision record failed:',String(error?.code||error?.message||error));}
  }
  return result;
 }
 return Object.freeze({enabled:Boolean(active),submit,list,listTenant,getApprovedSpecialistDraft,decide});
}
module.exports=Object.freeze({VERSION,STATUSES,DECISIONS,RISKS,normalizeSubmission,createSbcAiHumanReviewStore});
