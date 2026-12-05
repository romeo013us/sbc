'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),src=p=>fs.readFileSync(path.join(root,p),'utf8');
test('lesson explicitly explains when scoring is blocked and which action to take next',()=>{
 const html=src('public/sbc-am-academy.html'),js=src('public/sbc-am-academy-v1.js');
 for(const id of ['academyStepGuide','academyActionStatus','academyNextAction','labGateHint','quizGateHint'])assert.match(html,new RegExp('id="'+id+'"'));
 for(const marker of ['function gradingBlocker()','function renderGuidance()','function nextMissingStep()'])assert(js.includes(marker),marker);
 assert.match(js,/Start your official training clock/);
 assert.match(js,/Owner preview cannot score employee work/);
 assert.match(js,/85%/);
});
test('scoring remains performed by the server and owner observation stays mandatory',()=>{
 const js=src('public/sbc-am-academy-v1.js');
 assert.match(js,/PREFIX\+'\/quiz\/'\+id/);
 assert.match(js,/PREFIX\+'\/lab\/'\+id/);
 assert.match(js,/PREFIX\+'\/roleplay\/'\+id/);
 assert.match(js,/Owner observation and certification remain separate/);
 assert(!js.includes('score=answers.filter(Boolean).length'));
});
test('video first; only Learn and Prove It; optional illustration separate from video',()=>{
 const html=src('public/sbc-am-academy.html'),js=src('public/sbc-am-academy-v1.js');
 assert(html.indexOf('id="lessonTitle"')<html.indexOf('id="academyRecording"'));
 assert(html.indexOf('id="academyRecording"')<html.indexOf('id="academyMore"'));
 assert.match(html,/id="tabLesson"[^>]*>01 · Learn/);
 assert.match(html,/id="tabKnowledge"[^>]*>02 · Prove It/);
 assert(!html.includes('id="tabLab"'));
 for(const id of ['proofPanel','proofSample','proofRoleplay','proofQuiz','academyIllustratedMore'])assert(html.includes('id="'+id+'"'));
 assert(!html.includes('id="narrationVoice"')&&!html.includes('id="voiceSample"'));
 assert(js.includes('chooseVoice(speechSynthesis.getVoices(),lang,null)'));
 assert(!js.includes('populateVoices')&&!js.includes("showTab('Lab')"));
});
test('Academy is discoverable in owner Command Center and dedicated AM workplace',()=>{
 const app=src('public/app.js'),html=src('public/sbc-account-manager-v1.html');
 assert.match(app,/Academy 360 · Official Training/);
 assert(app.includes('sbc-am-academy-owner.html'));
 assert.match(html,/data-view="academy"[^>]*>🎓/);
 assert.match(html,/src="\/sbc-am-academy\.html"/);
});
test('all classroom and staff navigation changes are mirrored into both release asset roots',()=>{
 const names=['sbc-am-academy.html','sbc-am-academy-v1.js','sbc-am-academy-v1.css','sbc-account-manager-v1.html','app.js'];
 for(const name of names)if(fs.existsSync(path.join(root,'browser_public',name)))assert.equal(src('public/'+name),src('browser_public/'+name),name);
});

test('focused Academy exposes twenty-character notes, visible next action and owner lesson navigation',()=>{
 const html=src('public/sbc-am-academy.html'),js=src('public/sbc-am-academy-v1.js'),app=src('public/app.js');
 assert.equal((html.match(/minlength="20"/g)||[]).length,2);
 assert(!html.includes('minlength="80"'));
 for(const id of ['previewNext','clearNarration','proofNext','caseCount','practiceCount'])assert(html.includes('id="'+id+'"'),id);
 assert(html.indexOf('id="academyStepGuide"')<html.indexOf('id="academyMore"'));
 assert(js.includes('if(owner())')&&js.includes("$('previewNext').onclick=nextLesson"));
 assert.match(js,/trim\(\)\.length<20/);
 assert(app.includes('sbcAcademyTrainingOnly'));
 assert(src('public/sbc-am-academy-v1.css').includes('.proof-step'));
});

