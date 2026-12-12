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
