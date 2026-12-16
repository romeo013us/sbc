'use strict';
/* Acceptance war: real registered HTTP handlers + transactional in-memory SQL fake.
 * No Square API, payment provider, email, vendor purchase, remote DB or production state.
 */
const test=require('node:test'),assert=require('node:assert/strict');
const ROUTES=require('../routes/sbc-sales-command-v1.cjs');
const clone=x=>structuredClone(x);
const key=(t,m,month)=>t+':'+m+':'+month;
const orderKey=(t,o)=>t+':'+o;
function fakeDb(){
 let data={customers:new Map(),orders:new Map(),credits:new Map(),terms:new Map(),statements:new Map(),awards:new Map(),audit:[]};
 const sql=(state,query,params)=>{
  if(query.startsWith('SELECT id,assigned_to FROM sbc_customers')){
   const [tenant,id]=params,x=state.customers.get(orderKey(tenant,id));return [x?[clone(x)]:[]];
  }
  if(query.startsWith('SELECT id,customer_id FROM sbc_orders')){
   const [tenant,id]=params,x=state.orders.get(orderKey(tenant,id));return [x?[clone(x)]:[]];
  }
  if(query.startsWith('SELECT tier,agreement_reference FROM sbc_commission_terms')||
     query.startsWith('SELECT tier FROM sbc_commission_terms')){
   const [tenant,manager,month]=params,x=state.terms.get(key(tenant,manager,month));return [x?[clone(x)]:[]];
  }
  if(query.startsWith('SELECT status FROM sbc_commission_statement')||
     query.startsWith('SELECT * FROM sbc_commission_statement')){
   const [tenant,manager,month]=params,x=state.statements.get(key(tenant,manager,month));return [x?[clone(x)]:[]];
  }
  if(query.startsWith('SELECT order_id FROM sbc_sales_credit')&&query.includes('AND order_id=?')){
   const [tenant,id]=params,x=state.credits.get(orderKey(tenant,id));return [x?[{order_id:id}]:[]];
  }
  if(query.startsWith('SELECT order_id FROM sbc_sales_credit')){
   const [tenant]=params;return [[...state.credits.values()].filter(c=>c.tenant_id===tenant).map(c=>({order_id:c.order_id}))];
  }
  if(query.startsWith('SELECT * FROM sbc_sales_credit')){
   const [tenant,manager]=params;return [[...state.credits.values()].filter(c=>c.tenant_id===tenant&&c.manager_id===manager).map(clone)];
  }
  if(query.startsWith('INSERT INTO sbc_commission_terms')){
   const [t,m,month,tier,agreement_reference,confirmed_by]=params;
   if(state.terms.has(key(t,m,month)))throw Error('duplicate terms');
   state.terms.set(key(t,m,month),{tier,agreement_reference,confirmed_by});return [{affectedRows:1}];
  }
  if(query.startsWith('INSERT INTO sbc_sales_credit')){
   const [t,id,customer,manager,source,gross,direct,labor,processing,refund,captured,hash,actor,evidence]=params;
   if(state.credits.has(orderKey(t,id)))throw Error('duplicate credit');
   state.credits.set(orderKey(t,id),{tenant_id:t,order_id:id,customer_id:customer,manager_id:manager,source,
    gross_cents:gross,direct_cost_cents:direct,labor_cents:labor,processing_cents:processing,
    refund_cents:refund,captured_at:captured,square_payment_hash:hash,owner_actor:actor,owner_evidence:evidence});
   return [{affectedRows:1}];
  }
  if(query.startsWith('INSERT INTO sbc_commission_statement')){
   const [t,m,month,tier,quota,revenue,profit,commission,status,created_by]=params;
   state.statements.set(key(t,m,month),{tier,quota_cents:quota,revenue_cents:revenue,profit_cents:profit,
    commission_cents:commission,status,created_by,closed_at:'2026-11-02T00:00:00Z'});return [{affectedRows:1}];
  }
  if(query.startsWith('INSERT INTO sbc_am_award_v2')){
   const [t,m,award_code,period_key,month_key,week_start,awarded_by]=params;
   const k=key(t,m,award_code+':'+period_key);
   if(state.awards.has(k))throw Object.assign(Error('duplicate award'),{code:'ER_DUP_ENTRY'});
   state.awards.set(k,{tenant_id:t,manager_id:m,award_code,period_key,month_key,week_start,awarded_by,awarded_at:'2026-11-02'});return [{affectedRows:1}];
  }
  if(query.startsWith('SELECT award_code,period_key,month_key,week_start,awarded_at FROM sbc_am_award_v2')){
   const [t,m]=params;return [[...state.awards.values()].filter(a=>a.tenant_id===t&&a.manager_id===m).map(clone)];
  }
  if(query.startsWith('SELECT detail_json FROM sbc_commission_audit_v1')&&query.includes("action='ACTUAL_SALE_CLOSER_ATTESTED'")){
   const [tenant,orderId]=params;return [state.audit.filter(a=>a.tenant_id===tenant&&a.action==='ACTUAL_SALE_CLOSER_ATTESTED'&&JSON.parse(a.detail_json).orderId===orderId).slice(0,2).map(a=>({detail_json:a.detail_json}))];
  }
  if(query.startsWith('INSERT INTO sbc_commission_audit')){
   state.audit.push({tenant_id:params[1],manager_id:params[2],month_key:params[3],action:params[4],detail_json:params[6]});return [{affectedRows:1}];
  }
  if(query.startsWith('UPDATE sbc_commission_statement_v1 SET status=')){
   const paid=query.includes("status='PAID'");
   const [actor,reference,t,m,month]=paid?params:[params[0],null,params[1],params[2],params[3]];
   const saved=state.statements.get(key(t,m,month));
   if(!saved)throw Error('missing statement');
   saved.status=paid?'PAID':'APPROVED';
   if(paid){saved.paid_by=actor;saved.external_payment_reference=reference;}
   else saved.approved_by=actor;
   return [{affectedRows:1}];
  }
  throw Error('Unexpected SQL: '+query);
 };
 return {pool:{async query(q,p=[]){return sql(data,q,p)},
  async getConnection(){let transaction;return{
   async beginTransaction(){transaction=clone(data)},
   async query(q,p=[]){assert(transaction);return sql(transaction,q,p)},
   async commit(){data=transaction;transaction=undefined},
   async rollback(){transaction=undefined},release(){}
  }}
 },setCustomer(x){data.customers.set(orderKey(x.tenant_id,x.id),x)},
 setOrder(x){data.orders.set(orderKey(x.tenant_id,x.id),x)},state(){return clone(data)}};
}
function appFixture(){
 const fake=fakeDb(),handlers=new Map();
 const owner={id:'owner',role:'owner',tenantId:1,active:true},
  alice={id:'alice',role:'account_manager',tenantId:1,active:true};
 const db={users:[alice,{id:'bob',role:'account_manager',tenantId:1,active:true},
   {id:'other-tenant',role:'account_manager',tenantId:2,active:true}],orders:[]};
 ROUTES.register({get:(p,a,fn)=>handlers.set('GET '+p,fn),
  post:(p,a,fn)=>handlers.set('POST '+p,fn)},{auth:(_req,_res,next)=>next?.(),
  getContext:()=>({db,mysqlPool:fake.pool,recoveryRequired:()=>false}),
  tenantForRead:req=>req.tenantId,writer:()=>{}});
 function addPaid(label,{assigned='alice',tenant=1,paymentStatus='PAID',testOnly=false}={}){
  const customerId='customer-'+label,id='order-'+label;
  fake.setCustomer({tenant_id:tenant,id:customerId,assigned_to:assigned});
  fake.setOrder({tenant_id:tenant,id,customer_id:customerId});
  const o={tenantId:tenant,id,customerId,price:400,paymentStatus,testOnly,
    squareOrderId:'square_order_'+label,squarePaymentId:'square_payment_'+label,
    squarePaymentStatus:'COMPLETED',squarePaymentCompletedAt:'2026-10-15T16:00:00Z'};
  db.orders.push(o);return o;
 }
 async function request(method,route,body={},user=owner,params={},query={}){
  const handler=handlers.get(method+' '+route);assert(handler,'missing '+route);
  let code=200,payload;const res={setHeader(){},status(s){code=s;return this},json(v){payload=v;return this}};
  await handler({user,tenantId:user.tenantId,body,params,query},res);
  return {code,payload};
 }
 const terms=(manager='alice')=>request('POST','/api/owner/sales-command/terms',
  {managerId:manager,month:'2026-10',tier:'standard',agreementReference:'SIGNED_AGREEMENT_'+manager,
   confirm:'SIGNED_AGREEMENT_CONFIRMED'});
 const credit=(order,manager='alice')=>request('POST','/api/owner/sales-command/credits',
  {managerId:manager,orderId:order.id,source:'NEW_CUSTOMER',directCostCents:16000,
   laborCents:0,processingCents:0,refundCents:0,costEvidence:'Vendor cost invoice '+order.id,
   confirm:'OWNER_VERIFIED_CAPTURE_AND_COSTS'});
 const close=()=>request('POST','/api/owner/sales-command/statements/close',
  {managerId:'alice',month:'2026-10',confirm:'CLOSE_MONTH_FOR_OWNER_REVIEW'});
 const transition=(suffix,reference='')=>request('POST','/api/owner/sales-command/statements/:managerId/:month/'+suffix,
  suffix==='approve'?{confirm:'APPROVE_COMMISSION_STATEMENT'}:
   {confirm:'RECORD_ALREADY_SENT_PAYMENT',paymentReference:reference},
  owner,{managerId:'alice',month:'2026-10'});
 return {fake,db,owner,alice,addPaid,request,terms,credit,close,transition};
}
test('collected Square order -> manager quota -> month close -> owner approval -> external payment record',async()=>{
 const h=appFixture();assert.equal((await h.terms()).code,201);
 const orders=Array.from({length:7},(_,i)=>h.addPaid('sale'+i));
 for(const order of orders)assert.equal((await h.credit(order)).code,201);
 const ownerView=await h.request('GET','/api/owner/sales-command/overview',{},h.owner,{}, {month:'2026-10'});
 assert.equal(ownerView.code,200);
 const manager=ownerView.payload.managers.find(x=>x.managerId==='alice');
 assert.equal(manager.revenueCents,280000);
 assert.equal(manager.commissionCents,16800);
 const managerView=await h.request('GET','/api/sbc/sales/compensation/me',{},h.alice,{}, {month:'2026-10'});
 assert.equal(managerView.code,200);assert.equal(managerView.payload.commissionCents,16800);
 assert.equal(managerView.payload.profitCents,undefined);
 const draft=await h.close();assert.equal(draft.code,200);
 assert.equal(draft.payload.status,'DRAFT');
 assert.notEqual((await h.transition('paid','EXTERNAL_0001')).code,200);
 assert.equal((await h.transition('approve')).code,200);
 const paid=await h.transition('paid','EXTERNAL_0001');
 assert.equal(paid.code,200);assert.equal(paid.payload.paymentInitiated,false);
 assert.equal(h.fake.state().statements.get(key(1,'alice','2026-10')).status,'PAID');
 assert.equal(h.fake.state().credits.size,7);
 assert.notEqual((await h.transition('paid','EXTERNAL_0001')).code,200);
});
test('duplicate credit never doubles monthly sales and untrusted/QA accounts are blocked',async()=>{
 const h=appFixture(),valid=h.addPaid('valid');
 assert.equal((await h.credit(valid)).code,201);
 const duplicate=await h.credit(valid);assert.equal(duplicate.code,200);assert.equal(duplicate.payload.existing,true);
 const refund=h.addPaid('refund',{paymentStatus:'REFUNDED'});
 const qa=h.addPaid('qa',{testOnly:true});
 const wrong=h.addPaid('wrong',{assigned:'bob'});
 assert.notEqual((await h.credit(refund)).code,201);
 assert.notEqual((await h.credit(qa)).code,201);
 assert.notEqual((await h.credit(wrong)).code,201);
 const blocked=await h.request('POST','/api/owner/sales-command/credits',{managerId:'alice',orderId:valid.id},h.alice);
 assert.equal(blocked.code,403);
 assert.equal(h.fake.state().credits.size,1);
 assert.equal(h.fake.state().audit.filter(x=>x.action==='PAID_ORDER_RECONCILED').length,1);
});
test('late chargeback prevents stale monthly statement closure',async()=>{
 const h=appFixture();assert.equal((await h.terms()).code,201);
 const order=h.addPaid('chargeback');assert.equal((await h.credit(order)).code,201);
 order.paymentStatus='CHARGEBACK';
 const closed=await h.close();assert.notEqual(closed.code,200);
 assert.equal(h.fake.state().statements.size,0);
});

