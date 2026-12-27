'use strict';
const crypto=require('node:crypto');
const router=require('./sbc-ai-model-router-v1.cjs');
const VERSION='1.0.0';
const DEFAULTS=Object.freeze({maxOutputTokens:1200,maxInputTokens:32000,inputSafetyMultiplier:1.10,anthropicVersion:'2026-10-21'});
function disabled(){return Object.freeze({enabled:false,preflight:undefined,execute:undefined});}
function assertEnabled(config,provider){
 return config.enabled===true&&config.approved===true&&typeof config.apiKey==='string'&&config.apiKey.length>0&&typeof (config.fetchImpl||globalThis.fetch)==='function'&&typeof config.executionGate==='function';
}
function normalizeRequest(input,provider){
 if(!input||typeof input!=='object'||typeof input.model!=='string')throw new TypeError('provider request and model are required');
 const model=router.MODELS[input.model];
 if(!model||!model.approved||model.provider!==provider)throw new Error('Model is not in the approved model catalog for this provider');
 const payload=input.payload;
 if(!payload||typeof payload!=='object')throw new TypeError('payload is required');
 if(payload.tools!==undefined||payload.functions!==undefined||payload.mcp_servers!==undefined)throw new Error('Provider tools are disabled in the guarded text adapter');
 if(!Array.isArray(payload.messages)||payload.messages.length===0)throw new TypeError('payload.messages is required');
 const messages=payload.messages.map((m)=>{
  if(!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string')throw new TypeError('messages must contain only user/assistant text messages');
  return {role:m.role,content:m.content};
 });
 const system=typeof payload.system==='string'?payload.system:(typeof payload.instructions==='string'?payload.instructions:'');
 return Object.freeze({model:input.model,taskType:typeof input.taskType==='string'?input.taskType:'unspecified',system,messages:Object.freeze(messages)});
}
function fingerprint(request){return crypto.createHash('sha256').update(JSON.stringify(request)).digest('hex');}
function parseJson(response){return response.json().catch(()=>({}));}
async function postJson(fetchImpl,url,headers,body){
 let response;
 try{response=await fetchImpl(url,{method:'POST',headers,body:JSON.stringify(body)});}catch(error){throw Object.assign(new Error('Provider request failed before a response was received: '+String(error?.message||error)),{cause:error,providerOutcome:'unknown'});}
 const data=await parseJson(response);
 if(!response.ok)throw Object.assign(new Error('Provider request failed ('+response.status+'): '+String(data?.error?.message||data?.message||'unknown provider error')),{status:response.status,providerOutcome:response.status>=400&&response.status<500?'rejected':'unknown',definitelyNotCharged:response.status>=400&&response.status<500});
 return data;
}
function extractOpenAIText(data){
 if(typeof data.output_text==='string')return data.output_text;
 const parts=[];
 for(const item of Array.isArray(data.output)?data.output:[])for(const part of Array.isArray(item.content)?item.content:[])if(part.type==='output_text'&&typeof part.text==='string')parts.push(part.text);
 return parts.join('');
}
function createAdapter(config,provider){
 if(!assertEnabled(config,provider))return disabled();
 const fetchImpl=config.fetchImpl||globalThis.fetch;
 const maxOutputTokens=Number.isSafeInteger(config.maxOutputTokens)&&config.maxOutputTokens>0?Math.min(config.maxOutputTokens,4096):DEFAULTS.maxOutputTokens;
 const maxInputTokens=Number.isSafeInteger(config.maxInputTokens)&&config.maxInputTokens>0?Math.min(config.maxInputTokens,200000):DEFAULTS.maxInputTokens;
 const safetyMultiplier=Number.isFinite(config.inputSafetyMultiplier)&&config.inputSafetyMultiplier>=1&&config.inputSafetyMultiplier<=1.5?config.inputSafetyMultiplier:DEFAULTS.inputSafetyMultiplier;
 const providerName=provider;
 async function requireOwnerApproval(action,request){
  const decision=await config.executionGate(Object.freeze({provider:providerName,model:request.model,taskType:request.taskType,action}));
  if(!decision||decision.enabled!==true||decision.approved!==true)throw new Error('Provider execution requires explicit owner approval');
 }
 function buildCountBody(request){
  if(provider==='openai')return {model:request.model,instructions:request.system||undefined,input:request.messages};
  return {model:request.model,system:request.system||undefined,messages:request.messages};
 }
 function buildCreateBody(request){
  if(provider==='openai')return {model:request.model,instructions:request.system||undefined,input:request.messages,max_output_tokens:maxOutputTokens,store:false};
  return {model:request.model,system:request.system||undefined,messages:request.messages,max_tokens:maxOutputTokens};
 }
 async function preflight(input){
  const request=normalizeRequest(input,provider);
  await requireOwnerApproval('token_count_preflight',request);
  const base=provider==='openai'?'https://api.openai.com/v1/responses/input_tokens':'https://api.anthropic.com/v1/messages/count_tokens';
  const headers=provider==='openai'?{'Authorization':'Bearer '+config.apiKey,'Content-Type':'application/json'}:{'x-api-key':config.apiKey,'anthropic-version':config.anthropicVersion||DEFAULTS.anthropicVersion,'Content-Type':'application/json'};
  const data=await postJson(fetchImpl,base,headers,buildCountBody(request));
  const inputTokens=data.input_tokens;
  if(!Number.isSafeInteger(inputTokens)||inputTokens<0)throw new Error('Provider token counter returned an invalid input token count');
  if(inputTokens>maxInputTokens)throw new Error('Provider input exceeds the configured maximum input-token limit');
  const reservedInputTokens=Math.ceil(inputTokens*safetyMultiplier);
  const estimated=router.estimateTextCost({model:request.model,inputTokens:reservedInputTokens,outputTokens:maxOutputTokens});
  if(!Number.isFinite(estimated.usd)||estimated.usd<=0)throw new Error('Unable to calculate a positive maximum provider charge');
  return Object.freeze({provider,model:request.model,inputTokens,reservedInputTokens,maxOutputTokens,maxChargeUsd:estimated.usd,requestFingerprint:fingerprint(request),pricingBasis:estimated.pricingBasis});
 }
 async function execute(input,preflightResult){
  const request=normalizeRequest(input,provider);
  await requireOwnerApproval('text_generation',request);
  if(!preflightResult||preflightResult.provider!==provider||preflightResult.model!==request.model||preflightResult.requestFingerprint!==fingerprint(request))throw new Error('Provider generation request does not match its approved token-count preflight');
  if(preflightResult.maxOutputTokens!==maxOutputTokens||preflightResult.maxChargeUsd<=0)throw new Error('Provider preflight limits are invalid');
  const base=provider==='openai'?'https://api.openai.com/v1/responses':'https://api.anthropic.com/v1/messages';
  const headers=provider==='openai'?{'Authorization':'Bearer '+config.apiKey,'Content-Type':'application/json'}:{'x-api-key':config.apiKey,'anthropic-version':config.anthropicVersion||DEFAULTS.anthropicVersion,'Content-Type':'application/json'};
  const data=await postJson(fetchImpl,base,headers,buildCreateBody(request));
  const usage=data.usage||{};
  const inputTokens=provider==='openai'?usage.input_tokens:usage.input_tokens;
  const outputTokens=usage.output_tokens;
  if(!Number.isSafeInteger(inputTokens)||inputTokens<0||!Number.isSafeInteger(outputTokens)||outputTokens<0)throw new Error('Provider response is missing a valid usage receipt');
  const actualCostUsd=router.estimateTextCost({model:request.model,inputTokens,outputTokens}).usd;
  const providerEventId=typeof data.id==='string'&&data.id?data.id:null;
  if(!providerEventId)throw new Error('Provider response is missing a stable usage event ID');
  const text=provider==='openai'?extractOpenAIText(data):(Array.isArray(data.content)?data.content.filter(x=>x&&x.type==='text'&&typeof x.text==='string').map(x=>x.text).join(''):'');
  if(!text)throw new Error('Provider response did not contain text output');
  return Object.freeze({output:Object.freeze({text}),actualCostUsd,providerEventId,usage:Object.freeze({inputTokens,outputTokens}),model:request.model,provider});
 }
 return Object.freeze({enabled:true,provider,preflight,execute,limits:Object.freeze({maxInputTokens,maxOutputTokens,inputSafetyMultiplier:safetyMultiplier})});
}
function createOpenAIAdapter(config={}){return createAdapter(config,'openai');}
function createAnthropicAdapter(config={}){return createAdapter(config,'anthropic');}
module.exports=Object.freeze({VERSION,DEFAULTS,createOpenAIAdapter,createAnthropicAdapter});