test('guided classroom puts current lesson before optional resource library',()=>{
 const html=src('public/sbc-am-academy.html'),js=src('public/sbc-am-academy-v1.js');
 assert(html.indexOf('id="lessonTitle"')<html.indexOf('id="academyRecording"'));
 assert(html.indexOf('id="goProve"')<html.indexOf('id="academyResourceLibrary"'));
 assert(html.indexOf('id="academyResourceLibrary"')<html.indexOf('id="productMasteryStudio"'));
 assert.match(html,/<details id="academyResourceLibrary"[^>]*>/);assert.doesNotMatch(html,/<details id="academyResourceLibrary"[^>]*\sopen[\s>]/);
 assert(html.indexOf('id="learnPoints"')<html.indexOf('id="goProve"'));
 assert.match(html,/id="academyLessonMap"/);
 assert(js.includes('state.questions.length'));assert(js.includes('product exam'));
 assert(js.includes('function followNext'));
});

test('training mode separates live work navigation from classroom and preserves help',()=>{const html=src('public/sbc-account-manager-v1.html'),js=src('public/sbc-account-manager-v1.js'),academy=src('public/sbc-am-academy.html');for(const id of ['guidedTrainingNav','guidedHelp','guidedProgress','guidedLessonHost'])assert(html.includes('id="'+id+'"'));assert(js.includes("state.portfolioStatus==='training'"));assert(academy.includes('id="classroomProgress"'));assert(academy.includes('id="requestOwnerCertification"'));});

