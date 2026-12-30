'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {REQUIRED,verifyHumanReviewSchema}=require('../scripts/sbc-ai-human-review-schema-verify.cjs');
function fakePool({missingColumn=null,engine='InnoDB',missingIndex=null}={}){
 return{async execute(sql){
  if(sql.startsWith('SELECT DATABASE'))return[[{databaseName:'sbc_test'}]];
  if(sql.includes('information_schema.TABLES'))return[[...Object.keys(REQUIRED).map(tableName=>({tableName,engine}))]];
  if(sql.includes('information_schema.COLUMNS'))return[[...Object.entries(REQUIRED).flatMap(([tableName,names])=>names.filter(name=>!(tableName===missingColumn?.table&&name===missingColumn?.column)).map(columnName=>({tableName,columnName}))) ]];
  if(sql.includes('information_schema.STATISTICS')){
   const indexes=[
    {tableName:'sbc_ai_human_reviews',indexName:'PRIMARY',nonUnique:0,seq:1,columnName:'id'},
    {tableName:'sbc_ai_human_reviews',indexName:'uq_sbc_ai_human_review_idempotency',nonUnique:0,seq:1,columnName:'tenant_id'},
    {tableName:'sbc_ai_human_reviews',indexName:'uq_sbc_ai_human_review_idempotency',nonUnique:0,seq:2,columnName:'customer_id'},
    {tableName:'sbc_ai_human_reviews',indexName:'uq_sbc_ai_human_review_idempotency',nonUnique:0,seq:3,columnName:'idempotency_key'},
    {tableName:'sbc_ai_human_review_audit',indexName:'PRIMARY',nonUnique:0,seq:1,columnName:'id'}
   ];
   return[[...indexes.filter(x=>x.indexName!==missingIndex&&!(missingIndex==='PRIMARY:sbc_ai_human_reviews'&&x.tableName==='sbc_ai_human_reviews'&&x.indexName==='PRIMARY'))]];
  }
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
test('human review schema verifier requires primary keys and tenant-customer idempotency uniqueness',async()=>{
 const missingUnique=await verifyHumanReviewSchema(fakePool({missingIndex:'uq_sbc_ai_human_review_idempotency'}));
 assert.equal(missingUnique.ok,false);
 assert.equal(missingUnique.indexOk,false);
 assert.ok(missingUnique.missingIndexes.includes('sbc_ai_human_reviews:UNIQUE(tenant_id,customer_id,idempotency_key)'));
 const missingPrimary=await verifyHumanReviewSchema(fakePool({missingIndex:'PRIMARY:sbc_ai_human_reviews'}));
 assert.equal(missingPrimary.ok,false);
 assert.ok(missingPrimary.missingIndexes.includes('sbc_ai_human_reviews:PRIMARY(id)'));
});
test('human review schema verifier rejects an unselected database',async()=>{
 await assert.rejects(()=>verifyHumanReviewSchema({async execute(){return[[{databaseName:null}]];}}),/staging database is not selected/);
});
