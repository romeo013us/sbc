'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createRuntime}=require('../enterprise/sbc-autonomy-runtime-v1.cjs');
const fixture=()=>{let allowed=true,now=Date.parse('2026-12-08T01:00:00Z'),calls=[],pool={};const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>allowed,clock:()=>now,receiptStore:()=>({cycle:async(t,d)=>{calls.push(['receipt',t,d]);return {observedSlots:1,outcomes:['VERIFIED']};}}),assignments:async(p,t)=>{calls.push(['assignment',t]);return {processed:1,outcomes:{VERIFIED:1}};}});return {runtime,calls,close:()=>allowed=false,advance:ms=>now+=ms};};
test('automatic cycle reconciles current and previous Miami day and assignment events',async()=>{const {runtime,calls}=fixture();await runtime.tick();assert.deepEqual(calls,[['receipt',1,'2026-12-07'],['receipt',1,'2026-12-06'],['assignment',1]]);assert.equal(runtime.status().lastOutcome,'completed');assert.equal(runtime.status().lanes.assignments.processed,1);assert.equal(runtime.status().externalCalls,0);});
test('writer gate blocks all writes and exposes a blocked outcome',async()=>{const f=fixture();f.close();await f.runtime.tick();assert.deepEqual(f.calls,[]);assert.equal(f.runtime.status().lastOutcome,'blocked');});
test('one unavailable ledger does not suppress the independent assignment lane',async()=>{let ran=0;const pool={};const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,receiptStore:()=>({cycle:async()=>{throw Object.assign(Error('private db message'),{code:'ER_NO_SUCH_TABLE'});}}),assignments:async()=>{ran++;return {processed:0,outcomes:{}};}});await runtime.tick();assert.equal(ran,1);assert.equal(runtime.status().lastOutcome,'partial');assert.equal(runtime.status().lanes.receipts.status,'blocked');assert.doesNotMatch(JSON.stringify(runtime.status()),/private db message/);});
test('overlapping cycles do not run twice and a lost writer prevents next lane',async()=>{let allowed=true,release,ran=0;const pool={};const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>allowed,receiptStore:()=>({cycle:async()=>{ran++;await new Promise(r=>release=r);return {observedSlots:0,outcomes:[]};}}),assignments:async()=>{throw Error('must not run');}});const first=runtime.tick();await Promise.resolve();await runtime.tick();assert.equal(ran,1);allowed=false;release();await first;assert.equal(runtime.status().lastOutcome,'partial');assert.equal(runtime.status().lanes.assignments.status,'blocked');});
test('timer starts once, rearms after completion and stops cleanly',async()=>{const callbacks=new Map();let id=0;const pool={};const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),schedule:(fn)=>{callbacks.set(++id,fn);return id;},cancel:k=>callbacks.delete(k)});runtime.start();runtime.start();assert.equal(callbacks.size,1);const [k,fn]=[...callbacks][0];callbacks.delete(k);await fn();assert.equal(callbacks.size,1);runtime.stop();assert.equal(callbacks.size,0);assert.equal(runtime.status().mode,'disabled');});

test('verified paid-order recovery is an independent bounded lane after receipt and assignment checks',async()=>{
 let calls=[];const pool={};
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,receiptStore:()=>({cycle:async()=>{throw Error('receipt unavailable');}}),assignments:async()=>({processed:0,outcomes:{}}),delivery:async(t,opts)=>{calls.push([t,opts.limit]);return {created:1,eligible:1,held:0,remaining:0};}});
 await runtime.tick();assert.deepEqual(calls,[[1,20]]);assert.equal(runtime.status().lastOutcome,'partial');assert.equal(runtime.status().lanes.delivery.created,1);
});
test('paid-order lane never runs without writer and returns only bounded aggregate evidence',async()=>{
 let called=0;const runtime=createRuntime({tenant:1,getPool:()=>({}),canWrite:()=>false,delivery:async()=>{called++;return {created:1};}});
 await runtime.tick();assert.equal(called,0);assert.equal(runtime.status().lanes.delivery.status,'blocked');assert.equal(runtime.status().externalCalls,0);
});

test('inquiry recovery runs independently and reports only bounded aggregate work',async()=>{
 const pool={};let called=0;const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),inquiries:async(t,opts)=>{called++;assert.equal(t,1);assert.equal(opts.limit,20);return {created:1,eligible:2,held:1,remaining:1};},delivery:async()=>({created:0,eligible:0,held:0,remaining:0})});
 await runtime.tick();assert.equal(called,1);assert.equal(runtime.status().lanes.inquiries.created,1);assert.equal(runtime.status().lanes.inquiries.held,1);assert.equal(runtime.status().externalCalls,0);
});

