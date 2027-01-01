'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {executeWithSpendLedger}=require('../enterprise/sbc-ai-spend-execution-v1.cjs');
function fakeLedger({deny=false}={}){
 const calls=[];return {calls,async reserve(x){calls.push({type:'reserve',x});if(deny)throw Object.assign(Error('cap exceeded'),{code:'SBC_AI_BUDGET_EXCEEDED'});return{id:'r-1'};},async commitUsage(x){calls.push({type:'commit',x});if(x.actualCostUsd>1)throw Object.assign(Error('overrun'),{code:'SBC_AI_RESERVATION_OVERRUN'});return{status:'committed'};},async release(x){calls.push({type:'release',x});return{status:'released'};},async freezeReservation(x){calls.push({type:'freeze',x});return{status:'frozen'};}};
}
test('reserves shared budget before provider execution and commits actual usage',async()=>{
 const ledger=fakeLedger(),order=[];
 const result=await executeWithSpendLedger({ledger,providerName:'openai',category:'model',maxChargeUsd:0.8,idempotencyKey:'task-1',provider:{execute:async()=>{order.push('provider');return{output:{answer:'ok'},actualCostUsd:0.2,providerEventId:'evt-1'};}},request:{prompt:'hello'},now:'2026-12-27T12:00:00Z'});
 assert.deepEqual(order,['provider']);assert.deepEqual(ledger.calls.map(x=>x.type),['reserve','commit']);assert.equal(result.output.answer,'ok');assert.equal(result.usage.actualCostUsd,0.2);
});
test('does not invoke provider when shared budget reservation is denied',async()=>{
 const ledger=fakeLedger({deny:true});let called=false;
 await assert.rejects(()=>executeWithSpendLedger({ledger,providerName:'openai',category:'model',maxChargeUsd:1,idempotencyKey:'task-1',provider:{execute:async()=>{called=true;return{};}},request:{}}),{code:'SBC_AI_BUDGET_EXCEEDED'});
 assert.equal(called,false);
});
test('releases reservation if provider execution fails',async()=>{
 const ledger=fakeLedger();
 await assert.rejects(()=>executeWithSpendLedger({ledger,providerName:'search',category:'search',maxChargeUsd:1,idempotencyKey:'task-1',provider:{execute:async()=>{throw Object.assign(Error('network down'),{definitelyNotCharged:true});}},request:{}}),/network down/);
 assert.deepEqual(ledger.calls.map(x=>x.type),['reserve','release']);
});
test('freezes the weekly budget when provider outcome is ambiguous',async()=>{
 const ledger=fakeLedger();
 await assert.rejects(()=>executeWithSpendLedger({ledger,providerName:'openai',category:'model',maxChargeUsd:1,idempotencyKey:'task-1',provider:{execute:async()=>{throw Error('connection lost after request');}},request:{}}),/connection lost/);
 assert.deepEqual(ledger.calls.map(x=>x.type),['reserve','freeze']);
});
test('requires provider event id and actual cost for reconciliation',async()=>{
 const ledger=fakeLedger();
 await assert.rejects(()=>executeWithSpendLedger({ledger,providerName:'openai',category:'model',maxChargeUsd:1,idempotencyKey:'task-1',provider:{execute:async()=>({output:'ok'})},request:{}}),/actualCostUsd/);
 assert.deepEqual(ledger.calls.map(x=>x.type),['reserve','freeze']);
});
test('does not attempt to release a reservation after ledger records a charge overrun',async()=>{
 const ledger=fakeLedger();
 await assert.rejects(()=>executeWithSpendLedger({ledger,providerName:'openai',category:'model',maxChargeUsd:0.5,idempotencyKey:'task-1',provider:{execute:async()=>({output:'ok',actualCostUsd:1.2,providerEventId:'evt-1'})},request:{}}),{code:'SBC_AI_RESERVATION_OVERRUN'});
 assert.deepEqual(ledger.calls.map(x=>x.type),['reserve','commit','freeze']);
});
test('fails closed without ledger, provider adapter, or idempotency key',async()=>{
 await assert.rejects(()=>executeWithSpendLedger({provider:{execute:async()=>({})}}),/ledger/);
 await assert.rejects(()=>executeWithSpendLedger({ledger:fakeLedger(),provider:{},idempotencyKey:'x'}),/provider.execute/);
 await assert.rejects(()=>executeWithSpendLedger({ledger:fakeLedger(),provider:{execute:async()=>({})}}),/idempotencyKey/);
 const incompleteLedger={reserve:async()=>({id:'r'}),commitUsage:async()=>({}),release:async()=>({})};
 await assert.rejects(()=>executeWithSpendLedger({ledger:incompleteLedger,provider:{execute:async()=>({})},idempotencyKey:'x',providerName:'openai',category:'model',maxChargeUsd:1}),/freezeReservation/);
});

