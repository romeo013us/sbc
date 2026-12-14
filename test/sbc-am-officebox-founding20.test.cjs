'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../enterprise/sbc-am-product-mastery-v1.cjs'),F=require('../enterprise/sbc-am-officebox-founding20-v1.cjs');
test('Office Box practice covers six commercial audiences and all four current catalog plans',()=>{
 const s=P.study().founding20;assert.equal(s.practiceOnly,true);assert.equal(s.certificationCredit,false);assert.equal(s.liveOutreachAuthorized,false);
 assert.equal(s.scenarios.length,6);assert.equal(new Set(s.scenarios.map(x=>x.id)).size,6);
 assert.equal(s.plans.length,4);
 for(const p of s.plans){const c=P.CATALOG.find(x=>x.id===p.id);assert.ok(c);assert.equal(p.referenceMonthly,c.referenceMonthly);assert.equal(p.recordCapacity,c.recordCapacity);}
 for(const x of s.scenarios){assert.ok(x.fictional);assert.ok(x.discovery.length>=3);assert.ok(x.demo.length>=3);assert.ok(x.caution);assert.ok(x.next);assert.ok(x.planIds.every(id=>s.plans.some(p=>p.id===id)));}
});
test('session-only knowledge practice includes feedback and no certification or operational mutations',()=>{
 const s=F.study(P.CATALOG);assert.ok(s.questions.length>=10);for(const q of s.questions){assert.equal(q.choices.length,3);assert.ok(Number.isInteger(q.correct)&&q.correct>=0&&q.correct<3);assert.ok(q.feedback);}
 assert.equal(s.handoff.length>=8,true);assert.equal(s.ownerReviewRequired,true);assert.equal(s.paymentAuthorized,false);
});
test('same existing Academy entry and renderer exist in both release roots',()=>{
 const root=path.join(__dirname,'..');for(const base of ['public','browser_public']){
  const html=fs.readFileSync(path.join(root,base,'sbc-am-academy.html'),'utf8'),js=fs.readFileSync(path.join(root,base,'sbc-am-product-mastery-v1.js'),'utf8');
  assert.match(html,/data-pm-tab="founding20"/);assert.match(js,/showFounding20/);assert.match(js,/data\.founding20/);
 }
 for(const file of ['sbc-am-academy.html','sbc-am-product-mastery-v1.js'])assert.equal(fs.readFileSync(path.join(root,'public',file),'utf8'),fs.readFileSync(path.join(root,'browser_public',file),'utf8'));
});