test('production heartbeat reports first cycle, changed blocker and periodic evidence without raw errors',async()=>{
 let now=Date.parse('2026-12-08T03:21:15Z'),allowed=false;const pool={},events=[];
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>allowed,clock:()=>now,log:e=>events.push(e),
 receiptStore:()=>({cycle:async()=>{throw Object.assign(Error('private diagnostic secret'),{code:'ER_NO_SUCH_TABLE'});}}),
 assignments:async()=>({processed:0,outcomes:{}}),inquiries:async()=>({created:0,eligible:0,held:0,remaining:0}),delivery:async()=>({created:0,eligible:0,held:0,remaining:0})});
 await runtime.tick();assert.equal(events.length,1);assert.equal(events[0].outcome,'blocked');
 now+=60000;await runtime.tick();assert.equal(events.length,1);
 allowed=true;now+=60000;await runtime.tick();assert.equal(events.length,2);assert.equal(events[1].outcome,'partial');assert.equal(events[1].lanes.receipts.days[0].reason,'SCHEMA_MISSING');
 assert.doesNotMatch(JSON.stringify(events),/private diagnostic secret/);
 now+=900000;await runtime.tick();assert.equal(events.length,3);
});
test('held or queued business handoffs are not presented as proof of complete operations',async()=>{
 const pool={};const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),inquiries:async()=>({created:0,eligible:2,held:1,remaining:2}),delivery:async()=>({created:0,eligible:0,held:0,remaining:0})});
 await runtime.tick();assert.equal(runtime.status().lastOutcome,'completed');assert.equal(runtime.status().businessOutcome,'review_required');assert.equal(runtime.status().coverageComplete,false);
});
test('a failing diagnostic logger cannot prevent subsequent native cycles',async()=>{
 const pool={};let runs=0;const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,log:()=>{throw Error('logger unavailable');},receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>{runs++;return {processed:0,outcomes:{}};}});
 await runtime.tick();await runtime.tick();assert.equal(runs,2);
});


test('enabled autonomy distinguishes fresh, stale and stalled runtime evidence without claiming coverage',async()=>{
 let now=Date.parse('2026-12-08T14:00:00Z'),release;const pool={};
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,clock:()=>now,schedule:()=>1,cancel:()=>{},receiptStore:()=>({cycle:async()=>({observedSlots:24,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}})});
 runtime.start();assert.equal(runtime.status().heartbeatState,'NOT_RUN');
 await runtime.tick();assert.equal(runtime.status().heartbeatState,'FRESH');assert.equal(runtime.status().businessOutcome,'local_cycle_only');
 now+=300001;assert.equal(runtime.status().heartbeatState,'STALE');assert.equal(runtime.status().businessOutcome,'review_required');
 runtime.stop();assert.equal(runtime.status().heartbeatState,'DISABLED');
 let first=true;const stalled=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,clock:()=>now,schedule:()=>1,cancel:()=>{},receiptStore:()=>({cycle:async()=>{if(first){first=false;await new Promise(r=>release=r);}return {observedSlots:24,outcomes:[]};}}),assignments:async()=>({processed:0,outcomes:{}})});
 stalled.start();const tick=stalled.tick();await Promise.resolve();now+=300001;assert.equal(stalled.status().heartbeatState,'STALLED');assert.equal(stalled.status().businessOutcome,'review_required');stalled.stop();release();await tick;
});
test('missing or invalid aggregate agent evidence cannot become a completed lane',async()=>{
 const pool={};let finance=0;
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,receiptStore:()=>({cycle:async()=>({observedSlots:24,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),support:async()=>({created:0,eligible:1,held:null,remaining:0}),finance:async()=>{finance++;return {created:0,eligible:0,held:0,remaining:0}}});
 await runtime.tick();const r=runtime.status();assert.equal(finance,1);assert.equal(r.lanes.support.status,'blocked');assert.equal(r.lanes.support.reason,'AGENT_EVIDENCE_UNVERIFIED');assert.equal(r.businessOutcome,'review_required');
});


test('persistent assignment and marketing exceptions remain visible across quiet cycles and clear only after ledger evidence changes',async()=>{
 const pool={};let marketing={DEAD_LETTER:2,QUEUED:1},assignment={RECONCILE:1},now=Date.parse('2026-12-11T16:00:00Z'),events=[];
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,clock:()=>now,schedule:()=>1,cancel:()=>{},log:e=>events.push(e),
 receiptStore:()=>({cycle:async()=>({observedSlots:24,outcomes:[],recovered:0}),backlog:async t=>{assert.equal(t,1);return marketing;}}),
 assignments:async()=>({processed:0,outcomes:{}}),assignmentSummary:async(p,t)=>{assert.equal(p,pool);assert.equal(t,1);return assignment;}});
 runtime.start();await runtime.tick();
 let r=runtime.status();assert.equal(r.businessOutcome,'review_required');assert.deepEqual(r.lanes.receipts.backlog,{pending:1,exceptions:2});assert.deepEqual(r.lanes.assignments.backlog,{pending:0,exceptions:1});
 now+=60000;await runtime.tick();assert.equal(runtime.status().businessOutcome,'review_required');
 assignment={RECONCILE:2};now+=60000;await runtime.tick();assert.equal(events.length,2,'changed backlog is logged even when no new jobs are processed');
 marketing={VERIFIED:3};assignment={VERIFIED:2};now+=60000;await runtime.tick();assert.equal(runtime.status().businessOutcome,'local_cycle_only');
 marketing={DEAD_LETTER:-1};now+=60000;await runtime.tick();r=runtime.status();assert.equal(r.businessOutcome,'review_required');assert.equal(r.lanes.receipts.backlogStatus,'unavailable');assert.equal(r.lanes.receipts.backlog,null);
 runtime.stop();
});

