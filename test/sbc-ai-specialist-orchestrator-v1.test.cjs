'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildSpecialistPlan,getTaskRoutes,createSpecialistPlanAnalysisRunner}=require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
const {listAgentIds}=require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const registry=require('../enterprise/sbc-ai-specialist-registry-v1.cjs');
const {createContextEvidenceAuthority}=require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const {createSpecialistAnalysisRuntime}=require('../enterprise/sbc-ai-specialist-analysis-runtime-v1.cjs');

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


test('analysis runner invokes only plan-ready specialists with tenant-scoped signed context',async()=>{
 const {createSpecialistPlanAnalysisRunner}=require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
 const calls=[],resolved=[];
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(input){calls.push(input);return {state:'draft_for_human_review',specialistId:input.specialistId,executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async input=>{
   resolved.push(input);
   const all={
    FIRST_CONTACT:['contact_brief','consent_decision','language_preference'],
    ENGAGEMENT_MANAGER:['conversation_context','customer_messages'],
    NEEDS_DISCOVERY:['conversation_context','business_profile'],
    QUALIFICATION:['discovery_record','lead_score'],
    PROBLEM_DIAGNOSIS:['discovery_record','business_profile']
   };
   return {context:Object.fromEntries(all[input.specialistId].map(key=>[key,{signed:true}])),contextScope:{tenantId:12,subjectId:'customer-12'}};
  }
 });
 const result=await runner.analyze({taskType:'first_contact',tenantId:12,subjectId:'customer-12',
  idempotencyKey:'journey-12-first-contact',correlationId:'journey-12'});
 assert.equal(result.plan.steps.length,5);
 assert.equal(calls.length,5);
 assert.equal(resolved.length,5);
 assert.ok(calls.every(call=>call.contextScope.tenantId===12&&call.contextScope.subjectId==='customer-12'));
 assert.ok(calls.every(call=>call.correlationId==='journey-12'));
 assert.ok(calls.every(call=>call.idempotencyKey.startsWith('journey-12-first-contact:')));
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
 assert.ok(result.results.every(item=>item.state==='draft_for_human_review'));
});

test('analysis runner skips specialists with missing declared inputs and never invents context',async()=>{
 const {createSpecialistPlanAnalysisRunner}=require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
 let calls=0;
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){calls++;return {state:'draft_for_human_review'};}},
  resolveSignedContext:async ({specialistId})=>({context:{lead_record:{signed:true}},contextScope:{tenantId:12,subjectId:'customer-12'}})
 });
 const result=await runner.analyze({taskType:'prospect_research',tenantId:12,subjectId:'customer-12',
  idempotencyKey:'journey-12-research',correlationId:'journey-12'});
 assert.equal(calls,0);
 assert.ok(result.results.every(item=>item.state==='needs_context'));
 assert.equal(result.plan.state,'needs_context');
});

test('analysis runner blocks all specialist invocation on customer control restrictions',async()=>{
 const {createSpecialistPlanAnalysisRunner}=require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
 let calls=0,resolutions=0;
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){calls++;return {state:'draft_for_human_review'};}},
  resolveSignedContext:async()=>{resolutions++;return {context:{},contextScope:{tenantId:12,subjectId:'customer-12'}};}
 });
 const result=await runner.analyze({taskType:'first_contact',tenantId:12,subjectId:'customer-12',
  idempotencyKey:'journey-12-optout',customerControl:'suppress_outreach'});
 assert.equal(result.plan.state,'blocked');
 assert.equal(calls,0);
 assert.equal(resolutions,0);
 assert.ok(result.results.every(item=>item.state==='blocked_by_customer_control'));
});

test('analysis runner rejects a resolver result for a different tenant or subject before runtime invocation',async()=>{
 const {createSpecialistPlanAnalysisRunner}=require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
 let calls=0;
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){calls++;return {state:'draft_for_human_review'};}},
  resolveSignedContext:async()=>({context:{lead_record:{signed:true}},contextScope:{tenantId:99,subjectId:'someone-else'}})
 });
 const result=await runner.analyze({taskType:'prospect_research',specialistIds:['BUSINESS_DISCOVERY'],
  tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-12-scope'});
 assert.equal(calls,0);
 assert.equal(result.results[0].state,'context_unavailable');
 assert.equal(result.results[0].reason,'context_scope_mismatch');
});

