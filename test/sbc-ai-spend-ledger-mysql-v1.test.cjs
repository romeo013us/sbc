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
 assert.ok(state.calls.some(x=>x.sql.includes("SET time_zone = '+00:00'")));\n assert.ok(state.calls.some(x=>x.sql.includes('INSERT IGNORE INTO sbc_ai_spend_weeks')));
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
