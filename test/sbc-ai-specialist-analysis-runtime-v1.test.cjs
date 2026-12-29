'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {createContextEvidenceAuthority}=require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const registry=require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const {createSpecialistAnalysisRuntime}=require('../enterprise/sbc-ai-specialist-analysis-runtime-v1.cjs');
const {createInitialKnowledgeBase,createKnowledgeBase}=require('../enterprise/sbc-ai-knowledge-base-v1.cjs');

const now=()=>Date.parse('2026-12-29T12:00:00.000Z');
const authority=createContextEvidenceAuthority({secret:'specialist-runtime-test-secret-at-least-32-bytes',now});
const scope={tenantId:41,subjectId:'customer-41'};
function signedContext(specialistId,overrides={}){
 const agent=registry.getAgent(specialistId);
 return Object.fromEntries(agent.inputs.map((key,index)=>[key,authority.issue({
  ...scope,sourceRef:'crm:'+specialistId+':'+key,sourceType:'verified_test_fixture',
  value:overrides[key]===undefined?{summary:'Verified fixture for '+key,recordId:'fixture-'+index}:overrides[key]
 })]));
}
function responseFor(specialistId,overrides={}){
 const agent=registry.getAgent(specialistId);
 return JSON.stringify(Object.fromEntries(agent.outputs.map(key=>[key,overrides[key]===undefined?{summary:'Draft '+key,evidenceRefs:['fixture-evidence-1']}:overrides[key]])));
}
function setup({response,authority:contextAuthority=authority}={}){
 const calls=[];
 const executeRoutedTask=async input=>{
  calls.push(input);
  return {output:{text:response||responseFor(input.request.messages[0].content.match(/SPECIALIST_ID: ([A-Z_]+)/)?.[1]||'NEEDS_DISCOVERY')},usage:{actualCostUsd:0.001}};
 };
 const runtime=createSpecialistAnalysisRuntime({contextAuthority,executeRoutedTask,model:'gpt-6.1-terra'});
 return {runtime,calls};
}

test('runs a registered specialist analysis with verified context and returns a review-only draft',async()=>{
 const specialistId='NEEDS_DISCOVERY';
 const {runtime,calls}=setup({response:responseFor(specialistId)});
 const result=await runtime.execute({specialistId,context:signedContext(specialistId),contextScope:scope,idempotencyKey:'journey-41-discovery-1',correlationId:'journey-41',language:'en'});
 assert.equal(calls.length,1);
 assert.equal(calls[0].taskType,'account_manager_conversation');
 assert.match(calls[0].idempotencyKey,/^sbc-specialist:[a-f0-9]{64}$/);
 assert.match(calls[0].request.messages[0].content,/SPECIALIST_ID: NEEDS_DISCOVERY/);
 assert.equal(result.specialistId,specialistId);
 assert.equal(result.state,'draft_for_human_review');
 assert.deepEqual(Object.keys(result.output),registry.getAgent(specialistId).outputs);
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
 assert.deepEqual(result.sourceRefs,['crm:NEEDS_DISCOVERY:conversation_context','crm:NEEDS_DISCOVERY:business_profile']);
});

test('blocks missing signed context before provider execution',async()=>{
 const specialistId='NEEDS_DISCOVERY';
 const {runtime,calls}=setup();
 const context=signedContext(specialistId);
 delete context.conversation_context;
 const result=await runtime.execute({specialistId,context,contextScope:scope,idempotencyKey:'missing-context'});
 assert.equal(result.state,'needs_context');
 assert.ok(result.missingInputs.includes('conversation_context'));
 assert.equal(calls.length,0);
});

test('rejects forged, expired, or wrong-scope context before provider execution',async()=>{
 const specialistId='NEEDS_DISCOVERY';
 const {runtime,calls}=setup();
 const forged=signedContext(specialistId);
 forged.conversation_context={payload:{value:'forged'},signature:'not-a-signature'};
 const result=await runtime.execute({specialistId,context:forged,contextScope:scope,idempotencyKey:'forged-context'});
 assert.equal(result.state,'needs_context');
 assert.ok(result.missingInputs.includes('conversation_context'));
 assert.equal(calls.length,0);
});

test('rejects model output that omits a required specialist output',async()=>{
 const specialistId='NEEDS_DISCOVERY';
 const agent=registry.getAgent(specialistId);
 const partial=JSON.stringify({[agent.outputs[0]]:{summary:'only one output'}});
 const {runtime,calls}=setup({response:partial});
 await assert.rejects(()=>runtime.execute({specialistId,context:signedContext(specialistId),contextScope:scope,idempotencyKey:'partial-output'}),error=>error.code==='SBC_SPECIALIST_OUTPUT_INVALID');
 assert.equal(calls.length,1);
});

