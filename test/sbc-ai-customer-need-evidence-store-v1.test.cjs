'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSbcAiCustomerNeedEvidenceStore}=require('../enterprise/sbc-ai-customer-need-evidence-store-v1.cjs');
const {verifyCustomerNeedSchema,REQUIRED,REQUIRED_UNIQUE_INDEX}=require('../scripts/sbc-ai-customer-need-schema-verify.cjs');

function fakePool(){
 const events=[];let nextId=1;
 async function execute(sql,params=[]){
  if(sql.startsWith('INSERT INTO sbc_ai_customer_need_events')){
   const revoked=sql.includes("VALUES (?,?,?,'revoked'");
   const eventType=revoked?'revoked':'confirmed';
   let tenantId,customerId,needCode,sourceRef,sourceType,evidenceSummary,evidenceHash,idempotencyKey,requestHash,actorId;
   if(revoked)[tenantId,customerId,needCode,sourceRef,evidenceSummary,evidenceHash,idempotencyKey,requestHash,actorId]=params;
   else [tenantId,customerId,needCode,sourceRef,sourceType,evidenceSummary,evidenceHash,idempotencyKey,requestHash,actorId]=params;
   if(revoked)sourceType='owner_revocation';
   const prior=events.find(row=>row.tenantId===tenantId&&row.customerId===customerId&&row.needCode===needCode&&row.idempotencyKey===idempotencyKey);
   if(prior){const error=new Error('duplicate');error.code='ER_DUP_ENTRY';throw error;}
   const row={id:nextId++,tenantId,customerId,needCode,eventType,sourceRef,sourceType,evidenceSummary,evidenceHash,idempotencyKey,requestHash,actorId,createdAt:new Date().toISOString()};
   events.push(row);return[{insertId:row.id,affectedRows:1}];
  }
  if(sql.startsWith('SELECT id,event_type,request_hash')){
   const [tenantId,customerId,needCode,idempotencyKey]=params;
   return[events.filter(row=>row.tenantId===tenantId&&row.customerId===customerId&&row.needCode===needCode&&row.idempotencyKey===idempotencyKey).map(row=>({id:row.id,event_type:row.eventType,requestHash:row.requestHash}))];
  }
  if(sql.startsWith('SELECT c.id')){
   const [tenantId,customerId]=params;
   const selected=events.filter(row=>row.tenantId===tenantId&&row.customerId===customerId&&row.eventType==='confirmed'&&!events.some(other=>other.tenantId===tenantId&&other.customerId===customerId&&other.needCode===row.needCode&&((other.eventType==='revoked'&&other.id>row.id)||(other.eventType==='confirmed'&&other.id>row.id))));
   return[selected.sort((a,b)=>b.id-a.id).slice(0,40).map(row=>({id:row.id,needCode:row.needCode,sourceRef:row.sourceRef,sourceType:row.sourceType,evidenceSummary:row.evidenceSummary,evidenceHash:row.evidenceHash,confirmedBy:row.actorId,confirmedAt:row.createdAt}))];
  }
  return[[]];
 }
 const connection={execute,async beginTransaction(){},async commit(){},async rollback(){},release(){}};
 return{events,execute,async getConnection(){return connection;}};
}
function actor(){return{id:'owner-1',role:'owner'};}
function makeStore(pool,overrides={}){return createSbcAiCustomerNeedEvidenceStore({pool,enabled:true,schemaVerified:true,authorize:async()=>true,...overrides});}

test('customer need evidence store is disabled until explicitly enabled and schema verified',async()=>{
 const store=createSbcAiCustomerNeedEvidenceStore({pool:fakePool(),enabled:true,schemaVerified:false,authorize:async()=>true});
 assert.equal(store.enabled,false);
 await assert.rejects(()=>store.listActive({tenantId:7,customerId:'c1',actor:actor()}),error=>error.code==='CUSTOMER_NEED_STORE_DISABLED');
});

test('owner-confirmed need evidence is stored append-only with redaction and returned as active',async()=>{
 const pool=fakePool(),store=makeStore(pool);
 const result=await store.confirm({tenantId:7,customerId:'c1',actor:actor(),sourceRef:'inquiry-9',sourceType:'crm_inquiry',
  evidenceSummary:'Customer said they need a one-page website. Contact owner@example.com at 305-555-0100.',
  needCodes:['single_page_web_presence'],idempotencyKey:'confirm-9'});
 assert.equal(result.items[0].status,'confirmed');
 const active=await store.listActive({tenantId:7,customerId:'c1',actor:actor()});
 assert.equal(active.length,1);
 assert.equal(active[0].needCode,'single_page_web_presence');
 assert.doesNotMatch(active[0].evidenceSummary,/owner@example\.com|305-555-0100/);
 assert.equal(pool.events.length,1);
});

