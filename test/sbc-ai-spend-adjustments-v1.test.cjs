'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSpendLedger}=require('../enterprise/sbc-ai-spend-ledger-v1.cjs');
function repository(){
 const weeks=new Map(),reservations=new Map(),adjustments=new Map();
 return {weeks,adjustments,async getWeek(k){return {...weeks.get(k)||{weekStart:k,committedUsd:0,reservedUsd:0,frozen:false,categories:{}}};},async transaction(fn){return fn({
  async lockWeek(k){const w=weeks.get(k)||{weekStart:k,committedUsd:0,reservedUsd:0,frozen:false,categories:{}};weeks.set(k,w);return {...w};},
  async getReservation(){return null;},async getReservationByIdempotency(){return null;},async insertReservation(){},
  async getAdjustmentByIdempotency(k){return adjustments.get(k)||null;},
  async insertAdjustment(a){adjustments.set(a.idempotencyKey,{...a});},
  async applyAdjustmentToWeek(k,amount){const w=weeks.get(k);w.committedUsd=Number((w.committedUsd+amount).toFixed(8));},
  async markWeekFrozen(k){weeks.get(k).frozen=true;},
  async getUsageEvent(){return null;},async insertUsageEvent(){},async updateReservation(){},async applyUsageToWeek(){},async releaseWeekReservation(){},
  async weekTotals(k){return {...weeks.get(k)};}
 });}};
}
const approval=async()=>({authorized:true,actorId:'owner-1',approvalId:'approval-1'});
test('requires an authenticated owner approval callback before recording adjustments',async()=>{
 const store=createSpendLedger({repository:repository()});
 await assert.rejects(()=>store.recordAdjustment({idempotencyKey:'refund-1',provider:'openai',category:'model',weekStart:'2026-12-21',amountUsd:-1,reason:'Provider refund',sourceReference:'invoice-1'}),{code:'SBC_AI_ADJUSTMENT_NOT_AUTHORIZED'});
});
test('records provider refunds as append-only negative adjustments and restores historical budget',async()=>{
 const db=repository(),store=createSpendLedger({repository:db,authorizeAdjustment:approval});
 await db.transaction(async tx=>{await tx.lockWeek('2026-12-21');db.weeks.get('2026-12-21').committedUsd=12;});
 const result=await store.recordAdjustment({idempotencyKey:'refund-1',provider:'openai',category:'model',weekStart:'2026-12-21',amountUsd:-2.5,reason:'Provider invoice credit',sourceReference:'invoice-2026-12-21',now:'2026-12-27T12:00:00Z'});
 assert.equal(result.amountUsd,-2.5);assert.equal(result.status,'recorded');assert.equal((await store.getWeek('2026-12-27T12:00:00Z')).committedUsd,9.5);
});
test('records positive invoice corrections and freezes a week that exceeds the cap',async()=>{
 const db=repository(),store=createSpendLedger({repository:db,authorizeAdjustment:approval});
 await db.transaction(async tx=>{await tx.lockWeek('2026-12-21');db.weeks.get('2026-12-21').committedUsd=99;});
 const result=await store.recordAdjustment({idempotencyKey:'correction-1',provider:'openai',category:'model',weekStart:'2026-12-21',amountUsd:2,reason:'Invoice usage correction',sourceReference:'invoice-2026-12-21',now:'2026-12-27T12:00:00Z'});
 assert.equal(result.amountUsd,2);const week=await store.getWeek('2026-12-27T12:00:00Z');assert.equal(week.committedUsd,101);assert.equal(week.frozen,true);
});
test('rejects refunds that would make committed spend negative',async()=>{
 const store=createSpendLedger({repository:repository(),authorizeAdjustment:approval});
 await assert.rejects(()=>store.recordAdjustment({idempotencyKey:'refund-1',provider:'openai',category:'model',weekStart:'2026-12-21',amountUsd:-1,reason:'Refund',sourceReference:'invoice-1'}),{code:'SBC_AI_ADJUSTMENT_EXCEEDS_COMMITTED'});
});
test('is idempotent for the same adjustment and rejects changed replays',async()=>{
 const db=repository();
 await db.transaction(async tx=>{await tx.lockWeek('2026-12-21');db.weeks.get('2026-12-21').committedUsd=10;});
 const store=createSpendLedger({repository:db,authorizeAdjustment:approval});
 const input={idempotencyKey:'refund-1',provider:'openai',category:'model',weekStart:'2026-12-21',amountUsd:-1,reason:'Refund',sourceReference:'invoice-1',now:'2026-12-27T12:00:00Z'};
 const a=await store.recordAdjustment(input),b=await store.recordAdjustment(input);assert.equal(a.id,b.id);
 await assert.rejects(()=>store.recordAdjustment({...input,amountUsd:-2}),{code:'SBC_AI_IDEMPOTENCY_CONFLICT'});
});
test('requires a Monday UTC week bucket, a non-zero amount and source provenance',async()=>{
 const store=createSpendLedger({repository:repository(),authorizeAdjustment:approval});
 await assert.rejects(()=>store.recordAdjustment({idempotencyKey:'x',provider:'openai',category:'model',weekStart:'2026-12-22',amountUsd:1,reason:'fix',sourceReference:'invoice'}),/Monday UTC week start/);
 await assert.rejects(()=>store.recordAdjustment({idempotencyKey:'x',provider:'openai',category:'model',weekStart:'2026-12-21',amountUsd:0,reason:'fix',sourceReference:'invoice'}),/non-zero/);
});