test('workstation watchdog runs on every enabled cycle and reports aggregate incidents; master gate stops it',async()=>{
 const pool={};let allowed=true,calls=0;
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>allowed,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),workstation:async()=>{calls++;return {created:0,eligible:1,held:2,remaining:0,allMissingPortfolios:1,missingPhones:25,providerBlocked:1,openIncidents:2,pendingRecovery:0,recoveredIncidents:0,ownerReviewCandidates:1,researchCandidates:0,blockedRecords:0,expiredPreparesRecovered:0,staleDialingHolds:0,invalidCallEvidence:0};}});
 await runtime.tick();await runtime.tick();assert.equal(calls,2);
 assert.equal(runtime.status().lanes.workstation.missingPhones,25);assert.equal(runtime.status().lanes.workstation.openIncidents,2);assert.equal(runtime.status().lanes.workstation.ownerReviewCandidates,1);assert.equal(runtime.status().businessOutcome,'review_required');
 allowed=false;await runtime.tick();assert.equal(calls,2);assert.equal(runtime.status().lanes.workstation.status,'blocked');
 allowed=true;await runtime.tick();assert.equal(calls,3);
});

test('outbox recovery lane cannot conceal held sends or claim a live transport in a no-provider runtime',async()=>{
 let allowed=true,calls=0;
 const pool={};
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>allowed,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),outbox:async()=>{calls++;return {created:0,eligible:0,held:2,remaining:0,ambiguous:1,deadLetters:1,dispatchEnabled:false,externalCalls:0};}});
 await runtime.tick();assert.equal(calls,1);const r=runtime.status();assert.equal(r.businessOutcome,'review_required');assert.equal(r.lanes.outbox.ambiguous,1);assert.equal(r.lanes.outbox.deadLetters,1);assert.equal(r.externalCalls,0);
 allowed=false;await runtime.tick();assert.equal(calls,1);assert.equal(runtime.status().lanes.outbox.status,'blocked');
});

test('enabled owner-approved transport reports actual attempts and does not fabricate cost or delivery',async()=>{
 const pool={};let fail=false;
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),outbox:async()=>{if(fail)throw Error('OUTBOX_ACK_UNVERIFIED');return {created:1,eligible:1,held:0,remaining:0,ambiguous:0,deadLetters:0,dispatchEnabled:true,externalCalls:1};}});
 await runtime.tick();assert.equal(runtime.status().externalCalls,1);assert.equal(runtime.status().costCents,null);assert.equal(runtime.status().lanes.outbox.dispatchEnabled,true);
 fail=true;await runtime.tick();assert.equal(runtime.status().externalCalls,null);assert.equal(runtime.status().businessOutcome,'review_required');
});

test('native phone approval lane executes before workstation scan and preserves pending or held repairs',async()=>{
 const pool={};let allowed=true;const calls=[];
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>allowed,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),phoneRecovery:async()=>{calls.push('repair');return {created:1,eligible:2,held:1,remaining:0,verifiedTotal:1,externalCalls:0};},workstation:async()=>{calls.push('scan');return {created:0,eligible:0,held:0,remaining:0,allMissingPortfolios:0,missingPhones:0,providerBlocked:0,openIncidents:0,pendingRecovery:0,recoveredIncidents:0,ownerReviewCandidates:0,researchCandidates:0,blockedRecords:0,expiredPreparesRecovered:0,staleDialingHolds:0,invalidCallEvidence:0};}});
 await runtime.tick();assert.deepEqual(calls,['repair','scan']);assert.equal(runtime.status().lanes.phoneRecovery.verifiedTotal,1);assert.equal(runtime.status().businessOutcome,'review_required');
 allowed=false;await runtime.tick();assert.deepEqual(calls,['repair','scan']);assert.equal(runtime.status().lanes.phoneRecovery.status,'blocked');
});