test('analysis runner keeps planner pure and returns only review-only analysis results',async()=>{
 const {createSpecialistPlanAnalysisRunner,buildSpecialistPlan}=require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
 let calls=0;
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){calls++;return {state:'draft_for_human_review',executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async()=>({context:{lead_record:{signed:true},public_evidence:{signed:true}},contextScope:{tenantId:12,subjectId:'customer-12'}})
 });
 const before=buildSpecialistPlan({taskType:'prospect_research',availableInputs:['lead_record'],correlationId:'planner-purity-fixed'});
 const result=await runner.analyze({taskType:'prospect_research',specialistIds:['BUSINESS_DISCOVERY'],
  tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-12-business-discovery'});
 const after=buildSpecialistPlan({taskType:'prospect_research',availableInputs:['lead_record'],correlationId:'planner-purity-fixed'});
 assert.deepEqual(after,before);
 assert.equal(calls,1);
 assert.equal(result.plan.executionEnabled,false);
 assert.equal(result.executionEnabled,false);
 assert.ok(result.results.every(item=>item.executionEnabled===false&&item.externalActionsAuthorized===false));
});


test('per-specialist input availability does not leak between agents in the planning contract',()=>{
 const plan=buildSpecialistPlan({specialistIds:['BUSINESS_DISCOVERY','CONTACT_VERIFIER'],
  availableInputsBySpecialist:{BUSINESS_DISCOVERY:['lead_record'],CONTACT_VERIFIER:['lead_record']}});
 const byId=Object.fromEntries(plan.steps.map(step=>[step.specialistId,step]));
 assert.deepEqual(byId.BUSINESS_DISCOVERY.missingInputs,['public_evidence']);
 assert.deepEqual(byId.CONTACT_VERIFIER.missingInputs,['verification_sources']);
});

test('analysis runner refuses a runtime result that claims external execution authority',async()=>{
 const {createSpecialistPlanAnalysisRunner}=require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){return {state:'draft_for_human_review',executionEnabled:true,externalActionsAuthorized:true};}},
  resolveSignedContext:async()=>({context:{lead_record:{signed:true},public_evidence:{signed:true}},contextScope:{tenantId:12,subjectId:'customer-12'}})
 });
 const result=await runner.analyze({taskType:'prospect_research',specialistIds:['BUSINESS_DISCOVERY'],
  tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-12-runtime-claim'});
 assert.equal(result.results[0].state,'analysis_failed');
 assert.equal(result.results[0].errorCode,'SPECIALIST_RUNTIME_RESULT_INVALID');
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
});


