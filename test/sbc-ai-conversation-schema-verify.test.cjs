'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {verifyConversationSchema,REQUIRED}=require('../scripts/sbc-ai-conversation-schema-verify.cjs');
function poolFixture({table=true,engine='InnoDB',missing=[],unique=true}={}){
 return{async execute(sql,params){
  if(sql.includes('SELECT DATABASE()'))return[[{databaseName:'sbc_staging'}]];
  if(sql.includes('information_schema.TABLES'))return[table?[{tableName:'sbc_ai_conversations',engine}]:[]];
  if(sql.includes('information_schema.COLUMNS'))return[REQUIRED.filter(c=>!missing.includes(c)).map(columnName=>({columnName}))];
  if(sql.includes('information_schema.STATISTICS'))return[unique?[{indexName:'uq_sbc_ai_conversation_turn',nonUnique:0}]:[]];
  throw new Error('Unexpected SQL');
 }};
}
test('passes when the append-only conversation table schema is ready',async()=>{
 const result=await verifyConversationSchema(poolFixture());
 assert.equal(result.ok,true);assert.equal(result.readOnly,true);assert.equal(result.missingColumns.length,0);
});
test('fails closed when table, required column, InnoDB or unique index is missing',async()=>{
 for(const fixture of [{table:false},{engine:'MyISAM'},{missing:['content_hash']},{unique:false}]){
  const result=await verifyConversationSchema(poolFixture(fixture));assert.equal(result.ok,false);
 }
});
test('requires a selected database and never runs DDL',async()=>{
 const p={async execute(sql){assert.doesNotMatch(sql,/CREATE|ALTER|DROP|INSERT|UPDATE|DELETE/i);return[[{databaseName:''}]];}};
 await assert.rejects(()=>verifyConversationSchema(p),/staging database is not selected/);
});
