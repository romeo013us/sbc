'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const registry=require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const {createSpecialistDraftHandoff}=require('../enterprise/sbc-ai-specialist-handoff-v1.cjs');

const scope={tenantId:41,subjectId:'customer-41'};
function sourceDraft(specialistId='NEEDS_DISCOVERY',overrides={}){
 const agent=registry.getAgent(specialistId);
 return {
  specialistId,state:'draft_for_human_review',tenantId:scope.tenantId,subjectId:scope.subjectId,
  correlationId:'journey-41',sourceRefs:['crm:conversation:41'],
  output:Object.fromEntries(agent.outputs.map(key=>[key,{summary:'Unverified model draft for '+key}])),
  model:'approved-model',usage:{actualCostUsd:0.001},
  provenance:'Model-generated draft based only on signed context. Output is not independently verified and requires human review.',
  executionEnabled:false,externalActionsAuthorized:false,
  ...overrides
 };
}

test('creates a tenant-scoped, provenance-preserving handoff that remains explicitly untrusted',()=>{
 const handoff=createSpecialistDraftHandoff({
  sourceResult:sourceDraft(),targetSpecialistId:'QUALIFICATION',contextScope:scope,
  correlationId:'journey-41'
 });
 assert.equal(handoff.sourceSpecialistId,'NEEDS_DISCOVERY');
 assert.equal(handoff.targetSpecialistId,'QUALIFICATION');
 assert.deepEqual(handoff.output,sourceDraft().output);
 assert.deepEqual(handoff.sourceRefs,['crm:conversation:41']);
 assert.equal(handoff.tenantId,scope.tenantId);
 assert.equal(handoff.subjectId,scope.subjectId);
 assert.equal(handoff.correlationId,'journey-41');
 assert.equal(handoff.trustLevel,'unverified_model_draft');
 assert.equal(handoff.requiresHumanReview,true);
 assert.equal(handoff.executionEnabled,false);
 assert.equal(handoff.externalActionsAuthorized,false);
 assert.equal(handoff.signedContextEvidence,false);
 assert.equal(handoff.contextEvidenceEnvelope,null);
 assert.equal(Object.isFrozen(handoff),true);
 assert.equal(Object.isFrozen(handoff.output),true);
});

test('rejects a source draft from a different tenant or customer scope',()=>{
 assert.throws(()=>createSpecialistDraftHandoff({
  sourceResult:sourceDraft(),targetSpecialistId:'QUALIFICATION',
  contextScope:{tenantId:42,subjectId:'customer-41'},correlationId:'journey-41'
 }),error=>error.code==='SBC_SPECIALIST_HANDOFF_SCOPE_MISMATCH');
});

test('rejects non-reviewable source results and invalid target specialists',()=>{
 assert.throws(()=>createSpecialistDraftHandoff({
  sourceResult:sourceDraft('NEEDS_DISCOVERY',{state:'completed'}),
  targetSpecialistId:'QUALIFICATION',contextScope:scope,correlationId:'journey-41'
 }),error=>error.code==='SBC_SPECIALIST_HANDOFF_SOURCE_INVALID');
 assert.throws(()=>createSpecialistDraftHandoff({
  sourceResult:sourceDraft(),targetSpecialistId:'NOT_REGISTERED',
  contextScope:scope,correlationId:'journey-41'
 }),error=>error.code==='SBC_SPECIALIST_HANDOFF_TARGET_INVALID');
});

test('rejects missing output keys, source provenance, or mismatched correlation',()=>{
 const agent=registry.getAgent('NEEDS_DISCOVERY');
 const incomplete={...sourceDraft(),output:{[agent.outputs[0]]:{summary:'partial'}}};
 assert.throws(()=>createSpecialistDraftHandoff({
  sourceResult:incomplete,targetSpecialistId:'QUALIFICATION',contextScope:scope,correlationId:'journey-41'
 }),error=>error.code==='SBC_SPECIALIST_HANDOFF_SOURCE_INVALID');
 assert.throws(()=>createSpecialistDraftHandoff({
  sourceResult:sourceDraft('NEEDS_DISCOVERY',{sourceRefs:[]}),targetSpecialistId:'QUALIFICATION',
  contextScope:scope,correlationId:'journey-41'
 }),error=>error.code==='SBC_SPECIALIST_HANDOFF_SOURCE_INVALID');
 assert.throws(()=>createSpecialistDraftHandoff({
  sourceResult:sourceDraft(),targetSpecialistId:'QUALIFICATION',contextScope:scope,correlationId:'different-journey'
 }),error=>error.code==='SBC_SPECIALIST_HANDOFF_CORRELATION_MISMATCH');
});

test('does not treat handoff output as signed context evidence for downstream execution',()=>{
 const handoff=createSpecialistDraftHandoff({
  sourceResult:sourceDraft(),targetSpecialistId:'QUALIFICATION',contextScope:scope,
  correlationId:'journey-41'
 });
 assert.equal(Object.hasOwn(handoff,'signature'),false);
 assert.equal(Object.hasOwn(handoff,'signedPayload'),false);
 assert.equal(handoff.trustLevel,'unverified_model_draft');
 assert.equal(handoff.requiresHumanReview,true);
});


test('exposes only source outputs declared as target inputs and preserves remaining required inputs',()=>{
 const handoff=createSpecialistDraftHandoff({
  sourceResult:sourceDraft(),targetSpecialistId:'QUALIFICATION',contextScope:scope,
  correlationId:'journey-41'
 });
 assert.deepEqual(Object.keys(handoff.targetInputDrafts),['discovery_record']);
 assert.deepEqual(handoff.availableTargetInputs,['discovery_record']);
 assert.deepEqual(handoff.missingTargetInputs,['lead_score']);
 assert.deepEqual(handoff.unmappedSourceOutputs,['customer_priorities']);
 assert.equal(handoff.trustLevel,'unverified_model_draft');
});

test('rejects a handoff when no source output matches a declared target input',()=>{
 assert.throws(()=>createSpecialistDraftHandoff({
  sourceResult:sourceDraft(),targetSpecialistId:'MARKET_STRATEGIST',contextScope:scope,
  correlationId:'journey-41'
 }),error=>error.code==='SBC_SPECIALIST_HANDOFF_NO_COMPATIBLE_INPUTS');
});


test('rejects declared source outputs that contain no draft content',()=>{
 const incomplete=sourceDraft('NEEDS_DISCOVERY',{output:{
  discovery_record:{summary:'   '},customer_priorities:''
 }});
 assert.throws(()=>createSpecialistDraftHandoff({
  sourceResult:incomplete,targetSpecialistId:'QUALIFICATION',contextScope:scope,
  correlationId:'journey-41'
 }),error=>error.code==='SBC_SPECIALIST_HANDOFF_SOURCE_INVALID');
});