test('V2 signed terms are explicit, immutable, and survive close and approval using the original version',async()=>{
 const h=appFixture(),path='/api/owner/sales-command/terms';
 const terms={managerId:'alice',month:'2026-10',tier:'standard_v2',agreementReference:'SIGNED_NEW_V2_AGREEMENT',confirm:'SIGNED_AGREEMENT_CONFIRMED'};
 assert.equal((await h.request('POST',path,terms)).code,422);
 const signed={...terms,confirmMonthlyQuotaCents:216700,confirmCommissionBps:900};
 assert.equal((await h.request('POST',path,signed)).code,201);
 assert.equal((await h.request('POST',path,signed)).code,200);
 assert.equal((await h.terms()).code,422);
 for(let i=0;i<6;i++)assert.equal((await h.credit(h.addPaid('v2sale'+i))).code,201);
 const v=await h.request('GET','/api/sbc/sales/compensation/me',{},h.alice,{}, {month:'2026-10'});
 assert.equal(v.payload.commissionCents,12960);
 assert.equal(v.payload.quotaCents,216700);assert.equal(v.payload.tier,'standard_v2');
 const draft=await h.close();assert.equal(draft.code,200);
 assert.equal(draft.payload.statement.commissionCents,12960);
 assert.equal((await h.transition('approve')).code,200);
 assert.equal((await h.transition('paid','EXT_V2_001')).code,200);
 assert.equal(h.fake.state().statements.get(key(1,'alice','2026-10')).tier,'standard_v2');
});

