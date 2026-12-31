'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSbcAiAccountManagerService}=require('../enterprise/sbc-ai-account-manager-service-v1.cjs');

function ledger(){return {async reserve(){return {id:'reservation-1'};},async commitUsage(){return {id:'usage-1'};},async release(){return {released:true};},async freezeReservation(){return {frozen:true};}};}
function knowledgeBase(){return {retrieve:()=>({facts:[],conflicts:[]})};}

test('service stays disabled without an injected persistent ledger and owner authorization gate',()=>{
 const service=createSbcAiAccountManagerService({env:{OPENAI_API_KEY:'test'},knowledgeBase:knowledgeBase()});
 assert.equal(service.enabled,false);
 assert.equal(service.status.reason,'persistent_spend_ledger_required');
});

test('service enables text adapters only with server ledger, credentials and owner gate',()=>{
 const service=createSbcAiAccountManagerService({env:{OPENAI_API_KEY:'test-'+'openai',ANTHROPIC_API_KEY:'test-'+'anthropic'},ledger:ledger(),knowledgeBase:knowledgeBase(),ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,fetchImpl:async()=>({ok:true,status:200,json:async()=>({input_tokens:1})})});
 assert.equal(service.enabled,true);
 assert.equal(service.status.providers.openai,true);
 assert.equal(service.status.providers.anthropic,true);
 assert.equal(service.status.voice,false);
});

test('supports selecting the Anthropic model when only its credential is configured',()=>{
 const service=createSbcAiAccountManagerService({env:{ANTHROPIC_API_KEY:'test-'+'anthropic',SBC_AI_PREFERRED_MODEL:'claude-sonnet-5-6'},ledger:ledger(),knowledgeBase:knowledgeBase(),ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,fetchImpl:async()=>({ok:true,status:200,json:async()=>({input_tokens:1})})});
 assert.equal(service.enabled,true);assert.equal(service.status.selectedProvider,'anthropic');assert.equal(service.status.selectedModel,'claude-sonnet-5-6');
});

