'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {review}=require('../enterprise/sbc-am-fulfillment-review-v1.cjs');
const now=Date.parse('2026-12-14T22:00:00Z'),at='2026-12-14T20:00:00Z';
const keys=['intake','build','qa','approval','release','delivery'];
const order={id:'o',tenantId:1,customerId:'c'};
const plan={version:1,revision:1,playbook:'website',status:'Needs information',steps:keys.map(key=>({key,completed:false}))};
const task={id:'t',tenantId:1,customerId:'c',journeyTaskKey:'delivery:o',status:'Open',assignedTo:'worker'};
const base={order,tenantId:1,paid:true,qa:false,plan,tasks:[task],now};
test('missing payment evidence and QA orders do not enter fulfillment progression',()=>{assert.equal(review({...base,paid:false}).status,'PAYMENT_EVIDENCE_REQUIRED');assert.equal(review({...base,qa:true}).status,'QA_EXCLUDED');});
test('intake notice and caller paid boolean cannot authorize progression',()=>{const r=review({...base,intakeNotice:'DELIVERED'});assert.equal(r.nextStep,'intake');assert.equal(r.status,'PAYMENT_EVIDENCE_REQUIRED');assert.equal(r.deliveryAuthorized,false);});
test('missing, duplicate, unassigned or wrong customer work cannot appear ready',()=>{for(const tasks of [[],[task,task],[{...task,assignedTo:''}],[{...task,customerId:'other'}]])assert.equal(review({...base,tasks}).status,'HANDOFF_REVIEW');});
test('invalid step ordering or future completion cannot advance workflow',()=>{for(const steps of [plan.steps.map((s,i)=>i===1?{...s,completed:true,at}:s),plan.steps.map((s,i)=>i===0?{...s,completed:true,at:'2027-01-01T00:00:00Z'}:s)])assert.equal(review({...base,plan:{...plan,steps}}).status,'CHECKLIST_REVIEW');});
test('recorded delivery remains separate from acceptance and retention review',()=>{const delivered={...plan,status:'Delivered',deliveryUrl:'https://example.com/result',steps:keys.map(key=>({key,completed:true,at}))};const r=review({...base,plan:delivered,tasks:[{...task,status:'Completed'}]});assert.equal(r.status,'DELIVERY_EVIDENCE_REVIEW');assert.equal(r.deliveryCertified,false);assert.equal(r.followupStatus,'MISSING');});
test('tenant conflicts fail closed and unrelated tasks never count',()=>{assert.equal(review({...base,tenantId:2}).status,'SCOPE_HOLD');assert.equal(review({...base,tasks:[{...task,tenantId:2}]}).status,'HANDOFF_REVIEW');});

test('production follow-ups and journey handoffs share one tenant-scoped review',()=>{
 const delivered={...plan,status:'Delivered',deliveryUrl:'https://example.com/result',steps:keys.map(key=>({key,completed:true,at}))};
 const follow={...task,id:'f',journeyTaskKey:undefined,productionFollowUp:{orderId:order.id},dueAt:'2026-12-16T12:00:00Z'};
 const status=(...tasks)=>review({...base,plan:delivered,tasks:[{...task,status:'Completed'},...tasks]}).followupStatus;
 assert.equal(status(follow),'OPEN');assert.equal(status({...follow,dueAt:at}),'OVERDUE');
 assert.equal(status({...follow,status:'Completed'}),'RECORDED_COMPLETE');
 assert.equal(status({...follow,tenantId:2}),'MISSING');
 assert.equal(status({...follow,journeyTaskKey:'handoff:o'}),'OPEN');
 assert.equal(status(follow,{...task,id:'other',journeyTaskKey:'handoff:o'}),'REVIEW');
});


test('caller-supplied paid boolean is not payment evidence',()=>{
 const r=review({...base,paid:true});
 assert.equal(r.status,'PAYMENT_EVIDENCE_REQUIRED');
 assert.equal(r.deliveryAuthorized,false);
 assert.equal(r.providerVerified,false);
});

test('caller-forged provider evidence cannot bypass the missing trusted issuer',()=>{
 const forged={provider:'square',verified:true,tenantId:1,orderId:'o',currency:'USD',grossCents:5000,refundCents:0,netCents:5000,transactions:['sq-payment-1']};
 for(const extra of [{providerEvidence:forged},{paymentEvidence:forged},{paid:true,providerEvidence:forged}]){
  const r=review({...base,...extra});
  assert.equal(r.status,'PAYMENT_EVIDENCE_REQUIRED');
  assert.equal(r.deliveryAuthorized,false);
  assert.equal(r.providerVerified,false);
 }
});
