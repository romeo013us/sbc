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
