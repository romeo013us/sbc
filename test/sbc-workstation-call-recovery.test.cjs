'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {recover}=require('../enterprise/sbc-workstation-call-recovery.cjs');
const now=Date.parse('2026-12-12T15:00:00Z');
const meta=(status,extra={})=>({tenantId:1,actorId:'jm',status,expiresAt:'2026-12-12T14:30:00.000Z',...extra});
test('expired unused prepared attempt is retired, provider-started attempts are held',async()=>{
 const rows=[{id:'ccv3_'+'a'.repeat(32),tenant_id:1,meta_json:JSON.stringify(meta('PREPARED'))},{id:'ccv3_'+'b'.repeat(32),tenant_id:1,meta_json:JSON.stringify(meta('PREPARED',{parentCallSid:'CA-test'}))}];
 let updates=0;const pool={getConnection:async()=>({beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){},query:async(sql,args)=>{
  if(sql.startsWith('SELECT')){assert.equal(args[0],1);assert.match(sql,/FOR UPDATE SKIP LOCKED/);return [rows];}
  assert.match(sql,/UPDATE sbc_activities/);assert.equal(args[1],1);assert.equal(args[2],rows[0].id);assert.equal(JSON.parse(args[0]).status,'EXPIRED');updates++;return [{affectedRows:1}];
 }}),query:async(sql,args)=>{assert.equal(args[0],1);return [[{total:2}]];}};
 const r=await recover({pool,tenant:1,canRun:()=>true,clock:()=>now});
 assert.equal(updates,1);assert.equal(r.expiredPreparesRecovered,1);assert.equal(r.staleDialingHolds,2);assert.equal(r.invalidCallEvidence,1);
});
test('master disabled cannot acquire a connection',async()=>{
 await assert.rejects(recover({pool:{getConnection:async()=>{throw Error('unexpected connection');}},tenant:1,canRun:()=>false}),/WRITER_CLOSED/);
});
