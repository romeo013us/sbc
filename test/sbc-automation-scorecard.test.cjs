'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const score=require('../enterprise/sbc-automation-scorecard.cjs');
const review=require('../enterprise/sbc-automation-review.cjs');
const ui=require('../browser_public/sbc-owner-executive-360-v1.js');
const {register}=require('../routes/sbc-autonomy360-v1.cjs');
const now=Date.parse('2026-12-11T18:30:00Z');
const customer=(id,tenantId=1)=>({id,tenantId});
const message=(customerId,age,body,senderType='customer')=>({customerId,body,senderType,createdAt:new Date(now-age*60000).toISOString()});
const db={customers:[customer('a'),customer('b'),customer('c'),customer('d'),customer('foreign',2)],
 customerMessages:[message('a',31,'private billing question'),message('a',3,'follow up'),message('b',47,'website down'),
  message('b',31,'answered','staff'),message('b',2,'hosting'),message('c',31,'ssl issue'),message('d',30,'question'),
  message('foreign',90,'invoice'),{...message('d',95,'invoice'),tenantId:2}]};
const row={queued:0,running:0,retries:'1',failed:0,held:'2',expired:0,overdue:0,unknownState:0,pending:0,logged:1,stale:2,
 roleInbox:3,checkContact:1,stalled:0,unread:2,actionRequired:1};
