'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {advance}=require('../enterprise/sbc-officebox-sync-checkpoint.cjs');
const scanId='a'.repeat(32),other='b'.repeat(32),start=1797094800000;
function fixture(){
 let state=null,now=start,calls=0,allowed=true,fail=false,block=null;
 const store={async change(fn){const next=fn(structuredClone(state));state=structuredClone(next.state);return structuredClone(next.value);}};
 const audit=async({cursor,limit})=>{
  calls++;assert.equal(limit,10);
  if(block)await block;
  if(fail)throw Error('network failure');
  return {schema:1,examined:cursor?1:10,excluded:0,activated:cursor?1:8,pending:cursor?0:1,expired:0,held:cursor?0:1,externalCalls:cursor?1:10,completePage:!!cursor,nextCursor:cursor?null:'order_010',checkedAt:new Date(now).toISOString(),readOnly:true,inventoryVerified:false,entitlementsVerified:false,paymentProviderVerified:false,productionCertified:false,activationCreated:false};
 };
 const opts={store,audit,tenant:7,clock:()=>now,canRead:()=>allowed,scanId,page:0};
 return {opts,state:()=>state,calls:()=>calls,advance:ms=>now+=ms,fail:()=>fail=true,recover:()=>fail=false,close:()=>allowed=false,block:p=>block=p};
}
test('completed pages resume by stored cursor and replay without remote calls',async()=>{
 const f=fixture(),first=await advance(f.opts);
 assert.equal(first.pagesCompleted,1);assert.equal(first.totals.examined,10);assert.equal(first.state,'READY');
 assert.equal((await advance(f.opts)).replayed,true);assert.equal(f.calls(),1);
 await assert.rejects(advance({...f.opts,page:1}),/SYNC_CHECKPOINT_RATE_LIMIT/);
 f.advance(60000);const last=await advance({...f.opts,page:1});
 assert.equal(last.state,'COMPLETE');assert.equal(last.totals.examined,11);assert.equal(last.totals.held,1);assert.equal(last.inventoryVerified,false);assert.equal(last.entitlementsVerified,false);
 assert.equal((await advance({...f.opts,page:1})).replayed,true);assert.equal(f.calls(),2);
});
test('failed page is recoverable after lease expires without double counting',async()=>{
 const f=fixture();f.fail();await assert.rejects(advance(f.opts),/network failure/);
 assert.equal(f.state().pagesCompleted,0);assert.equal(f.state().state,'RUNNING');
 f.recover();await assert.rejects(advance(f.opts),/SYNC_CHECKPOINT_BUSY/);
 f.advance(120001);const result=await advance(f.opts);assert.equal(result.totals.examined,10);assert.equal(result.pagesCompleted,1);assert.equal(f.calls(),2);
});
test('concurrent calls and replacement scan cannot advance while leased',async()=>{
 const f=fixture();let release;f.block(new Promise(r=>release=r));const first=advance(f.opts);await Promise.resolve();await Promise.resolve();
 await assert.rejects(advance(f.opts),/SYNC_CHECKPOINT_BUSY/);
 await assert.rejects(advance({...f.opts,scanId:other}),/SYNC_CHECKPOINT_ACTIVE/);
 release();await first;assert.equal(f.calls(),1);
});
test('writer closure and malformed page cannot certify or advance checkpoint',async()=>{
 const f=fixture();f.close();await assert.rejects(advance(f.opts),/SYNC_GATE_CLOSED/);assert.equal(f.calls(),0);
 const g=fixture();await assert.rejects(advance({...g.opts,audit:async()=>({schema:1,examined:1,inventoryVerified:true})}),/SYNC_CHECKPOINT_EVIDENCE_UNVERIFIED/);assert.equal(g.state().pagesCompleted,0);
});

test('stale unfinished scan can be explicitly replaced by a new page-zero scan, never silently resumed',async()=>{
 const f=fixture();await advance(f.opts);f.advance(86400001);
 await assert.rejects(advance({...f.opts,page:1}),/SYNC_CHECKPOINT_STALE/);
 await assert.rejects(advance({...f.opts,scanId:other,page:1}),/SYNC_CHECKPOINT_PAGE_CONFLICT/);
 const n=await advance({...f.opts,scanId:other,page:0});
 assert.equal(n.scanId,other);assert.equal(n.pagesCompleted,1);assert.equal(n.totals.examined,10);
});
test('late result from expired claim cannot overwrite newer fenced result',async()=>{
 const f=fixture();let release;f.block(new Promise(r=>release=r));const first=advance(f.opts);await Promise.resolve();await Promise.resolve();
 f.advance(120001);f.block(null);const newResult=await advance(f.opts);
 release();await assert.rejects(first,/SYNC_CHECKPOINT_LEASE_LOST/);
 assert.equal(newResult.pagesCompleted,1);assert.equal(f.state().totals.examined,10);
});

test('checkpoint route requires corporate owner, writer and opt-in and uses trusted server configuration',async()=>{
 const {register}=require('../routes/sbc-autonomy360-v1.cjs');
 const routes=new Map(),auth=()=>{},ownerOnly=()=>{},pool={};let enabled=false,allowed=true,called=0;
 register({get:(p,...h)=>routes.set('GET '+p,h),post:(p,...h)=>routes.set('POST '+p,h)},{auth,ownerOnly,tenantOf:r=>r.tenant,corporateTenant:7,getPool:()=>pool,canWrite:()=>allowed,backgroundRuntime:false,officeBoxAuditEnabled:()=>enabled,officeBoxCheckpoint:async o=>{called++;assert.equal(o.tenant,7);assert.equal(o.scanId,scanId);assert.equal(o.page,0);assert.notEqual(o.origin,'https://attacker.test');assert.equal(o.canRead(),true);return {state:'READY',pagesCompleted:1};}});
 const handlers=routes.get('POST /api/owner/autonomy360/officebox-sync-checkpoint');assert.equal(handlers[0],auth);assert.equal(handlers[1],ownerOnly);
 const call=async(tenant=7,user={role:'owner',active:true},body={scanId,page:0,origin:'https://attacker.test'})=>{let status=200,data;await handlers[2]({tenant,user,body},{setHeader(){},status(n){status=n;return this;},json(d){data=d;return this;}});return {status,data};};
 assert.equal((await call(8)).status,403);assert.equal((await call(7,{role:'staff'})).status,403);assert.equal((await call()).status,423);
 enabled=true;assert.equal((await call(7,undefined,{scanId:'bad',page:0})).status,422);
 assert.equal((await call()).status,200);assert.equal(called,1);
 allowed=false;assert.equal((await call()).status,423);assert.equal(called,1);
});