test('idempotent confirmations return the original event and reject conflicting reuse',async()=>{
 const pool=fakePool(),store=makeStore(pool);
 const input={tenantId:7,customerId:'c1',actor:actor(),sourceRef:'inquiry-9',sourceType:'crm_inquiry',
  evidenceSummary:'Customer confirmed a one-page website need.',needCodes:['single_page_web_presence'],idempotencyKey:'same-key'};
 const first=await store.confirm(input),second=await store.confirm(input);
 assert.equal(first.items[0].id,second.items[0].id);
 assert.equal(second.items[0].status,'already_confirmed');
 await assert.rejects(()=>store.confirm({...input,evidenceSummary:'Different customer statement.'}),error=>error.code==='CUSTOMER_NEED_IDEMPOTENCY_CONFLICT');
 assert.equal(pool.events.length,1);
});

test('revocation is a new event and removes the need from the active projection',async()=>{
 const pool=fakePool(),store=makeStore(pool);
 await store.confirm({tenantId:7,customerId:'c1',actor:actor(),sourceRef:'inquiry-9',evidenceSummary:'Customer requested a one-page website.',needCodes:['single_page_web_presence'],idempotencyKey:'confirm-1'});
 await store.revoke({tenantId:7,customerId:'c1',actor:actor(),sourceRef:'inquiry-9',reason:'Owner corrected the discovery record.',needCodes:['single_page_web_presence'],idempotencyKey:'revoke-1'});
 assert.equal((await store.listActive({tenantId:7,customerId:'c1',actor:actor()})).length,0);
 assert.equal(pool.events.length,2);
});

test('rejects unknown need codes and denies unauthorized scope',async()=>{
 const pool=fakePool(),store=makeStore(pool);
 await assert.rejects(()=>store.confirm({tenantId:7,customerId:'c1',actor:actor(),sourceRef:'i1',evidenceSummary:'Need',needCodes:['guaranteed_google_rankings'],idempotencyKey:'x'}),error=>error.code==='CUSTOMER_NEED_CODES_INVALID');
 const denied=makeStore(pool,{authorize:async()=>false});
 await assert.rejects(()=>denied.listActive({tenantId:7,customerId:'c1',actor:actor()}),error=>error.code==='CUSTOMER_NEED_ACCESS_DENIED');
 assert.equal(pool.events.length,0);
});

test('read-only schema verifier checks required columns and InnoDB engine',async()=>{
 const pool={async execute(sql){
  if(sql.startsWith('SELECT DATABASE'))return[[{databaseName:'staging'}]];
  if(sql.includes('information_schema.TABLES'))return[[{engine:'InnoDB'}]];
  if(sql.includes('information_schema.COLUMNS'))return[REQUIRED.map(columnName=>({columnName}))];
  if(sql.includes('information_schema.STATISTICS'))return[REQUIRED_UNIQUE_INDEX.map((columnName,index)=>({indexName:'uq_sbc_ai_customer_need_idempotency',nonUnique:0,sequenceNumber:index+1,columnName}))];
  return[[]];
 }};
 const result=await verifyCustomerNeedSchema(pool);
 assert.equal(result.ok,true);
 assert.equal(result.engineOk,true);
 assert.deepEqual(result.missingColumns,[]);
});

test('schema verifier rejects a missing composite idempotency index',async()=>{
 const pool={async execute(sql){
  if(sql.startsWith('SELECT DATABASE'))return[[{databaseName:'staging'}]];
  if(sql.includes('information_schema.TABLES'))return[[{engine:'InnoDB'}]];
  if(sql.includes('information_schema.COLUMNS'))return[REQUIRED.map(columnName=>({columnName}))];
  if(sql.includes('information_schema.STATISTICS'))return[[]];
  return[[]];
 }};
 const result=await verifyCustomerNeedSchema(pool);
 assert.equal(result.ok,false);
 assert.equal(result.uniqueIdempotencyIndex,false);
});

test('active need projection returns only the newest confirmation per need code',async()=>{
 const pool=fakePool(),store=makeStore(pool);
 const base={tenantId:7,customerId:'c1',actor:actor(),sourceRef:'inquiry-9',evidenceSummary:'Customer explicitly requested a one-page website.',needCodes:['single_page_web_presence']};
 await store.confirm({...base,idempotencyKey:'confirm-old'});
 await store.confirm({...base,sourceRef:'inquiry-10',evidenceSummary:'Customer reconfirmed a one-page website need.',idempotencyKey:'confirm-new'});
 const active=await store.listActive({tenantId:7,customerId:'c1',actor:actor()});
 assert.equal(active.length,1);
 assert.equal(active[0].sourceRef,'inquiry-10');
});
