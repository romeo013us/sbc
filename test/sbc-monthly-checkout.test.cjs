'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createService,parsed}=require('../enterprise/sbc-connected-journey.cjs');
const {register,checkVariation,trustedLink}=require('../enterprise/sbc-office-box-subscription.cjs');
const {readEvidence,startOfDay,syncOrder}=require('../enterprise/sbc-monthly-entitlement.cjs');
const env={SQUARE_LOCATION_ID:'LOC001',SBC_SQUARE_OFFICE_BOX_VARIATION_STARTER:'VAR001'};
const plan={plan:'starter',amount:4900,variation:'VAR001'};
function catalog(){return {id:'VAR001',type:'SUBSCRIPTION_PLAN_VARIATION',present_at_all_locations:true,subscription_plan_variation_data:{phases:[{cadence:'MONTHLY',pricing:{type:'STATIC',price_money:{currency:'USD',amount:4900}}}]}};}
function setup(){
 const c={id:'customer_1',tenantId:1,businessName:'Example'},db={customers:[c],orders:[],users:[]};
 let failNext=false,sequence=0,postCount=0;const keys=new Set(),routes={};
 const service=createService({db,id:p=>p+'_'+(++sequence),writerReady:()=>true,save:async()=>{if(failNext){failNext=false;throw Error('fixture write failed')}return {persisted:true}}});
 const app={get:(p,a,fn)=>routes[p]=fn,post:(p,a,fn)=>routes[p]=fn};
 const api=async(path,opts)=>{
  if(!opts)return {object:catalog()};
  assert.equal(opts.body.checkout_options.subscription_plan_id,plan.variation);
  assert.equal(opts.body.quick_pay.price_money.amount,4900);
  keys.add(opts.body.idempotency_key);postCount++;return {payment_link:{url:'https://sandbox.square.link/u/fictional',id:'link_001',order_id:'order_001'}};
 };
 register(app,{service,portalAuth:()=>{},squareApi:api,environment:()=>'sandbox',siteTenant:t=>t===1,ready:()=>true,env});
 async function call(body,account={customerId:c.id,tenantId:1}){
  const res={code:200,set(){},status(code){this.code=code;return this},json(data){this.data=data;return this}};
  await routes['/api/portal/office-box/checkout']({body,portalCustomer:c,portalAccount:account},res);return res;
 }
 return {db,service,call,keys,fail:()=>{failNext=true},get posts(){return postCount}};
}
const accepted={plan:'starter',amountCents:4900,termsVersion:'office-box-monthly-v1',acceptMonthly:true};
test('monthly checkout validates owner-configured offer, consent and authenticated tenant before a provider request',async()=>{
 const f=setup();
 for(const input of [{...accepted,acceptMonthly:false},{...accepted,amountCents:4901},{...accepted,termsVersion:'old'}])assert.equal((await f.call(input)).code,422);
 assert.equal((await f.call(accepted,{customerId:'customer_2',tenantId:2})).code,401);
 f.fail();assert.equal((await f.call(accepted)).code,503);assert.equal(f.posts,0);assert.equal(f.db.orders.length,0);
 const out=await Promise.all([f.call(accepted),f.call(accepted)]);
 assert.ok(out.every(x=>x.code===200));assert.equal(f.keys.size,1);assert.equal(f.db.orders.length,1);
 const row=f.db.orders[0];assert.equal(parsed(row).squareOrderId,'order_001');assert.equal(row.paymentStatus,'Pending');
 assert.equal((await f.call(accepted)).data.url,out[0].data.url);
 row.status='Paid';assert.equal((await f.call(accepted)).code,409);
});
test('catalog money, location, cadence and hosted URL must agree',()=>{
 for(const mutate of [p=>p.cadence='WEEKLY',p=>p.periods=2,p=>p.pricing.price_money.amount=1,p=>p.pricing.type='RELATIVE']){
  const c=catalog();mutate(c.subscription_plan_variation_data.phases[0]);assert.throws(()=>checkVariation(c,plan,'LOC001'),/MISMATCH/);
 }
 assert.throws(()=>checkVariation({...catalog(),absent_at_location_ids:['LOC001']},plan,'LOC001'),/MISMATCH/);
 assert.equal(trustedLink('https://somewhere.example/u/nope','production'),'');assert.equal(trustedLink('https://sandbox.square.link/u/test','production'),'');
});
function fixtures(){
 const customerId='customer_001',orderId='sbc_order_001',subId='square_subscription_001',now=Date.parse('2026-12-09T15:00:00Z');
 const notes={monthlyCheckout:{...plan,location:'LOC001',customerId,environment:'sandbox',requestKey:'unique'},squarePaymentId:'pay_001',squareOrderId:'order_001',officeBoxV2CorrelationId:'corr_00001'};
 const payment={id:'pay_001',order_id:'order_001',customer_id:'buyer_001',location_id:'LOC001',status:'COMPLETED',amount_money:{currency:'USD',amount:4900}};
 const sub={id:subId,customer_id:payment.customer_id,location_id:'LOC001',plan_variation_id:plan.variation,status:'ACTIVE',timezone:'America/New_York',invoice_ids:['inv_001'],charged_through_date:'2027-01-08'};
 const inv={id:'inv_001',subscription_id:subId,location_id:'LOC001',primary_recipient:{customer_id:payment.customer_id},order_id:'order_001',status:'PAID',payment_requests:[{due_date:'2026-12-09',total_completed_amount_money:payment.amount_money}]};
 const api=async(path)=>{if(path.includes('/payments/'))return {payment};if(path.endsWith('/search'))return {subscriptions:[sub]};if(path.includes('/subscriptions/'))return {subscription:sub};if(path.includes('/invoices/'))return {invoice:inv};if(path.includes('/orders/'))return {order:{id:'order_001',location_id:'LOC001',tenders:[{payment_id:payment.id}]}};throw Error('Unexpected fixture path');};
 return {customerId,orderId,notes,now,payment,sub,inv,api};
}
test('only provider-bound paid recurring periods authorize access',async()=>{
 const f=fixtures();
 const proof=await readEvidence(f,f.api,f.now);assert.equal(proof.status,'ACTIVE');assert.equal(proof.currentPeriodEnd,'2027-01-09T05:00:00.000Z');
 f.inv.order_id='another_order';await assert.rejects(readEvidence(f,f.api,f.now),/FIRST_INVOICE_NOT_BOUND/);
 f.inv.order_id='order_001';f.inv.status='UNPAID';assert.equal(await readEvidence(f,f.api,f.now),null);
 f.payment.refunded_money={amount:100,currency:'USD'};assert.equal((await readEvidence(f,f.api,f.now)).status,'CANCELED');
 assert.equal(new Date(startOfDay('2026-03-09','America/New_York')).toISOString(),'2026-03-09T04:00:00.000Z');
});
test('unactivated workspace never receives a paid entitlement',async()=>{
 const f=fixtures();let calls=0;const row={id:f.orderId,tenant_id:1,customer_id:f.customerId,notes:JSON.stringify(f.notes)};
 await syncOrder(row,{environment:'sandbox',locationId:'LOC001',baseUrl:'https://office.example.com',secret:'f'.repeat(32),api:()=>{throw Error('provider should not be called')},fetch:async(url,req)=>{
  calls++;const lookup=JSON.parse(req.body);return {ok:true,json:async()=>({ok:true,data:{...lookup,schema:'sbc.office-box.activation-status.v1',status:'INVITATION_PENDING'}})};
 }});assert.equal(calls,1);
});
