'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {executionDecision,proofSummary,automationScore}=require('../enterprise/sbc-automation-evidence-v1.cjs');
test('no adapter means blocked, not completed',()=>{assert.equal(executionDecision({action:'queue-outreach'}).status,'BLOCKED_UNBOUND');});
test('caller flags and synthetic envelopes are not business proof',()=>{assert.equal(executionDecision({action:'submit-vendor',verifiedProvider:true,result:{ok:true,verified:true}}).status,'BLOCKED_UNBOUND');});
test('protected money and security actions cannot run in legacy engine',()=>{for(const action of ['approve-refund','change-pricing','alter-payment-status','rotate-production-secret'])assert.equal(executionDecision({action}).status,'ESCALATED');});
test('historical completion is not verified execution',()=>{const r=proofSummary([{status:'COMPLETED',verification:{passed:true}},{status:'BLOCKED_UNBOUND'}]);assert.equal(r.legacyUnverified,1);assert.equal(r.blocked,1);assert.equal(r.verifiedCompleted,0);});
test('no evidence or incomplete coverage cannot earn a numeric score',()=>{assert.equal(automationScore({}).score,null);assert.equal(automationScore({verifiedCompleted:0,eligibleRuns:0,coverageComplete:true}).score,null);});
