'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {identity,receiptDecision,retryDelay,runReadback}=require('../enterprise/sbc-autonomy-ledger-v1.cjs');
const job={tenantId:7,day:'2026-12-07',platform:'facebook',slot:'09',providerId:'1473280249199334_123'};
test('identity includes tenant and provider and rejects invalid input',()=>{assert.notEqual(identity(job),identity({...job,tenantId:8}));assert.notEqual(identity(job),identity({...job,providerId:'1473280249199334_124'}));assert.throws(()=>identity({...job,day:'2026-02-30'}));});
test('receipt must match exact tenant, slot and provider with persisted proof',()=>{const row={tenant_id:7,day_et:job.day,platform:job.platform,slot:job.slot,provider_id:job.providerId,verified_at:'2026-12-07T15:00:00Z',published_at:'2026-12-07T14:39:00Z',permalink:'https://www.facebook.com/example'};assert.equal(receiptDecision(job,row).status,'VERIFIED');assert.equal(receiptDecision(job,{...row,tenant_id:8}).status,'RECONCILE');assert.equal(receiptDecision(job,{...row,verified_at:null}).status,'RETRY');assert.equal(receiptDecision(job,null).status,'RECONCILE');});
test('retry delay increases and is capped',()=>{assert.equal(retryDelay(1),60);assert.equal(retryDelay(99),3600);});
test('worker records only matched evidence and requires current lease',async()=>{let finished;const store={readReceipt:async()=>null,finish:async(j,d)=>{finished=d;return false;}};const r=await runReadback({...job,attempt:1,lease:'fixture'},store);assert.equal(finished.status,'RECONCILE');assert.equal(r.status,'LEASE_LOST');});
test('unavailable readback retries then dead letters without external mutation',async()=>{const store={readReceipt:async()=>{throw Error('network');},finish:async(j,d)=>true};assert.equal((await runReadback({...job,attempt:1,lease:'fixture'},store)).status,'RETRY');assert.equal((await runReadback({...job,attempt:8,lease:'fixture'},store)).status,'DEAD_LETTER');});

test('late canonical proof can resolve a terminal receipt without republishing',async()=>{
 const {recoverLateProof}=require('../enterprise/sbc-autonomy-ledger-v1.cjs');
 const row={tenant_id:7,day_et:job.day,platform:job.platform,slot:job.slot,provider_id:job.providerId,verified_at:'2026-12-07T15:00:00Z',published_at:'2026-12-07T14:39:00Z',permalink:'https://www.facebook.com/example'};
 let finished=0;const store={readReceipt:async()=>row,finishTerminal:async(j,d)=>{finished++;assert.equal(d.status,'VERIFIED');return true;}};
 assert.equal(await recoverLateProof(job,store),true);assert.equal(finished,1);
 store.readReceipt=async()=>({...row,provider_id:'different'});
 assert.equal(await recoverLateProof(job,store),false);assert.equal(finished,1);
 store.readReceipt=async()=>({...row,verified_at:null});assert.equal(await recoverLateProof(job,store),false);assert.equal(finished,1);
});


test('marketing backlog reads all outstanding tenant-owned marketing jobs, not just current-day receipts',async()=>{
 const {createStore}=require('../enterprise/sbc-autonomy-ledger-v1.cjs');
 const pool={query:async(sql,args)=>{assert.deepEqual(args,[7]);assert.match(sql,/tenant_id=\?/);assert.match(sql,/action='MARKETING_RECEIPT'/);assert.doesNotMatch(sql,/day_et=\?/);return [[{status:'DEAD_LETTER',count:'3'},{status:'QUEUED',count:2}]];}};
 assert.deepEqual(await createStore(pool).backlog(7),{DEAD_LETTER:3,QUEUED:2});
});
