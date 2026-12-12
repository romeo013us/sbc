'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scan}=require('../enterprise/sbc-workstation-watchdog.cjs');
const users=[{id:'jm',role:'account_manager',tenantId:1,active:true}];
const rows=Array.from({length:25},(_,i)=>({id:'a'+i,assigned_to:'jm',phone:'',tenant_id:1}));
const config={configured:true,enabled:true};
test('native watchdog reports entire missing-phone portfolio without writes or external calls',async()=>{
 const pool={query:async(sql,args)=>{assert.match(sql,/^SELECT /);assert.equal(args[0],1);return [rows];}};
 const r=await scan({pool,tenant:1,users,config,canRun:()=>true});
 assert.equal(r.eligible,1);assert.equal(r.held,1);assert.equal(r.created,0);assert.equal(r.allMissingPortfolios,1);assert.equal(r.missingPhones,25);
});
test('disabled master gate does not query and foreign tenant rows fail closed',async()=>{
 let calls=0;const pool={query:async()=>{calls++;return [[{...rows[0],tenant_id:2}]];}};
 await assert.rejects(scan({pool,tenant:1,users,config,canRun:()=>false}),/AGENT_POLICY_HOLD/);assert.equal(calls,0);
 await assert.rejects(scan({pool,tenant:1,users,config,canRun:()=>true}),/AGENT_EVIDENCE_UNVERIFIED/);
});
test('provider setup failure is a distinct system hold even without staff',async()=>{
 const r=await scan({pool:{query:async()=>[[]]},tenant:1,users:[],config:{configured:false,enabled:false},canRun:()=>true});
 assert.equal(r.providerBlocked,1);assert.equal(r.held,1);assert.equal(r.allMissingPortfolios,0);
});

test('durable incidents are deduplicated and require two distinct clean minute checks before recovery',async()=>{
 const {recordIncidents}=require('../enterprise/sbc-workstation-watchdog.cjs');
 let stored=null,writes=0,now=Date.parse('2026-12-12T06:00:00Z');
 const pool={query:async(sql,args)=>{
  if(sql.startsWith('SELECT')){assert.deepEqual(args,[1]);return [stored===null?[]:[{value_json:stored}]];}
  assert.match(sql,/INSERT INTO sbc_agent_memory/);assert.equal(args[1],1);stored=args[2];writes++;return [{affectedRows:1}];
 }};
 const run=(missingPhones,providerBlocked=0)=>recordIncidents({pool,tenant:1,report:{missingPhones,providerBlocked},canRun:()=>true,clock:()=>now});
 assert.equal((await run(25,1)).openIncidents,2);assert.equal(writes,1);
 now+=60000;assert.equal((await run(25,1)).created,0);assert.equal(writes,1);
 now+=60000;let r=await run(0,0);assert.equal(r.pendingRecovery,2);assert.equal(r.openIncidents,0);
 assert.equal((await run(0,0)).pendingRecovery,2,'same minute cannot verify recovery');
 now+=60000;r=await run(0,0);assert.equal(r.pendingRecovery,0);assert.equal(r.recoveredIncidents,2);
 assert.equal(JSON.parse(stored).incidents.PHONE_FIELDS_MISSING.state,'RECOVERED');
 assert.equal((await run(0,0)).created,0);
 now+=60000;assert.equal((await run(1)).openIncidents,1);
});
test('incident evidence is not reported as committed if persistence or policy fails',async()=>{
 const {recordIncidents}=require('../enterprise/sbc-workstation-watchdog.cjs');
 const report={missingPhones:2,providerBlocked:0};let calls=0;
 const pool={query:async()=>{calls++;return [[]];}};
 await assert.rejects(recordIncidents({pool,tenant:1,report,canRun:()=>false}),/AGENT_POLICY_HOLD/);
 assert.equal(calls,0);
 await assert.rejects(recordIncidents({pool,tenant:1,report,canRun:()=>true}),/WATCHDOG_READBACK_FAILED/);
});
