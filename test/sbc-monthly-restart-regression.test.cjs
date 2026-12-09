'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {register}=require('../enterprise/sbc-office-box-subscription.cjs');
const accepted={plan:'starter',amountCents:4900,termsVersion:'office-box-monthly-v1',acceptMonthly:true};
function fixture(){
 const c={id:'customer_fixture',tenantId:1,businessName:'Example'},db={orders:[]},routes={};
 let posts=0,uncertain=false,hydrate=false;
 const keys=new Set();
 const service={db,portalCustomer:()=>c,transaction:async work=>work(),id:()=> 'ord_fixture',now:()=> '2026-12-09T16:00:00.000Z'};
 const squareApi=async(path,opts)=>{
  if(!opts)return {object:{id:'VAR001',type:'SUBSCRIPTION_PLAN_VARIATION',present_at_all_locations:true,subscription_plan_variation_data:{phases:[{cadence:'MONTHLY',pricing:{type:'STATIC',price_money:{currency:'USD',amount:4900}}}]}}};
  posts++;keys.add(opts.body.idempotency_key);
  if(uncertain){uncertain=false;throw Error('fixture lost response');}
  if(hydrate){delete db.orders[0].paymentStatus;hydrate=false;}
  return {payment_link:{url:'https://sandbox.square.link/u/fictional',id:'link_001',order_id:'order_001'}};
 };
 register({get:(p,a,f)=>routes[p]=f,post:(p,a,f)=>routes[p]=f},{service,portalAuth:()=>{},squareApi,environment:()=> 'sandbox',ready:()=>true,siteTenant:t=>t===1,env:{SQUARE_LOCATION_ID:'LOC001',SBC_SQUARE_OFFICE_BOX_VARIATION_STARTER:'VAR001'}});
 async function call(){const res={code:200,set(){},status(code){this.code=code;return this},json(data){this.data=data;return this}};await routes['/api/portal/office-box/checkout']({body:accepted},res);return res;}
 return {db,call,keys,get posts(){return posts},loseResponse:()=>{uncertain=true},hydrateDuringProvider:()=>{hydrate=true}};
}
test('restart resumes saved link using durable pending status without a second provider call',async()=>{
 const f=fixture(),first=await f.call();assert.equal(first.code,200);delete f.db.orders[0].paymentStatus;
 const retry=await f.call();assert.equal(retry.code,200);assert.equal(retry.data.url,first.data.url);assert.equal(f.posts,1);assert.equal(f.db.orders.length,1);
});
test('uncertain provider response resumes the same reservation and persists link after hydration',async()=>{
 const f=fixture();f.loseResponse();assert.equal((await f.call()).code,503);delete f.db.orders[0].paymentStatus;f.hydrateDuringProvider();
 assert.equal((await f.call()).code,200);assert.equal(f.keys.size,1);assert.equal(f.posts,2);assert.equal(f.db.orders.length,1);
});
test('paid or contradictory status never reopens checkout',async()=>{
 const f=fixture();assert.equal((await f.call()).code,200);const row=f.db.orders[0];const notes=JSON.parse(row.notes);
 row.notes=JSON.stringify({...notes,paymentStatus:'Paid'});assert.equal((await f.call()).code,409);
 row.notes=JSON.stringify(notes);row.paymentStatus='Paid';assert.equal((await f.call()).code,409);
 delete row.paymentStatus;row.status='Paid';assert.equal((await f.call()).code,409);assert.equal(f.posts,1);
});
