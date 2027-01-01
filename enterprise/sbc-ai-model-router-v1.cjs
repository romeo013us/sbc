'use strict';
const VERSION='1.0.0';
const BUDGET=Object.freeze({weeklyUsdCap:100,autoIncreaseAllowed:false,stopAtCap:true,alertsAtPercent:Object.freeze([50,75,90,100])});
const MODELS=Object.freeze({
'gpt-6-luna':Object.freeze({provider:'openai',inputPerMillion:0.10,outputPerMillion:0.50,tier:'economy',supportsText:true,approved:true}),
'gpt-6.1-terra':Object.freeze({provider:'openai',inputPerMillion:1.00,outputPerMillion:5.00,tier:'balanced',supportsText:true,approved:true}),
'gpt-6.2-sol':Object.freeze({provider:'openai',inputPerMillion:2.00,outputPerMillion:10.00,tier:'advanced',supportsText:true,approved:true}),
'gpt-6.3-astra':Object.freeze({provider:'openai',inputPerMillion:8.00,outputPerMillion:40.00,tier:'frontier',supportsText:true,approved:true}),
'claude-haiku-5-5':Object.freeze({provider:'anthropic',inputPerMillion:0.10,outputPerMillion:0.50,tier:'economy',supportsText:true,approved:true}),
'claude-sonnet-5-6':Object.freeze({provider:'anthropic',inputPerMillion:2.00,outputPerMillion:10.00,tier:'balanced',supportsText:true,approved:true}),
'claude-opus-5-6':Object.freeze({provider:'anthropic',inputPerMillion:4.00,outputPerMillion:20.00,tier:'frontier',supportsText:true,approved:true})
});
const CATALOG_META=Object.freeze({pricingVerifiedAt:'2026-12-27',pricingBasis:'Published standard API text-token rates; excludes cached tokens, batch/flex discounts, long-context surcharges where applicable, tools, realtime audio, telephony and taxes.',sources:Object.freeze({openai:'https://developers.openai.com/api/docs/pricing',anthropic:'https://platform.claude.com/docs/en/models/overview'})});
const PROVIDERS=Object.freeze([
Object.freeze({id:'openai',models:Object.freeze(['gpt-6-luna','gpt-6.1-terra','gpt-6.2-sol','gpt-6.3-astra']),adapter:'provider adapter required; no credentials or network calls in this module'}),
Object.freeze({id:'anthropic',models:Object.freeze(['claude-haiku-5-5','claude-sonnet-5-6','claude-opus-5-6']),adapter:'provider adapter required; no credentials or network calls in this module'})
]);
const ROUTES=Object.freeze({
lead_classification:'gpt-6-luna',crm_summary:'gpt-6-luna',contact_research_summary:'gpt-6-luna',language_detection:'gpt-6-luna',routine_translation:'gpt-6-luna',callback_extraction:'gpt-6-luna',structured_data_extraction:'gpt-6-luna',
account_manager_conversation:'gpt-6.1-terra',needs_discovery:'gpt-6.1-terra',objection_handling:'gpt-6.1-terra',proposal_explanation:'gpt-6.1-terra',technical_product_explanation:'gpt-6.1-terra',spanish_consultation:'gpt-6.1-terra',
complex_solution_design:'gpt-6.2-sol',complex_technical_diagnosis:'gpt-6.2-sol',ambiguous_customer_situation:'gpt-6.2-sol',
compliance_interpretation:'gpt-6.3-astra',payment_dispute_risk:'gpt-6.3-astra',security_sensitive_decision:'gpt-6.3-astra'
});
const EXECUTION=Object.freeze({enabledByDefault:false,networkCallsEnabled:false,providerCredentialsRequired:true,liveVoiceEnabled:false});
function routeTask(input){
 if(!input||typeof input!=='object')throw new TypeError('task input is required');
 const taskType=String(input.taskType||'');
 if(taskType==='live_voice_call')throw new Error('Live voice requires a separate realtime voice budget and adapter');
 const base=ROUTES[taskType];
 if(!base)throw new Error('Unknown task type; add an approved route after evaluation');
 const model=input.preferredModel===undefined?base:String(input.preferredModel);
 if(!Object.prototype.hasOwnProperty.call(MODELS,model)||!MODELS[model].approved)throw new Error('Model is not in the approved catalog');
 return Object.freeze({taskType,model,provider:MODELS[model].provider,tier:MODELS[model].tier,reason:model===base?'default task route':'approved explicit override'});
}
function integer(value,label){if(!Number.isSafeInteger(value)||value<0)throw new TypeError(label+' must be non-negative integers');return value;}
function estimateTextCost(input){
 if(!input||!Object.prototype.hasOwnProperty.call(MODELS,input.model))throw new Error('Unknown model');
 const inTokens=integer(input.inputTokens,'inputTokens'),outTokens=integer(input.outputTokens,'outputTokens');
 const m=MODELS[input.model];
 const usd=(inTokens*m.inputPerMillion+outTokens*m.outputPerMillion)/1000000;
 return Object.freeze({model:input.model,inputTokens:inTokens,outputTokens:outTokens,usd:Number(usd.toFixed(8)),pricingBasis:'published standard text token rates; excludes tools, voice, taxes, and provider-specific fees'});
}
function checkBudget(input){
 if(!input||typeof input!=='object')throw new TypeError('budget input is required');
 const spent=input.weekToDateUsd,estimate=input.estimatedUsd;
 if(typeof spent!=='number'||!Number.isFinite(spent)||spent<0||typeof estimate!=='number'||!Number.isFinite(estimate)||estimate<0)throw new TypeError('spend values must be finite non-negative numbers');
 const remaining=Number(Math.max(0,BUDGET.weeklyUsdCap-spent).toFixed(8));
 const projected=Number((spent+estimate).toFixed(8));
 return Object.freeze({allowed:spent<BUDGET.weeklyUsdCap&&projected<=BUDGET.weeklyUsdCap,authoritative:false,weeklyCapUsd:BUDGET.weeklyUsdCap,spentUsd:spent,estimatedUsd:estimate,projectedUsd:projected,remainingUsd:remaining,stopAtCap:BUDGET.stopAtCap,note:'Estimate only. Provider execution must use executeRoutedTask with the persistent shared spend ledger.'});
}
async function executeRoutedTask(input){
 if(!input||typeof input!=='object')throw new TypeError('routed task input is required');
 const route=routeTask({taskType:input.taskType,preferredModel:input.preferredModel});
 if(typeof input.executionGate!=='function')throw new Error('AI model execution requires explicit owner execution approval');
 const decision=await input.executionGate(Object.freeze({taskType:route.taskType,model:route.model,provider:route.provider}));
 if(!decision||decision.enabled!==true||decision.approved!==true)throw new Error('AI model execution requires explicit owner execution approval');
 const {executeWithSpendLedger}=require('./sbc-ai-spend-execution-v1.cjs');
 const sharedLedger=input.ledger||global.__SBC_AI_SPEND_LEDGER;
 if(!sharedLedger||typeof sharedLedger.reserve!=='function'||typeof sharedLedger.commitUsage!=='function'||typeof sharedLedger.release!=='function'||typeof sharedLedger.freezeReservation!=='function')throw new Error('persistent shared spend ledger is unavailable');
 const adapter=input.providers&&input.providers[route.provider];
 if(!adapter||typeof adapter.preflight!=='function'||typeof adapter.execute!=='function')throw new Error('approved provider adapter with token preflight is unavailable');
 const request={model:route.model,taskType:route.taskType,payload:input.request};
 const preflight=await adapter.preflight(request);
 if(!preflight||preflight.model!==route.model||!Number.isFinite(preflight.maxChargeUsd)||preflight.maxChargeUsd<=0)throw new Error('provider token preflight did not return a valid maximum charge');
 const provider={execute:req=>adapter.execute(req,preflight)};
 const result=await executeWithSpendLedger({ledger:sharedLedger,providerName:route.provider+':'+route.model,category:'model',maxChargeUsd:preflight.maxChargeUsd,idempotencyKey:input.idempotencyKey,now:input.now,request,provider,telemetry:input.spendTelemetry,telemetryContext:{operationName:route.taskType,...(input.telemetryContext||{})}});
 return Object.freeze({route,preflight:Object.freeze({inputTokens:preflight.inputTokens,reservedInputTokens:preflight.reservedInputTokens,maxOutputTokens:preflight.maxOutputTokens,maxChargeUsd:preflight.maxChargeUsd}),output:result.output,usage:result.usage});
}
module.exports=Object.freeze({VERSION,BUDGET,MODELS,CATALOG_META,PROVIDERS,ROUTES,EXECUTION,routeTask,estimateTextCost,checkBudget,executeRoutedTask});
