'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {runGate}=require('../scripts/sbc-production-gate.cjs');
const sha='a'.repeat(40);
const env={SBC_CALL_COMMAND_TWIML_APP_SID:'AP'+'a'.repeat(32)};
test('valid artifact and configured SID do not certify unobserved production',async()=>{
 const r=await runGate({env,expectedCommit:sha,verifyArtifact:()=>({sourceCommit:sha,receipt:'VERIFIED',checked:101})});
 assert.equal(r.checks.release.status,'PASS');
 assert.equal(r.checks.twimlConfiguration.status,'PASS');
 assert.equal(r.checks.liveDial.status,'UNVERIFIED');
 assert.equal(r.readyForProduction,false);
});
test('stale artifact and missing independent pin fail closed',async()=>{
 for(const expectedCommit of [undefined,'b'.repeat(40)]){
  const r=await runGate({env,expectedCommit,verifyArtifact:()=>({sourceCommit:sha,receipt:'VERIFIED',checked:101})});
  assert.notEqual(r.checks.release.status,'PASS');
 }
});
test('exceptions and credentials never appear in report',async()=>{
 const r=await runGate({env:{SBC_CALL_COMMAND_TWIML_APP_SID:'secret-placeholder'},expectedCommit:sha,verifyArtifact:()=>{throw Error('private-password');}});
 assert.equal(r.checks.release.status,'FAIL');
 assert.equal(r.checks.twimlConfiguration.status,'FAIL');
 assert.doesNotMatch(JSON.stringify(r),/private-password|secret-placeholder/);
});
test('read-only SQL check requires MySQL 8, strict mode, correct schema and exact read-only transaction',async()=>{
 const rows=[{version:'8.0.40',mode:'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION',schemaName:'preview',readOnly:1}];
 const r=await runGate({env,expectedCommit:sha,verifyArtifact:()=>({sourceCommit:sha,receipt:'VERIFIED',checked:101}),inspectDatabase:async()=>rows[0],expectedSchema:'preview'});
 assert.equal(r.checks.mysql.status,'PASS');
 assert.equal(r.checks.writer.status,'UNVERIFIED');
 assert.equal(r.readyForProduction,false);
 for(const patch of [{version:'5.7.1'},{mode:'NO_ENGINE_SUBSTITUTION'},{schemaName:'production'},{readOnly:0}]){
  const x=await runGate({env,expectedCommit:sha,verifyArtifact:()=>({sourceCommit:sha,receipt:'VERIFIED',checked:101}),inspectDatabase:async()=>({...rows[0],...patch}),expectedSchema:'preview'});
  assert.equal(x.checks.mysql.status,'FAIL');
 }
});

const {inspectOperational,backupObservation}=require('../scripts/sbc-production-gate-evidence.cjs');
const now=Date.parse('2026-12-12T20:00:00Z');
function dbFixture({hold=0,stale=false,lock=12}={}){
 return {query:async(sql,args)=>{
  assert.match(sql,/^SELECT /);
  if(sql.includes('IS_USED_LOCK'))return [[{owner:lock}]];
  if(sql.includes('INFORMATION_SCHEMA.STATISTICS'))return [[{name:'uq_tenant_idem',nonUnique:0,cols:'tenant_id,idempotency_key'},{name:'idx_ready',nonUnique:1,cols:'tenant_id,status,next_attempt_at'},{name:'idx_lease',nonUnique:1,cols:'tenant_id,status,lease_expires_at'}]];
  if(sql.includes('INFORMATION_SCHEMA.COLUMNS'))return [['id','tenant_id','idempotency_key','channel','recipient','payload_json','status','attempts','max_attempts','lease_token','lease_expires_at','next_attempt_at','provider_message_id','last_error','created_at','sent_at'].map(name=>({name,engine:'InnoDB'}))];
  if(sql.includes('sbc_messaging_outbox_v1')){assert.deepEqual(args,[7]);return [[{ambiguous:hold,deadLetters:0,expiredLeases:0}]];}
  if(sql.includes('sbc_agent_memory')){assert.equal(args[0],7);return [[{value_json:JSON.stringify({schema:1,observedAt:now-(stale?400000:1000),mode:'OBSERVED',cycleAt:now-(stale?400000:2000),incidents:{}})}]];}
  assert.fail('unexpected query');
 }};
}
test('real watchdog contract and scoped outbox observations are read-only; lock ownership alone is not writer authorization',async()=>{
 const r=await inspectOperational(dbFixture(),7,()=>now);
 assert.equal(r.watchdog.status,'PASS');
 assert.equal(r.outboxHolds.status,'PASS');
 assert.equal(r.outboxSchema.status,'PASS');
 assert.equal(r.writerLock.status,'PASS');
 assert.equal(r.writer.status,'UNVERIFIED');
});
test('stale watchdog, ambiguous hold and absent lock block their respective checks',async()=>{
 const r=await inspectOperational(dbFixture({hold:2,stale:true,lock:null}),7,()=>now);
 for(const k of ['watchdog','outboxHolds','writerLock'])assert.equal(r[k].status,'FAIL');
});
test('a missing tenant cannot read operational data',async()=>{
 const r=await inspectOperational({query:()=>assert.fail()},undefined,()=>now);
 assert.equal(r.watchdog.status,'UNVERIFIED');
 assert.equal(r.outboxHolds.status,'UNVERIFIED');
});
test('fresh pinned backup bytes are not restore certification',async()=>{
 const r=await backupObservation({root:'/private/backup',manifestSha256:'a'.repeat(64),verify:async()=>({integrityVerified:true,fresh:true,restoreVerified:false})});
 assert.equal(r.backupIntegrity.status,'PASS');
 assert.equal(r.backupRestore.status,'UNVERIFIED');
});
test('tampered or stale backup evidence fails closed and does not leak paths',async()=>{
 const r=await backupObservation({root:'/private/secret',manifestSha256:'a'.repeat(64),verify:async()=>{throw Error('/private/secret')}});
 assert.equal(r.backupIntegrity.status,'FAIL');
 assert.doesNotMatch(JSON.stringify(r),/private/);
});

test('matching staged artifact cannot substitute for independent hosted identity',async()=>{
 const r=await runGate({env,expectedCommit:sha,verifyArtifact:()=>({sourceCommit:sha,receipt:'VERIFIED',checked:101}),inspectHosted:async()=>({schema:'SBC_AM_RELEASE_GUARDIAN_V1',status:'HOLD',checks:{preview:'MATCH',published:'MISMATCH'},readOnly:true,productionCertified:false})});
 assert.equal(r.checks.release.status,'PASS');assert.equal(r.checks.hostedPreview.status,'PASS');assert.equal(r.checks.hostedPublished.status,'FAIL');assert.equal(r.readyForProduction,false);
});
test('hosted identity matches never certify unobserved workflow',async()=>{
 const r=await runGate({env,expectedCommit:sha,verifyArtifact:()=>({sourceCommit:sha,receipt:'VERIFIED',checked:101}),inspectHosted:async()=>({schema:'SBC_AM_RELEASE_GUARDIAN_V1',status:'MATCH',checks:{preview:'MATCH',published:'MATCH'},readOnly:true,productionCertified:false})});
 assert.equal(r.checks.hostedPreview.status,'PASS');assert.equal(r.checks.hostedPublished.status,'PASS');
 for(const k of ['ownerWorkstation','managerWorkstation','researchWorkstation','fulfillment','recurringBilling','scalability'])assert.equal(r.checks[k].status,'UNVERIFIED');
 assert.equal(r.productionCertified,false);assert.equal(r.readyForProduction,false);
});
