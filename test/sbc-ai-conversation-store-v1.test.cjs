'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createSbcAiConversationStore}=require('../enterprise/sbc-ai-conversation-store-v1.cjs');
function fakePool(){
 const rows=[];
 return {rows,async execute(sql,params=[]){
  if(sql.startsWith('INSERT INTO sbc_ai_conversations')){
   const [tenantId,customerId,conversationId,turnId,role,content,contentHash]=params;
   const prior=rows.find(r=>r.tenantId===tenantId&&r.customerId===customerId&&r.conversationId===conversationId&&r.turnId===turnId&&r.role===role);
   if(prior){const e=new Error('duplicate');e.code='ER_DUP_ENTRY';throw e;}
   const row={id:rows.length+1,tenantId,customerId,conversationId,turnId,role,content,contentHash,createdAt:new Date('2026-12-27T12:00:00Z')};rows.push(row);return[{insertId:row.id,affectedRows:1}];
  }
  if(sql.includes('content_hash')){
   const [tenantId,customerId,conversationId,turnId,role]=params;
   return[rows.filter(r=>r.tenantId===tenantId&&r.customerId===customerId&&r.conversationId===conversationId&&r.turnId===turnId&&r.role===role).map(r=>({contentHash:r.contentHash}))];
  }
  if(sql.includes('FROM sbc_ai_conversations')){
   const [tenantId,customerId,conversationId,limit]=params;
   const result=rows.filter(r=>r.tenantId===tenantId&&r.customerId===customerId&&r.conversationId===conversationId).sort((a,b)=>b.id-a.id).slice(0,limit).map(r=>({...r,createdAt:r.createdAt}));
   return[result];
  }
  throw new Error('Unexpected SQL: '+sql);
 }};
}
const actor={id:'owner-1',role:'owner'};
test('conversation store is disabled by default and requires explicit activation',async()=>{
 const store=createSbcAiConversationStore({pool:fakePool(),authorize:async()=>true});
 assert.equal(store.enabled,false);
 await assert.rejects(()=>store.append({tenantId:7,customerId:'c1',conversationId:'conv1',turnId:'t1',role:'user',content:'hello',actor}),e=>e.code==='CONVERSATION_STORE_DISABLED');
});
test('requires explicit schema verification even when persistence is requested',async()=>{
 const store=createSbcAiConversationStore({pool:fakePool(),enabled:true,authorize:async()=>true});
 assert.equal(store.enabled,false);
 await assert.rejects(()=>store.append({tenantId:7,customerId:'c1',conversationId:'conv1',turnId:'t1',role:'user',content:'hello',actor}),e=>e.code==='CONVERSATION_STORE_DISABLED');
});
test('requires owner authorization and server-scoped tenant/customer identifiers',async()=>{
 const store=createSbcAiConversationStore({pool:fakePool(),enabled:true,schemaVerified:true,authorize:async()=>false});
 await assert.rejects(()=>store.append({tenantId:7,customerId:'c1',conversationId:'conv1',turnId:'t1',role:'user',content:'hello',actor}),e=>e.code==='CONVERSATION_ACCESS_DENIED');
});
test('stores redacted user and assistant turns with idempotent duplicate handling',async()=>{
 const pool=fakePool();const store=createSbcAiConversationStore({pool,enabled:true,schemaVerified:true,authorize:async()=>true});
 const input={tenantId:7,customerId:'c1',conversationId:'conv1',turnId:'t1',role:'user',content:'Email me at owner@example.com, call 305-555-0199',actor};
 const first=await store.append(input);const duplicate=await store.append(input);
 assert.equal(first.status,'stored');assert.equal(duplicate.status,'already_stored');
 assert.equal(pool.rows.length,1);assert.equal(pool.rows[0].content,'Email me at [email redacted], call [phone redacted]');
 await store.append({...input,role:'assistant',content:'I can help with your website.'});
 assert.equal(pool.rows.length,2);
});
test('rejects an idempotency collision with different message content',async()=>{
 const store=createSbcAiConversationStore({pool:fakePool(),enabled:true,schemaVerified:true,authorize:async()=>true});
 const input={tenantId:7,customerId:'c1',conversationId:'conv1',turnId:'t1',role:'user',content:'first',actor};
 await store.append(input);
 await assert.rejects(()=>store.append({...input,content:'different'}),e=>e.code==='CONVERSATION_IDEMPOTENCY_CONFLICT');
});
test('history is bounded, chronological and scoped to tenant customer and conversation',async()=>{
 const pool=fakePool();const store=createSbcAiConversationStore({pool,enabled:true,schemaVerified:true,authorize:async()=>true});
 for(let i=0;i<5;i++)await store.append({tenantId:7,customerId:'c1',conversationId:'conv1',turnId:'t'+i,role:'user',content:'message '+i,actor});
 await store.append({tenantId:8,customerId:'c1',conversationId:'conv1',turnId:'other',role:'user',content:'other tenant',actor});
 const history=await store.history({tenantId:7,customerId:'c1',conversationId:'conv1',actor,limit:3});
 assert.deepEqual(history.map(m=>m.content),['message 2','message 3','message 4']);
 assert.deepEqual(history.map(m=>m.turnId),['t2','t3','t4']);
 assert.equal(history.length,3);
});
