'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const router=require('../enterprise/sbc-ai-model-router-v1.cjs');
test('routes routine work to the lowest-cost capable model',()=>{assert.equal(router.routeTask({taskType:'lead_classification'}).model,'gpt-6-luna');assert.equal(router.routeTask({taskType:'crm_summary'}).model,'gpt-6-luna');});
test('routes customer-facing consultation to the tested balanced tier',()=>{assert.equal(router.routeTask({taskType:'account_manager_conversation'}).model,'gpt-6.1-terra');});
test('escalates difficult or high-risk reasoning to a stronger tier',()=>{assert.equal(router.routeTask({taskType:'complex_solution_design'}).model,'gpt-6.2-sol');assert.equal(router.routeTask({taskType:'compliance_interpretation'}).model,'gpt-6.3-astra');});
test('supports explicit approved model override without accepting unknown model ids',()=>{assert.equal(router.routeTask({taskType:'crm_summary',preferredModel:'gpt-6.2-sol'}).model,'gpt-6.2-sol');assert.throws(()=>router.routeTask({taskType:'crm_summary',preferredModel:'made-up-model'}),/not in the approved catalog/);});
test('calculates text inference estimates from published per-million token rates',()=>{const e=router.estimateTextCost({model:'gpt-6.1-terra',inputTokens:10000,outputTokens:2000});assert.equal(e.usd,0.02);});
test('blocks spend that would cross the hard one-hundred-dollar weekly ceiling',()=>{assert.equal(router.checkBudget({weekToDateUsd:99.9,estimatedUsd:0.2}).allowed,false);assert.equal(router.checkBudget({weekToDateUsd:99,estimatedUsd:0.2}).allowed,true);});
test('rejects negative, missing, or non-finite token and spend inputs',()=>{assert.throws(()=>router.estimateTextCost({model:'gpt-6-luna',inputTokens:-1,outputTokens:1}),/non-negative integers/);assert.throws(()=>router.checkBudget({weekToDateUsd:NaN,estimatedUsd:1}),/finite non-negative/);});
test('does not route autonomous voice calls through the text model router',()=>{assert.throws(()=>router.routeTask({taskType:'live_voice_call'}),/separate realtime voice budget and adapter/);});
test('reports provider independence and keeps paid execution disabled by default',()=>{assert.equal(router.PROVIDERS.length,2);assert.equal(router.EXECUTION.enabledByDefault,false);assert.equal(router.BUDGET.weeklyUsdCap,100);});

test('routes model calls through the shared spend ledger before provider execution',async()=>{
 const calls=[];const ledger={async reserve(x){calls.push('reserve');return{id:'r'};},async commitUsage(x){calls.push('commit');return{id:'evt'};},async release(x){calls.push('release');},async freezeReservation(x){calls.push('freeze');}};
 const providers={openai:{async preflight(){calls.push('preflight');return{model:'gpt-6.1-terra',maxChargeUsd:0.10};},async execute(input){calls.push('provider');return{output:{text:'hello'},actualCostUsd:0.01,providerEventId:'evt-1'};}}};
 const result=await router.executeRoutedTask({taskType:'account_manager_conversation',providers,ledger,executionGate:async()=>({enabled:true,approved:true}),idempotencyKey:'conversation-1',maxChargeUsd:0.10,request:{messages:[]}});
 assert.equal(result.route.model,'gpt-6.1-terra');assert.equal(result.output.text,'hello');assert.deepEqual(calls,['preflight','reserve','provider','commit']);
});
test('blocks model calls when the persistent shared ledger is unavailable',async()=>{
 let called=false;const providers={openai:{async execute(){called=true;return{output:'x',actualCostUsd:0,providerEventId:'e'};}}};
 await assert.rejects(()=>router.executeRoutedTask({taskType:'crm_summary',providers,executionGate:async()=>({enabled:true,approved:true}),idempotencyKey:'x',maxChargeUsd:0.1,request:{}}),/shared spend ledger/);
 assert.equal(called,false);
});
test('keeps voice outside the text model router and shared text execution path',async()=>{
 await assert.rejects(()=>router.executeRoutedTask({taskType:'live_voice_call',ledger:{},providers:{}}),/separate realtime voice budget/);
});

test('Anthropic catalog uses the currently active Sonnet model ID',()=>{
 assert.ok(router.MODELS['claude-sonnet-5-6']);
 assert.equal(router.MODELS['claude-sonnet-5-6'].inputPerMillion,2);
 assert.equal(router.MODELS['claude-sonnet-5-6'].outputPerMillion,10);
 assert.equal(Object.hasOwn(router.MODELS,'claude-sonnet-5-5'),false);
});

test('blocks model provider calls unless an explicit owner execution gate approves them',async()=>{
 let called=false;
 const ledger={async reserve(){return{id:'r'};},async commitUsage(){return{id:'evt'};},async release(){},async freezeReservation(){}};
 const providers={openai:{async execute(){called=true;return{output:'x',actualCostUsd:0,providerEventId:'evt'};}}};
 await assert.rejects(()=>router.executeRoutedTask({taskType:'crm_summary',providers,ledger,idempotencyKey:'x',maxChargeUsd:0.1,request:{}}),/explicit owner execution approval/);
 assert.equal(called,false);
 await assert.rejects(()=>router.executeRoutedTask({taskType:'crm_summary',providers,ledger,executionGate:async()=>({enabled:true,approved:false}),idempotencyKey:'x2',maxChargeUsd:0.1,request:{}}),/explicit owner execution approval/);
 assert.equal(called,false);
});
