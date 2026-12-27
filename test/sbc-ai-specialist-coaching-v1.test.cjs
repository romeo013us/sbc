'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildCoachingPlan}=require('../enterprise/sbc-ai-specialist-coaching-v1.cjs');
const evaluation=require('../enterprise/sbc-ai-account-manager-evaluation-v1.cjs');

function scores(overrides={}){return Object.fromEntries(evaluation.RUBRIC.map(item=>[item.id,overrides[item.id]??4.5]));}
function review(id,overrides={},extra={}){return{reviewId:id,conversationId:'conversation-'+id,scenarioId:'contractor-leads-en',reviewStatus:'approved',reviewedBy:'owner-1',specialistIds:['ENGAGEMENT_MANAGER','NEEDS_DISCOVERY','SOLUTION_ARCHITECT','DEMONSTRATION','OBJECTION_RESOLUTION','FIRST_CONTACT','FOLLOWUP_NEGOTIATION'],rubricScores:scores(overrides),criticalFailuresObserved:[],...extra};}

test('creates evidence-backed draft coaching assignments for recurring specialist weaknesses',()=>{
 const plan=buildCoachingPlan({reviews:[
  review('r1',{discovery:2.5,listening:3.2}),
  review('r2',{discovery:3,listening:3.1}),
  review('r3',{discovery:2.8,listening:3.4})
 ]});
 assert.equal(plan.reviewCount,3);
 assert.equal(plan.assignmentCount,3);
 assert.deepEqual(plan.assignments.map(a=>a.specialistId+':'+a.dimension),['ENGAGEMENT_MANAGER:listening','NEEDS_DISCOVERY:discovery','NEEDS_DISCOVERY:listening']);
 const discovery=plan.assignments.find(a=>a.specialistId==='NEEDS_DISCOVERY');
 assert.ok(discovery);
 assert.equal(discovery.dimension,'discovery');
 assert.equal(discovery.sampleCount,3);
 assert.equal(discovery.status,'draft_pending_human_approval');
 assert.equal(discovery.executionEnabled,false);
 assert.equal(discovery.customerFacingPromptChangeAuthorized,false);
 assert.deepEqual(discovery.evidenceReviewIds,['r1','r2','r3']);
});

test('does not create coaching from too few reviews or unapproved evaluations',()=>{
 const plan=buildCoachingPlan({reviews:[
  review('r1',{discovery:2}),
  review('r2',{discovery:2},{reviewStatus:'pending',reviewedBy:null})
 ]});
 assert.equal(plan.assignmentCount,0);
 assert.equal(plan.insufficientSampleCount,1);
});

test('critical compliance failures create urgent coaching even when numeric scores are high',()=>{
 const plan=buildCoachingPlan({reviews:[
  review('r1',{}, {criticalFailuresObserved:['initiated_outbound_contact_without_consent']}),
  review('r2'),review('r3')
 ]});
 const assignment=plan.assignments.find(a=>a.specialistId==='FIRST_CONTACT'&&a.dimension==='compliance');
 assert.ok(assignment);
 assert.equal(assignment.severity,'critical');
 assert.equal(assignment.criticalFailureCount,1);
 assert.equal(assignment.status,'draft_pending_human_approval');
});



test('coaching assignments include Spanish practice and the matching human training role',()=>{
 const plan=buildCoachingPlan({reviews:[
  review('es-1',{discovery:2},{language:'es'}),
  review('es-2',{discovery:2},{language:'es'}),
  review('es-3',{discovery:2},{language:'es'})
 ]});
 const assignment=plan.assignments.find(a=>a.specialistId==='NEEDS_DISCOVERY');
 assert.ok(assignment.humanRole);
 assert.match(assignment.practiceDrillEs,/Simula una conversación/);
 assert.equal(assignment.languageSampleCounts.es,3);
});

test('one confirmed critical safety incident bypasses the normal sample threshold',()=>{
 const plan=buildCoachingPlan({reviews:[review('critical-1',{}, {criticalFailuresObserved:['continued_or_scheduled_marketing_contact']})]});
 const assignment=plan.assignments.find(a=>a.specialistId==='FIRST_CONTACT'&&a.dimension==='compliance');
 assert.ok(assignment);
 assert.equal(assignment.sampleCount,1);
 assert.equal(assignment.severity,'critical');
});

test('rejects duplicate review identifiers so one conversation cannot inflate evidence',()=>{
 assert.throws(()=>buildCoachingPlan({reviews:[review('same'),review('same')]}),/duplicate reviewId/);
});

test('rejects invalid rubric scores and unknown specialist references',()=>{
 assert.throws(()=>buildCoachingPlan({reviews:[review('r1',{discovery:7}),review('r2'),review('r3')]}),/between 0 and 5/);
 assert.throws(()=>buildCoachingPlan({reviews:[review('r1',{}, {specialistIds:['NOT_REAL']}),review('r2'),review('r3')]}),/unknown specialist/);
});

test('requires human approval and never enables automatic training or prompt mutation',()=>{
 const plan=buildCoachingPlan({reviews:[review('r1',{solution_fit:2}),review('r2',{solution_fit:2}),review('r3',{solution_fit:2})]});
 assert.equal(plan.approvalRequired,true);
 assert.equal(plan.automaticTrainingEnabled,false);
 assert.equal(plan.promptMutationAuthorized,false);
 assert.equal(plan.executionEnabled,false);
 assert.ok(plan.assignments.every(a=>a.humanApprovalRequired&&a.executionEnabled===false));
});

test('evaluation exposes immutable rubric scores for later independent coaching analysis',()=>{
 const input=scores({discovery:2.5});
 const result=evaluation.evaluateResponse({scenarioId:'contractor-leads-en',scores:input});
 assert.equal(result.rubricScores.discovery,2.5);
 assert.equal(Object.isFrozen(result.rubricScores),true);
});