test('rejects non-JSON model output',async()=>{
 const {runtime}=setup({response:'Here is a draft, not JSON.'});
 await assert.rejects(()=>runtime.execute({specialistId:'NEEDS_DISCOVERY',context:signedContext('NEEDS_DISCOVERY'),contextScope:scope,idempotencyKey:'invalid-json'}),error=>error.code==='SBC_SPECIALIST_OUTPUT_INVALID');
});

test('does not permit external or restricted actions through the analysis runtime',async()=>{
 const {runtime,calls}=setup();
 await assert.rejects(()=>runtime.execute({specialistId:'FIRST_CONTACT',requestedAction:'outreach',context:signedContext('FIRST_CONTACT'),contextScope:scope,idempotencyKey:'outreach-attempt'}),error=>error.code==='SBC_SPECIALIST_ACTION_NOT_PERMITTED');
 assert.equal(calls.length,0);
});


test('all 30 registered specialists can run through the same guarded executor contract',async()=>{
 const calls=[];
 const runtime=createSpecialistAnalysisRuntime({
  contextAuthority:authority,model:'gpt-6.1-terra',
  executeRoutedTask:async input=>{
   calls.push(input);
   const match=input.request.messages[0].content.match(/SPECIALIST_ID: ([A-Z_]+)/);
   return {output:{text:responseFor(match[1])},usage:{actualCostUsd:0.001}};
  }
 });
 for(const agent of registry.AGENTS){
  const result=await runtime.execute({
   specialistId:agent.id,context:signedContext(agent.id),contextScope:scope,
   idempotencyKey:'matrix-'+agent.id,correlationId:'matrix-'+agent.id
  });
  assert.equal(result.specialistId,agent.id);
  assert.equal(result.state,'draft_for_human_review');
  assert.deepEqual(Object.keys(result.output),agent.outputs);
  assert.equal(result.executionEnabled,false);
  assert.equal(result.externalActionsAuthorized,false);
 }
 assert.equal(calls.length,30);
});

test('production runtime construction fails closed without owner gate, ledger, and provider adapter',()=>{
 assert.throws(()=>createSpecialistAnalysisRuntime({contextAuthority:authority}),/owner execution gate/);
});

test('rejects unknown specialists and missing idempotency keys',async()=>{
 const {runtime}=setup();
 await assert.rejects(()=>runtime.execute({specialistId:'NOT_REGISTERED',context:{},contextScope:scope,idempotencyKey:'unknown'}),/Unknown specialist/);
 await assert.rejects(()=>runtime.execute({specialistId:'NEEDS_DISCOVERY',context:signedContext('NEEDS_DISCOVERY'),contextScope:scope}),/idempotencyKey/);
});

test('includes only current approved knowledge from explicitly mapped specialist domains',async()=>{
 const specialistId='SOLUTION_ARCHITECT';
 const knowledgeBase=createInitialKnowledgeBase({verifiedAt:'2026-12-29T11:00:00.000Z'});
 const calls=[];
 const runtime=createSpecialistAnalysisRuntime({
  contextAuthority:authority,model:'gpt-6.1-terra',knowledgeBase,
  knowledgeDomainMap:{
   sbc_catalog:'sbc-offers',
   godaddy_docs:'vendor-godaddy-hosting',
   vistaprint_docs:'vendor-vistaprint-print'
  },
  executeRoutedTask:async input=>{
   calls.push(input);
   return {output:{text:responseFor(specialistId)},usage:{actualCostUsd:0.001}};
  }
 });
 const result=await runtime.execute({
  specialistId,context:signedContext(specialistId),contextScope:scope,
  idempotencyKey:'knowledge-solution-1',now:'2026-12-29T12:00:00.000Z'
 });
 assert.equal(result.state,'draft_for_human_review');
 assert.ok(result.knowledgeEvidence.some(fact=>fact.domain==='sbc-offers'));
 assert.ok(result.knowledgeEvidence.some(fact=>fact.domain==='vendor-godaddy-hosting'));
 assert.ok(result.knowledgeEvidence.some(fact=>fact.domain==='vendor-vistaprint-print'));
 assert.deepEqual(result.unavailableKnowledgeDomains,[]);
 assert.match(calls[0].request.messages[0].content,/VERIFIED_KNOWLEDGE_JSON:/);
});

test('does not invent mappings or treat unavailable specialist knowledge domains as retrieved',async()=>{
 const specialistId='SOLUTION_ARCHITECT';
 const {runtime}=setup();
 const result=await runtime.execute({
  specialistId,context:signedContext(specialistId),contextScope:scope,
  idempotencyKey:'knowledge-unmapped-1'
 });
 assert.deepEqual(result.knowledgeEvidence,[]);
 assert.deepEqual(result.unavailableKnowledgeDomains,registry.getAgent(specialistId).knowledgeDomains);
});

