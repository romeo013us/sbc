'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../enterprise/sbc-am-training-budget-v1.cjs');
const F=require('../public/sbc-academy-feedback-v1.js');
test('paid lunch freezes active learning but preserves clock-in',()=>{const db={settings:{v9:{timeEntries:[{id:'s',userId:'u',mode:'training',clockIn:'2026-12-07T15:00:00Z',activeBreak:{start:'2026-12-07T18:00:00Z',kind:'paid_lunch',paid:true}}]}}};const s={amTrainingWindows:[]};B.start(s,db,'u');const n=Date.parse('2026-12-07T18:30:00Z');const a=B.asOf(s,db,'u',n);assert.equal(a.trainingMinutes,180);assert.equal(a.clockedIn,true);assert.equal(a.active,false);assert.throws(()=>B.permit(s,db,'u',n),/BREAK/);db.settings.v9.timeEntries[0].breaks=[{start:'2026-12-07T18:00:00Z',end:'2026-12-07T18:30:00Z',kind:'paid_lunch',paid:true}];db.settings.v9.timeEntries[0].activeBreak=null;assert.equal(B.asOf(s,db,'u',Date.parse('2026-12-07T19:00:00Z')).trainingMinutes,210);});
test('playbook includes approved learning text and watermark, never quiz answers or attempts',()=>{const doc=F.playbook({modules:[{id:'am-01',title:'Welcome',description:'Learn',lesson:{learn:['Study'],deepDive:['Reference'],practice:{prompt:'Practice'}},quiz:{answer:'SECRET'}}]}, {name:'JM',id:'u'}, '2026-12-07');assert.match(doc,/JM/);assert.match(doc,/Reference/);assert.doesNotMatch(doc,/SECRET/);});
test('audio selection rejects non-audio and oversized files',()=>{assert.equal(F.audioOK({type:'audio/webm',size:100}),true);assert.equal(F.audioOK({type:'text/html',size:100}),false);assert.equal(F.audioOK({type:'audio/webm',size:10000001}),false);});

test('chapter map follows certification sequence, keeps completed chapters accessible and respects existing gates',()=>{const course={modules:[{id:'am-01',title:'Start'},{id:'am-02',title:'CRM'},{id:'am-03',title:'Accounts'}]};const rows=F.chapters(course,['am-01','am-02','am-03'],new Set(['am-01']),new Set(['am-01','am-02']),'am-02');assert.deepEqual(rows.map(x=>[x.number,x.id,x.status,x.available]),[[1,'am-01','complete',true],[2,'am-02','current',true],[3,'am-03','locked',false]]);});
test('chapter study search cannot leak unrelated chapter content',()=>{const course={modules:[{id:'am-01',title:'Start',lesson:{deepDive:['CRM basics','Hosting overview']}},{id:'am-02',title:'Accounts',lesson:{deepDive:['CRM assignment']}}]};assert.deepEqual(F.reference(course,'am-01','crm','en'),['CRM basics']);assert.deepEqual(F.reference(course,'am-02','hosting','en'),[]);assert.deepEqual(F.reference(course,'not-found','','en'),[]);});
test('master playbook numbers chapters in the actual certification order',()=>{const course={modules:[{id:'am-06',title:'Proposal'},{id:'am-07',title:'Demo'}]};const text=F.playbook(course,{name:'JM'},'2026-12-07',['am-07','am-06']);assert.ok(text.includes('Chapter 1 — Demo'));assert.ok(text.indexOf('Chapter 1 — Demo')<text.indexOf('Chapter 2 — Proposal'));});


test('chapter search finds authorized study content and never makes locked chapters available',()=>{
 const c={modules:[{id:'a',title:'Domains',lesson:{learn:['DNS basics']}},{id:'b',title:'Hidden checkout',lesson:{deepDive:['DNS secret']}}]};
 const rows=F.chapters(c,['a','b'],new Set(),new Set(['a']),'a');
 assert.deepEqual(F.findChapters(c,rows,'dns').map(x=>x.id),['a']);
 assert.deepEqual(F.findChapters(c,rows,'checkout'),[]);
 assert.equal(F.findChapters(c,rows,'').length,2);
});
test('master playbook includes published scripts and optional call coaching without answer keys',()=>{
 const c={modules:[{id:'a',title:'Welcome',lesson:{learn:['Value'],deepDive:['Scope']},academyMedia:{script:'Sample opener',scenario:'Fictional client',redFlags:'No guarantees'},quiz:{correct:'PRIVATE'}}]};
 const book=F.playbook(c,{name:'JM'},'2026-12-07');
 assert.match(book,/Sample opener/);assert.match(book,/No guarantees/);assert.match(book,/Sample call library/);assert.match(book,/entry-level/i);assert.doesNotMatch(book,/PRIVATE/);
 assert.ok(F.calls.length>=3);
});
test('guided session recovery explains what to do without claiming a score or progress loss',()=>{
 assert.match(F.guidedError('KIM_SESSION_NOT_FOUND'),/resume/i);
 assert.match(F.guidedError('KIM_REVISION_CONFLICT'),/resume/i);
 assert.equal(F.guidedError('ACADEMY_SAVE_NOT_CONFIRMED').includes('confirmed'),true);
});

test('customer-first reference and private PDF print action are wired in the declared Academy frontend layout',()=>{const fs=require('node:fs'),path=require('node:path');const base=path.join(__dirname,'..');const identityPath=path.join(base,'SBC-FLAT-RELEASE-IDENTITY.json');const layout=fs.existsSync(identityPath)?JSON.parse(fs.readFileSync(identityPath,'utf8')).frontendLayout:undefined;const roots=layout==='canonical-public-v1'?['public']:['public','browser_public'];if(layout==='canonical-public-v1')assert.equal(fs.existsSync(path.join(base,'browser_public')),false,'canonical release must not retain a stale mirror');for(const root of roots){const html=fs.readFileSync(path.join(__dirname,'..',root,'sbc-am-academy.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'..',root,'sbc-am-academy-v1.js'),'utf8');assert.match(html,/id="printMasterPlaybook"/);assert.match(html,/Well, the thing is, I actually built you one/);assert.match(html,/Never imply a concept exists/);assert.match(js,/win\.opener=null/);assert.match(js,/SBC_ACADEMY_FEEDBACK\.playbook/);assert.match(js,/win\.print\(\)/);}});
