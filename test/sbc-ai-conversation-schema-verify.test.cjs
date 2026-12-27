'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {verifyConversationSchema,REQUIRED,REQUIRED_UNIQUE_INDEX}=require('../scripts/sbc-ai-conversation-schema-verify.cjs');
function poolFixture({table=true,engine='InnoDB',missing=[],unique=true,indexColumns=REQUIRED_UNIQUE_INDEX,nonUnique=0}={}){
 return{async execute(sql){
  if(sql.includes('SELECT DATABASE()'))return[[{databaseName:'sbc_staging'}]];
  if(sql.includes('information_schema.TABLES'))return[table?[{tableName:'sbc_ai_conversations',engine}]:[]];
  if(sql.includes('information_schema.COLUMNS'))return[REQUIRED.filter(c=>!missing.includes(c)).map(columnName=>({columnName}))];
  if(sql.includes('information_schema.STATISTICS'))return[unique?indexColumns.map((columnName,index)=>({indexName:'uq_sbc_ai_conversation_turn',nonUnique,sequenceNumber:index+1,columnName})):[]];
  throw new Error('Unexpected SQL');
 }};
}
test('passes only when the append-only table and exact composite idempotency index are ready',async()=>{
 const result=await verifyConversationSchema(poolFixture());
 assert.equal(result.ok,true);assert.equal(result.readOnly,true);assert.equal(result.missingColumns.length,0);assert.equal(result.uniqueTurnIndex,true);
});
test('fails closed when table, required column, InnoDB or unique index is missing or malformed',async()=>{
 const malformedIndex=REQUIRED_UNIQUE_INDEX.slice();malformedIndex[4]='speaker_wrong';
 const reversedIndex=REQUIRED_UNIQUE_INDEX.slice().reverse();
 for(const fixture of [{table:false},{engine:'MyISAM'},{missing:['content_hash']},{unique:false},{indexColumns:malformedIndex},{indexColumns:reversedIndex},{nonUnique:1}]){
  const result=await verifyConversationSchema(poolFixture(fixture));assert.equal(result.ok,false);
 }
});
test('requires a selected database and never runs DDL',async()=>{
 const p={async execute(sql){assert.doesNotMatch(sql,/CREATE|ALTER|DROP|INSERT|UPDATE|DELETE/i);return[[{databaseName:''}]];}};
 await assert.rejects(()=>verifyConversationSchema(p),/staging database is not selected/);
});
