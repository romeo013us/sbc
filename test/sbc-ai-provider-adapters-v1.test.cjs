'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createOpenAIAdapter,createAnthropicAdapter}=require('../enterprise/sbc-ai-provider-adapters-v1.cjs');

function approved(){return async()=>({enabled:true,approved:true});}
function response(status,body){return {ok:status>=200&&status<300,status,async json(){return body;}};}

test('OpenAI adapter is disabled unless enabled, approved, credentialed and injected with fetch',()=>{
 const adapter=createOpenAIAdapter({apiKey:'test-key',fetchImpl:async()=>response(200,{}),executionGate:approved()});
 assert.equal(adapter.enabled,false);
 assert.equal(adapter.preflight,undefined);
});
test('OpenAI preflight counts the exact Responses input and computes a bounded maximum charge',async()=>{
 const calls=[];
 const adapter=createOpenAIAdapter({enabled:true,approved:true,apiKey:'test-key',fetchImpl:async(url,options)=>{calls.push({url,options,body:JSON.parse(options.body)});return response(200,{input_tokens:1000});},executionGate:approved(),maxOutputTokens:500});
 const result=await adapter.preflight({model:'gpt-6.1-terra',taskType:'account_manager_conversation',payload:{instructions:'You are SBC account manager.',messages:[{role:'user',content:'Hola, necesito más clientes.'}]}});
 assert.equal(result.inputTokens,1000);
 assert.equal(result.maxOutputTokens,500);
 assert.ok(result.maxChargeUsd>0);
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,'https://api.openai.com/v1/responses/input_tokens');
 assert.equal(calls[0].body.model,'gpt-6.1-terra');
 assert.equal(calls[0].options.headers.Authorization,'Bearer test-key');
});
test('OpenAI generation uses the preflighted request, strict output cap and returns provider usage',async()=>{
 const calls=[];
 const adapter=createOpenAIAdapter({enabled:true,approved:true,apiKey:'test-key',fetchImpl:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return url.endsWith('/input_tokens')?response(200,{input_tokens:1000}):response(200,{id:'resp_1',output_text:'Hola, cuéntame más.',usage:{input_tokens:1000,output_tokens:40}});},executionGate:approved(),maxOutputTokens:500});
 const request={model:'gpt-6.1-terra',taskType:'account_manager_conversation',payload:{messages:[{role:'user',content:'Hola'}]}};
 const preflight=await adapter.preflight(request);
 const result=await adapter.execute(request,preflight);
 assert.equal(calls.length,2);
 assert.equal(calls[1].url,'https://api.openai.com/v1/responses');
 assert.equal(calls[1].body.max_output_tokens,500);
 assert.equal(calls[1].body.store,false);
 assert.equal(result.output.text,'Hola, cuéntame más.');
 assert.equal(result.providerEventId,'resp_1');
 assert.ok(result.actualCostUsd>0);
});
test('Anthropic preflight uses its model-specific token counter and reserves output maximum',async()=>{
 let captured;
 const adapter=createAnthropicAdapter({enabled:true,approved:true,apiKey:'test-key',fetchImpl:async(url,options)=>{captured={url,headers:options.headers,body:JSON.parse(options.body)};return response(200,{input_tokens:800});},executionGate:approved(),maxOutputTokens:400});
 const result=await adapter.preflight({model:'claude-sonnet-5-6',taskType:'spanish_consultation',payload:{system:'Eres un asesor de SBC.',messages:[{role:'user',content:'Busco más clientes.'}]}});
 assert.equal(result.inputTokens,800);
 assert.equal(result.maxOutputTokens,400);
 assert.equal(captured.url,'https://api.anthropic.com/v1/messages/count_tokens');
 assert.equal(captured.headers['x-api-key'],'test-key');
 assert.equal(captured.body.model,'claude-sonnet-5-6');
});
test('Anthropic generation enforces max_tokens and normalizes usage and text',async()=>{
 const calls=[];
 const adapter=createAnthropicAdapter({enabled:true,approved:true,apiKey:'test-key',fetchImpl:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return url.endsWith('/count_tokens')?response(200,{input_tokens:800}):response(200,{id:'msg_1',content:[{type:'text',text:'Claro, te explico.'}],usage:{input_tokens:800,output_tokens:35}});},executionGate:approved(),maxOutputTokens:400});
 const request={model:'claude-sonnet-5-6',taskType:'spanish_consultation',payload:{system:'Eres un asesor.',messages:[{role:'user',content:'Hola'}]}};
 const preflight=await adapter.preflight(request);
 const result=await adapter.execute(request,preflight);
 assert.equal(calls[1].body.max_tokens,400);
 assert.equal(result.output.text,'Claro, te explico.');
 assert.equal(result.providerEventId,'msg_1');
 assert.ok(result.actualCostUsd>0);
});
test('rejects unknown models, tools, malformed token counts and mismatched preflight requests',async()=>{
 const adapter=createOpenAIAdapter({enabled:true,approved:true,apiKey:'test-key',fetchImpl:async()=>response(200,{input_tokens:20}),executionGate:approved()});
 await assert.rejects(()=>adapter.preflight({model:'not-approved',payload:{messages:[]}}),/approved model catalog/);
 await assert.rejects(()=>adapter.preflight({model:'gpt-6.1-terra',payload:{tools:[{type:'function'}],messages:[{role:'user',content:'x'}]}}),/tools are disabled/);
 const request={model:'gpt-6.1-terra',payload:{messages:[{role:'user',content:'one'}]}};
 const preflight=await adapter.preflight(request);
 await assert.rejects(()=>adapter.execute({...request,payload:{messages:[{role:'user',content:'changed'}]}},preflight),/does not match/);
});
test('fails closed on denied owner gate, HTTP errors and missing usage receipts',async()=>{
 let called=0;
 const denied=createOpenAIAdapter({enabled:true,approved:true,apiKey:'test-key',fetchImpl:async()=>{called++;return response(200,{input_tokens:1});},executionGate:async()=>({enabled:true,approved:false})});
 await assert.rejects(()=>denied.preflight({model:'gpt-6.1-terra',payload:{messages:[{role:'user',content:'hello'}]}}),/explicit owner approval/);
 assert.equal(called,0);
 const failing=createAnthropicAdapter({enabled:true,approved:true,apiKey:'test-key',fetchImpl:async()=>response(500,{error:{message:'unavailable'}}),executionGate:approved()});
 await assert.rejects(()=>failing.preflight({model:'claude-sonnet-5-6',payload:{messages:[{role:'user',content:'x'}]}}),/provider request failed/i);
 const noUsage=createOpenAIAdapter({enabled:true,approved:true,apiKey:'test-key',fetchImpl:async(url)=>url.endsWith('input_tokens')?response(200,{input_tokens:1}):response(200,{id:'resp_no_usage',output_text:'x'}),executionGate:approved()});
 const req={model:'gpt-6.1-terra',payload:{messages:[{role:'user',content:'x'}]}};
 const pf=await noUsage.preflight(req);
 await assert.rejects(()=>noUsage.execute(req,pf),/usage receipt/);
});
