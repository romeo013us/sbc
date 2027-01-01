'use strict';
const runtime=require('./sbc-ai-account-manager-runtime-v1.cjs');
const conversationStoreHelpers=require('./sbc-ai-conversation-store-v1.cjs');
const router=require('./sbc-ai-model-router-v1.cjs');
const adapters=require('./sbc-ai-provider-adapters-v1.cjs');
const specialistRecommendation=require('./sbc-ai-specialist-recommendation-service-v1.cjs');
const specialistAnalysis=require('./sbc-ai-specialist-analysis-runtime-v1.cjs');
const specialistOrchestrator=require('./sbc-ai-specialist-orchestrator-v1.cjs');
const specialistWorkflowModule=require('./sbc-ai-account-manager-specialist-workflow-v1.cjs');
const specialistReviewBridge=require('./sbc-ai-human-review-bridge-v1.cjs');
const VERSION='1.0.0';
const REQUIRED_LEDGER_METHODS=['reserve','commitUsage','release','freezeReservation'];
function validLedger(ledger){return Boolean(ledger&&REQUIRED_LEDGER_METHODS.every(name=>typeof ledger[name]==='function'));}
function createSbcAiAccountManagerService(config={}){
 const env=config.env||process.env||{};
 const ledger=config.ledger;
 const knowledgeBase=config.knowledgeBase;
 const conversationStore=config.conversationStore;
 const ownerExecutionGate=config.ownerExecutionGate;
 const openaiKey=typeof env.OPENAI_API_KEY==='string'?env.OPENAI_API_KEY:'';
 const anthropicKey=typeof env.ANTHROPIC_API_KEY==='string'?env.ANTHROPIC_API_KEY:'';
 let reason=null;
 if(!validLedger(ledger))reason='persistent_spend_ledger_required';
 else if(!knowledgeBase||typeof knowledgeBase.retrieve!=='function')reason='approved_knowledge_base_required';
 else if(typeof ownerExecutionGate!=='function')reason='server_owner_execution_gate_required';
 else if(config.providerExecutionEnabled!==true)reason='provider_execution_not_explicitly_enabled';
 else if(config.spendLedgerSchemaVerified!==true)reason='spend_ledger_schema_not_verified';
 else if(!openaiKey&&!anthropicKey)reason='provider_credentials_missing';
 const fetchImpl=config.fetchImpl;
 const maxOutputTokens=config.maxOutputTokens;
 const common={enabled:reason===null,approved:reason===null,fetchImpl,executionGate:ownerExecutionGate,maxOutputTokens};
 const providers=Object.freeze({
  openai:adapters.createOpenAIAdapter({...common,apiKey:openaiKey}),
  anthropic:adapters.createAnthropicAdapter({...common,apiKey:anthropicKey})
 });
 const preferredModel=config.preferredModel||env.SBC_AI_PREFERRED_MODEL||(openaiKey?'gpt-6.1-terra':'claude-sonnet-5-6');
 let selectedRoute=null;
 try{selectedRoute=router.routeTask({taskType:'account_manager_conversation',preferredModel});}
 catch(_){reason=reason||'configured_model_not_approved';}
 const specialistRecommendations=specialistRecommendation.createSbcAiSpecialistRecommendationService({
  enabled:config.specialistRecommendationsEnabled===true,
  providerExecutionEnabled:config.providerExecutionEnabled===true,
  spendLedgerSchemaVerified:config.spendLedgerSchemaVerified===true,
  ledger,spendTelemetry:config.spendTelemetry,knowledgeBase,reviewStore:config.humanReviewStore,journeyStore:config.journeyStore,ownerExecutionGate,
  authorizeScope:config.crmScopeAuthorizer,resolveCustomerContext:config.crmContextResolver,providers,preferredModel:config.specialistPreferredModel||(providers.openai.enabled?'gpt-6.1-terra':'claude-sonnet-5-6'),
  env,fetchImpl,maxOutputTokens
 });
 const enabled=reason===null&&Boolean(selectedRoute)&&Boolean(providers[selectedRoute.provider]?.enabled);
 if(!enabled&&!reason)reason='selected_provider_not_configured';
 const status=Object.freeze({
  enabled,reason:enabled?null:reason,version:VERSION,
  providers:Object.freeze({openai:providers.openai.enabled,anthropic:providers.anthropic.enabled}),
  selectedModel:enabled?selectedRoute.model:null,selectedProvider:enabled?selectedRoute.provider:null,
  spendLedger:validLedger(ledger),knowledgeBase:Boolean(knowledgeBase&&typeof knowledgeBase.retrieve==='function'),conversationMemory:conversationStore?.enabled===true,
  ownerApprovalGate:typeof ownerExecutionGate==='function',
  specialistRecommendations:specialistRecommendations.status,
  voice:false,outboundDelivery:false
 });
 async function respond(input){
  if(!enabled)return Object.freeze({status:'blocked',control:'ai_service_disabled',reason:status.reason,deliveryAuthorized:false,response:null});
  const executeRoutedTask=task=>router.executeRoutedTask({...task,preferredModel:selectedRoute.model,spendTelemetry:config.spendTelemetry,telemetryContext:{operationName:'account_manager_conversation',agentId:null,agentName:null,agentVersion:null,conversationId:input.conversationScope?.conversationId||null}});
  let effectiveInput=input;
  let memoryState='not_configured';
  const scope=input.conversationScope;
  if(conversationStore?.enabled===true&&scope&&typeof conversationStore.history==='function'&&typeof conversationStore.append==='function'){
   const scoped={tenantId:scope.tenantId,customerId:scope.customerId,conversationId:scope.conversationId,actor:input.actor};
   const turnId=String(input.turnId||input.idempotencyKey||'').slice(0,128);
   if(!turnId)throw Object.assign(new Error('Conversation turn ID is required'),{code:'CONVERSATION_SCOPE_REQUIRED'});
   const history=await conversationStore.history({...scoped,limit:20});
    const storedHistory=Array.isArray(history)?history.slice():[];
    const currentTurn=storedHistory.filter(item=>item&&String(item.turnId||'')===turnId);
    const currentUser=[...currentTurn].reverse().find(item=>item.role==='user');
    const sameUserMessage=Boolean(currentUser&&currentUser.content===conversationStoreHelpers.redact(input.message));
    const completedAssistant=[...currentTurn].reverse().find(item=>item.role==='assistant'&&typeof item.content==='string'&&item.content.trim());
    if(completedAssistant&&!currentUser)throw Object.assign(new Error('A completed conversation turn has no matching user message'),{code:'CONVERSATION_HISTORY_INTEGRITY_FAILED'});
    const turn=runtime.prepareTurn(input);
    const replayableChannel=['chat','inbound_chat','website_chat'].includes(input.channel||'chat');
    if(turn.control==='normal'&&replayableChannel&&sameUserMessage&&completedAssistant){
     return Object.freeze({status:'shadow_only',control:'normal',language:turn.language,response:completedAssistant.content,
      deliveryAuthorized:false,conversationMemory:'saved',replayed:true});
    }
    const priorHistory=storedHistory.filter(item=>!item||String(item.turnId||'')!==turnId);
    await conversationStore.append({...scoped,turnId,role:'user',content:input.message});
    effectiveInput={...input,conversationHistory:priorHistory};
    memoryState='loaded';
  }
  const result=await runtime.createConversationResponse(effectiveInput,{knowledgeBase,ledger,providers,executionGate:ownerExecutionGate,executeRoutedTask});
  if(memoryState==='loaded'&&result.response){
   await conversationStore.append({tenantId:scope.tenantId,customerId:scope.customerId,conversationId:scope.conversationId,actor:input.actor,turnId:String(input.turnId||input.idempotencyKey).slice(0,128),role:'assistant',content:result.response});
   memoryState='saved';
  }
  return Object.freeze({...result,conversationMemory:memoryState});
 }
 function createSpecialistWorkflow(dependencies={}){
  if(!enabled)throw Object.assign(new Error('AI_ACCOUNT_MANAGER_NOT_READY'),{code:'AI_ACCOUNT_MANAGER_NOT_READY'});
  const model=config.specialistPreferredModel||selectedRoute.model;
  const journeyStore=config.journeyStore?.enabled===true?config.journeyStore:null;
  const analysisRuntime=specialistAnalysis.createSpecialistAnalysisRuntime({
   contextAuthority:dependencies.contextAuthority,knowledgeBase,model,ledger,providers,
   executionGate:ownerExecutionGate,resolveApprovedDraft:dependencies.resolveApprovedDraft,
   spendTelemetry:config.spendTelemetry,maxOutputTokens
  });
  const analysisRunner=specialistOrchestrator.createSpecialistPlanAnalysisRunner({
   analysisRuntime,resolveSignedContext:dependencies.resolveSignedContext,
   journeyStore,journeyActor:journeyStore?dependencies.actor:null,
   resolveJourneyCustomerId:journeyStore?dependencies.resolveCustomerId:undefined
  });
  return specialistWorkflowModule.createSbcAiAccountManagerSpecialistWorkflow({
   analysisRunner,accountManagerRespond:respond,reviewBridge:specialistReviewBridge,
   reviewStore:config.humanReviewStore,journeyStore,
   resolveCustomerId:dependencies.resolveCustomerId,
   resolveCustomerControl:dependencies.resolveCustomerControl,
   verifySavedConversationTurn:dependencies.verifySavedConversationTurn
  });
 }
 return Object.freeze({enabled,status,respond,recommendSpecialists:specialistRecommendations.generateAndQueue,createSpecialistWorkflow});
}
module.exports=Object.freeze({VERSION,createSbcAiAccountManagerService});
