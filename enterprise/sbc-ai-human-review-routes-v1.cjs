'use strict';
const VERSION='1.0.0';
function createHandlers({getRuntimeContext,loadCustomerContext}={}){
 if(typeof getRuntimeContext!=='function')throw new TypeError('getRuntimeContext is required');
 async function verifiedScope(req,res){
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return{error:res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'})};
  if(!context.reviewStore||context.reviewStore.enabled!==true)return{error:res.status(503).json({ok:false,error:'HUMAN_REVIEW_CENTER_DISABLED'})};
  const raw=typeof req.query?.customerId==='string'?req.query.customerId:req.body?.customerId;
  const requested=typeof raw==='string'?raw.trim():'';
  if(!requested||requested.length>128)return{error:res.status(400).json({ok:false,error:'CUSTOMER_ID_REQUIRED'})};
  if(typeof loadCustomerContext!=='function')return{error:res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'})};
  let crm;
  try{crm=await loadCustomerContext(req,requested);}
  catch(error){const status=Number.isInteger(error?.status)?error.status:503;return{error:res.status(status).json({ok:false,error:status===404?'CRM_ACCOUNT_NOT_FOUND':status===403?'CRM_ACCESS_DENIED':'CRM_CONTEXT_UNAVAILABLE'})};}
  if(!crm||typeof crm.customerId!=='string'||!crm.customerId)return{error:res.status(503).json({ok:false,error:'VERIFIED_CRM_SCOPE_UNAVAILABLE'})};
  return{context,crm};
 }
 async function status(req,res){
  const context=getRuntimeContext(req)||{};
  const enabled=context.reviewStore?.enabled===true&&context.readOnly!==true&&context.writerLeaseReady===true;
  res.setHeader('Cache-Control','no-store');
  return res.json({ok:true,version:VERSION,enabled,decisionsRequireOwner:true,approvalExecutesActions:false,tenantWideQueue:true,customerScopeRequiredForDecisions:true});
 }
 async function list(req,res){
  const status=typeof req.query?.status==='string'?req.query.status:'pending';
  const limit=Number.isInteger(Number(req.query?.limit))?Math.max(1,Math.min(Number(req.query.limit),100)):25;
  try{
   const requested=typeof req.query?.customerId==='string'?req.query.customerId.trim():'';
   if(!requested){
    const context=getRuntimeContext(req)||{};
    if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
    if(!context.reviewStore||context.reviewStore.enabled!==true)return res.status(503).json({ok:false,error:'HUMAN_REVIEW_CENTER_DISABLED'});
    const items=await context.reviewStore.listTenant({tenantId:context.tenantId,actor:req.user,status,limit});
    res.setHeader('Cache-Control','no-store');
    return res.json({ok:true,items,count:items.length,scope:'tenant'});
   }
   const scope=await verifiedScope(req,res);if(scope.error)return scope.error;
   const items=await scope.context.reviewStore.list({tenantId:scope.context.tenantId,customerId:scope.crm.customerId,actor:req.user,status,limit});
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,items,count:items.length,scope:'customer'});
  }catch(error){
   const code=String(error?.code||'HUMAN_REVIEW_LIST_FAILED').slice(0,80);
   const statusCode=code==='REVIEW_STATUS_INVALID'?400:503;
   return res.status(statusCode).json({ok:false,error:'HUMAN_REVIEW_LIST_FAILED',code});
  }
 }
 async function planAutomation(req,res){
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  if(!context.reviewStore||context.reviewStore.enabled!==true)return res.status(503).json({ok:false,error:'HUMAN_REVIEW_CENTER_DISABLED'});
  if(!context.pool||typeof context.pool.query!=='function')return res.status(503).json({ok:false,error:'AUTOMATION_QUEUE_READER_UNAVAILABLE'});
  if(typeof loadCustomerContext!=='function')return res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'});
  try{
   const result=await require('./sbc-ai-human-review-bridge-v1.cjs').queuePendingAutomationBatchForHumanReview({
    pool:context.pool,tenantId:context.tenantId,reviewStore:context.reviewStore,actor:req.user,
    canRead:()=>req.user?.role==='owner'&&context.readOnly!==true&&context.writerLeaseReady===true,
    limit:Number.isInteger(Number(req.body?.limit))?Math.max(1,Math.min(Number(req.body.limit),20)):10,
    resolveCustomerId:async({eventRef})=>{
     try{const crm=await loadCustomerContext(req,eventRef);return typeof crm?.customerId==='string'?crm.customerId:null;}catch{return null;}
    }
   });
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,planned:result.length,queued:result.filter(x=>x.reviewCreated).length,held:result.filter(x=>!x.reviewCreated).length,results:result});
  }catch(error){
   const code=String(error?.code||'HUMAN_REVIEW_AUTOMATION_PLAN_FAILED').slice(0,80);
   return res.status(503).json({ok:false,error:'HUMAN_REVIEW_AUTOMATION_PLAN_FAILED',code});
  }
 }
 async function decide(req,res){
  const scope=await verifiedScope(req,res);if(scope.error)return scope.error;
  try{
   const result=await scope.context.reviewStore.decide({
    tenantId:scope.context.tenantId,customerId:scope.crm.customerId,actor:req.user,
    reviewId:req.body?.reviewId,decision:req.body?.decision,note:req.body?.note
   });
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,...result});
  }catch(error){
   const code=String(error?.code||'HUMAN_REVIEW_DECISION_FAILED').slice(0,80);
   const status=['REVIEW_DECISION_INVALID','REVIEW_ID_INVALID','REVIEW_NOTE_REQUIRED'].includes(code)?400:
    ['REVIEW_NOT_FOUND'].includes(code)?404:['REVIEW_NOT_PENDING','REVIEW_DECISION_CONFLICT'].includes(code)?409:503;
   return res.status(status).json({ok:false,error:'HUMAN_REVIEW_DECISION_FAILED',code});
  }
 }
 return Object.freeze({status,list,planAutomation,decide});
}
function registerSbcAiHumanReviewRoutes(app,dependencies){
 if(!app||typeof app.get!=='function'||typeof app.post!=='function')throw new TypeError('Express-compatible app is required');
 if(typeof dependencies?.auth!=='function'||typeof dependencies?.ownerOnly!=='function')throw new TypeError('auth and ownerOnly middleware are required');
 const handlers=createHandlers(dependencies);
 app.get('/api/ai/human-review/status',dependencies.auth,dependencies.ownerOnly,handlers.status);
 app.get('/api/ai/human-review/items',dependencies.auth,dependencies.ownerOnly,handlers.list);
 app.post('/api/ai/human-review/automation/plan',dependencies.auth,dependencies.ownerOnly,handlers.planAutomation);
 app.post('/api/ai/human-review/decision',dependencies.auth,dependencies.ownerOnly,handlers.decide);
 return handlers;
}
module.exports=Object.freeze({VERSION,createHandlers,registerSbcAiHumanReviewRoutes});
