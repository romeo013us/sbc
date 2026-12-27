'use strict';
const {createSbcAiAccountManagerService}=require('./sbc-ai-account-manager-service-v1.cjs');
const {createInitialKnowledgeBase}=require('./sbc-ai-knowledge-base-v1.cjs');
const VERSION='1.0.0';
function createHandlers({getRuntimeContext,loadCustomerContext,env=process.env,fetchImpl=global.fetch}={}){
 if(typeof getRuntimeContext!=='function')throw new TypeError('getRuntimeContext is required');
 function createServiceForRequest(req){
  const context=getRuntimeContext()||{};
  const executionEnabled=env.SBC_AI_PROVIDER_EXECUTION_ENABLED==='true';
  const ownerExecutionGate=async()=>({
   enabled:executionEnabled,
   approved:executionEnabled&&req.user?.role==='owner'&&req.body?.approveModelExecution===true
  });
  return createSbcAiAccountManagerService({
   env,fetchImpl,ledger:context.ledger,conversationStore:context.conversationStore,
   knowledgeBase:createInitialKnowledgeBase(),
   ownerExecutionGate,providerExecutionEnabled:executionEnabled,
   spendLedgerSchemaVerified:env.SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED==='true',
   maxOutputTokens:Number(env.SBC_AI_MAX_OUTPUT_TOKENS||1200),
   specialistRecommendationsEnabled:env.SBC_AI_SPECIALIST_RECOMMENDATIONS_ENABLED==='true',
   humanReviewStore:context.humanReviewStore,
   crmScopeAuthorizer:context.crmScopeAuthorizer,
   crmContextResolver:context.crmContextResolver
  });
 }
 async function benchmark(req,res){
  if(req.body?.approveModelExecution!==true)return res.status(403).json({ok:false,error:'EXPLICIT_OWNER_MODEL_APPROVAL_REQUIRED'});
  const context=getRuntimeContext()||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const service=createServiceForRequest(req);
  if(!service.enabled)return res.status(503).json({ok:false,error:'AI_ACCOUNT_MANAGER_NOT_READY',reason:service.status.reason});
  try{
   const runId=String(req.requestId||require('node:crypto').randomUUID()).slice(0,120);
   const result=await require('./sbc-ai-account-manager-benchmark-v1.cjs').runShadowBenchmark({service,runId});
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,...result});
  }catch(error){
   const code=String(error?.code||'AI_ACCOUNT_MANAGER_BENCHMARK_FAILED').slice(0,80);
   console.error('[SBC_AI_ACCOUNT_MANAGER] shadow benchmark failed:',code);
   return res.status(503).json({ok:false,error:'AI_ACCOUNT_MANAGER_BENCHMARK_FAILED',code});
  }
 }
 async function recommendSpecialists(req,res){
  if(req.body?.approveModelExecution!==true)return res.status(403).json({ok:false,error:'EXPLICIT_OWNER_MODEL_APPROVAL_REQUIRED'});
  const context=getRuntimeContext()||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const customerId=typeof req.body?.customerId==='string'?req.body.customerId.trim():'';
  const sourceRef=typeof req.body?.sourceRef==='string'?req.body.sourceRef.trim():'';
  const idempotencyKey=typeof req.body?.idempotencyKey==='string'?req.body.idempotencyKey.trim():'';
  const taskType=typeof req.body?.taskType==='string'?req.body.taskType:'solution_consulting';
  if(!customerId||customerId.length>100||!sourceRef||sourceRef.length>190||!idempotencyKey||idempotencyKey.length>120)return res.status(400).json({ok:false,error:'CUSTOMER_SOURCE_AND_IDEMPOTENCY_REQUIRED'});
  if(!Number.isSafeInteger(Number(context.tenantId))||Number(context.tenantId)<1)return res.status(403).json({ok:false,error:'VERIFIED_TENANT_CONTEXT_REQUIRED'});
  const service=createServiceForRequest(req);
  if(!service.enabled)return res.status(503).json({ok:false,error:'AI_ACCOUNT_MANAGER_NOT_READY',reason:service.status.reason});
  if(!service.status.specialistRecommendations?.enabled)return res.status(503).json({ok:false,error:'AI_SPECIALIST_RECOMMENDATIONS_NOT_READY',reason:service.status.specialistRecommendations?.reason||'not_configured'});
  try{
   const result=await service.recommendSpecialists({tenantId:Number(context.tenantId),customerId,actor:req.user,sourceRef,idempotencyKey,taskType,language:req.body?.preferredLanguage==='es'?'es':'en'});
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,...result});
  }catch(error){
   const code=String(error?.code||'AI_SPECIALIST_RECOMMENDATION_FAILED').slice(0,80);
   console.error('[SBC_AI_SPECIALIST_RECOMMENDATION] request failed:',code);
   return res.status(503).json({ok:false,error:'AI_SPECIALIST_RECOMMENDATION_FAILED',code});
  }
 }
 function status(req,res){
  const context=getRuntimeContext()||{};
  if(context.readOnly===true||context.writerLeaseReady!==true){
   return res.status(503).json({ok:false,version:VERSION,enabled:false,reason:context.readOnly?'read_only_runtime':'exclusive_writer_lease_unavailable',voice:false,outboundDelivery:false});
  }
  const service=createServiceForRequest(req);
  res.setHeader('Cache-Control','no-store');
  return res.json({ok:true,...service.status});
 }
 async function shadow(req,res){
  if(req.body?.approveModelExecution!==true)return res.status(403).json({ok:false,error:'EXPLICIT_OWNER_MODEL_APPROVAL_REQUIRED'});
  const context=getRuntimeContext()||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const message=typeof req.body?.message==='string'?req.body.message.trim():'';
  const requestId=String(req.requestId||require('node:crypto').randomUUID()).slice(0,120);
  if(!message||message.length>4000)return res.status(400).json({ok:false,error:'MESSAGE_REQUIRED_OR_TOO_LONG'});
  const service=createServiceForRequest(req);
  if(!service.enabled)return res.status(503).json({ok:false,error:'AI_ACCOUNT_MANAGER_NOT_READY',reason:service.status.reason});
  let crmContext=null;
  const customerId=typeof req.body?.customerId==='string'?req.body.customerId.trim():'';
  if(customerId){
   if(customerId.length>100)return res.status(400).json({ok:false,error:'INVALID_CUSTOMER_ID'});
   if(typeof loadCustomerContext!=='function')return res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'});
   try{crmContext=loadCustomerContext(req,customerId);}
   catch(error){const status=Number.isInteger(error?.status)?error.status:503;return res.status(status).json({ok:false,error:status===404?'CRM_ACCOUNT_NOT_FOUND':status===403?'CRM_ACCESS_DENIED':'CRM_CONTEXT_UNAVAILABLE'});}
   if(!crmContext||typeof crmContext!=='object')return res.status(503).json({ok:false,error:'CRM_CONTEXT_UNAVAILABLE'});
  }
  try{
   const result=await service.respond({
    message,channel:'inbound_chat',
    preferredLanguage:['en','es'].includes(req.body?.preferredLanguage)?req.body.preferredLanguage:undefined,
    businessName:crmContext?.businessName||(typeof req.body?.businessName==='string'?req.body.businessName.slice(0,160):undefined),
    crmContext,
    industryId:['construction','restaurant','barber-salon','cleaning','real-estate'].includes(req.body?.industryId)?req.body.industryId:undefined,
    conversationId:typeof req.body?.conversationId==='string'?req.body.conversationId.slice(0,120):requestId,
    conversationHistory:[],
    actor:req.user,
    conversationScope:context.conversationStore?.enabled===true&&crmContext?.customerId?{
     tenantId:context.tenantId,
     customerId:crmContext.customerId,
     conversationId:typeof req.body?.conversationId==='string'?req.body.conversationId.slice(0,120):requestId
    }:undefined,
    turnId:requestId,
    idempotencyKey:requestId
   });
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,...result});
  }catch(error){
   const code=String(error?.code||'AI_ACCOUNT_MANAGER_EXECUTION_FAILED').slice(0,80);
   console.error('[SBC_AI_ACCOUNT_MANAGER] guarded shadow request failed:',code);
   return res.status(503).json({ok:false,error:'AI_ACCOUNT_MANAGER_EXECUTION_FAILED',code});
  }
 }
 return Object.freeze({status,shadow,benchmark,recommendSpecialists});
}
function registerSbcAiAccountManagerRoutes(app,dependencies){
 if(!app||typeof app.get!=='function'||typeof app.post!=='function')throw new TypeError('Express-compatible app is required');
 if(typeof dependencies?.auth!=='function'||typeof dependencies?.ownerOnly!=='function')throw new TypeError('auth and ownerOnly middleware are required');
 const handlers=createHandlers(dependencies);
 app.get('/api/ai/account-manager/status',dependencies.auth,dependencies.ownerOnly,handlers.status);
 app.post('/api/ai/account-manager/shadow',dependencies.auth,dependencies.ownerOnly,handlers.shadow);
 app.post('/api/ai/account-manager/benchmark',dependencies.auth,dependencies.ownerOnly,handlers.benchmark);
 app.post('/api/ai/account-manager/specialist-recommendation',dependencies.auth,dependencies.ownerOnly,handlers.recommendSpecialists);
 return handlers;
}
module.exports=Object.freeze({VERSION,createHandlers,registerSbcAiAccountManagerRoutes});