function fixture(overrides={}){
 const calls=[];
 return {calls,async query(sql,values){
  calls.push({sql,values});
  if(sql.includes('INFORMATION_SCHEMA'))return [[]];
  if(sql.includes('@@SESSION'))return [[{modes:'NO_ENGINE_SUBSTITUTION,STRICT_TRANS_TABLES'}]];
  return [[{...row,...overrides}]];
 }};
}
const observed=async(pool,extra={})=>({ok:true,...await score.read({pool,tenant:1,db,now,writerReady:true,heartbeat:'FRESH',...extra})});
test('support counts the oldest unresolved request once per tenant account and honors the 30-minute boundary',()=>{
 assert.deepEqual(review.supportSummary(db,1,now),{overdue:2,billing:1,technical:1,other:0});
 assert.equal(review.supportSummary({...db,customerMessages:[message('b',-1,'wrong clock')]},1,now),null);
 assert.equal(review.supportSummary({},1,now),null);
 assert.equal(review.supportDepartment('Please cancel this service'),'Billing');
 assert.equal(review.supportDepartment('Check my SSL'),'Technical Support');
 assert.equal(review.supportDepartment('Where is it?'),'Customer Support');
});
test('ten targets and aggregate owner evidence never imply a verified production rating',async()=>{
 const pool=fixture(),r=await observed(pool);
 assert.equal(r.targets.length,10);
 assert.equal(r.targetAverage,9.88);
 assert.equal(r.productionCertified,false);
 assert.equal(r.coverageComplete,false);
 assert.equal(r.score,null);
 assert.equal(r.checks.schema,false);
 assert.equal(r.checks.strict,true);
 assert.equal(r.billing.held,2);
 assert.equal(r.state,'REVIEW');
 assert.doesNotMatch(JSON.stringify(r),/private billing|website down|foreign/);
 for(const {sql,values} of pool.calls){
  assert.match(sql,/^SELECT/);
  if(!sql.includes('INFORMATION_SCHEMA')&&!sql.includes('@@SESSION')){
   assert.match(sql,/tenant_id=\?/);assert.deepEqual(values,[1]);
  }
 }
 await assert.rejects(observed(pool,{tenant:0}),/INVALID_EVIDENCE_SCOPE/);
 const model=ui.model({program:r},now);
 assert.equal(model.program.label,'Review needed');
 assert.ok(model.actions.some(a=>a.key==='billing-jobs'));
 assert.ok(model.actions.some(a=>a.key==='portal-overdue'&&a.route==='tasks'));
 assert.ok(model.actions.some(a=>a.key==='stale-records'));
});
test('failed reads, malformed counts and absent portal sources stay unknown',async()=>{
 const r=await observed({async query(){throw Error('do not expose this database error');}},{db:null,writerReady:false});
 assert.equal(r.state,'INCOMPLETE');
 assert.equal(r.checks.writer,false);
 assert.equal(r.billing,null);assert.equal(r.support,null);
 assert.equal(ui.automationEvidence(r,now).label,'Evidence incomplete');
 assert.doesNotMatch(JSON.stringify(r),/database error/);
 for(const bad of [null,'',-1,1.9,Number.MAX_SAFE_INTEGER+1,'0 jobs']){
  assert.equal((await observed(fixture({queued:bad}))).billing,null);
 }
});
test('dashboard refuses stale, future, incorrectly totaled and self-certified claims',async()=>{
 const r=await observed(fixture());
 for(const patch of [{score:9.88},{productionCertified:true},{targetAverage:10},{coverageComplete:true},
  {observedAt:new Date(now-180001).toISOString()},{observedAt:new Date(now+6000).toISOString()},
  {support:{...r.support,overdue:0}},{billing:{...r.billing,expired:1}}]){
  assert.equal(ui.automationEvidence({...r,...patch},now),null);
 }
});
test('owner endpoint keeps both middleware, no-store, and a tenant fence before querying',async()=>{
 let route;
 const auth=()=>{},ownerOnly=()=>{},pool=fixture();
 register({get:(url,...handlers)=>{if(url.endsWith('/automation-200'))route=handlers;},post(){}},
  {auth,ownerOnly,tenantOf:req=>req.tenant,corporateTenant:1,getPool:()=>pool,getDb:()=>db,canWrite:()=>false,
   backgroundRuntime:false,clock:()=>now});
 assert.deepEqual(route.slice(0,-1),[auth,ownerOnly]);
 const res={setHeader(k,v){this[k]=v;},status(code){this.code=code;return this;},json(body){this.body=body;}};
 await route.at(-1)({tenant:2,query:{}},res);
 assert.equal(res.code,403);assert.equal(pool.calls.length,0);
 await route.at(-1)({tenant:1,query:{}},res);
 assert.equal(res['Cache-Control'],'no-store');
 assert.equal(res.body.ok,true);
 assert.equal(res.body.checks.writer,false);
 assert.equal(res.body.checks.worker,false);
});
test('generic inboxes are flagged and sorted behind personal contacts without changing eligibility',()=>{
 const r=require('../enterprise/sbc-nextday-candidate-readiness-v1.cjs');
 const lead=(id,email)=>({id,tenantId:1,email,businessName:'Fixture',phone:'3055550123',contactName:'Example',
  verificationStatus:'Verified',status:'Lead',source:'research'});
 const rows=[lead('generic','  SuPPort@business.test'),lead('direct','owner.name@business.test'),
  lead('robot','noreply@business.test'),{...lead('optout','named@business.test'),doNotCall:true}];
 const report=r.report(rows,1,new Set(),2);
 assert.equal(report.summary.sharedInbox,2);assert.equal(report.summary.suppressed,1);
 assert.deepEqual(report.candidates,[rows[1],rows[0]]);
 assert.equal(rows[0].id,'generic');
});
test('slow requests reduce non-urgent scan size while normal load and empty windows restore it',async()=>{
 let stamp=now;
 const slo=require('../enterprise/sbc-god-tier-slo-v600.js').createSLORegistry({clock:()=>stamp});
 const scan=async expected=>{
  const limits=[],topics=[];
  await review.discover({async query(sql,args){limits.push(args.at(-1));topics.push(args[1]);return [[]];}},1,()=>true,slo.backgroundPressure());
  assert.deepEqual(limits,[expected,expected,...Array(21).fill(expected===1?1:2)]);
  assert.equal(new Set(topics).size,23);
  assert.deepEqual(topics.slice(-3),['officebox.checkout.review','officebox.recurring.review','officebox.reversal.review']);
 };
 await scan(5);
 for(let i=0;i<19;i++)slo.recordApi(200,300);
 slo.recordApi(200,301);
 await scan(5);
 slo.recordApi(200,800);
 await scan(1);
 stamp+=120000;
 await scan(5);
 assert.equal(slo.snapshot().sampleCounts.api,21);
});
test('a record changed between discovery and row lock never schedules a stale alert',async()=>{
 let reads=0;
 const pool={query:async()=>[[{id:'changed',event_ref:'changed:2026-12-11'}]],getConnection:async()=>({
  beginTransaction:async()=>{},release(){},commit:async()=>{},rollback:async()=>{},
  async query(sql){assert.match(sql,/^SELECT .*FOR UPDATE$/);reads++;return [[]];}
 })};
 assert.equal(await review.discover(pool,1,()=>true),0);assert.equal(reads,23);
});

test('renewal candidate is rechecked against the exact due-date key under the write lock',async()=>{
 const calls=[];
 const pool={query:async()=>[[{id:'r1',event_ref:'r1:2026-12-18'}]],getConnection:async()=>({
  beginTransaction:async()=>{},release(){},commit:async()=>{},rollback:async()=>{},
  async query(sql,args){assert.match(sql,/BINARY CONCAT\(r\.id.*FOR UPDATE$/);assert.deepEqual(args,[1,'r1','r1:2026-12-18']);calls.push(sql);return [[]];}
 })};
 assert.equal(await review.discoverWave6(pool,1,()=>true),0);assert.equal(calls.length,2);
});
