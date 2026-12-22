'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {releaseReason,pendingRequests}=require('../enterprise/sbc-am-batch-lifecycle.cjs');
const date='2026-12-18T14:30:00Z',later='2026-12-18T14:35:00Z',now=Date.parse('2026-12-18T15:00:00Z');
function fixture(outcome='NO_ANSWER'){return {tenantId:1,managerId:'jm',now,row:{id:'a',tenant_id:1,assigned_to:'jm',status:'Lead',account_notes_json:JSON.stringify([{source:'MANUAL_MANAGER_REPORTED',outcome,authorId:'jm',createdAt:later}])},customer:{id:'a',tenantId:1,assignedTo:'jm',status:'Lead'},assignments:[{tenant_id:1,meta_json:JSON.stringify({customerId:'a',toManagerId:'jm',assignedAt:date})}]};}
test('completed cold outcomes return to owner inventory; no-answer is not a permanent assignment',()=>{for(const o of ['NO_ANSWER','CONNECTED','BAD_NUMBER','DO_NOT_CONTACT'])assert.equal(releaseReason(fixture(o)),o);});
test('Spanish handoff leaves English queue even with no manual or provider call evidence',()=>{const f=fixture();f.row.account_notes_json='[]';f.assignments=[];f.customer.preferredContactLanguage='es';f.customer.salesQueueState='spanish_callback';assert.equal(releaseReason(f),'SPANISH_HANDOFF');assert.equal(releaseReason({...f,spanishApproved:true}),'');});
test('customer, follow-up, active commitment, tenant and assignment boundaries are held',()=>{for(const change of [f=>f.row.follow_up='2026-12-19',f=>f.customer.followUp='2026-12-19',f=>f.protectedAccount=true,f=>f.customer.tenantId=2,f=>f.row.assigned_to='other',f=>{f.row.status='Customer';f.customer.status='Customer';},f=>{f.row.status='Qualified';f.customer.status='Qualified';}]){const f=fixture();change(f);assert.equal(releaseReason(f),'');}});
test('old or missing assignment evidence never recycles a newly assigned lead',()=>{const f=fixture();f.assignments[0].meta_json=JSON.stringify({customerId:'a',toManagerId:'jm',assignedAt:'2026-12-18T14:40:00Z'});assert.equal(releaseReason(f),'');f.assignments=[];assert.equal(releaseReason(f),'');});
test('durable provider no-answer can return a cold lead, active or connected requires disposition',()=>{const f=fixture();f.row.account_notes_json='[]';const e={tenant_id:1,meta_json:{tenantId:1,customerId:'a',actorId:'jm',childCallSid:'CA'+'a'.repeat(32),providerStatus:'no-answer',endedAt:later}};f.provider=[e];assert.equal(releaseReason(f),'CALL_NO_ANSWER');e.meta_json.providerStatus='in-progress';assert.equal(releaseReason(f),'');e.meta_json.providerStatus='completed';assert.equal(releaseReason(f),'');});
test('batch requests stay pending until exact request id is fulfilled',()=>{const request={activity_type:'am_batch_requested',meta_json:{managerId:'jm',requestId:'batch_1',requestedAt:date,amount:50}};const unrelated={activity_type:'am_batch_request_fulfilled',meta_json:{managerId:'jm',requestId:'batch_2'}};assert.equal(pendingRequests([request,unrelated]).length,1);assert.deepEqual(pendingRequests([request,{...unrelated,meta_json:{managerId:'jm',requestId:'batch_1'}}]),[]);});

test('a durable assignment batch fulfills the stale request only after the requested distinct lead count is reached',()=>{
 const request={activity_type:'am_batch_requested',tenant_id:1,meta_json:{managerId:'jm',requestId:'batch_2',requestedAt:date,amount:50}};
 const assigned=Array.from({length:50},(_,i)=>({activity_type:'account_assigned',tenant_id:1,meta_json:{toManagerId:'jm',assignedAt:later,customerId:'lead-'+i}}));
 assert.deepEqual(pendingRequests([request,...assigned]),[]);
});
test('partial, duplicate, earlier and other-manager assignments do not fulfill a batch request',()=>{
 const request={activity_type:'am_batch_requested',tenant_id:1,meta_json:{managerId:'jm',requestId:'batch_3',requestedAt:later,amount:50}};
 const before={activity_type:'account_assigned',tenant_id:1,meta_json:{toManagerId:'jm',assignedAt:date,customerId:'old'}};
 const other={activity_type:'account_assigned',tenant_id:1,meta_json:{toManagerId:'other',assignedAt:later,customerId:'other-lead'}};
 const partial=Array.from({length:49},(_,i)=>({activity_type:'account_assigned',tenant_id:1,meta_json:{toManagerId:'jm',assignedAt:later,customerId:'lead-'+i}}));
 assert.equal(pendingRequests([before,other,request,...partial,partial[0]]).length,1);
 assert.deepEqual(pendingRequests([request,...partial,{activity_type:'account_assigned',tenant_id:1,meta_json:{toManagerId:'jm',assignedAt:later,customerId:'lead-49'}}]),[]);
});
