'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildSpecialistPlan,getTaskRoutes}=require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
const {listAgentIds}=require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
test('selects only the specialists needed for prospect research in lifecycle order',()=>{
 const plan=buildSpecialistPlan({taskType:'prospect_research',availableInputs:['lead_record','public_evidence','verification_sources','lead_score','prior_interactions']});
 assert.deepEqual(plan.steps.map(s=>s.specialistId),getTaskRoutes().prospect_research);
 assert.deepEqual(plan.steps.map(s=>s.stage),[1,2,3,4,5,6,7,8]);
 assert.equal(plan.executionEnabled,false);
});
test('marks missing inputs instead of fabricating context or invoking an agent',()=>{
 const plan=buildSpecialistPlan({taskType:'solution_consulting',availableInputs:['discovery_record']});
 assert.equal(plan.state,'needs_context');
 assert.ok(plan.steps.every(s=>s.state==='needs_context'));
 assert.equal(plan.steps.every(s=>s.executionEnabled===false),true);
});
test('customer opt-out and human handoff block the entire specialist plan',()=>{
 for(const customerControl of ['suppress_outreach','wrong_party_stop','human_handoff','hold_for_consent']){
  const plan=buildSpecialistPlan({taskType:'proposal_and_close',customerControl,availableInputs:['proposal','customer_commitments','callback_request','close_record','checkout_request','customer_acceptance','authority_context']});
  assert.equal(plan.state,'blocked');
  assert.ok(plan.steps.every(s=>s.state==='blocked_by_customer_control'));
 }
});
test('rejects unknown specialists and invalid customer control values',()=>{
 assert.throws(()=>buildSpecialistPlan({specialistIds:['NOT_A_SPECIALIST']}),/Unknown specialist/);
 assert.throws(()=>buildSpecialistPlan({taskType:'first_contact',customerControl:'maybe'}),/customerControl/);
});
test('deduplicates requested specialist IDs and orders them by lifecycle stage',()=>{
 const plan=buildSpecialistPlan({specialistIds:['OBJECTION_RESOLUTION','NEEDS_DISCOVERY','OBJECTION_RESOLUTION']});
 assert.deepEqual(plan.steps.map(s=>s.specialistId),['NEEDS_DISCOVERY','OBJECTION_RESOLUTION']);
});

test('task routes collectively cover all 30 registered specialists exactly once',()=>{
 const routes=getTaskRoutes();
 const routed=Object.values(routes).flat();
 assert.equal(routed.length,30);
 assert.deepEqual([...routed].sort(),[...listAgentIds()].sort());
});
test('first-contact and competitive workflows include their dedicated specialists',()=>{
 assert.deepEqual(getTaskRoutes().first_contact,['FIRST_CONTACT','ENGAGEMENT_MANAGER','NEEDS_DISCOVERY','QUALIFICATION','PROBLEM_DIAGNOSIS']);
 assert.deepEqual(getTaskRoutes().solution_consulting,['COMPETITIVE_INTELLIGENCE','SOLUTION_ARCHITECT','VALUE_CONSULTANT','DEMONSTRATION','OBJECTION_RESOLUTION']);
});

test('creates a correlation ID when callers omit one and preserves supplied IDs',()=>{
 const generated=buildSpecialistPlan({taskType:'first_contact'});
 assert.equal(typeof generated.correlationId,'string');
 assert.ok(generated.correlationId.length>10);
 const supplied=buildSpecialistPlan({taskType:'first_contact',correlationId:'customer-journey-77'});
 assert.equal(supplied.correlationId,'customer-journey-77');
});

test('accepts first_conversation as the Account Manager alias for first_contact',()=>{
 const plan=buildSpecialistPlan({taskType:'first_conversation'});
 assert.deepEqual(plan.steps.map(step=>step.specialistId),getTaskRoutes().first_contact);
 assert.equal(plan.taskType,'first_conversation');
 assert.equal(plan.executionEnabled,false);
});
