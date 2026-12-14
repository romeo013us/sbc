'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {assess}=require('../enterprise/sbc-am-production-readiness-v1.cjs');
const now=Date.parse('2026-12-14T22:00:00Z');
const staff=[{id:'jm',name:'JM',tenantId:1,role:'account_manager',active:true},{id:'foreign',tenantId:2,role:'account_manager'}];
const input={tenantId:1,now,staff,accounts:[{id:'a',tenant_id:1,assigned_to:'jm',status:'Lead',phone:'3055550100'}],calls:[],shifts:[],academy:{jm:true},writerReady:true,automationEnabled:true,refillScope:['1:jm'],phone:{status:'CONFIGURATION_READY',databaseReady:true,loggingReady:true,sdkReady:true,liveProviderVerified:false},followupStatus:'AVAILABLE'};
test('configuration and academy clearance do not prove production readiness',()=>{
 const r=assess(input);assert.equal(r.managers.length,1);assert.equal(r.managers[0].academy,'PASS');assert.equal(r.managers[0].calling,'UNVERIFIED');assert.equal(r.managers[0].timekeeping,'UNVERIFIED');assert.equal(r.productionReady,false);assert.equal(r.score,null);assert.equal(r.writes,0);
});
test('signed connected evidence is distinct from live end-to-end certification',()=>{
 const r=assess({...input,calls:[{id:'c1',tenantId:1,actorId:'jm',status:'COMPLETED',providerStatus:'completed',answeredAt:'2026-12-14T20:00:00Z',endedAt:'2026-12-14T20:02:00Z',childCallSid:'CA'+'1'.repeat(32)}],shifts:[{id:'s1',userId:'jm',tenantId:1,clockIn:'2026-12-14T15:00:00Z',clockOut:'2026-12-14T21:00:00Z',breaks:[{kind:'paid_lunch',paid:true,start:'2026-12-14T18:00:00Z',end:'2026-12-14T18:30:00Z'}]}]});
 assert.equal(r.managers[0].calling,'EVIDENCE_FOUND');assert.equal(r.managers[0].timekeeping,'EVIDENCE_FOUND');assert.equal(r.productionReady,false);assert.equal(r.recordingEnabled,false);
});
test('missing or contradictory evidence does not become a passing check',()=>{
 const r=assess({...input,academy:{jm:null},writerReady:false,automationEnabled:false,refillScope:[],phone:null,followupStatus:'UNAVAILABLE'});
 assert.equal(r.managers[0].academy,'UNVERIFIED');assert.equal(r.managers[0].refill,'BLOCKED');assert.equal(r.status,'BLOCKED');
 assert.throws(()=>assess({...input,accounts:[{...input.accounts[0],tenant_id:2}]}));
 assert.throws(()=>assess({...input,accounts:[input.accounts[0],input.accounts[0]]}));
});