test('analysis runner rejects malformed or untargeted approved review IDs before resolving context',async()=>{
 let calls=0,resolutions=0;
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){calls++;return {state:'draft_for_human_review'};}},
  resolveSignedContext:async()=>{resolutions++;return {context:{discovery_record:{signed:true},problem_statement:{signed:true},approved_catalog:{signed:true}},contextScope:{tenantId:12,subjectId:'customer-12'}};}
 });
 const base={specialistIds:['SOLUTION_ARCHITECT'],tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-12-review',correlationId:'journey-12'};
 await assert.rejects(()=>runner.analyze({...base,approvedDraftReviewId:'not-numeric',approvedDraftTargetSpecialistId:'SOLUTION_ARCHITECT'}),/numeric approvedDraftReviewId/);
 await assert.rejects(()=>runner.analyze({...base,approvedDraftReviewId:'456'}),/approvedDraftTargetSpecialistId/);
 await assert.rejects(()=>runner.analyze({...base,approvedDraftReviewId:'456',approvedDraftTargetSpecialistId:'NEEDS_DISCOVERY'}),/approvedDraftTargetSpecialistId/);
 assert.equal(calls,0);
 assert.equal(resolutions,0);
});
test('analysis runner supplies saved conversation identity to the trusted context resolver and analysis runtime',async()=>{
 let resolverInput=null,runtimeInput=null;
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(input){runtimeInput=input;return {state:'draft_for_human_review',specialistId:input.specialistId,
   tenantId:12,subjectId:'customer-12',correlationId:input.correlationId,sourceRefs:['conversation:12','profile:12'],
   output:{discovery_record:{summary:'draft'},customer_priorities:{items:['draft']}},executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async input=>{resolverInput=input;return {context:{conversation_context:{signed:true},business_profile:{signed:true}},contextScope:{tenantId:12,subjectId:'customer-12'}};}
 });
 await runner.analyze({specialistIds:['NEEDS_DISCOVERY'],tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-12-discovery',
  correlationId:'journey-12',conversationId:'conversation-12',conversationTurnId:'turn-12'});
 assert.equal(resolverInput.conversationId,'conversation-12');
 assert.equal(resolverInput.conversationTurnId,'turn-12');
 assert.equal(runtimeInput.conversationId,'conversation-12');
});
test('analysis runner asks its trusted context resolver to revalidate a requested approved draft ID',async()=>{
 let resolverInput=null,runtimeInput=null;
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(input){runtimeInput=input;return {state:'draft_for_human_review',specialistId:input.specialistId,
   tenantId:input.contextScope.tenantId,subjectId:input.contextScope.subjectId,correlationId:input.correlationId,
   sourceRefs:['crm:profile:12','crm:catalog:12','crm:discovery:12'],output:{solution_map:{summary:'draft'},excluded_options:{items:[]}},
   executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async input=>{
   resolverInput=input;
   return {context:{
    discovery_record:{signed:true},problem_statement:{signed:true},approved_catalog:{signed:true}
   },contextScope:{tenantId:12,subjectId:'customer-12'},approvedDraftReviewId:'456'};
  }
 });
 const result=await runner.analyze({specialistIds:['SOLUTION_ARCHITECT'],tenantId:12,subjectId:'customer-12',
  idempotencyKey:'journey-12-solution',correlationId:'journey-12',approvedDraftReviewId:'456',approvedDraftTargetSpecialistId:'SOLUTION_ARCHITECT'});
 assert.equal(resolverInput.requestedApprovedDraftReviewId,'456');
 assert.equal(runtimeInput.approvedDraftReviewId,'456');
 assert.equal(result.results[0].state,'draft_for_human_review');
});
test('analysis runner derives a stable correlation ID from a stable idempotency key when omitted',async()=>{
 const {createSpecialistPlanAnalysisRunner}=require('../enterprise/sbc-ai-specialist-orchestrator-v1.cjs');
 const correlations=[];
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(input){correlations.push(input.correlationId);return {state:'draft_for_human_review',executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async()=>({context:{lead_record:{signed:true},public_evidence:{signed:true}},contextScope:{tenantId:12,subjectId:'customer-12'}})
 });
 const request={taskType:'prospect_research',specialistIds:['BUSINESS_DISCOVERY'],tenantId:12,subjectId:'customer-12',idempotencyKey:'stable-journey-12'};
 await runner.analyze(request);
 await runner.analyze(request);
 assert.equal(correlations.length,2);
 assert.equal(correlations[0],correlations[1]);
 assert.ok(correlations[0].startsWith('sbc-journey:'));
});


