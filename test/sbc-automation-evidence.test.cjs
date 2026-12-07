'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {executionDecision,proofSummary,automationScore}=require('../enterprise/sbc-automation-evidence-v1.cjs');
test('no adapter means blocked, not completed',()=>{assert.equal(executionDecision({action:'queue-outreach'}).status,'BLOCKED_UNBOUND');});
test('caller flags and synthetic envelopes are not business proof',()=>{assert.equal(executionDecision({action:'submit-vendor',verifiedProvider:true,result:{ok:true,verified:true}}).status,'BLOCKED_UNBOUND');});
test('protected money and security actions cannot run in legacy engine',()=>{for(const action of ['approve-refund','change-pricing','alter-payment-status','rotate-production-secret'])assert.equal(executionDecision({action}).status,'ESCALATED');});
test('historical completion is not verified execution',()=>{const r=proofSummary([{status:'COMPLETED',verification:{passed:true}},{status:'BLOCKED_UNBOUND'}]);assert.equal(r.legacyUnverified,1);assert.equal(r.blocked,1);assert.equal(r.verifiedCompleted,0);});
test('no evidence or incomplete coverage cannot earn a numeric score',()=>{assert.equal(automationScore({}).score,null);assert.equal(automationScore({verifiedCompleted:0,eligibleRuns:0,coverageComplete:true}).score,null);});

test('actual legacy Kim engine cannot claim execution and retries are reviewed',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
 const source=fs.readFileSync(require.resolve('../enterprise/kim-automation-os-v430.js'),'utf8');
 const m={exports:{}};
 vm.runInNewContext(source,{module:m,exports:m.exports,__dirname:'/test/enterprise',require(name){
  if(name==='fs')return {existsSync:()=>false,mkdirSync:()=>{},writeFileSync:()=>{}};
  if(name==='path')return path;if(name==='crypto')return crypto;
  if(name==='./sbc-automation-evidence-v1.cjs')return require('../enterprise/sbc-automation-evidence-v1.cjs');
  throw Error('Unexpected dependency: '+name);
 }});
 const kim=m.exports,def=kim.DEFINITIONS.find(x=>x.action==='queue-outreach')||kim.DEFINITIONS.find(x=>!/refund|secret|notar|pricing/i.test(x.action));
 const job=kim.enqueue(def,{fixture:true});job.status='RETRY';
 kim.process(10,{verifiedProvider:true});
 assert.equal(job.status,'BLOCKED_UNBOUND');assert.equal(job.verification.passed,false);
 assert.equal(kim.summary().executionEvidence.verifiedCompleted,0);
 assert.equal(kim.health().score,null);
 assert.equal(kim.capabilities().every(x=>x.executionReady===false),true);
 const previous=kim.state.jobs.length;kim.tick();assert.equal(kim.state.jobs.length,previous);
});