test('closed reconciled statement permits one owner-approved award, no duplicate or peer visibility, and rejects late chargeback',async()=>{
 const h=appFixture();
 const terms={managerId:'alice',month:'2026-10',tier:'standard_v2',agreementReference:'SIGNED_NEW_V2_AGREEMENT',confirm:'SIGNED_AGREEMENT_CONFIRMED',confirmMonthlyQuotaCents:216700,confirmCommissionBps:900};
 assert.equal((await h.request('POST','/api/owner/sales-command/terms',terms)).code,201);
 const orders=Array.from({length:6},(_,i)=>h.addPaid('award'+i));
 for(const o of orders)assert.equal((await h.credit(o)).code,201);
 const base={managerId:'alice',month:'2026-10',weekStart:'2026-10-12',ledgerComplete:true,qualityReviewed:true,qualityPassed:true,awardCode:'CERTIFIED_CLOSER',confirm:'OWNER_CONFIRMED_NONFINANCIAL_AWARD'};
 const route='/api/owner/sales-command/workforce/awards';
 assert.equal((await h.request('POST',route,base)).code,422);
 assert.equal((await h.close()).code,200);
 const preview=await h.request('POST','/api/owner/sales-command/workforce/recognition',base);
 assert.equal(preview.code,200);assert(preview.payload.result.eligibleForOwnerReview.includes('CERTIFIED_CLOSER'));
 const award=await h.request('POST',route,base);
 assert.equal(award.code,201,JSON.stringify(award));assert.equal(award.payload.compensationChanged,false);
 assert.equal((await h.request('POST',route,base)).code,409);
 const history=await h.request('GET','/api/sbc/sales/workforce/awards/me',{},h.alice,{}, {managerId:'bob'});
 assert.equal(history.code,200);assert.equal(history.payload.awards.length,1);assert.equal(history.payload.awards[0].awarded_by,undefined);
 const peer=await h.request('GET','/api/sbc/sales/workforce/awards/me',{},h.db.users[1]);
 assert.equal(peer.code,200);assert.equal(peer.payload.awards.length,0);
 orders[0].paymentStatus='CHARGEBACK';
 assert.equal((await h.request('POST',route,{...base,awardCode:'ELITE'})).code,409);
 assert.equal(h.fake.state().awards.size,1);
 assert.equal(h.fake.state().audit.filter(a=>a.action==='NONFINANCIAL_AWARD_RECORDED').length,1);
});

