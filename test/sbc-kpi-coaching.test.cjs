'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {diagnoseFunnel,compareFunnel}=require('../enterprise/sbc-performance-intelligence-v1.cjs');
const baseline={attempts:300,conversations:30,opportunities:12,quotes:9,wins:3};
test('unreviewed evidence never produces coaching assignments',()=>{const r=diagnoseFunnel({counts:baseline});assert.equal(r.status,'EVIDENCE_REQUIRED');assert.deepEqual(r.recommendations,[]);});
test('contact gap maps to real Academy modules, not automatic certification',()=>{const r=diagnoseFunnel({counts:baseline,ownerReviewed:true});assert.equal(r.stages[0].ratePercent,10);assert.equal(r.stages[0].status,'BELOW_TARGET');assert.deepEqual(r.recommendations[0].moduleIds,['am-04','am-05']);assert.equal(r.automaticAssignment,false);});
test('small or zero denominators withhold the relevant rate diagnosis',()=>{const r=diagnoseFunnel({counts:{attempts:12,conversations:0,opportunities:0,quotes:0,wins:0},ownerReviewed:true});assert.equal(r.stages[0].status,'INSUFFICIENT_SAMPLE');assert.equal(r.stages[1].ratePercent,null);assert.deepEqual(r.recommendations,[]);});
test('missing or nonnested counts reject inconsistent cohorts',()=>{for(const counts of [{...baseline,quotes:20},{...baseline,wins:null}])assert.throws(()=>diagnoseFunnel({counts,ownerReviewed:true}),/INVALID_FUNNEL/);});
test('cohort comparison returns percentage point change only with reviewed sufficient samples',()=>{const r=compareFunnel({before:{counts:baseline,ownerReviewed:true},after:{counts:{attempts:300,conversations:60,opportunities:24,quotes:18,wins:6},ownerReviewed:true}});assert.equal(r.stages[0].changePoints,10);assert.equal(r.stages[0].improved,true);assert.equal(r.stages[3].changePoints,null);});
