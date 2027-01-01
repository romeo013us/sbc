'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalizeSubmission,createSbcAiHumanReviewStore}=require('../enterprise/sbc-ai-human-review-store-v1.cjs');
const actor={id:'owner-1',role:'owner'};
const base={tenantId:7,customerId:'customer-1',actor,idempotencyKey:'task-1',taskType:'solution_consulting',sourceRef:'lead-42',title:'Review website recommendation',recommendation:'Recommend a discovery call before selecting an offer.',rationale:'The business has not confirmed its current lead intake process.',risk:'medium',missingInformation:['Current website URL','Monthly lead volume'],evidence:[{source:'crm','fact':'No website URL verified'}],proposedPlan:{nextStep:'ask_discovery_questions'}};
test('human review store is disabled by default',async()=>{
 const store=createSbcAiHumanReviewStore({pool:{},authorize:async()=>true});
 assert.equal(store.enabled,false);
 await assert.rejects(()=>store.submit(base),e=>e.code==='REVIEW_STORE_DISABLED');
});
test('schema must be explicitly verified before activation',async()=>{
 const store=createSbcAiHumanReviewStore({pool:{getConnection(){}},enabled:true,authorize:async()=>true});
 assert.equal(store.enabled,false);
 await assert.rejects(()=>store.submit(base),e=>e.code==='REVIEW_STORE_DISABLED');
});
test('review access requires an owner and explicit authorization',async()=>{
 const pool={getConnection(){}};
 const store=createSbcAiHumanReviewStore({pool,enabled:true,schemaVerified:true,authorize:async()=>false});
 await assert.rejects(()=>store.submit(base),e=>e.code==='REVIEW_ACCESS_DENIED');
 const denied=createSbcAiHumanReviewStore({pool,enabled:true,schemaVerified:true,authorize:async()=>true});
 await assert.rejects(()=>denied.submit({...base,actor:{id:'staff-1',role:'employee'}}),e=>e.code==='REVIEW_ACCESS_DENIED');
});
test('review submissions redact email, phone and payment-like identifiers in narrative and nested evidence',()=>{
 const normalized=normalizeSubmission({...base,rationale:'Contact owner@example.com at 305-555-0199',evidence:[{note:'Card 4111 1111 1111 1111'}],proposedPlan:{customerEmail:'private@example.com'}});
 assert.equal(normalized.rationale,'Contact [email redacted] at [phone redacted]');
 assert.equal(normalized.evidence[0].note,'Card [number redacted]');
 assert.equal(normalized.proposedPlan.customerEmail,'[email redacted]');
});
test('submission requires complete, bounded, structured rationale and evidence',()=>{
 const normalized=normalizeSubmission(base);
 assert.equal(normalized.taskType,'solution_consulting');
 assert.deepEqual(normalized.missingInformation,['Current website URL','Monthly lead volume']);
 assert.throws(()=>normalizeSubmission({...base,risk:'urgent'}),e=>e.code==='REVIEW_RISK_INVALID');
 assert.throws(()=>normalizeSubmission({...base,recommendation:''}),e=>e.code==='REVIEW_SUBMISSION_INVALID');
 assert.throws(()=>normalizeSubmission({...base,proposedPlan:{payload:'x'.repeat(13000)}}),RangeError);
});
test('only explicit human decisions are accepted and notes are required for negative decisions',async()=>{
 const store=createSbcAiHumanReviewStore({pool:{getConnection(){}},enabled:true,schemaVerified:true,authorize:async()=>true});
 await assert.rejects(()=>store.decide({...base,reviewId:'1',decision:'auto_execute'}),e=>e.code==='REVIEW_DECISION_INVALID');
 await assert.rejects(()=>store.decide({...base,reviewId:'1',decision:'rejected',note:''}),e=>e.code==='REVIEW_NOTE_REQUIRED');
});
test('review IDs and status filters are strictly validated',async()=>{
 const pool={getConnection(){},execute:async()=>[[]]};
 const store=createSbcAiHumanReviewStore({pool,enabled:true,schemaVerified:true,authorize:async()=>true});
 await assert.rejects(()=>store.decide({...base,reviewId:'1; DROP TABLE x',decision:'approved'}),e=>e.code==='REVIEW_ID_INVALID');
 await assert.rejects(()=>store.list({...base,status:'all'}),e=>e.code==='REVIEW_STATUS_INVALID');
});