test('duplicate captured payment identity is blocked before commission credit',async()=>{
 const h=appFixture(),a=h.addPaid('duplicate-a'),b=h.addPaid('duplicate-b');
 b.squarePaymentId=a.squarePaymentId;
 assert.notEqual((await h.credit(a)).code,201);
 assert.notEqual((await h.credit(b)).code,201);
 assert.equal(h.fake.state().credits.size,0);
});
test('Smart Checkout cannot credit a different representative after account reassignment',async()=>{
 const h=appFixture(),a=h.addPaid('smart',{assigned:'alice'});
 a.salesRepId='bob';a.notes=JSON.stringify({smartCheckoutOwnerApproved:true,salesRepId:'bob'});
 assert.notEqual((await h.credit(a,'alice')).code,201);
 assert.equal(h.fake.state().credits.size,0);
});
test('legacy commission mutation rejects account-manager approvals through both endpoints',()=>{
 const guard=require('../enterprise/sbc-commission-authority.cjs');
 const users=[{id:'alice',tenantId:1,role:'account_manager'},{id:'caller',tenantId:1,role:'caller'}];
 assert.equal(guard.usesSalesCommand({salesRepId:'alice',tenantId:1},users),true);
 assert.equal(guard.usesSalesCommand({employeeId:'alice',tenantId:1},users),true);
 assert.equal(guard.usesSalesCommand({notes:'{"smartCheckoutOwnerApproved":true}'},[]),true);
 assert.equal(guard.usesSalesCommand({salesRepId:'caller',tenantId:1},users),false);
 const fs=require('node:fs'),path=require('node:path'),server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 assert.match(server,/if\(SBC_COMMISSION_AUTHORITY\.usesSalesCommand\(sale,db\.users\)\)return null/);
 assert.equal((server.match(/SBC_COMMISSION_AUTHORITY\.usesSalesCommand\(x,db\.users\)/g)||[]).length,2);
});

