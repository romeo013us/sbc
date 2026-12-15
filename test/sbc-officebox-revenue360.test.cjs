'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {snapshot,receiptEvidence,register}=require('../enterprise/sbc-officebox-revenue360.cjs');
const now=Date.parse('2026-12-14T12:00:00Z');
const date=x=>new Date(x).toISOString();
const row=(id='ord_001',customer='cust_001',sub='sub_001',extra={})=>({id,tenant_id:1,customer_id:customer,product:'Office Box business',notes:JSON.stringify({monthlyCheckout:{customerId:customer,environment:'production',location:'LOC001',plan:'business',amount:9900,cadence:'MONTHLY',currency:'USD'},monthlyEntitlement:{subscriptionId:sub,status:'ACTIVE',verifiedAt:date(now-3600000),eventId:'sbc_evt_fixture',snapshot:'a'.repeat(64),revenueEvidence:{schema:1,environment:'production',location:'LOC001',plan:'business',amountCents:9900,currency:'USD',periodStart:date(now-864e5),periodEnd:date(now+10*864e5),checkedAt:date(now-3600000)}},...extra})});
const customer=(id='cust_001',assignedTo='am1')=>({id,tenantId:1,assignedTo,businessName:'Example Business'});
const context={tenantId:1,environment:'production',location:'LOC001',now,customers:[customer()],users:[{id:'am1',tenantId:1,role:'account_manager',active:true,name:'Manager'}]};
test('counts only current acknowledged monthly evidence, not projected sales or test rows',()=>{
 const r=snapshot([row()],context);assert.equal(r.recordedActiveSubscriptions,1);assert.equal(r.recordedMrrCents,9900);assert.equal(r.recordedArrCents,118800);assert.equal(r.portfolios[0].mrrCents,9900);assert.equal(r.founding20.enrolled,null);assert.equal(r.churnRate,null);
 const old=row();const n=JSON.parse(old.notes);delete n.monthlyEntitlement.revenueEvidence;old.notes=JSON.stringify(n);assert.equal(snapshot([old],context).recordedActiveSubscriptions,0);assert.equal(snapshot([old],context).unresolved,1);
 for(const patch of [{environment:'sandbox'},{periodEnd:date(now-1)},{checkedAt:date(now-25*3600000)},{amountCents:1},{currency:'EUR'}]){const x=row(),n=JSON.parse(x.notes);Object.assign(n.monthlyEntitlement.revenueEvidence,patch);x.notes=JSON.stringify(n);assert.equal(snapshot([x],context).recordedMrrCents,0);}
 assert.equal(snapshot([row('qaorder_001')],context).recordedMrrCents,0);
});
test('duplicate subscriptions and order identities are held, foreign tenants never counted',()=>{
 const duplicate=row('ord_002','cust_002');const r=snapshot([row(),duplicate],{...context,customers:[customer(),customer('cust_002')]});assert.equal(r.recordedActiveSubscriptions,0);assert.equal(r.unresolved,2);
 const foreign={...row(),tenant_id:2};assert.equal(snapshot([foreign],context).recordedActiveSubscriptions,0);
});
test('receipt records period and verified consent amount without adding fields to the signed payload',()=>{
 const proof={status:'ACTIVE',plan:'business',currentPeriodStart:date(now-864e5),currentPeriodEnd:date(now+864e5)};
 const consent={plan:'business',amount:9900,environment:'production',location:'LOC001',cadence:'MONTHLY',currency:'USD'};
 const r=receiptEvidence(proof,consent,date(now));assert.equal(r.amountCents,9900);assert.equal(r.periodEnd,proof.currentPeriodEnd);assert.equal(r.checkedAt,date(now));
 assert.equal(receiptEvidence({...proof,status:'CANCELED'},consent,date(now)).periodEnd,null);
});
test('read-only owner route denies staff before data access and fails closed on recovery',async()=>{
 const routes={};let read=0;const auth=()=>{};register({get:(p,a,h)=>routes[p]=h},{auth,getContext:()=>({db:{customers:[],users:[]},mysqlPool:{query:async()=>{read++;return [[]]}},recoveryRequired:()=>true}),tenantForRead:()=>1,environment:()=> 'production',location:()=> 'LOC001'});
 const response=()=>({code:200,set(){return this},status(c){this.code=c;return this},json(body){this.body=body;return this}});
 const fn=routes['/api/owner/officebox/revenue360'];let res=response();await fn({user:{role:'account_manager',tenantId:1}},res);assert.equal(res.code,403);res=response();await fn({user:{role:'owner',tenantId:1}},res);assert.equal(res.code,503);assert.equal(read,0);
});

test('duplicate suppression is scoped to production history after QA isolation',()=>{
 for(const testRow of [row('qaorder_2'),{...row('t2'),customer_name:'SBC INTERNAL QA checkout'},row('t3','cust_001','sub_001',{monthlyCheckout:{environment:'sandbox'}})]){
  const out=snapshot([row(),testRow],context);
  assert.equal(out.recordedMrrCents,9900);assert.equal(out.excluded,1);assert.equal(out.unresolved,0);
 }
});
