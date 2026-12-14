'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {withPublisherLock,receiptImportPlan,importReceipts}=require('../sbc-social-command-cutover-v1.cjs');
const account='1473280249199334';
const row={slot:'2026-12-09/17:39',channel:'facebook',account,receipt:'1473280249199334_122111388777563146',state:'ACCEPTED'};
function pool(acquired=1){
 const calls=[];
 const conn={execute:async(sql)=>{calls.push(sql);return [[{value:sql.includes('GET_LOCK')?acquired:1}]];},release:()=>calls.push('release'),destroy:()=>calls.push('destroy')};
 return {calls,getConnection:async()=>conn};
}
test('advisory lock pins a single connection through callback and releases',async()=>{const p=pool();const x=await withPublisherLock(p,async()=>{p.calls.push('work');return 42;});assert.equal(x,42);assert.match(p.calls[0],/GET_LOCK/);assert.equal(p.calls[1],'work');assert.match(p.calls[2],/RELEASE_LOCK/);assert.equal(p.calls[3],'release');});
test('busy lock never invokes callback',async()=>{const p=pool(0);await assert.rejects(withPublisherLock(p,async()=>assert.fail('work')),/LOCK_UNAVAILABLE/);assert.deepEqual(p.calls.slice(1),['release']);});
test('callback exception still releases lock',async()=>{const p=pool();await assert.rejects(withPublisherLock(p,async()=>{throw Error('work failed')}),/work failed/);assert.match(p.calls[1],/RELEASE_LOCK/);});
test('receipt manifest rejects conflicting slot or repeated receipt',()=>{assert.throws(()=>receiptImportPlan([row,{...row,receipt:'other'}]),/CONFLICT/);assert.throws(()=>receiptImportPlan([row,{...row,slot:'2026-12-09/21:39'}]),/CONFLICT/);});
test('historic live status requires independently matched evidence',()=>{assert.throws(()=>receiptImportPlan([{...row,state:'LIVE'}]),/READBACK/);assert.equal(receiptImportPlan([row,row]).length,1);});
test('import defaults to preview without database writes',async()=>{const result=await importReceipts({rows:[row],connection:{execute:async()=>assert.fail('no writes')}});assert.equal(result.status,'PREVIEW');assert.equal(result.count,1);});
test('import refuses unverified authority',async()=>{await assert.rejects(importReceipts({rows:[row],execute:true}),/IMPORT_AUTHORITY/);});
test('import rolls back on conflicting existing receipt',async()=>{const calls=[];const connection={beginTransaction:async()=>calls.push('begin'),execute:async(sql)=>{if(sql.includes('IS_USED_LOCK'))return [[{value:1}]];if(sql.startsWith('SELECT'))return [[{receipt_id:'different',state:'ACCEPTED'}]];assert.fail('no overwrite');},rollback:async()=>calls.push('rollback'),commit:async()=>calls.push('commit')};await assert.rejects(importReceipts({rows:[row],execute:true,authority:{ownerApproved:true,writerReady:true,legacyStopped:true,lockHeld:true},connection}),/CONFLICT/);assert.deepEqual(calls,['begin','rollback']);});
test('lost database lock prevents import',async()=>{const calls=[];const connection={beginTransaction:async()=>calls.push('begin'),execute:async()=>[[{value:0}]],rollback:async()=>calls.push('rollback')};await assert.rejects(importReceipts({rows:[row],execute:true,authority:{ownerApproved:true,writerReady:true,legacyStopped:true,lockHeld:true},connection}),/LOCK_UNAVAILABLE/);assert.deepEqual(calls,['begin','rollback']);});
