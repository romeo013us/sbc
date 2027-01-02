'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const ledger=require('../enterprise/sbc-ai-spend-ledger-v1.cjs');

function memoryRepository(){
 const state={weeks:new Map(),reservations:new Map(),events:new Map()};
 const key=(week,id)=>week+'|'+id;
 return {
  state,
  async getWeek(week){const w={...state.weeks.get(week)||{weekStart:week,committedUsd:0,reservedUsd:0,frozen:false}};const categories={};for(const e of state.events.values())if(e.weekStart===week)categories[e.category]=(categories[e.category]||0)+e.actualCostUsd;return {...w,categories};},
  async getReservationTenantId(id){const r=state.reservations.get(id);return r?.tenantId||null;},
  async transaction(fn){return fn({
   async lockWeek(week){const row=state.weeks.get(week)||{weekStart:week,committedUsd:0,reservedUsd:0,frozen:false};state.weeks.set(week,row);return {...row};},
   async getReservation(id){const x=state.reservations.get(id);return x?{...x}:null;},
   async getReservationTenantId(id){const r=state.reservations.get(id);return r?.tenantId||null;},
   async getReservationByIdempotency(k){const id=state.events.get('idem:'+k)||[...state.reservations.values()].find(x=>x.idempotencyKey===k)?.id;const x=id&&state.reservations.get(id);return x?{...x}:null;},
   async insertReservation(r){if(state.reservations.has(r.id)||[...state.reservations.values()].some(x=>x.idempotencyKey===r.idempotencyKey))throw Object.assign(Error('duplicate'),{code:'ER_DUP_ENTRY'});state.reservations.set(r.id,{...r});const w=state.weeks.get(r.weekStart);w.reservedUsd=Number((w.reservedUsd+r.maxChargeUsd).toFixed(8));},
   async insertUsageEvent(e){if(state.events.has(e.idempotencyKey))throw Object.assign(Error('duplicate'),{code:'ER_DUP_ENTRY'});state.events.set(e.idempotencyKey,{...e});},
   async updateReservation(id,patch){state.reservations.set(id,{...state.reservations.get(id),...patch});},
   async applyUsageToWeek(week,reservedAmount,actualAmount){const w=state.weeks.get(week);w.reservedUsd=Number((w.reservedUsd-reservedAmount).toFixed(8));w.committedUsd=Number((w.committedUsd+actualAmount).toFixed(8));},
   async releaseWeekReservation(week,amount){const w=state.weeks.get(week);w.reservedUsd=Number((w.reservedUsd-amount).toFixed(8));},
   async getUsageEvent(k){const x=state.events.get(k);return x?{...x}:null;},
   async markWeekFrozen(week){state.weeks.get(week).frozen=true;},
   async weekTotals(week){return {...state.weeks.get(week)||{weekStart:week,committedUsd:0,reservedUsd:0,frozen:false}};},
   async getWeek(week){const w={...state.weeks.get(week)||{weekStart:week,committedUsd:0,reservedUsd:0,frozen:false}};const categories={};for(const e of state.events.values())if(e.weekStart===week)categories[e.category]=(categories[e.category]||0)+e.actualCostUsd;return {...w,categories};}
  });}
 };
}
test('computes UTC Monday week boundaries consistently',()=>{
 assert.equal(ledger.getUtcWeekStart('2026-12-27T12:00:00Z'),'2026-12-21');
 assert.equal(ledger.getUtcWeekStart('2026-12-28T00:00:00Z'),'2026-12-28');
});
test('rejects invalid cost values and missing idempotency keys',()=>{
 assert.throws(()=>ledger.normalizeMoney(-1),/non-negative/);
 assert.throws(()=>ledger.normalizeMoney(Infinity),/finite/);
 assert.throws(()=>ledger.normalizeMoney(0.000000001),/precision/);
 assert.throws(()=>ledger.validateReservation({}),/idempotencyKey/);
});
test('reserves estimated maximum against shared weekly cap',async()=>{
 const db=memoryRepository(),store=ledger.createSpendLedger({repository:db});
 const r=await store.reserve({idempotencyKey:'lead-1',provider:'openai',category:'model',maxChargeUsd:25,weekToDateUsd:0,now:'2026-12-27T12:00:00Z'});
 assert.equal(r.status,'reserved');assert.equal((await store.getWeek('2026-12-27T12:00:00Z')).reservedUsd,25);
});
test('blocks reservation when committed plus reserved spend would exceed cap',async()=>{
 const db=memoryRepository(),store=ledger.createSpendLedger({repository:db});
 await store.reserve({idempotencyKey:'one',provider:'openai',category:'model',maxChargeUsd:70,now:'2026-12-27T12:00:00Z'});
 await assert.rejects(()=>store.reserve({idempotencyKey:'two',provider:'search',category:'search',maxChargeUsd:30.01,now:'2026-12-27T12:00:00Z'}),{code:'SBC_AI_BUDGET_EXCEEDED'});
});
test('idempotent reserve returns original reservation without reserving twice',async()=>{
 const db=memoryRepository(),store=ledger.createSpendLedger({repository:db});
 const a=await store.reserve({idempotencyKey:'same',provider:'openai',category:'model',maxChargeUsd:4,now:'2026-12-27T12:00:00Z'});
 const b=await store.reserve({idempotencyKey:'same',provider:'openai',category:'model',maxChargeUsd:4,now:'2026-12-27T12:00:00Z'});
 assert.equal(a.id,b.id);assert.equal((await store.getWeek('2026-12-27T12:00:00Z')).reservedUsd,4);
});
test('rejects replay of a tenant-bound reservation when tenant identity is omitted or changed',async()=>{
 const store=ledger.createSpendLedger({repository:memoryRepository()});
 const original=await store.reserve({idempotencyKey:'tenant-bound',provider:'openai',category:'model',maxChargeUsd:4,tenantId:'tenant-a',now:'2026-12-27T12:00:00Z'});
 await assert.rejects(()=>store.reserve({idempotencyKey:'tenant-bound',provider:'openai',category:'model',maxChargeUsd:4,now:'2026-12-27T12:00:00Z'}),{code:'SBC_AI_TENANT_BINDING_CONFLICT'});
 await assert.rejects(()=>store.reserve({idempotencyKey:'tenant-bound',provider:'openai',category:'model',maxChargeUsd:4,tenantId:'tenant-b',now:'2026-12-27T12:00:00Z'}),{code:'SBC_AI_TENANT_BINDING_CONFLICT'});
 const replay=await store.reserve({idempotencyKey:'tenant-bound',provider:'openai',category:'model',maxChargeUsd:4,tenantId:'tenant-a',now:'2026-12-27T12:00:00Z'});
 assert.equal(replay.id,original.id);
});
test('rejects reuse of idempotency key with different charge parameters',async()=>{
 const store=ledger.createSpendLedger({repository:memoryRepository()});
 await store.reserve({idempotencyKey:'same',provider:'openai',category:'model',maxChargeUsd:4,now:'2026-12-27T12:00:00Z'});
 await assert.rejects(()=>store.reserve({idempotencyKey:'same',provider:'openai',category:'model',maxChargeUsd:5,now:'2026-12-27T12:00:00Z'}),{code:'SBC_AI_IDEMPOTENCY_CONFLICT'});
});
test('commits actual usage and releases unused reservation',async()=>{
 const store=ledger.createSpendLedger({repository:memoryRepository()});
 const r=await store.reserve({idempotencyKey:'call-1',provider:'openai',category:'model',maxChargeUsd:10,now:'2026-12-27T12:00:00Z'});
 const e=await store.commitUsage({reservationId:r.id,providerEventId:'evt-1',actualCostUsd:3.25,now:'2026-12-27T12:01:00Z'});
 assert.equal(e.status,'committed');const w=await store.getWeek('2026-12-27T12:00:00Z');
 assert.equal(w.committedUsd,3.25);assert.equal(w.reservedUsd,0);
});
test('usage commit is idempotent for duplicate provider event',async()=>{
 const store=ledger.createSpendLedger({repository:memoryRepository()});
 const r=await store.reserve({idempotencyKey:'call-1',provider:'openai',category:'model',maxChargeUsd:10,now:'2026-12-27T12:00:00Z'});
 const a=await store.commitUsage({reservationId:r.id,providerEventId:'evt-1',actualCostUsd:3,now:'2026-12-27T12:01:00Z'});
 const b=await store.commitUsage({reservationId:r.id,providerEventId:'evt-1',actualCostUsd:3,now:'2026-12-27T12:01:00Z'});
 assert.equal(a.id,b.id);assert.equal((await store.getWeek('2026-12-27T12:00:00Z')).committedUsd,3);
});
test('rejects a provider event replayed with a different actual amount',async()=>{
 const store=ledger.createSpendLedger({repository:memoryRepository()});
 const r=await store.reserve({idempotencyKey:'call-1',provider:'openai',category:'model',maxChargeUsd:10,now:'2026-12-27T12:00:00Z'});
 await store.commitUsage({reservationId:r.id,providerEventId:'evt-1',actualCostUsd:3,now:'2026-12-27T12:01:00Z'});
 await assert.rejects(()=>store.commitUsage({reservationId:r.id,providerEventId:'evt-1',actualCostUsd:4,now:'2026-12-27T12:01:00Z'}),{code:'SBC_AI_IDEMPOTENCY_CONFLICT'});
});
test('freezes future spend if actual provider charge exceeds reserved maximum',async()=>{
 const store=ledger.createSpendLedger({repository:memoryRepository()});
 const r=await store.reserve({idempotencyKey:'call-1',provider:'search',category:'search',maxChargeUsd:2,now:'2026-12-27T12:00:00Z'});
 await assert.rejects(()=>store.commitUsage({reservationId:r.id,providerEventId:'evt-1',actualCostUsd:2.5,now:'2026-12-27T12:01:00Z'}),{code:'SBC_AI_RESERVATION_OVERRUN'});
 const week=await store.getWeek('2026-12-27T12:00:00Z');assert.equal(week.frozen,true);assert.equal(week.committedUsd,2.5);assert.equal(week.reservedUsd,0);
});
test('does not release or commit a reservation twice',async()=>{
 const store=ledger.createSpendLedger({repository:memoryRepository()});
 const r=await store.reserve({idempotencyKey:'call-1',provider:'search',category:'search',maxChargeUsd:2,now:'2026-12-27T12:00:00Z'});
 await store.release({reservationId:r.id,reason:'provider_not_called'});
 await assert.rejects(()=>store.release({reservationId:r.id,reason:'again'}),{code:'SBC_AI_RESERVATION_NOT_OPEN'});
});
test('released reservation restores available budget',async()=>{
 const store=ledger.createSpendLedger({repository:memoryRepository()});
 const r=await store.reserve({idempotencyKey:'call-1',provider:'search',category:'search',maxChargeUsd:90,now:'2026-12-27T12:00:00Z'});
 await store.release({reservationId:r.id,reason:'provider_not_called'});
 const w=await store.getWeek('2026-12-27T12:00:00Z');assert.equal(w.reservedUsd,0);assert.equal(w.availableUsd,100);
});
test('blocks all new reservations when week is frozen',async()=>{
 const db=memoryRepository(),store=ledger.createSpendLedger({repository:db});
 const r=await store.reserve({idempotencyKey:'call-1',provider:'search',category:'search',maxChargeUsd:2,now:'2026-12-27T12:00:00Z'});
 await assert.rejects(()=>store.commitUsage({reservationId:r.id,providerEventId:'evt-1',actualCostUsd:3,now:'2026-12-27T12:01:00Z'}));
 await assert.rejects(()=>store.reserve({idempotencyKey:'call-2',provider:'search',category:'search',maxChargeUsd:1,now:'2026-12-27T12:02:00Z'}),{code:'SBC_AI_BUDGET_FROZEN'});
});
test('returns category totals for model, search, voice, telephony and transcription',async()=>{
 const store=ledger.createSpendLedger({repository:memoryRepository()});
 for(const [category,key] of [['model','m'],['search','s'],['voice','v'],['telephony','t'],['transcription','x']]){
  const r=await store.reserve({idempotencyKey:key,provider:'provider-'+key,category,maxChargeUsd:1,now:'2026-12-27T12:00:00Z'});
  await store.commitUsage({reservationId:r.id,providerEventId:'evt-'+key,actualCostUsd:0.5,now:'2026-12-27T12:01:00Z'});
 }
 const w=await store.getWeek('2026-12-27T12:00:00Z');assert.equal(w.committedUsd,2.5);assert.equal(w.categories.model,0.5);assert.equal(w.categories.telephony,0.5);
});
test('fails closed when durable repository is unavailable',async()=>{
 const store=ledger.createSpendLedger({repository:null});
 await assert.rejects(()=>store.reserve({idempotencyKey:'x',provider:'openai',category:'model',maxChargeUsd:1,now:'2026-12-27T12:00:00Z'}),{code:'SBC_AI_LEDGER_UNAVAILABLE'});
});