test('provider keys alone never enable paid model execution',()=>{
 const service=createSbcAiAccountManagerService({env:{OPENAI_API_KEY:'test-'+'openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),ownerExecutionGate:async()=>({enabled:true,approved:true}),fetchImpl:async()=>({ok:true,status:200,json:async()=>({input_tokens:1})})});
 assert.equal(service.enabled,false);
 assert.equal(service.status.reason,'provider_execution_not_explicitly_enabled');
});

test('respond delegates through guarded Account Manager and never authorizes delivery',async()=>{
 const service=createSbcAiAccountManagerService({
  env:{OPENAI_API_KEY:'test-'+'openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),
  ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,
  fetchImpl:async(url)=>url.endsWith('/input_tokens')?({ok:true,status:200,json:async()=>({input_tokens:100})}):({ok:true,status:200,json:async()=>({id:'resp_test',output_text:'What is your main business priority?',usage:{input_tokens:100,output_tokens:20}})})
 });
 const result=await service.respond({message:'I need more customers.',channel:'inbound_chat',turnId:'turn-1'});
 assert.equal(result.status,'shadow_only');
 assert.equal(result.deliveryAuthorized,false);
 assert.match(result.response,/main business priority/);
});

test('service does not activate outbound calling or voice adapters',async()=>{
 const service=createSbcAiAccountManagerService({env:{OPENAI_API_KEY:'test'},ledger:ledger(),knowledgeBase:knowledgeBase(),ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,fetchImpl:async()=>({ok:true,status:200,json:async()=>({input_tokens:1})})});
 const result=await service.respond({message:'Hello',channel:'outbound_phone',consentStatus:'verified',suppressed:false,withinCallingWindow:true});
 assert.equal(result.status,'blocked');
 assert.equal(result.control,'outbound_voice_not_enabled');
 assert.equal(service.status.voice,false);
});

test('loads and persists tenant-scoped conversation memory around the model response',async()=>{
 const events=[];
 const conversationStore={
  enabled:true,
  async append(input){events.push({type:'append',role:input.role,tenantId:input.tenantId,customerId:input.customerId,conversationId:input.conversationId,turnId:input.turnId});return{status:'stored'};},
  async history(input){events.push({type:'history',tenantId:input.tenantId,customerId:input.customerId,conversationId:input.conversationId});return[{role:'user',content:'Earlier I said I run a roofing company.'}];}
 };
 let requestBody='';
 const service=createSbcAiAccountManagerService({
  env:{OPENAI_API_KEY:'test-'+'openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),conversationStore,
  ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,
  fetchImpl:async(url,options={})=>url.endsWith('/input_tokens')?({ok:true,status:200,json:async()=>({input_tokens:100})}):(()=>{requestBody=String(options.body||'');return{ok:true,status:200,json:async()=>({id:'resp-memory',output_text:'What kind of roofing projects do you focus on?',usage:{input_tokens:100,output_tokens:20}})};})()
 });
 const result=await service.respond({message:'I need more estimates.',channel:'inbound_chat',turnId:'memory-turn-1',idempotencyKey:'memory-turn-1',actor:{id:'owner-1',role:'owner'},conversationScope:{tenantId:7,customerId:'cust-7',conversationId:'conv-7'}});
 assert.equal(result.conversationMemory,'saved');
 assert.match(requestBody,/Earlier I said I run a roofing company/);
 assert.deepEqual(events.map(e=>e.type),['history','append','append']);
 assert.ok(events.every(e=>e.tenantId===7&&e.customerId==='cust-7'&&e.conversationId==='conv-7'));
 assert.equal(events[1].role,'user');assert.equal(events[2].role,'assistant');
});

test('specialist recommendation orchestration remains disabled unless separately enabled',async()=>{
 const service=createSbcAiAccountManagerService({
  env:{OPENAI_API_KEY:'test-'+'openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),
  ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,
  fetchImpl:async()=>({ok:true,status:200,json:async()=>({input_tokens:1})})
 });
 assert.equal(service.status.specialistRecommendations.enabled,false);
 const result=await service.recommendSpecialists({tenantId:7,customerId:'cust-7'});
 assert.equal(result.status,'blocked');
 assert.equal(result.executionEnabled,false);
});

test('creates a guarded staged specialist workflow only with server-resolved context and review dependencies',()=>{
 const service=createSbcAiAccountManagerService({
  env:{OPENAI_API_KEY:'test-openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),
  ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,
  humanReviewStore:{enabled:true},journeyStore:{enabled:false},fetchImpl:async()=>({ok:true,status:200,json:async()=>({input_tokens:1})})
 });
 const workflow=service.createSpecialistWorkflow({
  actor:{id:'owner-1',role:'owner'},contextAuthority:{verify:()=>({valid:true})},
  resolveSignedContext:async()=>({context:{},contextScope:{tenantId:7,subjectId:'cust-7'}}),
  resolveApprovedDraft:async()=>({status:'approved_draft_available'}),
  resolveCustomerId:async()=> 'cust-7',resolveCustomerControl:async()=> 'normal',
  verifySavedConversationTurn:async()=>true
 });
 assert.equal(workflow.enabled,true);
 assert.equal(typeof workflow.runBusinessResearch,'function');
 assert.equal(typeof workflow.runAccountManager,'function');
 assert.equal(typeof workflow.runNeedsDiscovery,'function');
 assert.equal(typeof workflow.runSolutionArchitect,'function');
});
test('does not repeat a persisted user turn when a retry is still awaiting its assistant response',async()=>{
 let requestBody='',providerCalls=0;
 const conversationStore={enabled:true,async append(){return{status:'already_stored'};},async history(){return[{turnId:'retry-turn',role:'user',content:'I need more estimates.'}];}};
 const service=createSbcAiAccountManagerService({
  env:{OPENAI_API_KEY:'test-openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),conversationStore,
  ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,
  fetchImpl:async(url,options={})=>url.endsWith('/input_tokens')?({ok:true,status:200,json:async()=>({input_tokens:100})}):(()=>{providerCalls++;requestBody=String(options.body||'');return{ok:true,status:200,json:async()=>({id:'resp-retry',output_text:'Which projects are you targeting?',usage:{input_tokens:100,output_tokens:20}})};})()
 });
 await service.respond({message:'I need more estimates.',channel:'inbound_chat',turnId:'retry-turn',idempotencyKey:'retry-turn',actor:{id:'owner-1',role:'owner'},conversationScope:{tenantId:7,customerId:'cust-7',conversationId:'conv-7'}});
 const payload=JSON.parse(requestBody),messages=payload.input||payload.messages||[];
 assert.equal(providerCalls,1);
 assert.equal(messages.filter(item=>item.content==='I need more estimates.').length,1);
});
test('replays a completed conversation turn without another paid provider call',async()=>{
 let providerCalls=0;
 const conversationStore={enabled:true,async append(){return{status:'already_stored'};},async history(){return[
  {turnId:'completed-turn',role:'user',content:'I need more estimates. Call me at [phone redacted]'},
  {turnId:'completed-turn',role:'assistant',content:'What kind of estimates?'}
 ];}};
 const service=createSbcAiAccountManagerService({
  env:{OPENAI_API_KEY:'test-openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),conversationStore,
  ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,
  fetchImpl:async()=>{providerCalls++;return{ok:true,status:200,json:async()=>({input_tokens:100})};}
 });
 const result=await service.respond({message:'I need more estimates. Call me at 305-555-0199',channel:'inbound_chat',turnId:'completed-turn',idempotencyKey:'completed-turn',actor:{id:'owner-1',role:'owner'},conversationScope:{tenantId:7,customerId:'cust-7',conversationId:'conv-7'}});
 assert.equal(result.replayed,true);
 assert.equal(result.response,'What kind of estimates?');
 assert.equal(result.conversationMemory,'saved');
 assert.equal(providerCalls,0);
});
test('rejects a reused turn ID with different user content instead of replaying the old answer',async()=>{
 let providerCalls=0;
 const conversationStore={
  enabled:true,
  async history(){return[
   {turnId:'conflict-turn',role:'user',content:'Original request'},
   {turnId:'conflict-turn',role:'assistant',content:'Original answer'}
  ];},
  async append(){throw Object.assign(new Error('different content'),{code:'CONVERSATION_IDEMPOTENCY_CONFLICT'});}
 };
 const service=createSbcAiAccountManagerService({
  env:{OPENAI_API_KEY:'test-openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),conversationStore,
  ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,
  fetchImpl:async()=>{providerCalls++;return{ok:true,status:200,json:async()=>({input_tokens:100})};}
 });
 await assert.rejects(()=>service.respond({message:'Different request',channel:'inbound_chat',turnId:'conflict-turn',idempotencyKey:'conflict-turn',actor:{id:'owner-1',role:'owner'},conversationScope:{tenantId:7,customerId:'cust-7',conversationId:'conv-7'}}),error=>error.code==='CONVERSATION_IDEMPOTENCY_CONFLICT');
 assert.equal(providerCalls,0);
});
test('fails closed when a saved assistant turn has no matching user turn',async()=>{
 let providerCalls=0;
 const conversationStore={enabled:true,async history(){return[{turnId:'orphan-turn',role:'assistant',content:'Orphaned response'}];},async append(){return{status:'stored'};}};
 const service=createSbcAiAccountManagerService({
  env:{OPENAI_API_KEY:'test-openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),conversationStore,
  ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,
  fetchImpl:async()=>{providerCalls++;return{ok:true,status:200,json:async()=>({input_tokens:100})};}
 });
 await assert.rejects(()=>service.respond({message:'Retry request',channel:'inbound_chat',turnId:'orphan-turn',idempotencyKey:'orphan-turn',actor:{id:'owner-1',role:'owner'},conversationScope:{tenantId:7,customerId:'cust-7',conversationId:'conv-7'}}),error=>error.code==='CONVERSATION_HISTORY_INTEGRITY_FAILED');
 assert.equal(providerCalls,0);
});