test('uncertified AM can visit every workstation tab without making live requests',()=>{
 const js=src('public/sbc-account-manager-v1.js'),html=src('public/sbc-account-manager-v1.html'),css=src('public/sbc-account-manager-v1.css');
 const {JSDOM}=require(process.env.SBC_TEST_JSDOM_MODULE||'jsdom');
 const dom=new JSDOM(html,{url:'https://sbc.test/sbc-account-manager-v1.html',runScripts:'outside-only'}),d=dom.window.document;
 const state={portfolioStatus:'training',view:'today'},calls=[];
 const start=js.indexOf(' function page(view){'),end=js.indexOf(' function accountOptions()',start);
 assert(start>=0&&end>start);
 const page=require('node:vm').runInNewContext(js.slice(start,end)+'\npage',{state,document:d,window:{},$:id=>d.getElementById(id),renderAccountGrid(){},renderProfessionalWorkspace(){},renderProductPlaybook(){},socialLoad(){calls.push('social');},loadHandoffs(){calls.push('handoffs');},showSocialUnavailable(){}});
 for(const tab of d.querySelectorAll('.sidebar nav .tab[data-view]')){
  page(tab.dataset.view);
  assert.equal(state.view,tab.dataset.view);
  assert.equal(d.getElementById('view-'+tab.dataset.view).hidden,false);
  assert.equal(tab.getAttribute('aria-current'),'page');
 }
 assert.deepEqual(calls,[]);
 assert.doesNotMatch(css,/body\[data-am-portfolio-state="training"\] \.sidebar nav:not/);
 assert.doesNotMatch(css,/body\[data-am-portfolio-state="training"\] #sbcAmPublicSites/);
 assert.doesNotMatch(css,/body\[data-am-portfolio-state="training"\] #sbcConnectEntry/);
 assert.match(js,/WORKSTATION EXPLORATION/);
 const gate=require('../enterprise/sbc-am-academy-gates-v1.cjs');
 for(const [method,route] of [['GET','/api/v6606/crm/account-portfolios/mine'],['POST','/api/account-social/v1/posts'],['POST','/api/appointments'],['GET','/api/users']])assert.equal(gate.isTrainingSafeRoute(method,route),false);
 for(const name of ['sbc-account-manager-v1.js','sbc-account-manager-v1.css','sbc-account-manager-v1.html'])assert.equal(src('public/'+name),src('browser_public/'+name));
 dom.window.close();
});

test('saved AM profile is always accessible, reopens persisted values and never starts training',async()=>{
 const html=src('public/sbc-account-manager-v1.html'),js=src('public/sbc-account-manager-v1.js');
 const {JSDOM}=require(process.env.SBC_TEST_JSDOM_MODULE||'jsdom');
 const dom=new JSDOM(html,{url:'https://sbc.test/sbc-account-manager-v1.html',runScripts:'outside-only'}),d=dom.window.document;
 const $=id=>d.getElementById(id),state={portfolioStatus:'training'},requests=[];
 let saved={status:'Pending Owner Verification',legalName:'Fictional AM',email:'fictional@example.test',headsetConfirmed:true,contractorAgreementAccepted:true,updatedAt:'2026-12-04T00:00:00Z'};
 const start=js.indexOf(' async function loadAmOnboarding('),end=js.indexOf('\nasync function load()',start);
 const fn=require('node:vm').runInNewContext(js.slice(start,end)+'\nloadAmOnboarding',{$,state,fetch:async(url,opts)=>{requests.push([url,opts.method||'GET']);if(opts.method==='PUT')saved={...saved,...JSON.parse(opts.body)};return {ok:true,json:async()=>({...saved})}},page(){throw Error('Profile save must not change tabs or enter training')}});
 const user={id:'am1',role:'account_manager',name:'Fictional AM'};
 await fn(user);
 assert.equal($('sbcAmOnboarding').hidden,false);
 assert.equal($('sbcAmOnboardingForm').hidden,false);
 assert.equal($('sbcAmOnboardingForm').elements.namedItem('legalName').value,'Fictional AM');
 assert.equal($('sbcAmOnboardingForm').elements.namedItem('contractorAgreementAccepted').checked,true);
 assert.equal(d.querySelector('[data-view="profile"]').hidden,false);
 assert.equal($('sbcAmOnboarding').closest('.view').id,'view-profile');
 assert.match($('sbcAmOnboardingStatus').textContent,/Saved/);
 assert.equal($('guidedLessonHost').hidden,false);
 $('sbcAmOnboardingForm').elements.namedItem('preferredName').value='Updated';
 await $('sbcAmOnboardingForm').onsubmit({preventDefault(){}});
 assert.equal($('sbcAmOnboardingForm').hidden,false);
 assert.equal(saved.preferredName,'Updated');
 assert.deepEqual(requests,[['/api/v9/onboarding','GET'],['/api/v9/onboarding/am1','PUT'],['/api/v9/onboarding','GET']]);
 await fn(user,true);assert.equal($('sbcAmOnboardingForm').elements.namedItem('preferredName').value,'Updated');
 assert.equal($('sbcAmOnboardingForm').hidden,false);
 for(const name of ['sbc-account-manager-v1.js','sbc-account-manager-v1.html','hr-workstation.html'])assert.equal(src('public/'+name),src('browser_public/'+name));
 dom.window.close();
});

test('top lesson reader includes complete written content in both languages, independent of media availability',()=>{
 const html=src('public/sbc-am-academy.html'),js=src('public/sbc-am-academy-v1.js');
 assert.match(html,/<header class="bar">[\s\S]*?id="readLessonAloud"[\s\S]*?<\/header>/);
 for(const id of ['readLessonAloud','pauseLessonAloud','stopLessonAloud','lessonReadRate','lessonReadStatus'])assert(html.includes('id="'+id+'"'));
 const start=js.indexOf(' function lessonReadingText('),end=js.indexOf('\n function readFullLesson(',start);
 assert(start>=0&&end>start);
 const read=require('node:vm').runInNewContext(js.slice(start,end)+'\nlessonReadingText');
 const fixture={title:'Title',description:'Objective',lesson:{learn:['First','Second','Third','Fourth','Fifth'],deepDive:['Detailed A','Detailed B'],practice:{prompt:'Practice prompt'}},academyMedia:{scenario:'Scenario',script:'Script',redFlags:'Risk'},translations:{es:{title:'Título',objective:'Objetivo',learn:['Uno','Dos','Tres','Cuatro','Cinco'],deepDive:['Detalle A','Detalle B'],scenario:'Caso',script:'Guion',redFlags:'Riesgo',practice:'Práctica'}}};
 for(const [lang,points] of [['en',['Title','Objective','First','Second','Third','Fourth','Fifth','Detailed A','Detailed B','Risk','Scenario','Script','Practice prompt']],['es',['Título','Objetivo','Uno','Dos','Tres','Cuatro','Cinco','Detalle A','Detalle B','Riesgo','Caso','Guion','Práctica']]]){
  const text=read(fixture,lang).join(' ');for(const p of points)assert(text.includes(p),lang+': '+p);
 }
 assert.equal(html,src('browser_public/sbc-am-academy.html'));assert.equal(js,src('browser_public/sbc-am-academy-v1.js'));
});
