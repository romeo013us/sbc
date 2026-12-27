'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {verifySpendLedgerSchema}=require('../scripts/sbc-ai-spend-ledger-staging-verify.cjs');
function poolFixture({missingTable=null,missingColumn=null,missingIndex=false}={}){
 const calls=[];
 return {calls,async execute(sql,params){
  calls.push({sql,params});
  if(sql.includes('SELECT DATABASE()'))return [[{databaseName:'sbc_staging'}],[]];
  if(sql.includes('information_schema.TABLES'))return [[
   ...['sbc_ai_spend_weeks','sbc_ai_spend_reservations','sbc_ai_spend_events','sbc_ai_spend_adjustments'].filter(t=>t!==missingTable).map(tableName=>({tableName,engine:'InnoDB'}))
  ],[]];
  if(sql.includes('information_schema.COLUMNS')){
   const all=Object.entries(require('../scripts/sbc-ai-spend-ledger-staging-verify.cjs').REQUIRED).flatMap(([table,cols])=>cols.map(columnName=>({tableName:table,columnName})));
   return [[...all.filter(x=>!(x.tableName+'.'+x.columnName===missingColumn))],[]];
  }
  if(sql.includes('information_schema.STATISTICS')){
   return [[
    {tableName:'sbc_ai_spend_reservations',indexName:'uq_sbc_ai_spend_reservation_idempotency',nonUnique:0},
    {tableName:'sbc_ai_spend_events',indexName:'uq_sbc_ai_spend_event_idempotency',nonUnique:0},
    ...(!missingIndex?[{tableName:'sbc_ai_spend_adjustments',indexName:'uq_sbc_ai_spend_adjustment_idempotency',nonUnique:0}]:[])
   ],[]];
  }
  throw new Error('Unexpected query');
 }};
}
test('verifies all four spend ledger tables, required columns and unique idempotency indexes',async()=>{
 const p=poolFixture();const result=await verifySpendLedgerSchema(p);
 assert.equal(result.ok,true);assert.equal(result.readOnly,true);assert.equal(result.database,'sbc_staging');
 assert.equal(result.missingTables.length,0);assert.equal(result.missingColumns.length,0);assert.equal(result.missingUniqueIndexes.length,0);
 assert.equal(p.calls.length,4);assert.ok(p.calls.every(x=>/^SELECT/.test(x.sql)));
});
test('reports missing migration tables and never attempts to create them',async()=>{
 const p=poolFixture({missingTable:'sbc_ai_spend_adjustments'});const result=await verifySpendLedgerSchema(p);
 assert.equal(result.ok,false);assert.deepEqual(result.missingTables,['sbc_ai_spend_adjustments']);
 assert.ok(p.calls.every(x=>!/^CREATE|^ALTER|^INSERT|^UPDATE|^DELETE/i.test(x.sql.trim())));
});
test('detects missing required columns and missing unique idempotency indexes',async()=>{
 const p=poolFixture({missingColumn:'sbc_ai_spend_events.provider_event_id',missingIndex:true});const result=await verifySpendLedgerSchema(p);
 assert.equal(result.ok,false);assert.ok(result.missingColumns.includes('sbc_ai_spend_events.provider_event_id'));
 assert.ok(result.missingUniqueIndexes.includes('sbc_ai_spend_adjustments.uq_sbc_ai_spend_adjustment_idempotency'));
});
test('rejects missing database selection and invalid pools',async()=>{
 await assert.rejects(()=>verifySpendLedgerSchema({}),/MySQL-compatible pool/);
 await assert.rejects(()=>verifySpendLedgerSchema({execute:async()=>[[{databaseName:null}],[]]}),/database is not selected/);
});
