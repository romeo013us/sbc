'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHmac,randomBytes}=require('node:crypto');
const {syncOrder}=require('../enterprise/sbc-monthly-entitlement.cjs');

test('signed recurring evidence survives a lost acknowledgement and produces one tenant event',async()=>{
 const tid='tenant_0123456789abcdef',orderId='sbc_order_101',customer='customer_011',secret=randomBytes(32).toString('hex');
 const today=new Date(),date=today.toISOString().slice(0,10),end=new Date(today.getTime()+25*86400000).toISOString().slice(0,10);
 const consent={customerId:customer,environment:'sandbox',location:'LOC011',plan:'starter',variation:'VAR011',amount:4900,requestKey:'req_001'};
 const state={id:orderId,customerId:customer,tenantId:7,notes:JSON.stringify({monthlyCheckout:consent,squarePaymentId:'PAY011',squareOrderId:'ORDER011',officeBoxV2CorrelationId:'correlation011'})};
 const durable=()=>({id:orderId,customer_id:customer,tenant_id:7,notes:state.notes});
 const seen=new Map();let loseAck=true;
 const pay={id:'PAY011',order_id:'ORDER011',customer_id:'BUYER011',location_id:'LOC011',status:'COMPLETED',amount_money:{amount:4900,currency:'USD'}};
 const sub={id:'SUBSCRIPTION011',customer_id:'BUYER011',location_id:'LOC011',plan_variation_id:'VAR011',status:'ACTIVE',timezone:'UTC',charged_through_date:end,invoice_ids:['INVOICE011']};
 const deps={service:{db:{orders:[state]},now:()=>new Date().toISOString(),transaction:fn=>fn()},secret,baseUrl:'https://office.example.test',environment:'sandbox',locationId:'LOC011',
  api:async path=>{
   if(path.includes('/payments/'))return {payment:pay};
   if(path.endsWith('/search'))return {subscriptions:[sub]};
   if(path.includes('/subscriptions/'))return {subscription:sub};
   if(path.includes('/orders/'))return {order:{id:'ORDER011',location_id:'LOC011',tenders:[{payment_id:'PAY011'}]}};
   if(path.includes('/invoices/'))return {invoice:{id:'INVOICE011',location_id:'LOC011',primary_recipient:{customer_id:'BUYER011'},order_id:'ORDER011',subscription_id:sub.id,status:'PAID',payment_requests:[{due_date:date,total_completed_amount_money:pay.amount_money}]}};
   throw Error('Unexpected provider URL');
  },fetch:async(url,req)=>{
   const event=JSON.parse(req.body),lookup=url.endsWith('/activation-status');
   const signature=createHmac('sha256',secret).update(req.headers['x-sbc-timestamp']+'.'+req.body).digest('hex');
   assert.equal(req.headers[lookup?'x-sbc-signature-v2':'x-sbc-signature'],'sha256='+signature);
   if(lookup)return {ok:true,json:async()=>({ok:true,data:{...event,schema:'sbc.office-box.activation-status.v1',tenantId:tid,status:'ACTIVATED'}})};
   assert.equal(event.tenantId,tid);assert.equal(event.customerId,customer);assert.equal(event.orderId,orderId);assert.equal(event.status,'ACTIVE');
   if(seen.has(event.eventId))assert.deepEqual(seen.get(event.eventId),event);else seen.set(event.eventId,event);
   if(loseAck){loseAck=false;throw Error('lost acknowledgement');}
   return {ok:true,json:async()=>({ok:true,accepted:true,eventId:event.eventId,status:event.status,plan:event.plan})};
  }};
 await assert.rejects(syncOrder(durable(),deps),/lost acknowledgement/);
 await syncOrder(durable(),deps);await syncOrder(durable(),deps);
 assert.equal(seen.size,1);assert.equal(JSON.parse(state.notes).monthlyEntitlement.status,'ACTIVE');
});

test('owner diagnostics distinguish observed pending work, empty queues, and a failed database read',async()=>{
 const {createSweep,workerHealth}=require('../enterprise/sbc-monthly-entitlement.cjs');
 let rows=[{id:'fixture1',notes:'{}'}],offline=false;
 const deps={tenantId:24,pool:{query:async()=>{if(offline)throw Error('database unavailable');return [rows];}}};
 const sweep=createSweep(()=>deps);
 await sweep();let health=workerHealth(24);assert.equal(health.pending,1);assert.equal(health.acknowledged,0);
 assert.deepEqual(workerHealth(25),{status:'NO_RUN_OBSERVED'});
 rows=[];await sweep();health=workerHealth(24);assert.equal(health.scanned,0);
 assert.equal(workerHealth(24,Date.parse(health.finishedAt)+20*60*1000).stale,true);
 offline=true;await assert.rejects(sweep(),/database unavailable/);assert.equal(workerHealth(24).status,'FAILED');
});
