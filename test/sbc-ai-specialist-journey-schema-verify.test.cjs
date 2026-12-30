'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {REQUIRED,verifySpecialistJourneySchema}=require('../scripts/sbc-ai-specialist-journey-schema-verify.cjs');
function fakePool({missingColumn=null,engine='InnoDB',missingIndex=null}={}){
 return{async execute(sql){
  if(sql.startsWith('SELECT DATABASE'))return[[{databaseName:'sbc_test'}]];
  if(sql.includes('information_schema.TABLES'))return[[{tableName:'sbc_ai_specialist_journey_events',engine}]];
  if(sql.includes('information_schema.COLUMNS'))return[[...REQUIRED.sbc_ai_specialist_journey_events.filter(name=>name!==missingColumn).map(columnName=>({tableName:'sbc_ai_specialist_journey_events',columnName}))]];
  if(sql.includes('information_schema.STATISTICS')){
   const indexes=[
    {indexName:'PRIMARY',nonUnique:0,seq:1,columnName:'id',subPart:null},
    {indexName:'uq_sbc_ai_specialist_journey_idempotency',nonUnique:0,seq:1,columnName:'tenant_id',subPart:null},
    {indexName:'uq_sbc_ai_specialist_journey_idempotency',nonUnique:0,seq:2,columnName:'customer_id',subPart:null},
    {indexName:'uq_sbc_ai_specialist_journey_idempotency',nonUnique:0,seq:3,columnName:'correlation_id',subPart:null},
    {indexName:'uq_sbc_ai_specialist_journey_idempotency',nonUnique:0,seq:4,columnName:'idempotency_key',subPart:null}
   ];
   return[[...indexes.filter(x=>x.indexName!==missingIndex)]];
  }
  throw new Error('Unexpected schema query');
 }};
}
test('journey schema verifier accepts complete InnoDB schema and is read-only',async()=>{
 const result=await verifySpecialistJourneySchema(fakePool());
 assert.equal(result.ok,true);
 assert.equal(result.engineOk,true);
 assert.equal(result.indexOk,true);
 assert.equal(result.readOnly,true);
});
test('journey schema verifier blocks missing columns, unsafe engines, and absent idempotency index',async()=>{
 const missing=await verifySpecialistJourneySchema(fakePool({missingColumn:'request_hash'}));
 assert.equal(missing.ok,false);
 assert.deepEqual(missing.missingColumns,['request_hash']);
 const unsafe=await verifySpecialistJourneySchema(fakePool({engine:'MyISAM'}));
 assert.equal(unsafe.ok,false);
 assert.equal(unsafe.engineOk,false);
 const noIndex=await verifySpecialistJourneySchema(fakePool({missingIndex:'uq_sbc_ai_specialist_journey_idempotency'}));
 assert.equal(noIndex.ok,false);
 assert.equal(noIndex.indexOk,false);
});
test('journey schema verifier rejects an unselected database',async()=>{
 await assert.rejects(()=>verifySpecialistJourneySchema({async execute(){return[[{databaseName:null}]];}}),/staging database is not selected/);
});
