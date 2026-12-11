'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const policy=require('../enterprise/sbc-package-renewals-v20261115.cjs');
const register=require('../routes/sbc-renewal-center.cjs').register;
const square={tenantId:7,id:'order_001',customerId:'cust_001',product:'SBC Business Basic',squareOrderId:'sqord_12345',squarePaymentId:'sqp_12345',squarePaymentStatus:'COMPLETED',squarePaymentCompletedAt:'2026-11-01T12:00:00Z'};
const customer={id:'cust_001',tenantId:7,businessName:'Client A',email:'client@example.test'};
function fixture(){
 const calls=[];const db={orders:[square],customers:[customer]};let rows=[];
 const pool={async getConnection(){return {async beginTransaction(){},async commit(){},async rollback(){},release(){},async query(sql,params){
 calls.push([sql,params]);
 if(sql.includes('FROM sbc_orders'))return [[square]];
 if(sql.includes('FROM sbc_customers'))return [[customer]];
 if(sql.startsWith('SELECT')&&sql.includes('FROM sbc_renewals'))return [params?.length===2?rows.filter(r=>r.tenant_id===params[0]&&r.id===params[1]):rows.filter(r=>r.tenant_id===params[0])];
 if(sql.includes('INSERT INTO sbc_renewals')){rows.push({tenant_id:params[10],id:params[0],customer_id:params[1],customer_name:params[2],service:params[3],due_date:params[4],amount:params[5],status:params[6],notes:params[7],created_at:params[8],updated_at:params[9]});return [{affectedRows:1}]}
 if(sql.startsWith('UPDATE sbc_renewals')){const r=rows.find(x=>x.tenant_id===params[3]&&x.id===params[4]);if(r){r.notes=params[0];r.status=params[1];r.updated_at=params[2];return [{affectedRows:1}]}return [{affectedRows:0}]}
 throw Error('Unexpected SQL: '+sql);
 }}},async query(sql,params){return (await this.getConnection()).query(sql,params)}};
 const app={get(p,...h){this[p]=h.at(-1)},post(p,...h){this[p]=h.at(-1)}};
 register(app,{auth:()=>{},getContext:()=>({db,mysqlPool:pool,recoveryRequired:()=>false}),tenantForRead:req=>req.tenantId});
 async function call(path,{body={},query={},role='owner',tenantId=7}={}){
  const res={statusCode:200,status(n){this.statusCode=n;return this},setHeader(){},json(x){this.data=x;return this}};
  await app[path]({body,query,user:{role},tenantId},res);return res;
 }
 return {db,rows,calls,call};
}
const body={customerId:'cust_001',orderId:'order_001',packageCode:'basic',service:'security',securitySelected:true,
 activatedOn:'2026-11-01',providerExpiresOn:'2027-11-01',providerReference:'GD-activation-2026',
 customerAcknowledgementEvidence:'Signed customer agreement and disclosure on 2026-11-01',
 providerAutoRenewState:'DISABLED',customerAcknowledgedTerms:true,activationProofConfirmed:true,ownerApproved:true};
test('owner-approved security pricing and first-year inclusion',()=>{
 assert.equal(policy.offer('starter').securityAnnualCents,12900);
 assert.equal(policy.offer('basic').securityAnnualCents,7900);
 assert.equal(policy.offer('basic').cards,100);
 assert.equal(policy.securityTerms('essentials').firstYearIncluded,true);
 assert.equal(policy.securityTerms('complete').customerYearTwoSecurityCents,null);
 assert.deepEqual(policy.REMIND_DAYS,[90,60,30,14,7,1]);
});
test('owner role and authenticated tenant enforced',async()=>{
 const f=fixture();assert.equal((await f.call('/api/owner/renewals/enroll',{body,role:'caller'})).statusCode,403);
 assert.equal((await f.call('/api/owner/renewals/enroll',{body,tenantId:8})).statusCode,422);
 assert.equal(f.rows.length,0);
});
test('requires Square payment evidence and customer approval evidence',async()=>{
 const f=fixture();assert.equal((await f.call('/api/owner/renewals/enroll',{body:{...body,customerAcknowledgedTerms:false}})).statusCode,422);
 f.db.orders=[{...square,squarePaymentId:''}];assert.equal((await f.call('/api/owner/renewals/enroll',{body})).statusCode,422);
 assert.equal(f.rows.length,0);
});
test('registration writes once and is fully idempotent',async()=>{
 const f=fixture();const r=await f.call('/api/owner/renewals/enroll',{body});assert.equal(r.statusCode,201,JSON.stringify(r.data));
 assert.equal(r.data.renewal.amount,79);
 const second=await f.call('/api/owner/renewals/enroll',{body});assert.equal(second.statusCode,200);assert.equal(second.data.idempotent,true);
 assert.equal(f.rows.length,1);
 const list=await f.call('/api/owner/renewals/overview');assert.equal(list.statusCode,200);assert.equal(list.data.renewals.length,1);
 assert.equal(list.data.renewals[0].automaticCharge,false);
});
test('manual contact record is idempotent and does not send',async()=>{
 const f=fixture();const reg=await f.call('/api/owner/renewals/enroll',{body});const renewalId=reg.data.renewal.id;
 assert.equal((await f.call('/api/owner/renewals/contact',{role:'caller',body:{renewalId,channel:'phone',outcome:'CONTACTED',note:'Discussed renewal'}})).statusCode,403);
 const contact={renewalId,channel:'phone',outcome:'CONTACTED',note:'Confirmed discussion and follow-up',clientRequestId:'outreach-event-001'};
 const one=await f.call('/api/owner/renewals/contact',{body:contact});assert.equal(one.statusCode,200,JSON.stringify(one.data));
 const replay=await f.call('/api/owner/renewals/contact',{body:contact});assert.equal(replay.data.idempotent,true);
 assert.equal(f.calls.filter(x=>x[0].startsWith('UPDATE sbc_renewals')).length,1);
});

