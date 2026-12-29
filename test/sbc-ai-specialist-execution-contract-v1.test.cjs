'use strict';
const test = require('node:test');
process.env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET='test-specialist-context-secret-at-least-32-bytes';
const assert = require('node:assert/strict');
const registry = require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const {createContextEvidenceAuthority}=require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const fixtureNow = Date.now();
const contextAuthority=createContextEvidenceAuthority({secret:process.env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET,now:()=>fixtureNow});
const contextScope={tenantId:77,subjectId:'synthetic-customer'};
const {prepareSpecialistInvocation:prepareSpecialistInvocationRaw,createSpecialistHandoff}=require('../enterprise/sbc-ai-specialist-execution-contract-v1.cjs');
function invoke(input){
 const context=Object.fromEntries(Object.entries(input.context||{}).map(([key,value])=>[key,contextAuthority.issue({...contextScope,sourceRef:'fixture:'+input.specialistId+':'+key,sourceType:'test_fixture',value:value&&Object.hasOwn(value,'value')?value.value:value})]));
 return prepareSpecialistInvocationRaw({...input,context,contextScope});
}

for (const agent of registry.AGENTS) {
  test(agent.id + ' independently blocks missing context and accepts a complete evidence packet for review', () => {
    const missing = invoke({
      specialistId: agent.id,
      context: {},
      proposedOutput: Object.fromEntries(agent.outputs.map(key => [key, { evidence: key }])),
      correlationId: 'scenario-' + agent.id
    });
    assert.equal(missing.state, 'needs_context');
    assert.ok(missing.missingInputs.length > 0);
    assert.equal(missing.executionEnabled, false);

    const complete = invoke({
      specialistId: agent.id,
      context: Object.fromEntries(agent.inputs.map(key => [key, { sourceRef: 'fixture:' + key, verified: true, value: key }])),
      proposedOutput: Object.fromEntries(agent.outputs.map(key => [key, { evidence: key }])),
      correlationId: 'scenario-' + agent.id
    });
    assert.equal(complete.state, 'ready_for_human_review');
    assert.deepEqual(complete.missingInputs, []);
    assert.deepEqual(complete.missingOutputs, []);
    assert.equal(complete.correlationId, 'scenario-' + agent.id);
    assert.equal(complete.executionEnabled, false);
    assert.equal(complete.externalActionsAuthorized, false);
  });
}


test('unverified or provenance-free context is treated as missing rather than factual', () => {
  const agent = registry.getAgent('NEEDS_DISCOVERY');
  const result = prepareSpecialistInvocationRaw({
    specialistId: agent.id, contextScope,
    context: Object.fromEntries(agent.inputs.map(key => [key, { sourceRef: 'fixture:' + key, verified: false, value: 'unverified' }])),
    proposedOutput: Object.fromEntries(agent.outputs.map(key => [key, { evidence: key }]))
  });
  assert.equal(result.state, 'needs_context');
  assert.deepEqual(result.missingInputs, agent.inputs);
});

test('restricted actions require a scoped, attributable, timestamped human approval', () => {
  const agent = registry.getAgent('PAYMENT_ORDER');
  const context = Object.fromEntries(agent.inputs.map(key => [key, { sourceRef: 'fixture:' + key, verified: true, value: key }]));
  const proposedOutput = Object.fromEntries(agent.outputs.map(key => [key, { source: 'fixture' }]));
  const blocked = invoke({ specialistId: agent.id, context, proposedOutput, requestedAction: 'payment' });
  assert.equal(blocked.state, 'requires_human_approval');
  assert.equal(blocked.humanApprovalVerified, false);

  const approved = invoke({
    specialistId: agent.id, context, proposedOutput, requestedAction: 'payment',
    approval: { actorId: 'owner-test', approvalId: 'approval-123', scope: 'payment', approvedAt: '2026-12-27T20:00:00Z' }
  });
  assert.equal(approved.state, 'approval_record_unverified');
  assert.equal(approved.approvalRecordPresent, true);
  assert.equal(approved.humanApprovalVerified, false);
  assert.equal(approved.executionEnabled, false);
  assert.equal(approved.externalActionsAuthorized, false);
});

test('an approval for a different action scope is not accepted', () => {
  const agent = registry.getAgent('PAYMENT_ORDER');
  const context = Object.fromEntries(agent.inputs.map(key => [key, { sourceRef: 'fixture:' + key, verified: true, value: key }]));
  const proposedOutput = Object.fromEntries(agent.outputs.map(key => [key, { source: 'fixture' }]));
  const result = invoke({
    specialistId: agent.id, context, proposedOutput, requestedAction: 'payment',
    approval: { actorId: 'owner-test', approvalId: 'approval-124', scope: 'refund', approvedAt: '2026-12-27T20:00:00Z' }
  });
  assert.equal(result.state, 'requires_human_approval');
  assert.equal(result.approvalRecordPresent, false);
  assert.equal(result.humanApprovalVerified, false);
});

