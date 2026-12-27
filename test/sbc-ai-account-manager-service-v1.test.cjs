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
 const service=createSbcAiAccountManagerService({env:{OPENAI_API_KEY:'test-openai',ANTHROPIC_API_KEY:'test-anthropic'},ledger:ledger(),knowledgeBase:knowledgeBase(),ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,spendLedgerSchemaVerified:true,fetchImpl:async()=>({ok:true,status:200,json:async()=>({input_tokens:1})})});
 assert.equal(service.enabled,true);
 assert.equal(service.status.providers.openai,true);
 assert.equal(service.status.providers.anthropic,true);
 assert.equal(service.status.voice,false);
});

test('supports selecting the Anthropic model when only its credential is configured',()=>{\n const service=createSbcAiAccountManagerService({env:{ANTHROPIC_API_KEY:'test-anthropic',SBC_AI_PREFERRED_MODEL:'claude-sonnet-5-6'},ledger:ledger(),knowledgeBase:knowledgeBase(),ownerExecutionGate:async()=>({enabled:true,approved:true}),providerExecutionEnabled:true,spendLedgerSchemaVerified:true,fetchImpl:async()=>({ok:true,status:200,json:async()=>({input_tokens:1})})});\n assert.equal(service.enabled,true);assert.equal(service.status.selectedProvider,'anthropic');assert.equal(service.status.selectedModel,'claude-sonnet-5-6');\n});\n\ntest('provider keys alone never enable paid model execution',()=>{
 const service=createSbcAiAccountManagerService({env:{OPENAI_API_KEY:'test-openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),ownerExecutionGate:async()=>({enabled:true,approved:true}),fetchImpl:async()=>({ok:true,status:200,json:async()=>({input_tokens:1})})});
 assert.equal(service.enabled,false);
 assert.equal(service.status.reason,'provider_execution_not_explicitly_enabled');
});

test('respond delegates through guarded Account Manager and never authorizes delivery',async()=>{
 const service=createSbcAiAccountManagerService({
  env:{OPENAI_API_KEY:'test-openai'},ledger:ledger(),knowledgeBase:knowledgeBase(),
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