test('records leaf provider token usage and committed settlement through narrow telemetry hooks',async()=>{
 const ledger=fakeLedger(),events=[];
 const telemetry={recordSettlement:async event=>events.push({type:'settlement',event}),recordLeafProviderUsage:async event=>events.push({type:'usage',event})};
 const result=await executeWithSpendLedger({ledger,providerName:'openai:gpt-6.1-terra',category:'model',maxChargeUsd:1,idempotencyKey:'telemetry-1',
  provider:{execute:async()=>({output:{answer:'ok'},actualCostUsd:0.2,providerEventId:'evt-telemetry',usage:{inputTokens:17,outputTokens:9}})},
  telemetry,telemetryContext:{operationName:'account_manager_conversation',agentId:'FIRST_CONTACT',agentName:'First Contact',agentVersion:'1.0.0',conversationId:'conv-17'}});
 assert.equal(result.output.answer,'ok');
 assert.deepEqual(events.map(item=>item.type),['usage','settlement']);
 assert.deepEqual(events[0].event,{operationName:'account_manager_conversation',agentId:'FIRST_CONTACT',agentName:'First Contact',agentVersion:'1.0.0',conversationId:'conv-17',inputTokens:17,outputTokens:9});
 assert.deepEqual(events[1].event,{reservationId:'r-1',ledgerState:'committed',conversationId:'conv-17',agentId:'FIRST_CONTACT'});
});
test('records released and frozen settlement states only after the ledger transition succeeds',async()=>{
 const released=[],frozen=[];
 const telemetry={recordSettlement:async event=>released.push(event)};
 await assert.rejects(()=>executeWithSpendLedger({ledger:fakeLedger(),providerName:'search',category:'search',maxChargeUsd:1,idempotencyKey:'released-1',
  provider:{execute:async()=>{throw Object.assign(Error('not charged'),{definitelyNotCharged:true});}},telemetry}));
 assert.equal(released[0].ledgerState,'released');
 const telemetryFrozen={recordSettlement:async event=>frozen.push(event)};
 await assert.rejects(()=>executeWithSpendLedger({ledger:fakeLedger(),providerName:'search',category:'search',maxChargeUsd:1,idempotencyKey:'frozen-1',
  provider:{execute:async()=>{throw Error('ambiguous');}},telemetry:telemetryFrozen}));
 assert.equal(frozen[0].ledgerState,'frozen');
});

test('does not record a frozen settlement when the ledger freeze transition fails',async()=>{
 const ledger=fakeLedger();
 ledger.freezeReservation=async()=>{ledger.calls.push({type:'freeze'});throw Object.assign(Error('freeze failed'),{code:'FREEZE_FAILED'});};
 const events=[];
 await assert.rejects(()=>executeWithSpendLedger({ledger,providerName:'openai',category:'model',maxChargeUsd:0.5,idempotencyKey:'overrun-freeze-failure',
  provider:{execute:async()=>({output:'ok',actualCostUsd:1.2,providerEventId:'evt-overrun'})},
  telemetry:{recordSettlement:async event=>events.push(event)}}),error=>error.code==='SBC_AI_RESERVATION_OVERRUN'&&error.freezeErrorCode==='FREEZE_FAILED');
 assert.deepEqual(events,[]);
});
test('duplicate settlement telemetry insert is silently deduplicated without emitting a settlement event',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const start=source.indexOf(' async recordSettlement(record){');
 const end=source.indexOf('\n }\n});',start);
 assert.ok(start>=0&&end>start,'server.js settlement recorder must remain present');
 const method=source.slice(start,end+3);
 let emitted=0;
 const pool={execute:async()=>{throw Object.assign(Error('duplicate'),{code:'ER_DUP_ENTRY'});}};
 const authoritySymbol=Symbol('test-authority');
 const recorder=vm.runInNewContext('({'+method+'})',{mysqlPool:pool,SBC_AI_TELEMETRY_AUTHORITY:authoritySymbol,tagAuthoritativeRecord:record=>({...record,[authoritySymbol]:true}),emitFlatTelemetry:()=>{emitted++;}});
 const result=await recorder.recordSettlement({reservationId:'reservation-duplicate',ledgerState:'committed',conversationId:null,agentId:null});
 assert.equal(result,false);assert.equal(emitted,0);
});
