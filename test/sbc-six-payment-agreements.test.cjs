'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../enterprise/sbc-six-payment-agreement.cjs');
const route=require('../routes/sbc-six-payment-agreements.cjs');
const source={packages:[{id:'starter',name:'Starter',price:199},{id:'office-box',name:'Office Box',price:49,unit:'month'}],services:[{id:'cards',name:'Business cards',price:49,unit:'bundle'},{id:'care',name:'Care',price:79,unit:'monthly'}]};
const args={source,items:[{id:'starter',quantity:1}],taxCents:0,shippingCents:0,vendorCostCents:0,scope:'Five approved website sections',startDate:'2027-01-31',businessName:'Example LLC',customerId:'crm-1'};
test('six exact installments, month-end clamp and no added fees',()=>{
 const s=A.schedule(19900,'2027-01-31',6);assert.deepEqual(s.map(x=>x.amountCents),[3317,3317,3317,3317,3316,3316]);assert.deepEqual(s.map(x=>x.dueDate),['2027-01-31','2027-02-28','2027-03-31','2027-04-30','2027-05-31','2027-06-30']);
 for(const total of [6,7,19900,49900,79900,99900,100000000]){const p=A.schedule(total,'2028-01-31',6);assert.equal(p.length,6);assert.equal(p.reduce((sum,x)=>sum+x.amountCents,0),total);assert.equal(p[1].dueDate,'2028-02-29');}
 assert.throws(()=>A.schedule(5,'2027-01-31',6));assert.throws(()=>A.schedule(100,'2027-02-29'));
});
test('catalog one-time products, custom quoted scope, recurring rejection',()=>{
 const {agreement:a}=A.build({...args,items:[{id:'starter',quantity:1},{id:'cards',quantity:2},{id:'owner-custom-quote',name:'Custom setup',amountCents:3000,quantity:1}],taxCents:203,shippingCents:800});
 assert.equal(a.totalCents,33703);assert.equal(a.installments.reduce((n,x)=>n+x.amountCents,0),a.totalCents);assert.equal(a.feesCents,0);assert.equal(a.automaticBilling,false);
 assert.equal(A.catalog(source).some(p=>p.id==='website-advanced'&&p.amountCents===79900),true);
 for(const id of ['office-box','care','unknown'])assert.throws(()=>A.build({...args,items:[{id,quantity:1}]}),/INELIGIBLE/);
 assert.throws(()=>A.build({...args,vendorCostCents:20000}),/COST/);
 assert.throws(()=>A.build({...args,items:[{id:'owner-custom-quote',name:'Bad',amountCents:-100,quantity:1}]}),/INELIGIBLE/);
});
test('signature requires exact immutable agreement, recorded email, authorization and consent',()=>{
 const {agreement,hash}=A.build(args),plan={agreement_hash:hash,customer_email_hash:A.emailHash('owner@example.com')},body={agreementHash:hash,name:'Test Owner',title:'President',email:'OWNER@example.com',accept:true,businessUse:true,electronicConsent:true,authorized:true};
 assert.equal(A.verifyConsent({plan,agreement,body}).agreementHash,hash);
 for(const field of ['accept','businessUse','electronicConsent','authorized'])assert.throws(()=>A.verifyConsent({plan,agreement,body:{...body,[field]:false}}),/MISMATCH/);
 assert.throws(()=>A.verifyConsent({plan,agreement,body:{...body,email:'wrong@example.com'}}),/MISMATCH/);
 assert.throws(()=>A.verifyConsent({plan,agreement:{...agreement,totalCents:1},body}),/INTEGRITY/);
});
test('Square evidence: exact unpaid order, provider host, location, no reuse of paid order',()=>{
 const link={id:'link_123',order_id:'order_123',url:'https://square.link/u/example'},order={id:'order_123',location_id:'location_1',total_money:{amount:3317,currency:'USD'},state:'OPEN'};
 assert.equal(A.verifyLink(link,order,3317,'location_1','production').orderId,'order_123');
 for(const bad of [{...order,state:'COMPLETED'},{...order,total_money:{amount:3316,currency:'USD'}},{...order,location_id:'other'},{...order,tenders:[{}]}])assert.throws(()=>A.verifyLink(link,bad,3317,'location_1','production'),/SQUARE_LINK/);
 assert.throws(()=>A.verifyLink({...link,url:'https://square.link.fake.example/u/1'},order,3317,'location_1','production'),/SQUARE_LINK/);
 const payment={id:'payment_123',order_id:'order_123',location_id:'location_1',status:'COMPLETED',amount_money:{amount:3317,currency:'USD'}};
 assert.equal(A.verifyPayment(payment,'order_123',3317,'location_1','payment_123'),true);
 for(const bad of [{...payment,status:'PENDING'},{...payment,order_id:'other'},{...payment,refunded_money:{amount:1,currency:'USD'}},{...payment,amount_money:{amount:3317,currency:'EUR'}},{...payment,id:'other_123'}])assert.equal(A.verifyPayment(bad,'order_123',3317,'location_1','payment_123'),false);
});
test('routes are registered; owner and public tokens fail closed without database/provider',async()=>{
 const paths=new Map(),app={get:(p,...f)=>paths.set('GET '+p,f),post:(p,...f)=>paths.set('POST '+p,f)};
 route.register(app,{auth:()=>{},requireTenant:r=>r.tenantId,getPool:()=>null,getCatalog:()=>source,writerReady:()=>false,squareReady:()=>false,squareApi:()=>{throw Error('must not call')},environment:()=> 'production',locationId:()=>'',rateLimit:()=>()=>{},ownerPaused:()=>false,termsApproved:()=>false});
 async function run(method,path,req){const res={code:0,setHeader(){},status(n){this.code=n;return this},json(d){this.data=d;return this}};await paths.get(method+' '+path).at(-1)(req,res);return res;}
 const c=await run('GET',route.ROOT+'/catalog',{user:{role:'owner',active:true},tenantId:1});assert.equal(c.data.activationReady,false);
 assert.equal((await run('GET',route.ROOT+'/catalog',{user:{role:'account_manager'},tenantId:1})).code,403);
 assert.equal((await run('POST',route.PUBLIC+'/sign',{body:{}})).code,423);
 assert.equal((await run('GET',route.PUBLIC,{get:()=>''})).code,503);
 assert.equal(paths.has('POST '+route.ROOT+'/:id/delivery'),true);
});