test('tenant-wide owner queue is bounded and authorized without accepting customer scope from caller',async()=>{
 let args;
 const pool={getConnection(){},async execute(_sql,params){args=params;return[[{id:1,tenantId:7,customerId:'c-1',status:'pending',taskType:'first_conversation',sourceRef:'lead-1',title:'Review lead',recommendation:'Review',rationale:'Evidence',risk:'low',missingInformation:'[]',evidence:'[]',proposedPlan:'{}'}]];}};
 const store=createSbcAiHumanReviewStore({pool,enabled:true,schemaVerified:true,authorize:async scope=>scope.tenantId===7&&scope.customerId===null});
 const items=await store.listTenant({tenantId:7,actor,limit:500});
 assert.equal(items.length,1);assert.equal(items[0].customerId,'c-1');assert.deepEqual(args,[7,'pending',100]);
});

test('numeric review IDs are accepted and approval remains non-executing',async()=>{
 const statements=[];
 const db={beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release:()=>{},async execute(sql){statements.push(sql);if(sql.startsWith('SELECT id,status'))return[[{id:12,status:'pending',isExpired:0}]];if(sql.startsWith('UPDATE sbc_ai_human_reviews'))return[{affectedRows:1}];return[{affectedRows:1}];}};
 const store=createSbcAiHumanReviewStore({pool:{getConnection:async()=>db},enabled:true,schemaVerified:true,authorize:async()=>true});
 const result=await store.decide({...base,reviewId:'12',decision:'approved'});
 assert.equal(result.status,'approved');assert.equal(result.actionExecuted,false);assert.equal(result.requiresSeparateAuthorization,true);
 assert.equal(statements.length,3);
});


test('approved specialist review can be read back only by the authorized owner in exact customer scope',async()=>{
 const calls=[];
 const pool={async getConnection(){return {};},async execute(sql,params){calls.push({sql,params});return [[{id:44,tenantId:7,customerId:'customer-1',status:'approved',taskType:'first_conversation',sourceRef:'lead-44',title:'Approved draft',recommendation:'Review draft',rationale:'Unverified model output',risk:'medium',missingInformation:'[]',evidence:'[]',proposedPlan:JSON.stringify({specialistHandoff:{trustLevel:'unverified_model_draft'}}),createdAt:'2026-12-29T12:00:00Z',expiresAt:null,decidedAt:'2026-12-29T12:01:00Z',decisionNote:null}]];}};
 const store=createSbcAiHumanReviewStore({pool,enabled:true,schemaVerified:true,authorize:async scope=>scope.tenantId===7&&scope.customerId==='customer-1'&&scope.action==='read_approved_specialist'});
 const item=await store.getApprovedSpecialistDraft({tenantId:7,customerId:'customer-1',actor,reviewId:'44'});
 assert.equal(item.status,'approved');assert.equal(item.proposedPlan.specialistHandoff.trustLevel,'unverified_model_draft');
 assert.deepEqual(calls[0].params,['44',7,'customer-1']);
 await assert.rejects(()=>store.getApprovedSpecialistDraft({tenantId:7,customerId:'other',actor,reviewId:'44'}),e=>e.code==='REVIEW_ACCESS_DENIED');
 await assert.rejects(()=>store.getApprovedSpecialistDraft({tenantId:7,customerId:'customer-1',actor,reviewId:'4 OR 1=1'}),e=>e.code==='REVIEW_ID_INVALID');
});


test('specialist review decisions append a journey event inside the same MySQL transaction',async()=>{
 const statements=[];
 const db={beginTransaction:async()=>{statements.push('BEGIN');},commit:async()=>{statements.push('COMMIT');},rollback:async()=>{statements.push('ROLLBACK');},release:()=>{},
  async execute(sql,params){
   statements.push({sql,params});
   if(sql.startsWith('SELECT id,status'))return[[{id:71,status:'pending',taskType:'first_conversation',sourceRef:'lead-71',isExpired:0,proposedPlan:JSON.stringify({specialistHandoff:{sourceSpecialistId:'FIRST_CONTACT',targetSpecialistId:'NEEDS_DISCOVERY',correlationId:'journey-71',sourceRefs:['crm:71'],missingTargetInputs:['business_goal']}})}]];
   return[{affectedRows:1,insertId:91}];
  }};
 let sameConnection=false;
 const journeyStore={enabled:true,appendInTransaction:async({connection,event})=>{sameConnection=connection===db;assert.equal(event.eventType,'review_approved');assert.equal(event.reviewId,71);assert.equal(event.trustLevel,'human_decision');}};
 const store=createSbcAiHumanReviewStore({pool:{getConnection:async()=>db},journeyStore,enabled:true,schemaVerified:true,authorize:async()=>true});
 const result=await store.decide({...base,reviewId:'71',decision:'approved'});
 assert.equal(result.decisionRecorded,true);
 assert.equal(sameConnection,true);
 assert.equal(statements.at(-1),'COMMIT');
});