test('orchestration invokes the actual guarded specialist runtime and returns a review-only draft',async()=>{
 const tenantId=22,subjectId='customer-22',specialistId='BUSINESS_DISCOVERY';
 const authority=createContextEvidenceAuthority({secret:['orchestrator-runtime-integration','-secret-32-bytes'].join(''),now:()=>Date.parse('2026-12-29T12:00:00.000Z')});
 const agent=registry.getAgent(specialistId),context={};
 for(const key of agent.inputs)context[key]=authority.issue({tenantId,subjectId,
  sourceRef:'crm:'+specialistId+':'+key,sourceType:'verified_crm_fixture',value:{summary:'Verified '+key}});
 let providerCalls=0;
 const analysisRuntime=createSpecialistAnalysisRuntime({
  contextAuthority:authority,model:'gpt-6.1-terra',
  executeRoutedTask:async request=>{
   providerCalls++;
   return {output:{text:JSON.stringify(Object.fromEntries(agent.outputs.map(key=>[key,{summary:'Draft '+key}])))}};
  }
 });
 const runner=createSpecialistPlanAnalysisRunner({analysisRuntime,
  resolveSignedContext:async()=>({context,contextScope:{tenantId,subjectId}})});
 const result=await runner.analyze({specialistIds:[specialistId],tenantId,subjectId,
  idempotencyKey:'actual-runtime-integration',correlationId:'journey-22'});
 assert.equal(providerCalls,1);
 assert.equal(result.state,'drafts_ready_for_human_review');
 assert.equal(result.results[0].state,'draft_for_human_review');
 assert.equal(result.results[0].analysis.specialistId,specialistId);
 assert.equal(result.results[0].analysis.executionEnabled,false);
 assert.equal(result.results[0].analysis.externalActionsAuthorized,false);
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
});


