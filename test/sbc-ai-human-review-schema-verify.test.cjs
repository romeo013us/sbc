'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {REQUIRED,verifyHumanReviewSchema}=require('../scripts/sbc-ai-human-review-schema-verify.cjs');
function fakePool({missingColumn=null,engine='InnoDB'}={}){
 return{async execute(sql){
  if(sql.startsWith('SELECT DATABASE'))return[[{databaseName:'sbc_test'}]];
  if(sql.includes('information_schema.TABLES'))return[[...Object.keys(REQUIRED).map(tableName=>({tableName,engine}))]];
  if(sql.includes('information_schema.COLUMNS'))return[[...Object.entries(REQUIRED).flatMap(([tableName,names])=>names.filter(name=>!(tableName===missingColumn?.table&&name===missingColumn?.column)).map(columnName=>({tableName,columnName}))) ]];
  throw new Error('Unexpected schema verification query');
 }};
}
test('human review schema verifier is read-only and accepts both complete InnoDB tables',async()=>{
 const result=await verifyHumanReviewSchema(fakePool());
 assert.equal(result.ok,true);
 assert.equal(result.tableCount,2);
 assert.equal(result.engineOk,true);
 assert.equal(result.readOnly,true);
});
test('human review schema verifier reports missing columns and unsafe engines',async()=>{
 const missing=await verifyHumanReviewSchema(fakePool({missingColumn:{table:'sbc_ai_human_reviews',column:'request_hash'}}));
 assert.equal(missing.ok,false);
 assert.deepEqual(missing.missingColumns.sbc_ai_human_reviews,['request_hash']);
 const unsafe=await verifyHumanReviewSchema(fakePool({engine:'MyISAM'}));
 assert.equal(unsafe.ok,false);
 assert.equal(unsafe.engineOk,false);
});
test('human review schema verifier rejects an unselected database',async()=>{
 await assert.rejects(()=>verifyHumanReviewSchema({async execute(){return[[{databaseName:null}]];}}),/staging database is not selected/);
});