test('handoffs preserve correlation IDs and expose missing destination context', () => {
  const handoff = createSpecialistHandoff({
    fromSpecialistId: 'NEEDS_DISCOVERY',
    toSpecialistId: 'SOLUTION_ARCHITECT',
    correlationId: 'journey-42',
    payload: { discovery_record: contextAuthority.issue({...contextScope,sourceRef:'fixture:discovery',sourceType:'test_fixture',value:{summary:'synthetic'}}) }, contextScope
  });
  assert.equal(handoff.correlationId, 'journey-42');
  assert.equal(handoff.state, 'handoff_needs_context');
  assert.ok(handoff.missingInputs.includes('problem_statement'));
  assert.equal(handoff.executionEnabled, false);
});


test('an approval record cannot grant a capability prohibited by the specialist contract', () => {
  const agent = registry.getAgent('PAYMENT_ORDER');
  const context = Object.fromEntries(agent.inputs.map(key => [key, { sourceRef: 'fixture:' + key, verified: true, value: key }]));
  const proposedOutput = Object.fromEntries(agent.outputs.map(key => [key, { evidence: key }]));
  const result = invoke({
    specialistId: agent.id, context, proposedOutput, requestedAction: 'refund',
    approval: { actorId: 'owner-test', approvalId: 'approval-refund', scope: 'refund', approvedAt: '2026-12-27T20:00:00Z' }
  });
  assert.equal(result.state, 'action_not_permitted');
  assert.equal(result.humanApprovalVerified, false);
  assert.equal(result.executionEnabled, false);
});

test('incomplete specialist output is not marked ready for review', () => {
  const agent = registry.getAgent('NEEDS_DISCOVERY');
  const context = Object.fromEntries(agent.inputs.map(key => [key, { sourceRef: 'fixture:' + key, verified: true, value: key }]));
  const result = invoke({
    specialistId: agent.id, context,
    proposedOutput: { discovery_record: { evidence: 'fixture' } }
  });
  assert.equal(result.state, 'incomplete_output');
  assert.ok(result.missingOutputs.length > 0);
});

test('unknown specialists cannot be invoked or receive handoffs', () => {
  assert.throws(() => invoke({ specialistId: 'UNKNOWN' }), /Unknown specialist/);
  assert.throws(() => createSpecialistHandoff({ fromSpecialistId: 'UNKNOWN', toSpecialistId: 'NEEDS_DISCOVERY' }), /registered specialists/);
});


for (const agent of registry.AGENTS) {
  test(agent.id + ' permits its own declared capability and rejects its own prohibited capability', () => {
    const context = Object.fromEntries(agent.inputs.map(key => [key, {
      sourceRef: 'scenario:' + agent.id + ':' + key, verified: true, value: { fixture: key }
    }]));
    const proposedOutput = Object.fromEntries(agent.outputs.map(key => [key, {
      sourceRef: 'scenario:' + agent.id + ':' + key, evidence: { fixture: key }
    }]));
    const allowed = invoke({
      specialistId: agent.id, context, proposedOutput,
      requestedAction: agent.allowedActions[0],
      correlationId: 'capability:' + agent.id
    });
    assert.equal(allowed.state, 'ready_for_human_review');
    assert.equal(allowed.requestedAction, agent.allowedActions[0]);
    assert.equal(allowed.executionEnabled, false);

    const prohibited = invoke({
      specialistId: agent.id, context, proposedOutput,
      requestedAction: agent.prohibitedActions[0],
      correlationId: 'prohibited:' + agent.id
    });
    assert.equal(prohibited.state, 'action_not_permitted');
    assert.equal(prohibited.executionEnabled, false);
    assert.equal(prohibited.externalActionsAuthorized, false);
  });
}


test('placeholder output envelopes do not satisfy required specialist outputs', () => {
  const agent = registry.getAgent('NEEDS_DISCOVERY');
  const context = Object.fromEntries(agent.inputs.map(key => [key, {
    sourceRef: 'fixture:' + key, verified: true, value: key
  }]));
  for (const placeholder of [{ evidence: null }, { evidence: '' }, { evidence: [] }]) {
    const result = invoke({
      specialistId: agent.id,
      context,
      proposedOutput: { discovery_record: placeholder }
    });
    assert.equal(result.state, 'incomplete_output');
    assert.ok(result.missingOutputs.includes('discovery_record'));
  }
});

test('caller-forged verified envelopes do not satisfy specialist provenance without a trusted verifier',()=>{
 const agent=registry.getAgent('NEEDS_DISCOVERY');
 const forged=Object.fromEntries(agent.inputs.map(key=>[key,{verified:true,sourceRef:'caller-invented:'+key,value:'untrusted caller text'}]));
 const result=prepareSpecialistInvocationRaw({specialistId:agent.id,context:forged,contextScope,proposedOutput:Object.fromEntries(agent.outputs.map(key=>[key,{evidence:'synthetic'}]))});
 assert.equal(result.state,'needs_context');
 assert.deepEqual(result.missingInputs,agent.inputs);
});

test('signed but empty context values do not satisfy required specialist inputs',()=>{
 const agent=registry.getAgent('NEEDS_DISCOVERY');
 const context=Object.fromEntries(agent.inputs.map(key=>[key,{value:''}]));
 const result=invoke({specialistId:agent.id,context,proposedOutput:Object.fromEntries(agent.outputs.map(key=>[key,{evidence:'synthetic'}]))});
 assert.equal(result.state,'needs_context');
 assert.deepEqual(result.missingInputs,agent.inputs);
});
