'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {transition,review}=require('../enterprise/sbc-am-recording-qa-v1.cjs');
const now='2026-12-14T20:00:00.000Z',attempt={tenantId:1,actorId:'m',status:'DIALING',answeredAt:'2026-12-14T19:59:00Z',childCallSid:'CA'+'1'.repeat(32)};
const actor={id:'m',role:'account_manager',tenantId:1,active:true};
const consent={action:'consent',allPartiesAgreed:true,disclosureVersion:'SBC_QA_DISCLOSURE_V1'};
test('consent is explicit and specific to an answered attempt; no recording starts',()=>{
 const r=transition({attempt,actor,tenantId:1,body:consent,now});
 assert.equal(r.state,'CONSENT_REPORTED');assert.equal(r.recordingStarted,false);assert.equal(r.audioAvailable,false);
 for(const body of [{...consent,allPartiesAgreed:false},{...consent,disclosureVersion:'old'}])assert.throws(()=>transition({attempt,actor,tenantId:1,body,now}));
 assert.throws(()=>transition({attempt:{...attempt,answeredAt:null},actor,tenantId:1,body:consent,now}));
 assert.throws(()=>transition({attempt,actor:{...actor,id:'other'},tenantId:1,body:consent,now}));
});
test('decline and withdrawal are terminal, can continue the call, and never create audio',()=>{
 const a=transition({attempt,actor,tenantId:1,body:{action:'decline'},now});
 assert.equal(a.state,'DECLINED');assert.equal(a.recordingStarted,false);
 assert.throws(()=>transition({attempt:{...attempt,recordingQa:a},actor,tenantId:1,body:consent,now}));
 const c=transition({attempt,actor,tenantId:1,body:consent,now});
 const w=transition({attempt:{...attempt,recordingQa:c},actor,tenantId:1,body:{action:'withdraw'},now});
 assert.equal(w.state,'WITHDRAWN');assert.equal(w.audioAvailable,false);
});
test('QA requires completed call and owner, is human-scored, and cannot claim playback',()=>{
 const input={scores:{rapport:2,discovery:2,listening:2,solution:2,pricing:2,nextStep:2},note:'Review based on conversation debrief.',basis:'DEBRIEF'};
 const owner={id:'o',role:'owner',tenantId:1};
 const r=review({attempt:{...attempt,status:'COMPLETED'},actor:owner,tenantId:1,body:input,now});
 assert.equal(r.score,100);assert.equal(r.audioReviewed,false);
 assert.throws(()=>review({attempt,actor:owner,tenantId:1,body:input,now}));
 assert.throws(()=>review({attempt:{...attempt,status:'COMPLETED'},actor,tenantId:1,body:input,now}));
 assert.throws(()=>review({attempt:{...attempt,status:'COMPLETED'},actor:owner,tenantId:1,body:{...input,basis:'RECORDING'},now}));
});
