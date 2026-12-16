'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {coverage,attribution}=require('../enterprise/sbc-callback-coverage-v1.cjs');
test('standard Eastern weekday callback is manager responsibility',()=>{
 assert.equal(coverage({date:'2026-12-16',time:'10:00',responsibility:'manager'}).status,'STANDARD_SHIFT');
 assert.equal(coverage({date:'2026-12-16',time:'15:59',responsibility:'manager'}).status,'STANDARD_SHIFT');
});
test('after shift, paid lunch and weekend require coverage; no automatic authority',()=>{
 for(const [date,time] of [['2026-12-16','16:00'],['2026-12-16','18:30'],['2026-12-16','13:15'],['2026-12-19','11:00']]){
  const r=coverage({date,time,responsibility:'manager'});assert.equal(r.status,'COVERAGE_REQUIRED');assert.equal(r.extraWorkApproved,false);
 }
});
test('owner assistance request does not transfer responsibility or approve work',()=>{
 const r=coverage({date:'2026-12-16',time:'17:30',responsibility:'owner_help'});assert.equal(r.status,'OWNER_ASSISTANCE_REQUESTED');assert.equal(r.ownerAccepted,false);
});
test('missing, ambiguous or invalid time does not imply confirmed coverage',()=>{
 for(const v of [null,{date:'2026-12-16',time:''},{date:'2026-02-30',time:'11:00'},{date:'2026-12-16',time:'25:00'},{date:'2026-12-16',time:'11:00',timeZone:'Asia/Manila'}])assert.equal(coverage(v).status,'TIME_REVIEW_REQUIRED');
});
test('completion identifies actual actor separately from assigned manager; no award',()=>{
 const r=attribution({managerId:'jm',actorId:'owner'});assert.equal(r.callbackCompletedBy,'owner');assert.equal(r.assignedManagerId,'jm');assert.equal(r.commissionAwarded,false);assert.equal(r.saleClosed,false);
});
