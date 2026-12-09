'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B=require('../enterprise/sbc-am-training-budget-v1.cjs'),A=require('../enterprise/sbc-am-academy-v1.cjs');
test('academy schedules four paid six-hour training days and never changes official clock',()=>{
 const db={settings:{v9:{timeEntries:[{id:'1',userId:'am',mode:'training',clockIn:'2026-12-01T15:00:00Z',clockOut:'2026-12-01T21:00:00Z'},{id:'2',userId:'am',mode:'training',clockIn:'2026-12-02T15:00:00Z',clockOut:'2026-12-02T21:00:00Z'},{id:'3',userId:'am',mode:'training',clockIn:'2026-12-03T15:00:00Z',clockOut:'2026-12-03T21:00:00Z'},{id:'4',userId:'am',mode:'training',clockIn:'2026-12-04T15:00:00Z'}]}}};
 const s={amTrainingWindows:[{userId:'am',startedAt:'2026-12-01T15:00:00Z',plannedMinutes:720,plannedShifts:2}]};
 const before=JSON.stringify(db);
 assert.equal(B.POLICY.baseMinutes,1440);assert.equal(B.POLICY.baseShifts,4);
 assert.equal(B.asOf(s,db,'am',Date.parse('2026-12-04T20:59:00Z')).active,true);
 assert.equal(B.asOf(s,db,'am',Date.parse('2026-12-04T21:00:00Z')).ownerReviewRequired,true);
 assert.equal(JSON.stringify(db),before);
 assert.equal(A.COURSE.estimatedMinutes,1440);
});
test('product academy provides comprehensive, server-scored multilingual knowledge without exposing answers',()=>{
 const P=require('../enterprise/sbc-am-product-mastery-v1.cjs');
 assert.equal(P.CATALOG.length,26);assert.deepEqual(P.CATALOG.filter(p=>p.category==='Office Box plans').map(p=>[p.referenceMonthly,p.recordCapacity,p.csvBatch]),[[49,300,50],[99,1500,200],[149,8000,200],[199,25000,200]]);
 assert.equal(P.CATALOG.find(x=>x.id==='starter').price,199);
 assert.equal(P.CATALOG.find(x=>x.id==='visibility').price,99);
 assert.equal(P.CATALOG.find(x=>x.id==='cards1000').price,110);
 const key=A.QUESTIONS['am-06'];
 assert.equal(key.length,27);
 for(const lang of ['en','es','fil']){
  const q=A.publicQuestions('am-06',lang);assert.equal(q.length,key.length);
  assert(q.every(x=>x.prompt&&x.choices.length===3&&!Object.hasOwn(x,'correct')&&!Object.hasOwn(x,'rationale')));
  assert.equal(A.grade('am-06',key.map(x=>x.correct),lang).passed,true);
 }
 assert.equal(A.grade('am-06',key.map((x,i)=>i>=5?(x.correct+1)%3:x.correct)).passed,false);
 assert.throws(()=>A.grade('am-06',key.slice(0,5).map(x=>x.correct)),/INVALID_ASSESSMENT/);
});
test('product study studio is embedded in both Academy asset roots',()=>{
 const root=path.resolve(__dirname,'..');
 for(const base of ['public','browser_public']){
  const html=fs.readFileSync(path.join(root,base,'sbc-am-academy.html'),'utf8');
  assert(html.includes('sbc-am-product-mastery-v1.js')&&html.includes('productMasteryStudio'));
  assert(fs.existsSync(path.join(root,base,'sbc-am-product-mastery-v1.js')));
 }
});

 test('95 percent knowledge policy accepts 26 of 27 product answers and preserves earlier server evidence',()=>{const G=require('../enterprise/sbc-am-academy-gates-v1.cjs'),P=require('../enterprise/sbc-am-product-mastery-v1.cjs');const key=A.QUESTIONS['am-06'];const answers=key.map(q=>q.correct);answers[0]=(answers[0]+1)%3;const result=A.grade('am-06',answers);assert.equal(result.score,96);assert.equal(result.passed,true);const a={userId:'am',courseId:A.COURSE_ID,moduleId:'am-06',type:'sbc_am_objective',score:96,passed:false,answers:[...answers],productMasteryVersion:P.VERSION,productMasteryTotal:27};const s={attempts:[a]};assert.equal(G.objectivePassed(s,'am','am-06'),true);assert.equal(a.passed,false);answers[1]=(answers[1]+1)%3;assert.equal(A.grade('am-06',answers).passed,false);a.answers=answers;assert.equal(G.objectivePassed(s,'am','am-06'),false);});