test('a repeated enrollment with altered provider evidence is a conflict, not idempotent success',async()=>{
 const f=fixture();
 assert.equal((await f.call('/api/owner/renewals/enroll',{body})).statusCode,201);
 for(const patch of [{providerReference:'other-provider-reference'},{providerExpiresOn:'2027-12-01'},{providerAutoRenewState:'ENABLED'},{packageCode:'starter'},{customerAcknowledgementEvidence:'Different signed acknowledgement'}]){
  const r=await f.call('/api/owner/renewals/enroll',{body:{...body,...patch}});
  assert.equal(r.statusCode,409,JSON.stringify(r.data));
  assert.equal(r.data.code,'RENEWAL_ENROLLMENT_CONFLICT');
 }
 assert.equal(f.rows.length,1);
 assert.equal((await f.call('/api/owner/renewals/enroll',{body})).data.idempotent,true);
});
test('contact request IDs cannot be reused with changed notes or outcome',async()=>{
 const f=fixture(),r=await f.call('/api/owner/renewals/enroll',{body}),renewalId=r.data.renewal.id;
 const contact={renewalId,channel:'phone',outcome:'CONTACTED',note:'Discussed renewal terms',clientRequestId:'outreach-event-001'};
 assert.equal((await f.call('/api/owner/renewals/contact',{body:contact})).statusCode,200);
 for(const patch of [{note:'Different customer discussion'},{outcome:'DECLINED'},{channel:'email'}]){
  const result=await f.call('/api/owner/renewals/contact',{body:{...contact,...patch}});
  assert.equal(result.statusCode,409);assert.equal(result.data.code,'RENEWAL_CONTACT_REPLAY_CONFLICT');
 }
 assert.equal(f.calls.filter(x=>x[0].startsWith('UPDATE sbc_renewals')).length,1);
});
test('closed renewals cannot be reopened through follow-up and are excluded from due counts',async()=>{
 const f=fixture(),r=await f.call('/api/owner/renewals/enroll',{body}),renewalId=r.data.renewal.id;
 f.rows[0].due_date='2020-01-01';
 for(const status of ['Paid','Cancelled','Canceled','Declined','Renewed','Closed','Deleted','Archived']){
  f.rows[0].status=status;
  const result=await f.call('/api/owner/renewals/contact',{body:{renewalId,channel:'phone',outcome:'CONTACTED',note:'Discussed renewal terms',clientRequestId:'outreach-event-002'}});
  assert.equal(result.statusCode,409);assert.equal(result.data.code,'RENEWAL_CLOSED');
  const overview=await f.call('/api/owner/renewals/overview');
  assert.equal(overview.data.dueCount,0);assert.equal(overview.data.renewals[0].closed,true);
  assert.equal(f.rows[0].status,status);
 }
 assert.equal(f.calls.filter(x=>x[0].startsWith('UPDATE sbc_renewals')).length,0);
});
test('renewal evidence and quote amount remain separate; arbitrary metadata is not proof',async()=>{
 const f=fixture(),r=await f.call('/api/owner/renewals/enroll',{body});
 assert.equal(r.data.renewal.amount,79);
 assert.equal(r.data.renewal.amountVerifiedForRenewal,false);
 const show=require('../routes/sbc-renewal-center.cjs').show;
 const row=show({id:'legacy',service:'hosting',notes:'{"sbcRenewal":{"kind":"unknown"}}',due_date:'2026-11-25'},'2026-11-24');
 assert.equal(row.verification,'LEGACY_NEEDS_RECONCILIATION');
 assert.equal(row.amountVerifiedForRenewal,false);
});
test('policy requires literal approvals and excludes all closed renewals',()=>{
 const input={tenantId:7,customerId:'cust_001',orderId:'order_001',service:'hosting',packageCode:'basic',activatedOn:'2026-11-01',providerExpiresOn:'2027-11-01',providerReference:'ref-123',paymentProofConfirmed:true,activationProofConfirmed:true,customerAcknowledgedTerms:true,ownerApproved:true};
 assert.throws(()=>policy.calcRenewal({...input,ownerApproved:'true'}),/APPROVAL_REQUIRED/);
 const records=['Paid','Canceled','Renewed','Closed','Deleted','Archived','Upcoming'].map((status,i)=>({id:String(i),status,tenantId:7,customerId:'c',expiresOn:'2026-12-01'}));
 assert.deepEqual(policy.previewQueue(records,{today:'2026-11-24',tenantId:7}).map(x=>x.status),['Upcoming']);
});