test('owner-closed captured sale is recorded separately, direct credit requires signed agreement evidence',async()=>{
 const h=appFixture(),order=h.addPaid('owner-closed'),path='/api/owner/sales-command/closure-attribution';
 const body={managerId:'alice',orderId:order.id,actualCloser:'OWNER_CLOSED',closureEvidence:'Owner personally closed this order.',confirm:'OWNER_ATTESTED_ACTUAL_CLOSER'};
 const result=await h.request('POST',path,body);
 assert.equal(result.code,201,JSON.stringify(result));assert.equal(result.payload.commissionAwarded,false);
 assert.equal(h.fake.state().credits.size,0);
 assert.equal((await h.request('POST',path,body)).code,200);
 assert.notEqual((await h.request('POST',path,{...body,actualCloser:'MANAGER_CLOSED'})).code,201);
 const blocked=await h.credit(order);assert.notEqual(blocked.code,201);assert.equal(h.fake.state().credits.size,0);
 const approved=await h.request('POST','/api/owner/sales-command/credits',{managerId:'alice',orderId:order.id,source:'NEW_CUSTOMER',directCostCents:16000,laborCents:0,processingCents:0,refundCents:0,costEvidence:'Vendor invoice reference',confirm:'OWNER_VERIFIED_CAPTURE_AND_COSTS',closerTermsConfirmation:'SIGNED_TERMS_SUPPORT_MANAGER_CREDIT',closerTermsEvidence:'Owner reviewed signed clause 4.'});
 assert.equal(approved.code,201,JSON.stringify(approved));assert.equal(h.fake.state().credits.size,1);
 assert.equal(h.fake.state().audit.filter(a=>a.action==='ACTUAL_SALE_CLOSER_ATTESTED').length,1);
});
