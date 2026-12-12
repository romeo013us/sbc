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

test('owner route is opt-in, corporate scoped and refuses concurrent or excessive requests',async()=>{
 const {register}=require('../routes/sbc-autonomy360-v1.cjs');
 const routes=new Map(),auth=()=>{},ownerOnly=()=>{};
 const app={get:(p,...h)=>routes.set('GET '+p,h),post:(p,...h)=>routes.set('POST '+p,h)};
 let enabled=false,atMs=at,allowed=true,resolve,started=0;
 const pool={};
 register(app,{auth,ownerOnly,tenantOf:req=>req.tenant,corporateTenant:7,getPool:()=>pool,canWrite:()=>allowed,backgroundRuntime:false,clock:()=>atMs,officeBoxAuditEnabled:()=>enabled,officeBoxAudit:async(opts)=>{started++;assert.equal(opts.tenant,7);assert.equal(opts.limit,10);await new Promise(r=>resolve=r);return {readOnly:true,held:0};}});
 const handlers=routes.get('POST /api/owner/autonomy360/officebox-sync-audit');assert.equal(handlers[0],auth);assert.equal(handlers[1],ownerOnly);
 const call=async(tenant=7,user={role:'owner',active:true},body={})=>{let code=200,data;await handlers[2]({tenant,user,body},{setHeader(){},status(n){code=n;return this;},json(d){data=d;return this;}});return {code,data};};
 assert.equal((await call(8)).code,403);assert.equal((await call(7,{role:'staff'})).code,403);assert.equal((await call()).code,423);
 enabled=true;const p=call();await Promise.resolve();assert.equal(started,1);assert.equal((await call()).code,429);resolve();assert.equal((await p).code,200);
 assert.equal((await call()).code,429);atMs+=60000;allowed=false;assert.equal((await call()).code,423);assert.equal(started,1);
});

test('optional entitlement readback verifies nonce and stored evidence without claiming provider truth',async()=>{
 const f=fixture([row('order_001'),row('order_002'),row('order_003'),row('order_004')],b=>{
  assert.equal(b.entitlementProbe,'readback-v1');assert.match(b.entitlementNonce,/^[a-f0-9]{24}$/);
  const evidence={schema:'sbc.office-box.entitlement-readback.v1',nonce:b.entitlementNonce,state:'STORED_ACTIVE',storedEvidenceVerified:true,providerLiveVerified:false,accessPolicyAllowsWrite:true,verifiedAt:'2026-12-01T00:00:00.000Z'};
  if(b.orderId==='order_001')return ack(b,{entitlementReadback:evidence});
  if(b.orderId==='order_002')return ack(b,{entitlementReadback:{...evidence,state:'STORED_PERIOD_EXPIRED',accessPolicyAllowsWrite:false}});
  if(b.orderId==='order_003')return ack(b,{entitlementReadback:{...evidence,nonce:'wrong'}});
  return ack(b);
 });
 const r=await audit({...f,entitlementReadback:true});
 assert.equal(r.activated,4);assert.deepEqual(r.entitlementReadback,{requested:true,storedActive:1,storedInactive:0,storedPeriodExpired:1,reviewRequired:2,providerLiveVerified:false});
 assert.equal(r.entitlementsVerified,false);assert.equal(r.externalCalls,4);assert.equal(r.held,0);
});
test('legacy activation audit does not request or trust optional entitlement data',async()=>{
 const f=fixture([row('order_001')],b=>{assert.equal(b.entitlementProbe,undefined);return ack(b,{entitlementReadback:{providerLiveVerified:true}});});
 const r=await audit(f);assert.equal(r.entitlementReadback,undefined);assert.equal(r.entitlementsVerified,false);
});
