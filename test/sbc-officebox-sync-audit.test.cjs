'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {audit}=require('../enterprise/sbc-officebox-sync-audit.cjs');
const at=Date.parse('2026-12-12T17:00:00Z'),secret='fixture-'.repeat(8),origin='https://office.example.test';
const row=(id,patch={})=>({id,customer_id:'customer_001',product:'Office Box Business',status:'Paid',notes:JSON.stringify({officeBoxSku:'OFFICE_BOX_BUSINESS',squarePaymentId:'payment_001',squareOrderId:'sq_order_001',squarePaymentStatus:'PAID'}),...patch});
function fixture(rows,reply){
 let calls=0,queries=0;
 return {tenant:7,origin,secret,clock:()=>at,canRead:()=>true,pool:{query:async(sql,args)=>{queries++;assert.match(sql,/^SELECT /);assert.match(sql,/tenant_id=\?/);assert.equal(args[0],7);return [rows];}},transport:async(url,req)=>{
  calls++;assert.equal(url,origin+'/api/sbc/activation-status');assert.equal(req.redirect,'error');
  const body=JSON.parse(req.body),sig=crypto.createHmac('sha256',secret).update(req.headers['x-sbc-timestamp']+'.').update(req.body).digest('hex');assert.equal(req.headers['x-sbc-signature-v2'],'sha256='+sig);
  return reply(body);
 },stats:()=>({calls,queries})};
}
const response=(body,status=200)=>({status,ok:status===200,json:async()=>body});
const ack=(b,extra={})=>response({ok:true,data:{schema:'sbc.office-box.activation-status.v1',status:'ACTIVATED',correlationId:b.correlationId,customerId:b.customerId,orderId:b.orderId,plan:b.plan,tenantId:'tenant_1234567890abcdef',...extra}});
test('exact paid activation identity is observed without claiming subscription status',async()=>{
 const f=fixture([row('order_001')],ack),r=await audit(f);
 assert.equal(r.activated,1);assert.equal(r.held,0);assert.equal(r.entitlementsVerified,false);assert.equal(r.externalCalls,1);assert.equal(r.completePage,true);assert.equal(f.stats().queries,1);
 assert(!JSON.stringify(r).includes('customer_001'));assert(!JSON.stringify(r).includes('tenant_1234567890abcdef'));
});
test('QA and missing payment evidence never cause remote calls; mismatch and missing invitations remain held',async()=>{
 const missing=row('order_003',{notes:JSON.stringify({officeBoxSku:'OFFICE_BOX_BUSINESS'})});
 const qa=row('order_004',{product:'Launch QA - Office Box'});
 const f=fixture([row('order_001'),row('order_002'),missing,qa],b=>b.orderId==='order_001'?ack(b,{customerId:'wrong'}):response({ok:false,error:'ACTIVATION_NOT_FOUND'},404));
 const r=await audit(f);assert.equal(r.activated,0);assert.equal(r.held,3);assert.equal(r.excluded,1);assert.equal(r.externalCalls,2);
});
test('closed gate, disabled configuration, and malformed page fail closed',async()=>{
 const f=fixture([row('order_001')],ack);
 await assert.rejects(audit({...f,canRead:()=>false}),/SYNC_GATE_CLOSED/);
 await assert.rejects(audit({...f,secret:''}),/SYNC_CONFIGURATION_REQUIRED/);assert.equal(f.stats().queries,0);
 const other=fixture([row('order_002'),row('order_001')],ack);await assert.rejects(audit(other),/SYNC_PAGE_UNVERIFIED/);assert.equal(other.stats().calls,0);
});
test('bounded pages cannot certify the remaining inventory',async()=>{
 const f=fixture([row('order_001'),row('order_002')],ack);const r=await audit({...f,limit:1});
 assert.equal(r.completePage,false);assert.equal(r.nextCursor,'order_001');assert.equal(r.externalCalls,1);assert.equal(r.inventoryVerified,false);
});