test('research handoff lane preserves system outage holds, and does not execute when automation pauses',async()=>{
 const pool={};let enabled=true,calls=0;const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>enabled,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),research:async()=>{calls++;return {created:1,eligible:1,held:25,remaining:0,existing:0,systemHeld:25,externalCalls:0};}});
 await runtime.tick();assert.equal(calls,1);assert.equal(runtime.status().lanes.research.systemHeld,25);assert.equal(runtime.status().businessOutcome,'review_required');assert.equal(runtime.status().externalCalls,0);
 enabled=false;await runtime.tick();assert.equal(calls,1);assert.equal(runtime.status().lanes.research.status,'blocked');
});

test('a checksum-verified backup remains a review hold until isolated restore is proved',async()=>{
 const pool={};let enabled=true,calls=0;
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>enabled,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),backup:async()=>{calls++;return {created:1,eligible:1,held:1,remaining:0,integrityVerified:true,fresh:true,restoreVerified:false,backupStatus:'RESTORE_DRILL_REQUIRED',externalCalls:0};}});
 await runtime.tick();assert.equal(runtime.status().lanes.backup.integrityVerified,true);assert.equal(runtime.status().lanes.backup.restoreVerified,false);assert.equal(runtime.status().businessOutcome,'review_required');assert.equal(runtime.status().externalCalls,0);
 enabled=false;await runtime.tick();assert.equal(calls,1);assert.equal(runtime.status().lanes.backup.status,'blocked');
});

test('scheduled backup producer remains gated and cannot claim a production restore',async()=>{
 const pool={};let allowed=true,calls=0;
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>allowed,receiptStore:()=>({cycle:async()=>({observedSlots:0,outcomes:[]})}),assignments:async()=>({processed:0,outcomes:{}}),backupProducer:async()=>{calls++;return {created:1,eligible:1,held:1,remaining:0,status:'LOCAL_BACKUP_CREATED',localIntegrityVerified:true,restoreVerified:false,offsiteVerified:false,externalCalls:0};}});
 await runtime.tick();assert.equal(runtime.status().lanes.backupProducer.localIntegrityVerified,true);assert.equal(runtime.status().lanes.backupProducer.restoreVerified,false);assert.equal(runtime.status().businessOutcome,'review_required');allowed=false;await runtime.tick();assert.equal(calls,1);assert.equal(runtime.status().lanes.backupProducer.status,'blocked');
});


test('stop and immediate restart cannot revive the in-flight automation generation',async()=>{
 const pool={};let resume,gate;const calls=[];
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,schedule:()=>1,cancel:()=>{},
  receiptStore:(_,opts)=>({cycle:async()=>{calls.push('receipt');gate=opts.canWrite;if(calls.length===1)await new Promise(r=>resume=r);return {observedSlots:24,outcomes:[]};}}),
  assignments:async()=>{calls.push('assignment');return {processed:0,outcomes:{}};},
  inquiries:async()=>{calls.push('inquiry');return {created:0,eligible:0,held:0,remaining:0};}});
 runtime.start();const first=runtime.tick();assert.equal(gate(),true);
 runtime.stop();assert.equal(gate(),false);runtime.start();assert.equal(gate(),false);
 resume();await first;
 assert.deepEqual(calls,['receipt']);assert.equal(runtime.status().lanes.assignments.reason,'AUTOMATION_STOPPED');
 assert.equal(runtime.status().lanes.inquiries.reason,'AUTOMATION_STOPPED');
 await runtime.tick();assert.deepEqual(calls,['receipt','receipt','receipt','assignment','inquiry']);
 assert.equal(runtime.status().lastOutcome,'completed');runtime.stop();
 await runtime.tick();assert.equal(calls.length,5);
});
test('a cancelled timer callback cannot clear or start a restarted scheduler',async()=>{
 const pool={},callbacks=new Map();let id=0,receipts=0;
 const runtime=createRuntime({tenant:1,getPool:()=>pool,canWrite:()=>true,
  schedule:fn=>{callbacks.set(++id,fn);return id;},cancel:key=>callbacks.delete(key),
  receiptStore:()=>({cycle:async()=>{receipts++;return {observedSlots:24,outcomes:[]};}}),
  assignments:async()=>({processed:0,outcomes:{}})});
 runtime.start();const stale=callbacks.get(1);runtime.stop();runtime.start();
 const pending=runtime.status().nextRunAt;await stale();
 assert.equal(receipts,0);assert.equal(runtime.status().nextRunAt,pending);assert.deepEqual([...callbacks.keys()],[2]);
 const current=callbacks.get(2);callbacks.delete(2);await current();
 assert.equal(receipts,2);assert.deepEqual([...callbacks.keys()],[3]);runtime.stop();assert.equal(callbacks.size,0);
});