test('analysis runner records append-only journey lineage with distinct trust levels',async()=>{
 const events=[];
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(input){return {state:'draft_for_human_review',specialistId:'BUSINESS_DISCOVERY',
   tenantId:12,subjectId:'customer-12',correlationId:input.correlationId,
   sourceRefs:['verified:authority:lead-record','verified:authority:public-evidence'],executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async()=>({context:{lead_record:{},public_evidence:{}},
   contextScope:{tenantId:12,subjectId:'customer-12'},sourceRefs:['resolver:untrusted:reference']}),
  journeyStore:{enabled:true,async append(event){events.push(event);return {status:'recorded'};}},
  journeyActor:{id:'owner-1',role:'owner'},
  resolveJourneyCustomerId:async({tenantId,subjectId})=>tenantId===12&&subjectId==='customer-12'?'crm-customer-12':null
 });
 const result=await runner.analyze({taskType:'prospect_research',specialistIds:['BUSINESS_DISCOVERY'],
  tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-lineage-12'});
 assert.equal(result.results[0].state,'draft_for_human_review');
 assert.deepEqual(events.map(event=>event.eventType),['plan_created','context_resolved','context_verified','analysis_completed']);
 assert.deepEqual(events.map(event=>event.trustLevel),['system_metadata','system_metadata','verified_context','unverified_model_draft']);
 assert.ok(events.every(event=>event.customerId==='crm-customer-12'&&event.correlationId===result.plan.correlationId));
 assert.deepEqual(events[2].sourceRefs,['verified:authority:lead-record','verified:authority:public-evidence']);
 assert.deepEqual(events[3].sourceRefs,['verified:authority:lead-record','verified:authority:public-evidence']);
 assert.notDeepEqual(events[2].sourceRefs,['resolver:untrusted:reference']);
});

test('journey audit never records verified context when runtime provenance is incomplete',async()=>{
 const events=[];
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){return {state:'draft_for_human_review',specialistId:'BUSINESS_DISCOVERY',
   executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async()=>({context:{lead_record:{},public_evidence:{}},
   contextScope:{tenantId:12,subjectId:'customer-12'},sourceRefs:['resolver:untrusted:reference']}),
  journeyStore:{enabled:true,async append(event){events.push(event);return {status:'recorded'};}},
  journeyActor:{id:'owner-1',role:'owner'},
  resolveJourneyCustomerId:async()=> 'crm-customer-12'
 });
 const result=await runner.analyze({taskType:'prospect_research',specialistIds:['BUSINESS_DISCOVERY'],
  tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-incomplete-provenance'});
 assert.equal(result.results[0].state,'analysis_failed');
 assert.equal(result.results[0].errorCode,'SPECIALIST_RUNTIME_RESULT_INVALID');
 assert.deepEqual(events.map(event=>event.eventType),['plan_created','context_resolved','analysis_failed']);
 assert.ok(!events.some(event=>event.eventType==='context_verified'));
});

test('journey audit preserves a valid needs_context result when some signed inputs fail verification',async()=>{
 const events=[];
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(input){return {state:'needs_context',specialistId:'BUSINESS_DISCOVERY',
   tenantId:12,subjectId:'customer-12',correlationId:input.correlationId,
   missingInputs:['public_evidence'],sourceRefs:['verified:lead-record'],
   executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async()=>({context:{lead_record:{signed:true},public_evidence:{signed:true}},
   contextScope:{tenantId:12,subjectId:'customer-12'},sourceRefs:['resolver:untrusted:reference']}),
  journeyStore:{enabled:true,async append(event){events.push(event);return {status:'recorded'};}},
  journeyActor:{id:'owner-1',role:'owner'},
  resolveJourneyCustomerId:async()=> 'crm-customer-12'
 });
 const result=await runner.analyze({taskType:'prospect_research',specialistIds:['BUSINESS_DISCOVERY'],
  tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-partial-context'});
 assert.equal(result.results[0].state,'needs_context');
 assert.deepEqual(result.results[0].missingInputs,['public_evidence']);
 assert.deepEqual(events.map(event=>event.eventType),['plan_created','context_resolved','context_missing']);
 assert.ok(!events.some(event=>event.eventType==='context_verified'));
});

test('journey audit failure before analysis prevents provider execution',async()=>{
 let runtimeCalls=0;
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){runtimeCalls++;return {state:'draft_for_human_review',executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async()=>({context:{lead_record:{},public_evidence:{}},contextScope:{tenantId:12,subjectId:'customer-12'}}),
  journeyStore:{enabled:true,async append(){throw Object.assign(new Error('audit unavailable'),{code:'JOURNEY_WRITE_FAILED'});}},
  journeyActor:{id:'owner-1',role:'owner'},
  resolveJourneyCustomerId:async()=> 'crm-customer-12'
 });
 await assert.rejects(()=>runner.analyze({taskType:'prospect_research',specialistIds:['BUSINESS_DISCOVERY'],
  tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-audit-failure'}),error=>error.code==='JOURNEY_WRITE_FAILED');
 assert.equal(runtimeCalls,0);
});


test('journey-enabled orchestration requires a trusted subject-to-CRM customer resolver',()=>{
 assert.throws(()=>createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){return {state:'draft_for_human_review',executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async()=>({context:{lead_record:{},public_evidence:{}},contextScope:{tenantId:12,subjectId:'customer-12'}}),
  journeyStore:{enabled:true,async append(){}},journeyActor:{id:'owner-1',role:'owner'}
 }),/trusted subject-to-CRM customer resolver/);
});


test('journey recording fails closed when the server cannot resolve the CRM customer',async()=>{
 let runtimeCalls=0,events=0;
 const runner=createSpecialistPlanAnalysisRunner({
  analysisRuntime:{async execute(){runtimeCalls++;return {state:'draft_for_human_review',executionEnabled:false,externalActionsAuthorized:false};}},
  resolveSignedContext:async()=>({context:{lead_record:{},public_evidence:{}},contextScope:{tenantId:12,subjectId:'customer-12'}}),
  journeyStore:{enabled:true,async append(){events++;}},
  journeyActor:{id:'owner-1',role:'owner'},
  resolveJourneyCustomerId:async()=>null
 });
 await assert.rejects(()=>runner.analyze({taskType:'prospect_research',specialistIds:['BUSINESS_DISCOVERY'],
  tenantId:12,subjectId:'customer-12',idempotencyKey:'journey-missing-crm-map'}),
  error=>error.code==='SPECIALIST_JOURNEY_CUSTOMER_SCOPE_UNVERIFIED');
 assert.equal(runtimeCalls,0);
 assert.equal(events,0);
});
