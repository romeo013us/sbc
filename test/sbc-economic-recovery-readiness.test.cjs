'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
function fresh(){const path=require.resolve('../enterprise/v56220-economic-control');delete require.cache[path];return require(path);}

test('missing economic source tables hold reconciliation without DDL or financial writes',async()=>{
 const queries=[];const pool={query:async(sql)=>{queries.push(sql);if(sql.includes('information_schema.TABLES'))return [[{table_name:'sbc_v56220_economic_ledger'}]];throw Error('Unexpected query: '+sql)}};
 const E=fresh();E.init({mysqlPool:pool,canWrite:()=>true,autoStart:false});
 const result=await E.run(1);assert.equal(result.ok,false);assert.equal(result.reason,'ECONOMIC_SCHEMA_MISSING');assert.ok(result.missingTables.includes('sbc_v56200_cost_ledger'));assert.equal(queries.length,1);
 const status=await E.status(1);assert.equal(status.ok,false);assert.equal(status.coverageComplete,false);assert.equal(status.snapshot,null);
 await assert.rejects(E.calculate(1),/ECONOMIC_SCHEMA_MISSING/);
 assert.ok(queries.every(q=>q.includes('information_schema.TABLES')));
});
test('closed writer gate performs no financial mutations or schema work',async()=>{
 const queries=[];const E=fresh();E.init({mysqlPool:{query:async(sql)=>{queries.push(sql);throw Error('unexpected query')}},canWrite:()=>false,autoStart:false});
 assert.equal((await E.run(1)).reason,'ECONOMIC_WRITER_CLOSED');
 await assert.rejects(E.recordCash({tenantId:1,amount:1}),/ECONOMIC_WRITER_CLOSED/);
 assert.equal(queries.length,0);
});
test('all six original tables visible does not certify historical financial coverage',async()=>{
 const names=["sbc_v56200_cost_ledger","sbc_v56210_acquisition_spend","sbc_v56200_funnel_events","sbc_v56220_economic_ledger","sbc_v56220_economic_snapshots","sbc_v56220_owner_exceptions"];
 const E=fresh();E.init({mysqlPool:{query:async(sql)=>{assert.ok(sql.includes('information_schema.TABLES'));return [names.map(table_name=>({table_name}))]}},canWrite:()=>true,autoStart:false});
 const s=await E.schemaStatus();assert.equal(s.schemaReady,true);assert.equal(s.coverageComplete,false);assert.deepEqual(s.missingTables,[]);
});
