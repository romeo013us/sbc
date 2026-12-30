'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createSbcAiSpecialistJourneyStore}=require('../enterprise/sbc-ai-specialist-journey-store-v1.cjs');

function fakePool(){
 const rows=[];
 return{
  rows,
  async execute(sql,params=[]){
   if(sql.startsWith('INSERT INTO sbc_ai_specialist_journey_events')){
    const [tenantId,customerId,correlationId,idempotencyKey,requestHash,eventType,specialistId,sourceSpecialistId,targetSpecialistId,reviewId,trustLevel,sourceRefs,missingInputs,actorId]=params;
    if(rows.some(row=>row.tenantId===tenantId&&row.customerId===customerId&&row.correlationId===correlationId&&row.idempotencyKey===idempotencyKey)){
     const error=new Error('duplicate');error.code='ER_DUP_ENTRY';throw error;
    }
    const row={id:String(rows.length+1),tenantId,customerId,correlationId,idempotencyKey,requestHash,eventType,specialistId,sourceSpecialistId,targetSpecialistId,reviewId,trustLevel,sourceRefs,missingInputs,actorId,createdAt:'2026-12-29 18:00:00.000'};
    rows.push(row);return[{insertId:Number(row.id),affectedRows:1}];
   }
   if(sql.startsWith('SELECT id,tenant_id AS tenantId')&&sql.includes('ORDER BY id ASC')){
    const [tenantId,customerId,correlationId,limit]=params;
    return[[...rows.filter(row=>row.tenantId===tenantId&&row.customerId===customerId&&row.correlationId===correlationId).slice(0,limit)]];
   }
   if(sql.startsWith('SELECT id,tenant_id AS tenantId')){
    const [tenantId,customerId,correlationId,idempotencyKey]=params;
    return[[...rows.filter(row=>row.tenantId===tenantId&&row.customerId===customerId&&row.correlationId===correlationId&&row.idempotencyKey===idempotencyKey)]];
   }
   if(sql.startsWith('SELECT id,tenant_id AS tenantId')&&sql.includes('ORDER BY'))return[[...rows]];
   throw new Error('Unexpected SQL: '+sql);
  }
 };
}
const owner={id:'owner-1',role:'owner'};
const authorize=async({tenantId})=>tenantId===7;
const base={tenantId:7,customerId:'crm-42',correlationId:'sbc-journey:test-1',idempotencyKey:'event-1',actor:owner,eventType:'analysis_completed',specialistId:'BUSINESS_RESEARCH',trustLevel:'unverified_model_draft',sourceRefs:['crm:lead:42'],missingInputs:[]};

test('journey store fails closed until enabled and schema verified',async()=>{
 const store=createSbcAiSpecialistJourneyStore({pool:fakePool(),enabled:false,schemaVerified:true,authorize});
 await assert.rejects(()=>store.append(base),error=>error.code==='SPECIALIST_JOURNEY_STORE_DISABLED');
});

test('records a specialist draft as unverified and never grants action authority',async()=>{
 const pool=fakePool(),store=createSbcAiSpecialistJourneyStore({pool,enabled:true,schemaVerified:true,authorize});
 const result=await store.append(base);
 assert.equal(result.status,'recorded');
 assert.equal(result.trustLevel,'unverified_model_draft');
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsAuthorized,false);
 assert.equal(pool.rows.length,1);
});

test('same scoped idempotency key and event is deduplicated',async()=>{
 const store=createSbcAiSpecialistJourneyStore({pool:fakePool(),enabled:true,schemaVerified:true,authorize});
 const first=await store.append(base),second=await store.append(base);
 assert.equal(first.status,'recorded');
 assert.equal(second.status,'already_recorded');
 assert.equal(second.eventId,first.eventId);
});

test('idempotency key reuse with different event content is rejected',async()=>{
 const store=createSbcAiSpecialistJourneyStore({pool:fakePool(),enabled:true,schemaVerified:true,authorize});
 await store.append(base);
 await assert.rejects(()=>store.append({...base,sourceRefs:['different:source']}),error=>error.code==='SPECIALIST_JOURNEY_IDEMPOTENCY_CONFLICT');
});