test('keeps conflicting knowledge out of usable evidence and reports the conflict separately',async()=>{
 const knowledgeBase=createKnowledgeBase({facts:[
  {id:'conflict-a',domain:'vendor-godaddy-hosting',claimKey:'plan-limit',content:'Claim A',source:'https://vendor.example/a',sourceType:'official_vendor_documentation',owner:'Vendor',verifiedAt:'2026-12-29T11:00:00.000Z',confidence:0.9,status:'approved',reviewIntervalDays:14,version:1},
  {id:'conflict-b',domain:'vendor-godaddy-hosting',claimKey:'plan-limit',content:'Claim B',source:'https://vendor.example/b',sourceType:'official_vendor_documentation',owner:'Vendor',verifiedAt:'2026-12-29T11:00:00.000Z',confidence:0.9,status:'approved',reviewIntervalDays:14,version:1}
 ]});
 const runtime=createSpecialistAnalysisRuntime({
  contextAuthority:authority,model:'gpt-6.1-terra',knowledgeBase,
  knowledgeDomainMap:{godaddy_docs:'vendor-godaddy-hosting'},
  executeRoutedTask:async input=>({output:{text:responseFor('SOLUTION_ARCHITECT')}})
 });
 const result=await runtime.execute({specialistId:'SOLUTION_ARCHITECT',context:signedContext('SOLUTION_ARCHITECT'),contextScope:scope,idempotencyKey:'knowledge-conflict-1',now:'2026-12-29T12:00:00.000Z'});
 assert.equal(result.knowledgeEvidence.some(fact=>fact.claimKey==='plan-limit'),false);
 assert.ok(result.knowledgeConflicts.some(conflict=>conflict.claimKey==='plan-limit'));
});

test('excludes stale and pending knowledge facts from specialist evidence',async()=>{
 const knowledgeBase=createKnowledgeBase({facts:[
  {id:'stale-fact',domain:'vendor-godaddy-hosting',claimKey:'stale-claim',content:'Stale claim',source:'https://vendor.example/stale',sourceType:'official_vendor_documentation',owner:'Vendor',verifiedAt:'2026-12-01T11:00:00.000Z',confidence:0.9,status:'approved',reviewIntervalDays:7,version:1},
  {id:'pending-fact',domain:'vendor-godaddy-hosting',claimKey:'pending-claim',content:'Pending claim',source:'https://vendor.example/pending',sourceType:'official_vendor_documentation',owner:'Vendor',verifiedAt:'2026-12-29T11:00:00.000Z',confidence:0.9,status:'pending',reviewIntervalDays:14,version:1}
 ]});
 const runtime=createSpecialistAnalysisRuntime({
  contextAuthority:authority,model:'gpt-6.1-terra',knowledgeBase,
  knowledgeDomainMap:{godaddy_docs:'vendor-godaddy-hosting'},
  executeRoutedTask:async()=>({output:{text:responseFor('SOLUTION_ARCHITECT')}})
 });
 const result=await runtime.execute({specialistId:'SOLUTION_ARCHITECT',context:signedContext('SOLUTION_ARCHITECT'),contextScope:scope,idempotencyKey:'knowledge-stale-pending-1',now:'2026-12-29T12:00:00.000Z'});
 assert.equal(result.knowledgeEvidence.some(fact=>fact.claimKey==='stale-claim'),false);
 assert.equal(result.knowledgeEvidence.some(fact=>fact.claimKey==='pending-claim'),false);
});

test('bounds retrieved knowledge before any model execution',async()=>{
 const knowledgeBase=createKnowledgeBase({facts:[
  {id:'oversized-fact',domain:'vendor-godaddy-hosting',claimKey:'oversized',content:'x'.repeat(33000),source:'https://vendor.example/oversized',sourceType:'official_vendor_documentation',owner:'Vendor',verifiedAt:'2026-12-29T11:00:00.000Z',confidence:0.9,status:'approved',reviewIntervalDays:14,version:1}
 ]});
 let calls=0;
 const runtime=createSpecialistAnalysisRuntime({
  contextAuthority:authority,model:'gpt-6.1-terra',knowledgeBase,
  knowledgeDomainMap:{godaddy_docs:'vendor-godaddy-hosting'},
  executeRoutedTask:async()=>{calls++;return {output:{text:responseFor('SOLUTION_ARCHITECT')}};}
 });
 await assert.rejects(()=>runtime.execute({specialistId:'SOLUTION_ARCHITECT',context:signedContext('SOLUTION_ARCHITECT'),contextScope:scope,idempotencyKey:'knowledge-too-large-1',now:'2026-12-29T12:00:00.000Z'}),error=>error.code==='SBC_SPECIALIST_KNOWLEDGE_TOO_LARGE');
 assert.equal(calls,0);
});
