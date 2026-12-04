'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../enterprise/sbc-am-training-budget-v1.cjs');
const P=require('../enterprise/sbc-am-product-mastery-v1.cjs');
test('four-day academy allocates exactly 24 paid hours across balanced six-hour days',()=>{
 assert.equal(B.POLICY.baseMinutes,1440);assert.equal(B.POLICY.baseShifts,4);
 assert.equal(P.SCHEDULE.length,4);
 assert.deepEqual(P.SCHEDULE.map(d=>d.blocks.reduce((n,b)=>n+b[1],0)),[360,360,360,360]);
});
test('sales readiness simulations expose customer facts but never private answer keys',()=>{
 const F=require('../enterprise/sbc-am-field-readiness-v1.cjs');
 const missions=F.publicMissions();
 assert(missions.length>=8);assert(missions.every(m=>m.steps.length===5));
 assert(!JSON.stringify(missions).includes('"correct"'));
 for(const m of missions){
  const key=F.MISSIONS.find(x=>x.id===m.id).steps.map(x=>x.correct);
  const r=F.grade(m.id,key);assert.equal(r.score,100);assert.equal(r.passed,true);assert.equal(r.certificationCredit,false);
  const wrong=key.slice();wrong[2]=(wrong[2]+1)%3;
  const fail=F.grade(m.id,wrong);assert.equal(fail.passed,false);assert.equal(fail.score,80);assert(fail.feedback.length===5);
  assert.throws(()=>F.grade(m.id,[0]),/INVALID/);
 }
 assert.throws(()=>F.grade('unknown',[0,0,0,0,0]),/UNKNOWN/);
});
test('readiness grading cannot change the real account or issue certification',()=>{
 const F=require('../enterprise/sbc-am-field-readiness-v1.cjs');
 const m=F.MISSIONS[0],r=F.grade(m.id,m.steps.map(x=>x.correct));
 assert.equal(r.liveOutreachAuthorized,false);assert.equal(r.paymentAuthorized,false);
 assert.equal(r.certificationCredit,false);
});