test('event trust level is fixed by event type and cannot promote a model draft to verified evidence',async()=>{
 const store=createSbcAiSpecialistJourneyStore({pool:fakePool(),enabled:true,schemaVerified:true,authorize});
 await assert.rejects(()=>store.append({...base,trustLevel:'verified_context'}),error=>error.code==='SPECIALIST_JOURNEY_TRUST_LEVEL_INVALID');
});

test('unknown specialists, invalid event types, and malformed scope are rejected',async()=>{
 const store=createSbcAiSpecialistJourneyStore({pool:fakePool(),enabled:true,schemaVerified:true,authorize});
 await assert.rejects(()=>store.append({...base,specialistId:'MADE_UP_AGENT'}),error=>error.code==='SPECIALIST_JOURNEY_SPECIALIST_INVALID');
 await assert.rejects(()=>store.append({...base,eventType:'send_customer_email'}),error=>error.code==='SPECIALIST_JOURNEY_EVENT_INVALID');
 await assert.rejects(()=>store.append({...base,tenantId:0}),error=>error.code==='SPECIALIST_JOURNEY_SCOPE_REQUIRED');
});

test('review and handoff events require a persisted review ID and specialist lineage',async()=>{
 const store=createSbcAiSpecialistJourneyStore({pool:fakePool(),enabled:true,schemaVerified:true,authorize});
 await assert.rejects(()=>store.append({...base,eventType:'review_submitted',trustLevel:'unverified_model_draft'}),
  error=>error.code==='SPECIALIST_JOURNEY_REVIEW_ID_REQUIRED');
 await assert.rejects(()=>store.append({...base,eventType:'handoff_available',trustLevel:'unverified_model_draft',reviewId:91}),
  error=>error.code==='SPECIALIST_JOURNEY_HANDOFF_LINEAGE_REQUIRED');
});
test('reads are tenant, customer, and correlation scoped and owner-authorized',async()=>{
 const pool=fakePool(),store=createSbcAiSpecialistJourneyStore({pool,enabled:true,schemaVerified:true,authorize});
 await store.append(base);
 const result=await store.list({tenantId:7,customerId:'crm-42',correlationId:'sbc-journey:test-1',actor:owner});
 assert.equal(result.length,1);
 assert.equal(result[0].specialistId,'BUSINESS_RESEARCH');
 await assert.rejects(()=>store.list({tenantId:8,customerId:'crm-42',correlationId:'sbc-journey:test-1',actor:owner}),error=>error.code==='REVIEW_ACCESS_DENIED');
});


test('appendInTransaction writes the decision event through the caller transaction connection',async()=>{
 const pool=fakePool(),store=createSbcAiSpecialistJourneyStore({pool,enabled:true,schemaVerified:true,authorize});
 const connection={execute:pool.execute.bind(pool)};
 const event={tenantId:7,customerId:'crm-42',correlationId:'sbc-journey:review-91',idempotencyKey:'review-decided:91:approved',
  eventType:'review_decided',sourceSpecialistId:'FIRST_CONTACT',targetSpecialistId:'NEEDS_DISCOVERY',
  reviewId:91,trustLevel:'human_decision',sourceRefs:['crm:lead:42'],missingInputs:['business_goal']};
 const result=await store.appendInTransaction({connection,event,actor:owner});
 assert.equal(result.status,'recorded');
 assert.equal(pool.rows.length,1);
 assert.equal(pool.rows[0].eventType,'review_decided');
 assert.equal(pool.rows[0].trustLevel,'human_decision');
});


test('journey history preserves the exact approved, rejected, and needs-information decision type',async()=>{
 const pool=fakePool(),store=createSbcAiSpecialistJourneyStore({pool,enabled:true,schemaVerified:true,authorize});
 for(const decision of ['approved','rejected','needs_information']){
  await store.append({...base,idempotencyKey:'decision:'+decision,eventType:'review_'+decision,
   specialistId:'NEEDS_DISCOVERY',sourceSpecialistId:'FIRST_CONTACT',targetSpecialistId:'NEEDS_DISCOVERY',
   reviewId:91,trustLevel:'human_decision'});
 }
 assert.deepEqual(pool.rows.map(row=>row.eventType),['review_approved','review_rejected','review_needs_information']);
 assert.ok(pool.rows.every(row=>row.trustLevel==='human_decision'));
});
