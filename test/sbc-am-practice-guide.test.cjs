'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const H=require('../browser_public/sbc-am-practice-guide-v1.js');
test('every lesson has distinct bilingual worked examples and actionable preparation',()=>{const ids=Array.from({length:12},(_,i)=>'am-'+String(i+1).padStart(2,'0'));for(const lang of ['en','es']){const examples=new Set();for(const id of ids){const g=H.guide(id,lang);assert.equal(g.steps.length,3);assert.ok(g.steps.every(x=>x.length>20));assert.equal(g.fields.length,5);assert.ok(g.fields.every(x=>x.label&&x.example&&x.prompt));assert.ok(g.bad.length>10&&g.why.length>20);examples.add(g.fields.map(x=>x.example).join('|'));}assert.equal(examples.size,12);}assert.equal(H.guide('unknown','en'),null);});
test('case note template includes responsible person and date and never includes example answers',()=>{const g=H.guide('am-03','en');const t=H.template(g);assert.match(t,/Confirmed need:/);assert.match(t,/Evidence:/);assert.match(t,/Open question:/);assert.match(t,/Approval boundary:/);assert.match(t,/Next step.*owner.*date:/i);for(const f of g.fields)assert.ok(!t.includes(f.example));});
test('practice support precedes artifact field, remains presentation-only and mirrors are identical',()=>{for(const root of ['public','browser_public']){const dir=path.join(__dirname,'..',root);const html=fs.readFileSync(path.join(dir,'sbc-am-academy.html'),'utf8');assert.ok(html.indexOf('id="sbcPracticeGuide"')>=0&&html.indexOf('id="sbcPracticeGuide"')<html.indexOf('id="caseArtifact"'));assert.match(html,/sbc-am-practice-guide-v1\.js/);const js=fs.readFileSync(path.join(dir,'sbc-am-academy-v1.js'),'utf8');assert.match(js,/SBC_AM_PRACTICE_GUIDE\?\.render/);}for(const f of ['sbc-am-practice-guide-v1.js','sbc-am-academy.html','sbc-am-academy-v1.js'])assert.equal(fs.readFileSync(path.join(__dirname,'../public',f),'utf8'),fs.readFileSync(path.join(__dirname,'../browser_public',f),'utf8'));});

test('each lesson clarifies deliverable and owner review criteria without changing assessment rules',()=>{for(const l of ['en','es'])for(let i=1;i<=12;i++){const g=H.guide('am-'+String(i).padStart(2,'0'),l);assert.ok(g.submission.length>45);assert.ok(g.reviewCriteria.length>25);}const f=H.guide('am-02','en');assert.match(f.submission,/four system names/);assert.match(f.submission,/five numbered handoffs/);assert.match(f.submission,/Account 360, Square and the customer portal/);assert.match(f.submission,/screenshots alone are not enough/);assert.match(H.guide('am-12','en').submission,/Text alone does not complete/);});

test('all twelve modules distinguish case-note evidence from conversation response in English and Spanish',()=>{
 for(const lang of ['en','es'])for(let i=1;i<=12;i++){
  const id='am-'+String(i).padStart(2,'0'),note=H.instructions(id,lang,'sample'),talk=H.instructions(id,lang,'roleplay');
  assert.notEqual(note.title,talk.title);assert.notEqual(note.submission,talk.submission);assert.equal(note.showTemplate,true);assert.equal(talk.showTemplate,false);
  assert.match(talk.reuse,lang==='en'?/same fictional case/:/mismo caso ficticio/);
 }
});