test('specialist decision rolls back when its journey audit cannot be persisted',async()=>{
 const statements=[];
 const db={beginTransaction:async()=>statements.push('BEGIN'),commit:async()=>statements.push('COMMIT'),rollback:async()=>statements.push('ROLLBACK'),release:()=>{},
  async execute(sql){statements.push(sql);if(sql.startsWith('SELECT id,status'))return[[{id:72,status:'pending',taskType:'first_conversation',sourceRef:'lead-72',isExpired:0,proposedPlan:JSON.stringify({specialistHandoff:{sourceSpecialistId:'FIRST_CONTACT',targetSpecialistId:'NEEDS_DISCOVERY',correlationId:'journey-72',sourceRefs:['crm:72'],missingTargetInputs:[]}})}]];return[{affectedRows:1}];}};
 const journeyStore={enabled:true,appendInTransaction:async()=>{throw Object.assign(new Error('journey insert failed'),{code:'DB_WRITE_FAILED'});}};
 const store=createSbcAiHumanReviewStore({pool:{getConnection:async()=>db},journeyStore,enabled:true,schemaVerified:true,authorize:async()=>true});
 await assert.rejects(()=>store.decide({...base,reviewId:'72',decision:'approved'}),e=>e.code==='DB_WRITE_FAILED');
 assert.equal(statements.includes('COMMIT'),false);
 assert.equal(statements.at(-1),'ROLLBACK');
});

test('emits the Human Review decision event strictly after transaction commit',async()=>{
 const statements=[],events=[];
 const db={beginTransaction:async()=>statements.push('BEGIN'),commit:async()=>statements.push('COMMIT'),rollback:async()=>statements.push('ROLLBACK'),release:()=>{},
  async execute(sql){statements.push(sql);if(sql.startsWith('SELECT id,status'))return[[{id:81,status:'pending',taskType:'first_conversation',sourceRef:'lead-81',isExpired:0}]];return[{affectedRows:1}];}};
 const store=createSbcAiHumanReviewStore({pool:{getConnection:async()=>db},enabled:true,schemaVerified:true,authorize:async()=>true,
  reviewTelemetry:async event=>{assert.equal(statements.at(-1),'COMMIT');events.push(event);}});
 const result=await store.decide({...base,reviewId:'81',decision:'needs_information',note:'Need current website URL'});
 assert.equal(result.decisionRecorded,true);
 assert.deepEqual(events,['review_needs_information']);
});
test('does not emit Human Review telemetry when the decision transaction rolls back',async()=>{
 const statements=[],events=[];
 const db={beginTransaction:async()=>statements.push('BEGIN'),commit:async()=>statements.push('COMMIT'),rollback:async()=>statements.push('ROLLBACK'),release:()=>{},
  async execute(sql){statements.push(sql);if(sql.startsWith('SELECT id,status'))return[[{id:82,status:'pending',taskType:'first_conversation',sourceRef:'lead-82',isExpired:0,proposedPlan:JSON.stringify({specialistHandoff:{sourceSpecialistId:'FIRST_CONTACT',targetSpecialistId:'NEEDS_DISCOVERY',correlationId:'journey-82',sourceRefs:['crm:82'],missingTargetInputs:[]}})}]];return[{affectedRows:1}];}};
 const journeyStore={enabled:true,appendInTransaction:async()=>{throw Object.assign(Error('audit failed'),{code:'DB_WRITE_FAILED'});}};
 const store=createSbcAiHumanReviewStore({pool:{getConnection:async()=>db},journeyStore,enabled:true,schemaVerified:true,authorize:async()=>true,reviewTelemetry:async event=>events.push(event)});
 await assert.rejects(()=>store.decide({...base,reviewId:'82',decision:'approved'}),{code:'DB_WRITE_FAILED'});
 assert.deepEqual(events,[]);
 assert.equal(statements.at(-1),'ROLLBACK');
});
test('telemetry sink failure cannot fail or alter a committed Human Review decision',async()=>{
 const statements=[];
 const db={beginTransaction:async()=>statements.push('BEGIN'),commit:async()=>statements.push('COMMIT'),rollback:async()=>statements.push('ROLLBACK'),release:()=>{},
  async execute(sql){statements.push(sql);if(sql.startsWith('SELECT id,status'))return[[{id:83,status:'pending',taskType:'first_conversation',sourceRef:'lead-83',isExpired:0}]];return[{affectedRows:1}];}};
 const store=createSbcAiHumanReviewStore({pool:{getConnection:async()=>db},enabled:true,schemaVerified:true,authorize:async()=>true,reviewTelemetry:async()=>{throw Error('sink unavailable');}});
 const result=await store.decide({...base,reviewId:'83',decision:'rejected',note:'Insufficient evidence'});
 assert.equal(result.status,'rejected');
 assert.equal(result.decisionRecorded,true);
 assert.equal(statements.at(-1),'COMMIT');
});
