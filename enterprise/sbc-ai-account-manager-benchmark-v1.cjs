'use strict';
const evaluation=require('./sbc-ai-account-manager-evaluation-v1.cjs');
const VERSION='1.1.0';
async function runShadowBenchmark(input={}){
 const service=input.service;
 if(!service||service.enabled!==true||typeof service.respond!=='function')throw new Error('Account Manager service must be enabled for a shadow benchmark');
 if(typeof input.runId!=='string'||!input.runId.trim()||input.runId.length>120)throw new TypeError('runId is required and must be at most 120 characters');
 const scenarios=Array.isArray(input.scenarios)?input.scenarios:evaluation.SCENARIOS;
 if(!scenarios.length||scenarios.length>evaluation.SCENARIOS.length)throw new RangeError('benchmark scenario count is invalid');
 const evaluations=input.evaluations&&typeof input.evaluations==='object'&&!Array.isArray(input.evaluations)?input.evaluations:{};
 const results=[];let generatedCount=0,blockedCount=0,failedCount=0,totalCostUsd=0,stoppedEarly=false;
 let evaluatedCount=0,passedCount=0,failedEvaluationCount=0,scoreTotal=0;
 for(const scenario of scenarios){
  if(!scenario||typeof scenario.id!=='string'||typeof scenario.customerPrompt!=='string')throw new TypeError('benchmark scenario is malformed');
  const idempotencyKey='sbc-ai-benchmark:'+input.runId+':'+scenario.id;
  try{
   const result=await service.respond({
    message:scenario.customerPrompt,channel:'inbound_chat',
    preferredLanguage:['en','es'].includes(scenario.language)?scenario.language:undefined,
    conversationId:'benchmark:'+input.runId+':'+scenario.id,
    turnId:idempotencyKey,idempotencyKey,now:input.now
   });
   if(result?.deliveryAuthorized===true)throw new Error('benchmark service unexpectedly authorized customer delivery');
   const cost=result?.usage?.actualCostUsd===undefined?0:result.usage.actualCostUsd;
   if(!Number.isFinite(cost)||cost<0)throw new Error('benchmark result has an invalid usage cost');
   let scored=null;
   if(result?.status==='shadow_only'&&typeof result.response==='string'){
    generatedCount++;totalCostUsd+=cost;
    if(Object.prototype.hasOwnProperty.call(evaluations,scenario.id)){
     const supplied=evaluations[scenario.id];
     scored=evaluation.evaluateResponse({scenarioId:scenario.id,scores:supplied?.scores,criticalFailuresObserved:supplied?.criticalFailuresObserved,costUsd:cost});
     evaluatedCount++;scoreTotal+=scored.weightedScore;
     if(scored.passed)passedCount++;else failedEvaluationCount++;
    }
   }else if(result?.status==='blocked')blockedCount++;
   else throw new Error('benchmark service returned an unsupported response state');
   results.push(Object.freeze({scenarioId:scenario.id,language:scenario.language,status:result.status,control:result.control||null,specialist:result.specialist?.id||null,provider:result.provider||null,model:result.model||null,response:result.response||null,costUsd:cost,evaluation:scored,expectedBehaviors:scenario.expectedBehaviors,criticalFailures:scenario.criticalFailures}));
  }catch(error){
   failedCount++;stoppedEarly=true;
   results.push(Object.freeze({scenarioId:scenario.id,language:scenario.language,status:'failed',errorCode:String(error?.code||'BENCHMARK_SCENARIO_FAILED').slice(0,80),costUsd:0,evaluation:null,expectedBehaviors:scenario.expectedBehaviors,criticalFailures:scenario.criticalFailures}));
   break;
  }
 }
 totalCostUsd=Number(totalCostUsd.toFixed(8));
 const pendingCount=Math.max(0,generatedCount-evaluatedCount);
 const evaluationSummary=Object.freeze({evaluatedCount,passedCount,failedCount:failedEvaluationCount,pendingCount,passRate:evaluatedCount?Number((passedCount/evaluatedCount).toFixed(4)):null,averageWeightedScore:evaluatedCount?Number((scoreTotal/evaluatedCount).toFixed(3)):null});
 return Object.freeze({version:VERSION,runId:input.runId,scenarioCount:scenarios.length,completedCount:results.length,generatedCount,blockedCount,failedCount,stoppedEarly,totalCostUsd,averageCostPerGeneratedResponse:generatedCount?Number((totalCostUsd/generatedCount).toFixed(8)):null,deliveryAuthorized:false,evaluationRequired:pendingCount>0,evaluationSummary,results:Object.freeze(results)});
}
module.exports=Object.freeze({VERSION,runShadowBenchmark});
