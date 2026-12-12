'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {observe,transition,inspect,createWatchdog}=require('../enterprise/sbc-enterprise-watchdog.cjs');
const base=Date.parse('2026-12-12T17:00:00Z');
const runtime=(at=base,lanes={receipts:{status:'completed',days:[{status:'completed',observedSlots:24,expectedDueSlots:24,outcomes:{}},{status:'completed',observedSlots:24,expectedDueSlots:24,outcomes:{}}],backlogStatus:'available',backlog:{pending:0,exceptions:0}},assignments:{status:'completed',processed:0,backlogStatus:'available',backlog:{pending:0,exceptions:0}},delivery:{status:'completed',held:0,remaining:0,eligible:0,created:0}})=>({mode:'enabled',running:false,lastStartedAt:new Date(at-1000).toISOString(),lastCompletedAt:new Date(at).toISOString(),lastOutcome:'completed',heartbeatState:'FRESH',lanes});
test('detects failed handlers, missing receipt slots, unresolved jobs and blocked delivery without leaking raw data',()=>{
 const s=runtime();s.lanes.receipts.days[0].observedSlots=20;s.lanes.assignments.backlog.exceptions=2;
 s.lanes.delivery={status:'blocked',reason:'secret raw SQL error'};
 const v=observe(s,base,true);
 assert.equal(v.findings['receipts:MISSING_RECEIPTS'],4);
 assert.equal(v.findings['assignments:BACKLOG_EXCEPTIONS'],2);
 assert.equal(v.findings['delivery:HANDLER_BLOCKED'],1);
 assert(!JSON.stringify(v).includes('secret'));
});
test('independent observation detects a stalled runtime and never treats paused policy as recovered',()=>{
 const s=runtime();s.running=true;s.heartbeatState='RUNNING';
 assert.equal(observe(s,base+360000,true).findings['runtime:HEARTBEAT_STALE'],1);
 assert.equal(observe(s,base+360000,false).mode,'PAUSED');
 const bad=runtime();bad.lanes.delivery.held=1;
 const first=transition(null,observe(bad,base,true),base);
 const paused=transition(first,observe(s,base+360000,false),base+360000);
 assert.equal(paused.incidents['delivery:WORK_HELD'].state,'OPEN');
});
test('recovery needs two distinct completed cycles; repeated observations never resolve an incident',()=>{
 const s=runtime();s.lanes.delivery.held=3;
 const first=transition(null,observe(s,base,true),base);
 const t1=base+60000,t2=base+120000,t3=base+180000;
 const pending=transition(first,observe(runtime(t1),t1,true),t1);
 assert.equal(pending.incidents['delivery:WORK_HELD'].state,'RECOVERY_PENDING');
 const repeated=transition(pending,observe(runtime(t1),t2,true),t2);
 assert.equal(repeated.incidents['delivery:WORK_HELD'].state,'RECOVERY_PENDING');
 const recovered=transition(repeated,observe(runtime(t3),t3,true),t3);
 assert.equal(recovered.incidents['delivery:WORK_HELD'].state,'RECOVERED');
 assert.equal(recovered.incidents['delivery:WORK_HELD'].firstSeenAt,base);
});
test('missing lane is unknown, not clear; stale persisted watchdog is not healthy',()=>{
 const s=runtime();s.lanes.delivery.held=1;
 const a=transition(null,observe(s,base,true),base);
 const next=runtime(base+60000);delete next.lanes.delivery;
 const b=transition(a,observe(next,base+60000,true),base+60000);
 assert.equal(b.incidents['delivery:WORK_HELD'].state,'OPEN');
 assert.equal(inspect(b,base+600000).state,'STALE');
 assert.equal(inspect(null,base).state,'NOT_VERIFIED');
 assert.equal(inspect(b,base+60000).productionCertified,false);
});
test('independent watchdog uses writer gate, avoids overlapping calls and does not rearm after stop',async()=>{
 let enabled=true,release,started=0;const callbacks=new Map(),pool={};let id=0;
 const w=createWatchdog({tenant:7,getPool:()=>pool,canWrite:()=>enabled,routinesAllowed:()=>true,getStatus:()=>runtime(),clock:()=>base,record:async()=>{started++;await new Promise(r=>release=r);},schedule:fn=>{callbacks.set(++id,fn);return id;},cancel:k=>callbacks.delete(k)});
 w.start();w.start();assert.equal(callbacks.size,1);
 const [key,fn]=[...callbacks][0];callbacks.delete(key);const p=fn();await Promise.resolve();await w.tick();assert.equal(started,1);
 w.stop();release();await p;assert.equal(callbacks.size,0);
 enabled=false;await w.tick();assert.equal(started,1);
});