test('four is the new standard; six stays immutable; no invalid term or rounding loss',()=>{
 const {agreement:a,hash}=A.build(args);assert.equal(a.version,A.FOUR_VERSION);assert.equal(a.installments.length,4);assert.deepEqual(a.installments.map(x=>x.amountCents),[4975,4975,4975,4975]);assert.deepEqual(a.installments.map(x=>x.dueDate),['2027-01-31','2027-02-28','2027-03-31','2027-04-30']);assert.match(a.terms.join(' '),/exactly four fixed/);assert.match(a.terms.join(' '),/all four due dates/);assert.equal(A.sha(JSON.stringify(a)),hash);
 const old=A.build({...args,months:6});assert.equal(old.agreement.version,A.VERSION);assert.equal(old.agreement.installments.length,6);assert.match(old.agreement.terms.join(' '),/exactly six fixed/);
 for(const months of [4,6])for(const total of [6,7,9900,19900,49900,79900,99900,100000000]){
  const s=A.schedule(total,'2028-01-31',months);assert.equal(s.length,months);assert.equal(s.reduce((n,x)=>n+x.amountCents,0),total);assert.equal(s[1].dueDate,'2028-02-29');assert.ok(s.every(x=>x.amountCents>0));
 }
 for(const months of [0,3,5,12,'4',null])assert.throws(()=>A.build({...args,months}),/INVALID_INSTALLMENT_TERM/);
 assert.equal(A.monthsForVersion(A.VERSION),6);assert.equal(A.monthsForVersion(A.FOUR_VERSION),4);assert.equal(A.monthsForVersion('unknown'),0);
});
test('persisted four and six schedules project correctly; invalid schedule fails closed',async()=>{
 for(const months of [4,6]){
  const {agreement,hash}=A.build({...args,months}),id='11111111-1111-4111-8111-111111111111',token='a'.repeat(64);
  const plan={id,tenant_id:1,customer_id:'crm-1',agreement_json:JSON.stringify(agreement),agreement_hash:hash,total_cents:agreement.totalCents,status:'SIGNED',signed_at:'2027-01-31',fulfillment_status:'AWAITING_FIRST_PAYMENT'};
  const installments=agreement.installments.map((x,i)=>({installment_no:x.number,amount_cents:x.amountCents,due_day:x.dueDate,payment_status:i===0?'PAID':'READY',square_link_id:'link_'+i,square_order_id:'order_'+i,square_url:'https://square.link/u/example'+i}));
  const pool={query:async sql=>[sql.includes('FROM sbc_six_payment_plans')?[plan]:installments]};
  const paths=new Map(),app={get:(p,...f)=>paths.set('GET '+p,f),post:(p,...f)=>paths.set('POST '+p,f)};
  route.register(app,{auth:()=>{},requireTenant:()=>1,getPool:()=>pool,getCatalog:()=>source,writerReady:()=>true,squareReady:()=>true,squareApi:()=>{throw Error('must not call')},environment:()=> 'production',locationId:()=> 'location_1',rateLimit:()=>()=>{},ownerPaused:()=>false,termsApproved:()=>months===6,fourTermsApproved:()=>months===4});
  async function get(){const res={code:0,setHeader(){},status(n){this.code=n;return this},json(d){this.data=d;return this}};await paths.get('GET '+route.PUBLIC).at(-1)({get:()=>token},res);return res;}
  let r=await get();assert.equal(r.code,200);assert.equal(r.data.plan.months,months);assert.equal(r.data.plan.paidCount,1);assert.equal(r.data.plan.nextNumber,2);assert.equal(r.data.plan.checkoutReady,true);assert.equal(r.data.plan.balanceCents,agreement.totalCents-agreement.installments[0].amountCents);
  installments.pop();r=await get();assert.equal(r.code,409);assert.equal(r.data.code,'INSTALLMENT_SCHEDULE_INTEGRITY');
 }
});
