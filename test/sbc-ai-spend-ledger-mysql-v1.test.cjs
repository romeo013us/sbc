'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createMysqlSpendLedgerRepository}=require('../enterprise/sbc-ai-spend-ledger-mysql-v1.cjs');
function poolFixture(){
 const state={calls:[],begins:0,commits:0,rollbacks:0,releases:0};
 const connection={async beginTransaction(){state.begins++;},async commit(){state.commits++;},async rollback(){state.rollbacks++;},release(){state.releases++;},async execute(sql,args=[]){state.calls.push({sql,args});if(sql.startsWith('SELECT DATE_FORMAT'))return [[{weekStart:'2026-12-21',committedUsd:'2.5',reservedUsd:'1.5',frozen:0}],[]];if(sql.startsWith('SELECT reservation_id'))return [[],[]];if(sql.startsWith('SELECT event_id'))return [[],[]];return [{affectedRows:1},[]];}};
 const pool={async getConnection(){return connection;},async execute(sql,args=[]){state.calls.push({sql,args});if(sql.startsWith('SELECT DATE_FORMAT'))return [[{weekStart:'2026-12-21',committedUsd:'2.5',reservedUsd:'1.5',frozen:0}],[]];if(sql.startsWith('SELECT category'))return [[{category:'model',total_usd:'2.5'}],[]];return [[],[]];}};
 return{pool,state};
}
test('opens and commits a MySQL transaction for ledger operations',async()=>{
 const {pool,state}=poolFixture(),repo=createMysqlSpendLedgerRepository(pool);
 await repo.transaction(async tx=>{const w=await tx.lockWeek('2026-12-21');assert.equal(w.committedUsd,2.5);});
 assert.equal(state.begins,1);assert.equal(state.commits,1);assert.equal(state.rollbacks,0);assert.equal(state.releases,1);
 assert.ok(state.calls.some(x=>x.sql.includes("SET time_zone = '+00:00'")));
 assert.ok(
  state.calls.some(
    (x) =>
      x.sql.includes('INSERT INTO sbc_ai_spend_weeks')
      && x.sql.includes('ON DUPLICATE KEY UPDATE week_start = week_start'),
  ),
);
 assert.ok(state.calls.some(x=>x.sql.includes('FOR UPDATE')));
});
test('rolls back and releases connection when a ledger transaction fails',async()=>{
 const {pool,state}=poolFixture(),repo=createMysqlSpendLedgerRepository(pool);
 await assert.rejects(()=>repo.transaction(async()=>{throw Error('forced failure');}),/forced failure/);
 assert.equal(state.begins,1);assert.equal(state.commits,0);assert.equal(state.rollbacks,1);assert.equal(state.releases,1);
});
test('reads weekly committed, reserved, frozen, and category totals',async()=>{
 const {pool}=poolFixture(),repo=createMysqlSpendLedgerRepository(pool);
 const w=await repo.getWeek('2026-12-21');
 assert.equal(w.committedUsd,2.5);assert.equal(w.reservedUsd,1.5);assert.equal(w.frozen,false);assert.equal(w.categories.model,2.5);
});
test('rejects a non-MySQL-compatible pool before use',()=>{
 assert.throws(()=>createMysqlSpendLedgerRepository({}),/mysql2-compatible pool/);
});

test('supports owner-approved append-only adjustment persistence and category totals',async()=>{
 const {pool,state}=poolFixture(),repo=createMysqlSpendLedgerRepository(pool);
 await repo.transaction(async tx=>{
  await tx.lockWeek('2026-12-21');
  assert.equal(await tx.getAdjustmentByIdempotency('refund-1'),null);
  await tx.insertAdjustment({id:'adjustment-1',idempotencyKey:'refund-1',provider:'openai',category:'model',weekStart:'2026-12-21',amountUsd:-1,reason:'Invoice credit',sourceReference:'invoice-1',actorId:'owner-1',approvalId:'approval-1',createdAt:'2026-12-27T12:00:00.000Z',status:'recorded'});
  await tx.applyAdjustmentToWeek('2026-12-21',-1);
 });
 const week=await repo.getWeek('2026-12-21');
 assert.equal(week.categories.model,2.5);
 assert.ok(state.calls.some(x=>x.sql.includes('INSERT INTO sbc_ai_spend_adjustments')));
 assert.ok(state.calls.some(x=>x.sql.includes('committed_usd=committed_usd+?')));
 assert.ok(state.calls.some(x=>x.sql.includes('sbc_ai_spend_adjustments WHERE week_start=?')));
});

test('normalizes every persisted timestamp to UTC MySQL DATETIME values',async()=>{
 const {pool,state}=poolFixture(),repo=createMysqlSpendLedgerRepository(pool);
 const iso='2031-04-14T01:00:00.000Z',expected='2031-04-14 01:00:00.000';
 await repo.transaction(async tx=>{
  await tx.insertReservation({id:'reservation-1',idempotencyKey:'reserve-1',provider:'openai',category:'model',weekStart:'2031-04-14',maxChargeUsd:4,status:'reserved',createdAt:iso});
  await tx.insertAdjustment({id:'adjustment-1',idempotencyKey:'adjust-1',provider:'openai',category:'model',weekStart:'2031-04-14',amountUsd:-1,reason:'credit',sourceReference:'invoice-1',actorId:'owner-1',approvalId:'approval-1',createdAt:iso,status:'recorded'});
  await tx.insertUsageEvent({id:'event-1',idempotencyKey:'event-1',provider:'openai',category:'model',weekStart:'2031-04-14',reservationId:'reservation-1',providerEventId:'provider-event-1',actualCostUsd:1,occurredAt:iso,status:'committed'});
  await tx.updateReservation('reservation-1',{status:'committed',actualCostUsd:1,providerEventId:'provider-event-1',releaseReason:null,completedAt:iso});
 });
 const timestampCalls=state.calls.filter(x=>x.sql.includes('INSERT INTO sbc_ai_spend_reservations')||x.sql.includes('INSERT INTO sbc_ai_spend_adjustments')||x.sql.includes('INSERT INTO sbc_ai_spend_events')||x.sql.includes('UPDATE sbc_ai_spend_reservations SET'));
 assert.equal(timestampCalls.length,4);
 assert.deepEqual(timestampCalls.map(x=>x.args[x.sql.includes('INSERT INTO sbc_ai_spend_reservations')?7:x.sql.includes('INSERT INTO sbc_ai_spend_adjustments')?10:x.sql.includes('INSERT INTO sbc_ai_spend_events')?8:4]),[expected,expected,expected,expected]);
});
test('preserves null completion timestamps and rejects invalid persisted timestamps',async()=>{
 const {pool,state}=poolFixture(),repo=createMysqlSpendLedgerRepository(pool);
 await repo.transaction(async tx=>{await tx.updateReservation('reservation-1',{status:'released',completedAt:null});});
 const update=state.calls.find(x=>x.sql.includes('UPDATE sbc_ai_spend_reservations SET'));
 assert.equal(update.args[4],null);
 await assert.rejects(()=>repo.transaction(async tx=>{await tx.insertUsageEvent({id:'event-2',idempotencyKey:'event-2',provider:'openai',category:'model',weekStart:'2031-04-14',reservationId:'reservation-1',providerEventId:'provider-event-2',actualCostUsd:1,occurredAt:'not-a-date',status:'committed'});}),/valid UTC datetime required/);
});
