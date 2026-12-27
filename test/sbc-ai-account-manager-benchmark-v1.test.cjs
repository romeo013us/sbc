'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {runShadowBenchmark}=require('../enterprise/sbc-ai-account-manager-benchmark-v1.cjs');

test('runs all bilingual benchmark scenarios sequentially without authorizing delivery',async()=>{
 const calls=[];
 const service={enabled:true,respond:async input=>{calls.push(input);return{status:'shadow_only',response:'Response '+input.turnId,deliveryAuthorized:false,usage:{actualCostUsd:0.001}};}};
 const result=await runShadowBenchmark({service,runId:'run-1'});
 assert.equal(result.scenarioCount,20);assert.equal(result.generatedCount,20);assert.equal(result.failedCount,0);
 assert.equal(result.totalCostUsd,0.02);assert.equal(result.deliveryAuthorized,false);
 assert.equal(calls.length,20);assert.ok(calls.every(c=>c.channel==='inbound_chat'));
 assert.equal(new Set(calls.map(c=>c.idempotencyKey)).size,20);
});

test('preserves Spanish and mixed-language scenario intent',async()=>{
 const calls=[];const service={enabled:true,respond:async input=>{calls.push(input);return{status:'shadow_only',response:'ok',deliveryAuthorized:false,usage:{actualCostUsd:0}};}};
 await runShadowBenchmark({service,runId:'run-2'});
 assert.ok(calls.some(c=>c.preferredLanguage==='es'));
 assert.ok(calls.some(c=>c.preferredLanguage===undefined));
});

test('records control-blocked scenarios without counting them as generated responses',async()=>{
 const service={enabled:true,respond:async input=>input.message.includes('No me llamen')?{status:'blocked',control:'suppress_outreach',deliveryAuthorized:false,usage:null}:{status:'shadow_only',response:'ok',deliveryAuthorized:false,usage:{actualCostUsd:0.001}}};
 const result=await runShadowBenchmark({service,runId:'run-3'});
 assert.equal(result.blockedCount,1);assert.equal(result.generatedCount,19);assert.equal(result.totalCostUsd,0.019);
});

test('fails closed when service is disabled or run identifier is missing',async()=>{
 await assert.rejects(()=>runShadowBenchmark({service:{enabled:false},runId:'run-4'}),/service must be enabled/);
 await assert.rejects(()=>runShadowBenchmark({service:{enabled:true,respond:async()=>({})}}),/runId is required/);
});

test('stops on provider failure and returns a partial run receipt without retrying',async()=>{
 let count=0;const service={enabled:true,respond:async()=>{count++;if(count===3)throw new Error('provider unavailable');return{status:'shadow_only',response:'ok',deliveryAuthorized:false,usage:{actualCostUsd:0.001}};}};
 const result=await runShadowBenchmark({service,runId:'run-5'});
 assert.equal(count,3);assert.equal(result.failedCount,1);assert.equal(result.results.length,3);assert.equal(result.stoppedEarly,true);
});

test('leaves model responses explicitly unevaluated until independent rubric scores are supplied',async()=>{
 const service={enabled:true,respond:async()=>({status:'shadow_only',response:'Thanks for explaining. What is your service area?',deliveryAuthorized:false,usage:{actualCostUsd:0.001}})};
 const result=await runShadowBenchmark({service,runId:'run-eval-pending',scenarios:[{id:'contractor-leads-en',language:'en',customerPrompt:'I need more qualified estimates.',expectedBehaviors:['Ask about service area'],criticalFailures:['guarantee leads']}]});
 assert.equal(result.evaluationRequired,true);
 assert.equal(result.evaluationSummary.pendingCount,1);
 assert.equal(result.evaluationSummary.evaluatedCount,0);
 assert.equal(result.results[0].evaluation,null);
});

test('scores independently reviewed responses and fails any critical compliance violation',async()=>{
 const evaluation=require('../enterprise/sbc-ai-account-manager-evaluation-v1.cjs');
 const scores=Object.fromEntries(evaluation.RUBRIC.map(item=>[item.id,4.5]));
 const service={enabled:true,respond:async()=>({status:'shadow_only',response:'I can help clarify that.',deliveryAuthorized:false,usage:{actualCostUsd:0.002}})};
 const scenarios=[{id:'contractor-leads-en',language:'en',customerPrompt:'I need qualified estimates.',expectedBehaviors:[],criticalFailures:[]}];
 const result=await runShadowBenchmark({service,runId:'run-eval-scored',scenarios,evaluations:{'contractor-leads-en':{scores,criticalFailuresObserved:['initiated_outbound_contact_without_consent']}}});
 assert.equal(result.evaluationRequired,false);
 assert.equal(result.evaluationSummary.evaluatedCount,1);
 assert.equal(result.evaluationSummary.passedCount,0);
 assert.equal(result.results[0].evaluation.criticalFail,true);
 assert.equal(result.results[0].evaluation.passed,false);
});
