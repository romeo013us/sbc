'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createMysqlExternalResearchStore}=require('../enterprise/sbc-ai-external-research-mysql-store-v1.cjs');
function poolFixture(){
 const state={calls:[],cache:new Map(),quota:new Map()};
 const pool={async beginTransaction(){},async commit(){},async rollback(){},release(){},async getConnection(){return pool;},async execute(sql,args=[]){
  state.calls.push({sql,args});
  if(sql.includes('SELECT packet_json')){
   const [tenant,customer,inputHash,asOf]=args;const row=state.cache.get([tenant,customer,inputHash].join('|'));
   return [row&&Date.parse(row.expiresAt)>Date.parse(asOf)?[{packetJson:row.packetJson}]:[],[]];
  }
  if(sql.includes('INSERT IGNORE INTO sbc_external_research_cache_quota')){
   const [inputHash,provider,day]=args;const key=[0,'',inputHash,provider,day].join('|');
   if(!state.quota.has(key))state.quota.set(key,0);
   return [{affectedRows:1},[]];
  }
  if(sql.includes('SELECT request_count FROM sbc_external_research_cache_quota')){
   const [inputHash,provider,day]=args;const key=[0,'',inputHash,provider,day].join('|');
   return [[{request_count:state.quota.get(key)||0}],[]];
  }
  if(sql.includes('UPDATE sbc_external_research_cache_quota SET request_count=request_count+1')){
   const [inputHash,provider,day,limit]=args;const key=[0,'',inputHash,provider,day].join('|');
   const count=state.quota.get(key)||0;
   if(count<limit){state.quota.set(key,count+1);return [{affectedRows:1},[]];}
   return [{affectedRows:0},[]];
  }
  if(sql.includes('INSERT INTO sbc_external_research_cache_quota')&&sql.includes('packet_json')){
   const [tenant,customer,inputHash,day,packetJson,expiresAt]=args;
   state.cache.set([tenant,customer,inputHash].join('|'),{packetJson,expiresAt});return [{affectedRows:1},[]];
  }
  throw new Error('Unexpected SQL: '+sql);
 }};
 return {pool,state};
}
test('persists and reads a tenant/customer/input-scoped 24-hour cache packet',async()=>{
 const {pool,state}=poolFixture(),store=createMysqlExternalResearchStore(pool);
 const input={tenantId:7,customerId:'cust-7',inputHash:'a'.repeat(64)};
 const packet={status:'complete',tenantId:7,subjectId:'cust-7'};
 await store.putCache({...input,packet,now:'2026-12-31T12:00:00.000Z'});
 const cached=await store.getCache({...input,now:'2026-12-31T13:00:00.000Z'});
 assert.deepEqual(cached,packet);
 assert.equal(state.calls.some(call=>call.sql.includes('expires_at>?')),true);
});
test('does not return expired or cross-customer cache entries',async()=>{
 const {pool}=poolFixture(),store=createMysqlExternalResearchStore(pool);
 const input={tenantId:7,customerId:'cust-7',inputHash:'b'.repeat(64)};
 await store.putCache({...input,packet:{value:1},now:'2026-12-30T12:00:00.000Z'});
 assert.equal(await store.getCache({...input,now:'2026-12-31T13:00:00.000Z'}),null);
 assert.equal(await store.getCache({...input,customerId:'cust-8',now:'2026-12-30T13:00:00.000Z'}),null);
});
test('atomically reserves daily provider quota and refuses the first request over the cap',async()=>{
 const {pool,state}=poolFixture(),store=createMysqlExternalResearchStore(pool);
 const input={tenantId:7,provider:'places_details',limit:2,now:'2026-12-31T12:00:00.000Z'};
 assert.equal((await store.reserveQuota(input)).allowed,true);
 assert.equal((await store.reserveQuota(input)).allowed,true);
 assert.equal((await store.reserveQuota(input)).allowed,false);
 assert.equal([...state.quota.values()][0],2);
 assert.ok(state.calls.some(call=>call.sql.includes('INSERT IGNORE INTO sbc_external_research_cache_quota')));
 assert.ok(state.calls.some(call=>call.sql.includes('FOR UPDATE')));
 assert.ok(state.calls.some(call=>call.sql.includes('request_count=request_count+1')));
});
test('validates tenant, customer, provider and hash bounds before SQL',async()=>{
 const {pool,state}=poolFixture(),store=createMysqlExternalResearchStore(pool);
 await assert.rejects(store.getCache({tenantId:0,customerId:'x',inputHash:'a'.repeat(64)}),error=>error.code==='SBC_EXTERNAL_RESEARCH_SCOPE_INVALID');
 await assert.rejects(store.reserveQuota({tenantId:7,provider:'unknown',limit:1}),/provider/i);
 assert.equal(state.calls.length,0);
});
