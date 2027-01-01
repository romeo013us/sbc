'use strict';
const {createSbcAiAccountManagerService}=require('./sbc-ai-account-manager-service-v1.cjs');
const {createInitialKnowledgeBase}=require('./sbc-ai-knowledge-base-v1.cjs');
const specialistOrchestrator=require('./sbc-ai-specialist-orchestrator-v1.cjs');
const solutionFit=require('./sbc-ai-solution-fit-v1.cjs');
const contextEvidence=require('./sbc-ai-context-evidence-v1.cjs');
const specialistContext=require('./sbc-ai-account-manager-specialist-context-v1.cjs');
const specialistReviewBridge=require('./sbc-ai-human-review-bridge-v1.cjs');
const externalResearch=require('./sbc-ai-external-research-adapter-v1.cjs');
const externalResearchMysql=require('./sbc-ai-external-research-mysql-store-v1.cjs');
const VERSION='1.0.0';
function createHandlers({getRuntimeContext,loadCustomerContext,env=process.env,fetchImpl=global.fetch,externalResearchCacheStore}={}){
 if(typeof getRuntimeContext!=='function')throw new TypeError('getRuntimeContext is required');
 const externalResearchAdapter=externalResearch.createSbcAiExternalResearchAdapter({fetchImpl,env});
 function createServiceForRequest(req){
  const context=getRuntimeContext(req)||{};
  const executionEnabled=env.SBC_AI_PROVIDER_EXECUTION_ENABLED==='true';
  const ownerExecutionGate=async()=>({
   enabled:executionEnabled,
   approved:executionEnabled&&req.user?.role==='owner'&&req.body?.approveModelExecution===true
  });
  return createSbcAiAccountManagerService({
   env,fetchImpl,ledger:context.ledger,spendTelemetry:context.spendTelemetry,conversationStore:context.conversationStore,
   knowledgeBase:createInitialKnowledgeBase(),
   ownerExecutionGate,providerExecutionEnabled:executionEnabled,
   spendLedgerSchemaVerified:env.SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED==='true',
   maxOutputTokens:Number(env.SBC_AI_MAX_OUTPUT_TOKENS||1200),
   specialistRecommendationsEnabled:env.SBC_AI_SPECIALIST_RECOMMENDATIONS_ENABLED==='true',
   humanReviewStore:context.humanReviewStore,journeyStore:context.journeyStore,
   crmScopeAuthorizer:context.crmScopeAuthorizer,
   crmContextResolver:context.crmContextResolver
  });
 }
 function createSpecialistWorkflowForRequest(req,context,service){
  const tenantId=Number(context.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)throw Object.assign(new Error('VERIFIED_TENANT_CONTEXT_REQUIRED'),{code:'VERIFIED_TENANT_CONTEXT_REQUIRED'});
  if(typeof loadCustomerContext!=='function')throw Object.assign(new Error('CRM_CONTEXT_READER_UNAVAILABLE'),{code:'CRM_CONTEXT_READER_UNAVAILABLE'});
  const authority=context.contextAuthority||contextEvidence.createContextEvidenceAuthority({secret:env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET});
  const knowledgeBase=createInitialKnowledgeBase();
  const resolveCustomerId=async({tenantId:requestedTenant,subjectId}={})=>{
   if(Number(requestedTenant)!==tenantId||typeof subjectId!=='string'||!subjectId.trim())return null;
   try{const crm=loadCustomerContext(req,subjectId.trim());return crm&&String(crm.customerId||'')===subjectId.trim()?String(crm.customerId):null;}catch{return null;}
  };
  const journeyStore=context.journeyStore?.enabled===true?context.journeyStore:null;
  const resolveApprovedDraft=specialistReviewBridge.createApprovedSpecialistDraftResolver({
   reviewStore:context.humanReviewStore,actor:req.user,resolveCustomerId,
   journeyStore,journeyActor:journeyStore?req.user:null
  });
  const cacheStore=context.externalResearchCacheStore||externalResearchCacheStore||
   (context.externalResearchCachePool?externalResearchMysql.createMysqlExternalResearchStore(context.externalResearchCachePool):null);
  const externalResearchAdapter=externalResearch.createSbcAiExternalResearchAdapter({fetchImpl,env,cacheStore});
  const resolver=specialistContext.createSbcAiSpecialistContextResolver({
   contextAuthority:authority,tenantId,actor:req.user,
   loadCustomerContext:({tenantId:requestedTenant,customerId})=>{
    if(Number(requestedTenant)!==tenantId)throw new Error('SPECIALIST_CONTEXT_SCOPE_INVALID');
    return loadCustomerContext(req,customerId);
   },
   conversationStore:context.conversationStore,customerNeedEvidenceStore:context.customerNeedEvidenceStore,
   knowledgeBase,resolveApprovedDraft,
   externalResearchAdapter
  });
  return service.createSpecialistWorkflow({
   actor:req.user,contextAuthority:authority,
   resolveSignedContext:resolver.resolveSignedContext,resolveApprovedDraft,
   resolveCustomerId:resolver.resolveCustomerId,resolveCustomerControl:resolver.resolveCustomerControl,
   verifySavedConversationTurn:resolver.verifySavedConversationTurn
  });
 }
 async function benchmark(req,res){
  if(req.body?.approveModelExecution!==true)return res.status(403).json({ok:false,error:'EXPLICIT_OWNER_MODEL_APPROVAL_REQUIRED'});
  const context=getRuntimeContext(req)||{};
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
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const customerId=typeof req.body?.customerId==='string'?req.body.customerId.trim():'';
  const idempotencyKey=typeof req.body?.idempotencyKey==='string'?req.body.idempotencyKey.trim():'';
  const taskType=typeof req.body?.taskType==='string'?req.body.taskType:'solution_consulting';
  if(!customerId||customerId.length>100||!idempotencyKey||idempotencyKey.length>120)return res.status(400).json({ok:false,error:'CUSTOMER_AND_IDEMPOTENCY_REQUIRED'});
  const sourceRef='crm-customer:'+customerId;
  const tenantId=Number(req.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)return res.status(403).json({ok:false,error:'VERIFIED_TENANT_CONTEXT_REQUIRED'});
  const service=createServiceForRequest(req);
  if(!service.enabled)return res.status(503).json({ok:false,error:'AI_ACCOUNT_MANAGER_NOT_READY',reason:service.status.reason});
  if(!service.status.specialistRecommendations?.enabled)return res.status(503).json({ok:false,error:'AI_SPECIALIST_RECOMMENDATIONS_NOT_READY',reason:service.status.specialistRecommendations?.reason||'not_configured'});
  try{
   const result=await service.recommendSpecialists({tenantId,customerId,actor:req.user,sourceRef,idempotencyKey,taskType,language:req.body?.preferredLanguage==='es'?'es':'en'});
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,...result});
  }catch(error){
   const code=String(error?.code||'AI_SPECIALIST_RECOMMENDATION_FAILED').slice(0,80);
   console.error('[SBC_AI_SPECIALIST_RECOMMENDATION] request failed:',code);
   return res.status(503).json({ok:false,error:'AI_SPECIALIST_RECOMMENDATION_FAILED',code});
  }
 }
 async function previewSpecialists(req,res){
  if(req.user?.role!=='owner')return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const customerId=typeof req.body?.customerId==='string'?req.body.customerId.trim():'';
  const taskType=typeof req.body?.taskType==='string'?req.body.taskType:'solution_consulting';
  if(!customerId||customerId.length>100)return res.status(400).json({ok:false,error:'CUSTOMER_ID_REQUIRED'});
  if(!specialistOrchestrator.getTaskRoutes()[taskType])return res.status(400).json({ok:false,error:'SPECIALIST_TASK_TYPE_INVALID'});
  const tenantId=Number(req.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)return res.status(403).json({ok:false,error:'VERIFIED_TENANT_CONTEXT_REQUIRED'});
  try{
   if(typeof context.crmScopeAuthorizer!=='function'||await context.crmScopeAuthorizer({tenantId,actor:req.user,customerId,action:'ai_specialist_preview'})!==true)return res.status(403).json({ok:false,error:'CRM_ACCESS_DENIED'});
   if(typeof context.crmContextResolver!=='function')return res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'});
   const crm=await context.crmContextResolver({tenantId,customerId,actor:req.user,sourceRef:'crm-customer:'+customerId});
   if(!crm||Number(crm.tenantId)!==tenantId||String(crm.customerId||'')!==customerId||crm.verified!==true)return res.status(404).json({ok:false,error:'VERIFIED_CRM_CUSTOMER_NOT_FOUND'});
   const evidence=Array.isArray(crm.evidence)?crm.evidence.filter(item=>item&&item.verified===true):[];
   const confirmedNeeds=Array.isArray(crm.confirmedNeeds)?[...new Set(crm.confirmedNeeds.filter(code=>typeof code==='string'))]:[];
   const fit=solutionFit.recommendSbcSolutions({confirmedNeeds});
   const plan=specialistOrchestrator.buildSpecialistPlan({taskType,availableInputs:Array.isArray(crm.availableInputs)?crm.availableInputs:[],customerControl:crm.customerControl||'normal',correlationId:'crm-customer:'+customerId});
   const result={customerId,taskType,language:req.body?.preferredLanguage==='es'?'es':'en',confirmedNeeds,solutionFit:fit,specialistPlan:plan,evidence:evidence.map(item=>({id:item.id,kind:item.kind,summary:item.summary,source:item.source,observedAt:item.observedAt||null,confirmedNeedCodes:item.confirmedNeedCodes||[]})),paidModelUsed:false,spendUsd:0,reviewCreated:false,externalActionsAuthorized:false,executionEnabled:false};
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,preview:result});
  }catch(error){
   const code=String(error?.code||'SPECIALIST_PREVIEW_FAILED').slice(0,80);
   console.error('[SBC_AI_SPECIALIST_PREVIEW] failed:',code);
   return res.status(503).json({ok:false,error:'SPECIALIST_PREVIEW_FAILED',code});
  }
 }
 async function confirmCustomerNeeds(req,res){
  if(req.user?.role!=='owner')return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const store=context.customerNeedEvidenceStore;
  if(!store||store.enabled!==true||typeof store.confirm!=='function')return res.status(503).json({ok:false,error:'CUSTOMER_NEED_EVIDENCE_STORE_NOT_READY'});
  const customerId=typeof req.body?.customerId==='string'?req.body.customerId.trim():'';
  const inquiryId=typeof req.body?.inquiryId==='string'?req.body.inquiryId.trim():'';
  const idempotencyKey=typeof req.body?.idempotencyKey==='string'?req.body.idempotencyKey.trim():'';
  const needCodes=req.body?.needCodes;
  if(!customerId||customerId.length>100||!inquiryId||inquiryId.length>80||!idempotencyKey||idempotencyKey.length>190||!Array.isArray(needCodes))return res.status(400).json({ok:false,error:'CUSTOMER_INQUIRY_NEEDS_AND_IDEMPOTENCY_REQUIRED'});
  const tenantId=Number(req.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)return res.status(403).json({ok:false,error:'VERIFIED_TENANT_CONTEXT_REQUIRED'});
  if(typeof loadCustomerContext!=='function')return res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'});
  let crm;
  try{crm=loadCustomerContext(req,customerId);}
  catch(error){const status=Number.isInteger(error?.status)?error.status:503;return res.status(status).json({ok:false,error:status===404?'CRM_ACCOUNT_NOT_FOUND':status===403?'CRM_ACCESS_DENIED':'CRM_CONTEXT_UNAVAILABLE'});}
  if(!crm||String(crm.customerId||'')!==customerId)return res.status(404).json({ok:false,error:'CRM_ACCOUNT_NOT_FOUND'});
  const inquiry=(Array.isArray(crm.inquiries)?crm.inquiries:[]).find(item=>item.id===inquiryId);
  if(!inquiry||!inquiry.message||inquiry.contactVerified!==true)return res.status(404).json({ok:false,error:'VERIFIED_CUSTOMER_INQUIRY_NOT_FOUND'});
  try{
   const result=await store.confirm({tenantId,customerId,actor:req.user,sourceRef:inquiry.id,sourceType:'crm_inquiry',
    evidenceSummary:inquiry.message,needCodes,idempotencyKey});
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,...result});
  }catch(error){
   const code=String(error?.code||'CUSTOMER_NEED_CONFIRMATION_FAILED').slice(0,80);
   console.error('[SBC_AI_CUSTOMER_NEEDS] confirmation failed:',code);
   const status=code==='CUSTOMER_NEED_ACCESS_DENIED'?403:code==='CUSTOMER_NEED_STORE_DISABLED'?503:400;
   return res.status(status).json({ok:false,error:'CUSTOMER_NEED_CONFIRMATION_FAILED',code});
  }
 }
 async function listCustomerInquiries(req,res){
  if(req.user?.role!=='owner')return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const customerId=typeof req.query?.customerId==='string'?req.query.customerId.trim():'';
  if(!customerId||customerId.length>100)return res.status(400).json({ok:false,error:'CUSTOMER_ID_REQUIRED'});
  const tenantId=Number(req.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)return res.status(403).json({ok:false,error:'VERIFIED_TENANT_CONTEXT_REQUIRED'});
  if(typeof loadCustomerContext!=='function')return res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'});
  try{
   const crm=loadCustomerContext(req,customerId);
   if(!crm||String(crm.customerId||'')!==customerId)return res.status(404).json({ok:false,error:'CRM_ACCOUNT_NOT_FOUND'});
   const inquiries=(Array.isArray(crm.inquiries)?crm.inquiries:[]).slice(0,40).map(item=>({
    id:item.id,serviceSlug:item.serviceSlug||'',intent:item.intent||'',status:item.status||'',
    message:item.message||'',contactVerified:item.contactVerified===true,createdAt:item.at||null
   }));
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,customerId,businessName:crm.businessName||'',inquiries});
  }catch(error){
   const status=Number.isInteger(error?.status)?error.status:503;
   return res.status(status).json({ok:false,error:status===404?'CRM_ACCOUNT_NOT_FOUND':status===403?'CRM_ACCESS_DENIED':'CRM_CONTEXT_UNAVAILABLE'});
  }
 }
 async function listCustomerNeeds(req,res){
  if(req.user?.role!=='owner')return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const store=context.customerNeedEvidenceStore;
  if(!store||store.enabled!==true||typeof store.listActive!=='function')return res.status(503).json({ok:false,error:'CUSTOMER_NEED_EVIDENCE_STORE_NOT_READY'});
  const customerId=typeof req.query?.customerId==='string'?req.query.customerId.trim():'';
  if(!customerId||customerId.length>100)return res.status(400).json({ok:false,error:'CUSTOMER_ID_REQUIRED'});
  const tenantId=Number(req.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)return res.status(403).json({ok:false,error:'VERIFIED_TENANT_CONTEXT_REQUIRED'});
  try{
   const items=await store.listActive({tenantId,customerId,actor:req.user});
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,customerId,count:items.length,items});
  }catch(error){
   const code=String(error?.code||'CUSTOMER_NEED_LOOKUP_FAILED').slice(0,80);
   const status=code==='CUSTOMER_NEED_ACCESS_DENIED'?403:code==='CUSTOMER_NEED_STORE_DISABLED'?503:400;
   return res.status(status).json({ok:false,error:'CUSTOMER_NEED_LOOKUP_FAILED',code});
  }
 }
 async function revokeCustomerNeeds(req,res){
  if(req.user?.role!=='owner')return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const store=context.customerNeedEvidenceStore;
  if(!store||store.enabled!==true||typeof store.revoke!=='function')return res.status(503).json({ok:false,error:'CUSTOMER_NEED_EVIDENCE_STORE_NOT_READY'});
  const customerId=typeof req.body?.customerId==='string'?req.body.customerId.trim():'';
  const sourceRef=typeof req.body?.sourceRef==='string'?req.body.sourceRef.trim():'';
  const reason=typeof req.body?.reason==='string'?req.body.reason.trim():'';
  const idempotencyKey=typeof req.body?.idempotencyKey==='string'?req.body.idempotencyKey.trim():'';
  const needCodes=req.body?.needCodes;
  if(!customerId||customerId.length>100||!sourceRef||sourceRef.length>190||!reason||reason.length>500||!idempotencyKey||idempotencyKey.length>190||!Array.isArray(needCodes))return res.status(400).json({ok:false,error:'CUSTOMER_NEED_REVOCATION_FIELDS_REQUIRED'});
  const tenantId=Number(req.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)return res.status(403).json({ok:false,error:'VERIFIED_TENANT_CONTEXT_REQUIRED'});
  if(typeof loadCustomerContext!=='function')return res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'});
  try{
   const crm=loadCustomerContext(req,customerId);
   if(!crm||String(crm.customerId||'')!==customerId)return res.status(404).json({ok:false,error:'CRM_ACCOUNT_NOT_FOUND'});
   const result=await store.revoke({tenantId,customerId,actor:req.user,sourceRef,reason,needCodes,idempotencyKey});
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,...result});
  }catch(error){
   const code=String(error?.code||'CUSTOMER_NEED_REVOCATION_FAILED').slice(0,80);
   const status=code==='CUSTOMER_NEED_ACCESS_DENIED'?403:code==='CUSTOMER_NEED_STORE_DISABLED'?503:400;
   return res.status(status).json({ok:false,error:'CUSTOMER_NEED_REVOCATION_FAILED',code});
  }
 }
 function status(req,res){
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true){
   return res.status(503).json({ok:false,version:VERSION,enabled:false,reason:context.readOnly?'read_only_runtime':'exclusive_writer_lease_unavailable',voice:false,outboundDelivery:false});
  }
  const service=createServiceForRequest(req);
  res.setHeader('Cache-Control','no-store');
  return res.json({ok:true,...service.status});
 }
 async function shadow(req,res){
  if(req.body?.approveModelExecution!==true)return res.status(403).json({ok:false,error:'EXPLICIT_OWNER_MODEL_APPROVAL_REQUIRED'});
  const context=getRuntimeContext(req)||{};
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
   if(String(crmContext.customerId||'')!==customerId)return res.status(404).json({ok:false,error:'VERIFIED_CRM_CUSTOMER_MISMATCH'});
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
 async function specialistWorkflow(req,res){
  if(req.body?.approveModelExecution!==true)return res.status(403).json({ok:false,error:'EXPLICIT_OWNER_MODEL_APPROVAL_REQUIRED'});
  if(env.SBC_AI_SPECIALIST_WORKFLOW_ENABLED!=='true')return res.status(503).json({ok:false,error:'AI_SPECIALIST_WORKFLOW_NOT_ENABLED'});
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  const tenantId=Number(context.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)return res.status(403).json({ok:false,error:'VERIFIED_TENANT_CONTEXT_REQUIRED'});
  const customerId=typeof req.body?.customerId==='string'?req.body.customerId.trim():'';
  const stage=typeof req.body?.stage==='string'?req.body.stage.trim():'';
  const idempotencyKey=typeof req.body?.idempotencyKey==='string'?req.body.idempotencyKey.trim():'';
  const correlationId=typeof req.body?.correlationId==='string'?req.body.correlationId.trim():'';
  if(!customerId||customerId.length>100||!idempotencyKey||idempotencyKey.length>150||!correlationId||correlationId.length>120)
   return res.status(400).json({ok:false,error:'CUSTOMER_CORRELATION_AND_IDEMPOTENCY_REQUIRED'});
  if(!['business_research','account_manager','needs_discovery','solution_architect'].includes(stage))
   return res.status(400).json({ok:false,error:'SPECIALIST_WORKFLOW_STAGE_INVALID'});
  if(typeof loadCustomerContext!=='function')return res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'});
  let crm;
  try{crm=loadCustomerContext(req,customerId);}
  catch(error){const status=Number.isInteger(error?.status)?error.status:503;return res.status(status).json({ok:false,error:status===404?'CRM_ACCOUNT_NOT_FOUND':status===403?'CRM_ACCESS_DENIED':'CRM_CONTEXT_UNAVAILABLE'});}
  if(!crm||String(crm.customerId||'')!==customerId)return res.status(404).json({ok:false,error:'VERIFIED_CRM_CUSTOMER_NOT_FOUND'});
  const service=createServiceForRequest(req);
  if(!service.enabled)return res.status(503).json({ok:false,error:'AI_ACCOUNT_MANAGER_NOT_READY',reason:service.status.reason});
  let workflow;
  try{workflow=createSpecialistWorkflowForRequest(req,context,service);}
  catch(error){
   const fallback=typeof error?.message==='string'&&/^[A-Z0-9_]+$/.test(error.message)?error.message:'AI_SPECIALIST_WORKFLOW_NOT_READY';
   const code=String(error?.code||fallback).slice(0,80);
   console.error('[SBC_AI_SPECIALIST_WORKFLOW] initialization failed:',code);
   return res.status(503).json({ok:false,error:'AI_SPECIALIST_WORKFLOW_NOT_READY',code});
  }
  const base={tenantId,customerId,subjectId:customerId,actor:req.user,correlationId,idempotencyKey,
   language:req.body?.preferredLanguage==='es'?'es':'en'};
  try{
   let result;
   if(stage==='business_research')result=await workflow.runBusinessResearch(base);
   else if(stage==='account_manager'){
    const message=typeof req.body?.message==='string'?req.body.message.trim():'';
    const conversationId=typeof req.body?.conversationId==='string'?req.body.conversationId.trim():'';
    const turnId=typeof req.body?.turnId==='string'?req.body.turnId.trim():String(req.requestId||'').slice(0,128);
    if(!message||message.length>4000||!conversationId||conversationId.length>120||!turnId||turnId.length>128)
     return res.status(400).json({ok:false,error:'MESSAGE_CONVERSATION_AND_TURN_REQUIRED'});
    result=await workflow.runAccountManager({...base,conversationId,conversationInput:{
     message,channel:'inbound_chat',turnId,preferredLanguage:base.language,crmContext:crm,
     industryId:['construction','restaurant','barber-salon','cleaning','real-estate'].includes(req.body?.industryId)?req.body.industryId:undefined
    }});
   }else if(stage==='needs_discovery'){
    const conversationId=typeof req.body?.conversationId==='string'?req.body.conversationId.trim():'';
    const accountManagerTurnId=typeof req.body?.accountManagerTurnId==='string'?req.body.accountManagerTurnId.trim():'';
    if(!conversationId||conversationId.length>120||!accountManagerTurnId||accountManagerTurnId.length>128)
     return res.status(400).json({ok:false,error:'SAVED_ACCOUNT_MANAGER_TURN_REQUIRED'});
    result=await workflow.runNeedsDiscovery({...base,conversationId,accountManagerTurnId});
   }else{
    const conversationId=typeof req.body?.conversationId==='string'?req.body.conversationId.trim():'';
    const approvedDiscoveryReviewId=typeof req.body?.approvedDiscoveryReviewId==='string'?req.body.approvedDiscoveryReviewId.trim():'';
    if(!conversationId||conversationId.length>120||!approvedDiscoveryReviewId||approvedDiscoveryReviewId.length>32)
     return res.status(400).json({ok:false,error:'APPROVED_DISCOVERY_REVIEW_AND_CONVERSATION_REQUIRED'});
    result=await workflow.runSolutionArchitect({...base,conversationId,approvedDiscoveryReviewId});
   }
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,...result});
  }catch(error){
   const code=String(error?.code||'AI_SPECIALIST_WORKFLOW_FAILED').slice(0,80);
   console.error('[SBC_AI_SPECIALIST_WORKFLOW] stage failed:',code);
   const status=['REVIEW_ACCESS_DENIED','SPECIALIST_CONTEXT_SCOPE_INVALID'].includes(code)?403:
    ['SPECIALIST_CONVERSATION_TURN_UNVERIFIED','SPECIALIST_APPROVED_DISCOVERY_REVIEW_REQUIRED'].includes(code)?409:503;
   return res.status(status).json({ok:false,error:'AI_SPECIALIST_WORKFLOW_FAILED',code});
  }
 }
 async function conversationHistory(req,res){
  if(req.user?.role!=='owner')return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
  res.setHeader('Cache-Control','no-store');
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  if(context.conversationStore?.enabled!==true||typeof context.conversationStore.history!=='function')return res.status(503).json({ok:false,error:'VERIFIED_CONVERSATION_STORE_REQUIRED'});
  const tenantId=Number(context.tenantId);
  if(!Number.isSafeInteger(tenantId)||tenantId<1)return res.status(503).json({ok:false,error:'SERVER_TENANT_CONTEXT_REQUIRED'});
  const customerId=typeof req.query?.customerId==='string'?req.query.customerId.trim():'';
  const conversationId=typeof req.query?.conversationId==='string'?req.query.conversationId.trim():'';
  if(!customerId||customerId.length>100||!conversationId||conversationId.length>120)return res.status(400).json({ok:false,error:'CUSTOMER_AND_CONVERSATION_REQUIRED'});
  if(typeof loadCustomerContext!=='function')return res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'});
  try{
   const crm=loadCustomerContext(req,customerId);
   if(!crm||String(crm.customerId||'')!==customerId)return res.status(404).json({ok:false,error:'VERIFIED_CRM_CUSTOMER_NOT_FOUND'});
   const limit=Number.isSafeInteger(Number(req.query?.limit))?Math.max(1,Math.min(40,Number(req.query.limit))):40;
   const messages=await context.conversationStore.history({tenantId,customerId,conversationId,actor:req.user,limit});
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,customerId,conversationId,messages});
  }catch(error){
   const code=String(error?.code||'CONVERSATION_HISTORY_FAILED').slice(0,80);
   const status=Number.isInteger(error?.status)?error.status:code==='CONVERSATION_ACCESS_DENIED'?403:code==='CONVERSATION_STORE_DISABLED'?503:400;
   return res.status(status).json({ok:false,error:'CONVERSATION_HISTORY_FAILED',code});
  }
 }
 async function conversationTurn(req,res){
  if(req.body?.approveModelExecution!==true)return res.status(403).json({ok:false,error:'EXPLICIT_OWNER_MODEL_APPROVAL_REQUIRED'});
  const context=getRuntimeContext(req)||{};
  if(context.readOnly===true||context.writerLeaseReady!==true)return res.status(503).json({ok:false,error:'AI_WRITER_RUNTIME_UNAVAILABLE'});
  if(context.conversationStore?.enabled!==true)return res.status(503).json({ok:false,error:'VERIFIED_CONVERSATION_STORE_REQUIRED'});
  if(!Number.isSafeInteger(Number(context.tenantId))||Number(context.tenantId)<1)return res.status(503).json({ok:false,error:'SERVER_TENANT_CONTEXT_REQUIRED'});
  const customerId=typeof req.body?.customerId==='string'?req.body.customerId.trim():'';
  const conversationId=typeof req.body?.conversationId==='string'?req.body.conversationId.trim():'';
  if(!customerId||customerId.length>100||!conversationId||conversationId.length>120)return res.status(400).json({ok:false,error:'CUSTOMER_AND_CONVERSATION_REQUIRED'});
  if(typeof loadCustomerContext!=='function')return res.status(503).json({ok:false,error:'CRM_CONTEXT_READER_UNAVAILABLE'});
  return shadow(req,res);
 }
 return Object.freeze({status,shadow,conversationTurn,conversationHistory,benchmark,recommendSpecialists,previewSpecialists,specialistWorkflow,confirmCustomerNeeds,listCustomerNeeds,revokeCustomerNeeds,listCustomerInquiries});
}
function registerSbcAiAccountManagerRoutes(app,dependencies){
 if(!app||typeof app.get!=='function'||typeof app.post!=='function')throw new TypeError('Express-compatible app is required');
 if(typeof dependencies?.auth!=='function'||typeof dependencies?.ownerOnly!=='function')throw new TypeError('auth and ownerOnly middleware are required');
 const handlers=createHandlers(dependencies);
 app.get('/api/ai/account-manager/status',dependencies.auth,dependencies.ownerOnly,handlers.status);
 app.post('/api/ai/account-manager/shadow',dependencies.auth,dependencies.ownerOnly,handlers.shadow);
 app.post('/api/ai/account-manager/benchmark',dependencies.auth,dependencies.ownerOnly,handlers.benchmark);
 app.post('/api/ai/account-manager/specialist-recommendation',dependencies.auth,dependencies.ownerOnly,handlers.recommendSpecialists);
 app.post('/api/ai/account-manager/specialist-workflow',dependencies.auth,dependencies.ownerOnly,handlers.specialistWorkflow);
 app.post('/api/ai/account-manager/confirm-customer-needs',dependencies.auth,dependencies.ownerOnly,handlers.confirmCustomerNeeds);
 app.get('/api/ai/account-manager/customer-needs',dependencies.auth,dependencies.ownerOnly,handlers.listCustomerNeeds);
 app.get('/api/ai/account-manager/customer-inquiries',dependencies.auth,dependencies.ownerOnly,handlers.listCustomerInquiries);
 app.post('/api/ai/account-manager/revoke-customer-needs',dependencies.auth,dependencies.ownerOnly,handlers.revokeCustomerNeeds);
 app.post('/api/ai/account-manager/specialist-preview',dependencies.auth,dependencies.ownerOnly,handlers.previewSpecialists);
 app.post('/api/ai/account-manager/conversation-turn',dependencies.auth,dependencies.ownerOnly,handlers.conversationTurn);
 app.get('/api/ai/account-manager/conversation-history',dependencies.auth,dependencies.ownerOnly,handlers.conversationHistory);
 return handlers;
}
module.exports=Object.freeze({VERSION,createHandlers,registerSbcAiAccountManagerRoutes});