test('renewal summary separates recorded expiry, reconciliation and quote uncertainty without disclosing records',async()=>{
 const {summarizeRenewals}=require('../routes/sbc-renewal-center.cjs');
 const meta={sbcRenewal:{kind:'SBC_RENEWAL_V1',source:'SBC_OWNER_VERIFIED_ACTIVATION',orderId:'private_order',providerReference:'private_ref',providerAutoRenewState:'UNKNOWN',amountVerifiedForRenewal:false}};
 const row=(id,date,status='Upcoming',notes=JSON.stringify(meta))=>({id,customer_id:'private_customer',due_date:date,status,notes,amount:79});
 const rows=[row('a','2026-12-10'),row('b','2026-12-11'),row('c','2026-12-18'),row('d','2027-01-10'),row('e','2027-03-11'),row('f','2026-12-11','Paid'),row('g','2026-12-12','Upcoming','{}'),row('h','2026-02-30')];
 const summary=summarizeRenewals(rows,'2026-12-11');
 assert.equal(summary.recordCount,8);assert.equal(summary.openCount,7);assert.equal(summary.overdue,1);assert.equal(summary.dueToday,1);assert.equal(summary.dueNext7,1);assert.equal(summary.dueNext30,1);assert.equal(summary.dueNext90,1);assert.equal(summary.needsReconciliation,2);assert.equal(summary.providerAutoRenewUnknown,5);assert.equal(summary.amountUnverified,5);
 assert.equal(summary.coverage,'COMPLETE_WINDOW');assert.equal(summarizeRenewals(Array.from({length:1000},(_,i)=>row('x'+i,'2026-12-11')),'2026-12-11').coverage,'LIMIT_REACHED');
 assert.doesNotMatch(JSON.stringify(summary),/private_|79/);
 const f=fixture();await f.call('/api/owner/renewals/enroll',{body});const r=await f.call('/api/owner/renewals/overview',{query:{summary:'1'}});
 assert.equal(r.statusCode,200);assert.equal(r.data.summary.recordCount,1);assert.equal(r.data.renewals,undefined);assert.equal((await f.call('/api/owner/renewals/overview',{query:{summary:'1'},role:'caller'})).statusCode,403);assert.equal((await f.call('/api/owner/renewals/overview',{query:{summary:'1'},tenantId:8})).data.summary.recordCount,0);
});

test('deleted and archived renewals cannot inflate owner growth priorities',()=>{
 const {summarizeRenewals}=require('../routes/sbc-renewal-center.cjs');
 const notes=JSON.stringify({sbcRenewal:{kind:'SBC_RENEWAL_V1',source:'SBC_OWNER_VERIFIED_ACTIVATION',orderId:'order',providerReference:'ref'}});
 const summary=summarizeRenewals(['Deleted','Archived','Upcoming'].map((status,i)=>({id:String(i),customer_id:'c',due_date:'2026-12-10',status,notes})),'2026-12-11');
 assert.equal(summary.recordCount,3);assert.equal(summary.openCount,1);assert.equal(summary.overdue,1);assert.equal(summary.needsReconciliation,0);
});
