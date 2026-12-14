'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {JSDOM}=require(process.env.SBC_TEST_JSDOM_MODULE||'jsdom');
const T=require('../enterprise/training-system-v2.js'),A=require('../enterprise/sbc-am-academy-v1.cjs'),G=require('../enterprise/sbc-am-academy-gates-v1.cjs'),B=require('../enterprise/sbc-am-training-budget-v1.cjs'),R=require('../routes/sbc-am-academy-v1.cjs');
const root=path.join(__dirname,'..'),P='/api/sbc/academy-am/v1';
const note='Fictional salon: the owner needs clearer service information. Services are unverified. Ask Jonathan to review the scope and arrange a permission-based follow-up next Monday.';
function fixture(getProfile){
 const db={users:[{id:'am',name:'Fictional Trainee',role:'account_manager',tenantId:1,active:true},{id:'owner',name:'Fictional Owner',role:'owner',tenantId:1,active:true}],settings:{v9:{timeEntries:[]}}},routes=[];let actor=db.users[0],durable;
 const app={get:(p,a,f)=>routes.push({method:'GET',p,f}),post:(p,a,f)=>routes.push({method:'POST',p,f})};
 const save=async()=>{durable=JSON.parse(JSON.stringify(db));};
 R.register(app,{auth(){},getDb:()=>db,tenantForRead:()=>1,writer(){},isReadOnly:()=>false,save,getProfile});
 const source=fs.readFileSync(path.join(root,'server.js'),'utf8'),start=source.indexOf("app.post('/api/training/progress'"),end=source.indexOf("app.post('/api/training/attempts'",start+1);
 const SBC_LEGACY_TRAINING=require('../routes/sbc-legacy-training-v2.cjs').createTrainingHandlers(()=>({db,TRAINING_SYSTEM:T,SBC_AM_ACADEMY_360:A,SBC_AM_ACADEMY_GATES:G,SBC_AM_TRAINING_BUDGET:B,SBC_RUNTIME_READ_ONLY:false,MYSQL_RECOVERY_REQUIRED:false,MYSQL_RECOVERY_EVALUATED:true,SBC_V6649_REQUIRE_WRITER(){},saveData:save,audit(){},now:()=>new Date().toISOString()}));
 new vm.Script(source.slice(start,end)).runInNewContext({app,auth(){},SBC_LEGACY_TRAINING});
 async function fetch(url,opt={}){
  const u=new URL(url,'https://academy.test'),method=opt.method||'GET',body=opt.body?JSON.parse(opt.body):{};let code=200,data;
  if(u.pathname==='/api/training')data={ok:true,...T.getForUser(db,actor)};
  else if(u.pathname.startsWith('/api/training/courses/')){const s=T.ensureState(db),course=T.findCourse(s,A.COURSE_ID);data={ok:true,course,summary:T.courseSummary(s,actor.id,course)};}
  else if(u.pathname==='/api/v9/time/status')data={ok:true,open:db.settings.v9.timeEntries.find(e=>e.userId===actor.id&&!e.clockOut)||null};
  else if(u.pathname==='/api/v9/time/clock'){if(body.action==='in')db.settings.v9.timeEntries.push({id:'shift',userId:actor.id,mode:'training',clockIn:new Date().toISOString()});else db.settings.v9.timeEntries.find(e=>!e.clockOut).clockOut=new Date().toISOString();data={ok:true};}
  else {const route=routes.find(r=>r.method===method&&new RegExp('^'+r.p.replace(/:[^/]+/g,'([^/]+)')+'$').test(u.pathname));assert(route,'known API '+u.pathname);const match=u.pathname.match(new RegExp('^'+route.p.replace(/:[^/]+/g,'([^/]+)')+'$')),names=route.p.match(/:[^/]+/g)||[],params=Object.fromEntries(names.map((n,i)=>[n.slice(1),match[i+1]]));await route.f({user:actor,params,body,query:Object.fromEntries(u.searchParams)},{setHeader(){},status(n){code=n;return this},json(d){data=d;return this}});}
  return {ok:code<400,status:code,json:async()=>JSON.parse(JSON.stringify(data))};
 }
 return {db,fetch,owner:()=>actor=db.users[1],learner:()=>actor=db.users[0],durable:()=>durable};
}
async function wait(fn,label){for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('UI timeout: '+label);}
async function ui(file,f){const dom=new JSDOM(fs.readFileSync(path.join(root,'public',file+'.html'),'utf8'),{url:'https://academy.test/'+file+'.html',runScripts:'outside-only'});dom.window.fetch=f.fetch;const errors=[];dom.window.addEventListener('error',e=>errors.push(e.message));if(file==='sbc-am-academy')dom.window.eval(fs.readFileSync(path.join(root,'public','sbc-academy-feedback-v1.js'),'utf8'));if(file==='sbc-am-academy')dom.window.eval(fs.readFileSync(path.join(root,'public','sbc-am-practice-guide-v1.js'),'utf8'));dom.window.eval(fs.readFileSync(path.join(root,'public',file==='sbc-am-academy'?'sbc-am-academy-v1.js':'sbc-am-academy-owner-v2.js'),'utf8'));if(file==='sbc-am-academy')dom.window.eval(fs.readFileSync(path.join(root,'public','sbc-am-product-mastery-v1.js'),'utf8'));return {dom,d:dom.window.document,errors};}
function check(d,name,value){const el=d.querySelector('input[name="'+name+'"][value="'+value+'"]');assert(el,name+' option '+value);el.checked=true;}
function click(d,id){const e=d.getElementById(id);assert(e&&!e.disabled,'enabled '+id);e.click();}
function submit(dom,id){const form=dom.window.document.getElementById(id);form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));}
const plans={
 'am-01':[{truth:1,approval:2,next:0},[1,2,1,1,2]],'am-02':[{systems:0,scope:0,handoff:0},[0,0,1,0,1]],'am-03':[{systems:0,facts:2,next:0},[1,2,1,1,2]],'am-04':[{contact:1,facts:2,next:0},[1,2,0,1,2]],'am-05':[{discover:0,facts:2,next:0},[1,0,1,1,2]],'am-07':[{preview:2,truth:1,next:0},[1,0,2,1,2]],'am-06':[{scope:0,approval:2,renew:1},A.QUESTIONS['am-06'].map(q=>q.correct)],'am-08':[{objection:1,discover:0,approval:2},[0,1,2,1,2]],'am-10':[{payment:1,approval:2,handoff:0},[1,2,0,1,2]],'am-09':[{next:0,contact:1,facts:2},[1,0,2,1,2]],'am-11':[{handoff:0,renew:1,next:0},[2,0,1,0,1]],'am-12':[{discover:0,preview:2,scope:0,payment:1,contact:1,handoff:0,renew:1},[1,0,2,2,1]]};
test('assigned restaurant checkpoint opens on entry and survives a chapter detour',async()=>{
 const f=fixture();
 const s=T.ensureState(f.db);
 require('../enterprise/sbc-am-recovery-checkpoint-v1.cjs').assign(s,{tenant:1,userId:'am',ownerId:'owner',key:'day3-restaurant',reference:'Documented prior restaurant checkpoint in the training record.'});
 f.db.settings.v9.timeEntries.push({userId:'am',mode:'training',clockIn:new Date().toISOString()});
 B.start(s,f.db,'am');
 const {dom,d}=await ui('sbc-am-academy',f);
 try{
  await wait(()=>!d.getElementById('guidedPracticumPanel').hidden,'assigned checkpoint');
  assert.match(d.getElementById('guidedActivityTitle').textContent,/Restaurant/);
  d.querySelector('#stageNav button:last-child').click();
  await wait(()=>d.querySelector('input[name="quiz-am-12-q5"]'),'selected chapter');
  assert(d.getElementById('guidedPracticumPanel').hidden);
  click(d,'resumeSectionPractice');
  assert.equal(d.getElementById('guidedPracticumPanel').hidden,false);
  assert.match(d.getElementById('guidedActivityTitle').textContent,/Restaurant/);
  assert.equal(d.getElementById('classroomProgress').value,0);
 }finally{dom.window.close();}
});
test('authenticated product mastery studio exposes catalog, recall, scenarios and safe quote rehearsal',async()=>{
 const f=fixture(),{dom,d,errors}=await ui('sbc-am-academy',f);
 try{
  await wait(()=>d.querySelectorAll('#quizQuestions input').length===15,'initial Academy');
  click(d,'productMasteryLoad');await wait(()=>!d.getElementById('productMasteryContent').hidden,'optional study available off clock');assert(d.getElementById('labSubmit').disabled);assert.equal(f.db.settings.v9.timeEntries.length,0);
  const chapterSearch=d.getElementById('academyChapterSearch');chapterSearch.value='definitely-no-such-chapter';chapterSearch.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(d.querySelectorAll('#stageNav button').length,0);chapterSearch.value='';chapterSearch.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(d.querySelectorAll('#stageNav button').length,12);assert.equal(d.querySelectorAll('#stageNav button:disabled').length,0);
  assert.equal(d.querySelectorAll('#academySampleSelect option').length,3);d.getElementById('academySampleSelect').value='1';d.getElementById('academySampleSelect').dispatchEvent(new dom.window.Event('change',{bubbles:true}));assert.match(d.getElementById('academySampleTranscript').textContent,/entry-level solution/);assert.equal(G.hasClearance(T.ensureState(f.db),f.db,'am'),false);
  assert(d.getElementById('studio').contains(d.getElementById('academyLessonMap')));
  d.querySelector('#stageNav button:last-child').click();
  await wait(()=>d.querySelector('input[name="quiz-am-12-q5"]'),'select final chapter first');
  assert.equal(d.getElementById('classroomProgress').value,0);
  d.querySelector('#stageNav button').click();
  await wait(()=>d.querySelector('input[name="quiz-am-01-q5"]'),'return to first chapter');
  click(d,'clockInAcademy');await wait(()=>!d.getElementById('labSubmit').disabled,'official clock');
  click(d,'productMasteryLoad');await wait(()=>!d.getElementById('productMasteryContent').hidden,'product study');
  assert(d.getElementById('productMasteryPanel').textContent.includes('Start here'));
  assert(d.getElementById('productMasteryPanel').textContent.includes('18 hours'));
  assert.equal(d.querySelectorAll('#productMasteryPanel [data-launch-day]').length,4);
  assert(d.getElementById('productMasteryPanel').textContent.includes('95% on all official knowledge exams'));
  d.querySelector('[data-pm-tab="catalog"]').click();
  assert.equal(d.querySelectorAll('#productMasteryPanel .pm-card').length,26);
  d.querySelector('[data-pm-tab="cards"]').click();assert(d.getElementById('productMasteryPanel').textContent.includes('Active recall'));
  d.querySelector('[data-pm-tab="drills"]').click();d.querySelector('#productMasteryPanel .pm-choice').click();assert(d.getElementById('productMasteryPanel').textContent.includes('Correct.'));
  d.querySelector('[data-pm-tab="quote"]').click();
  const find=name=>[...d.querySelectorAll('#productMasteryPanel label')].find(x=>x.textContent.includes(name)).querySelector('input');
  find('Business Starter').click();find('500 business cards').click();
  assert(d.getElementById('productMasteryPanel').textContent.includes('$274'));
  find('Business Custom').click();assert(!find('Business Starter').checked);
  find('Office Box Team').click();assert(d.getElementById('productMasteryPanel').textContent.includes('$199/month default'));
  d.querySelector('[data-pm-tab="missions"]').click();assert(d.getElementById('productMasteryPanel').textContent.includes('0 / 8'));
  d.querySelector('#productMasteryPanel .pm-card button').click();
  const mission=require('../enterprise/sbc-am-field-readiness-v1.cjs').MISSIONS[0];
  for(const step of mission.steps)d.querySelectorAll('#productMasteryPanel .pm-choice')[step.correct].click();
  [...d.querySelectorAll('#productMasteryPanel button')].find(x=>x.textContent==='Grade my mission').click();
  await wait(()=>d.getElementById('productMasteryPanel').textContent.includes('Mission mastered · 100%'),'server field feedback');
  assert(d.getElementById('productMasteryPanel').textContent.includes('1 / 8'));
  d.querySelector('[data-pm-tab="playbooks"]').click();assert.equal(d.querySelectorAll('#productMasteryPanel details').length,6);
  d.querySelector('[data-pm-tab="launch"]').click();assert(d.getElementById('productMasteryPanel').textContent.includes('Owner-observed final exam'));
  d.querySelector('[data-pm-tab="matcher"]').click();
  [...d.querySelectorAll('#productMasteryPanel button')].find(b=>b.textContent==='Missed calls and forgotten follow-ups').click();
  assert(d.getElementById('productMasteryPanel').textContent.includes('Office Box Business'));
  d.querySelector('[data-pm-tab="shadow"]').click();assert.equal(d.querySelectorAll('#productMasteryPanel .pm-card').length,6);
  d.querySelector('#productMasteryPanel .pm-card button').click();
  const findButton=text=>[...d.querySelectorAll('#productMasteryPanel button')].find(b=>b.textContent===text);
  assert.equal(d.querySelectorAll('#productMasteryPanel [aria-current="step"]').length,1);
  assert(d.querySelector('#productMasteryPanel [aria-current="step"]').textContent.includes('AM'));
  findButton('Listen to this turn').click();assert(d.getElementById('productMasteryPanel').textContent.includes('Read the transcript'));
  Object.defineProperty(dom.window,'SpeechSynthesisUtterance',{configurable:true,value:function(text){this.text=text;}});
  Object.defineProperty(dom.window,'speechSynthesis',{configurable:true,value:{cancel(){},speak(){throw Error('Playback blocked');}}});
  findButton('Listen to this turn').click();assert(d.getElementById('productMasteryPanel').textContent.includes('Read the transcript'));
  assert.equal(d.querySelectorAll('#productMasteryPanel [aria-current="step"]').length,1);
  dom.window.speechSynthesis.speak=utterance=>utterance.onerror();
  findButton('Listen to this turn').click();assert(d.getElementById('productMasteryPanel').textContent.includes('Read the transcript'));

  for(let i=0;i<3;i++)findButton('Next turn →').click();
  assert(findButton('Next turn →').disabled);
  d.querySelectorAll('#productMasteryPanel .pm-choice')[0].click();assert(findButton('Next turn →').disabled);
  d.querySelectorAll('#productMasteryPanel .pm-choice')[1].click();assert(!findButton('Next turn →').disabled);
  findButton('Next turn →').click();assert(d.getElementById('productMasteryPanel').textContent.includes('$199'));
  d.querySelector('[data-pm-tab="anatomy"]').click();assert.equal(d.querySelectorAll('#productMasteryPanel article').length,3);assert(d.getElementById('productMasteryPanel').textContent.includes('$99/month default'));

  d.querySelector('[data-pm-tab="kim"]').click();assert.equal(d.querySelectorAll('#productMasteryPanel article').length,6);
  d.querySelector('#productMasteryPanel article button').click();await wait(()=>d.getElementById('productMasteryPanel').textContent.includes('Discovery: 0 / 2'),'Kim start');
  d.querySelectorAll('#productMasteryPanel .pm-choice')[0].click();await wait(()=>d.getElementById('productMasteryPanel').textContent.includes('Discovery: 1 / 2'),'Kim first question');
  d.querySelectorAll('#productMasteryPanel .pm-choice')[1].click();await wait(()=>d.getElementById('productMasteryPanel').textContent.includes('Discovery: 2 / 2'),'Kim gate');
  d.querySelectorAll('#productMasteryPanel .pm-choice')[0].click();await wait(()=>d.getElementById('productMasteryPanel').textContent.includes('I already use Square.'),'Kim objection');
  d.querySelector('[data-pm-tab="sandbox"]').click();assert(d.getElementById('productMasteryPanel').textContent.includes('SANDBOX MODE — NO LIVE CHARGE'));
  d.querySelector('#productMasteryPanel article button').click();
  for(let i=0;i<5;i++){const b=[...d.querySelectorAll('#productMasteryPanel button')].find(x=>/Continue practice|Create sample inquiry|Simulate receipt/.test(x.textContent));assert(b);b.click();}
  assert(d.getElementById('productMasteryPanel').textContent.includes('No live records were created.'));
  d.querySelector('[data-pm-tab="learnEarn"]').click();assert(d.getElementById('productMasteryPanel').textContent.includes('300 minutes'));
  const learnButton=label=>[...d.querySelectorAll('#productMasteryPanel button')].find(b=>b.textContent===label);
  learnButton('Start 10-minute skill check').click();assert.equal(d.querySelectorAll('#productMasteryPanel .pm-choice').length,3);
  d.querySelectorAll('#productMasteryPanel .pm-choice')[0].click();d.querySelectorAll('#productMasteryPanel .pm-choice')[1].click();
  assert(d.getElementById('productMasteryPanel').textContent.includes('100%'));
  assert(learnButton('Save paid practice result'));learnButton('Save paid practice result').click();await wait(()=>d.getElementById('productMasteryPanel').textContent.includes('Saved to your skill profile'),'durable coaching result');
  assert.equal(f.db.settings.trainingCenterV2.amSkillPractice.length,1);
  learnButton('Free learning library').click();assert.equal(d.querySelectorAll('#productMasteryPanel a').length,20);learnButton('VistaPrint').click();assert.equal(d.querySelectorAll('#productMasteryPanel a').length,5);assert(d.getElementById('productMasteryPanel').textContent.includes('paper and finishes'));
  learnButton('Industry battlecards').click();assert.equal(d.querySelectorAll('#productMasteryPanel article').length,10);
  learnButton('Objection vault').click();assert.equal(d.querySelectorAll('#productMasteryPanel details').length,28);
  const search=d.querySelector('#productMasteryPanel input');search.value='cousin';search.dispatchEvent(new dom.window.Event('input'));assert.equal(d.querySelectorAll('#productMasteryPanel details').length,1);

  assert.equal(G.hasClearance(T.ensureState(f.db),f.db,'am'),false);assert.deepEqual(errors,[]);
 }finally{dom.window.close();}
});
test('learner interface completes all twelve Spanish labs and owner interface records review, extension, certification and history',async()=>{
 const f=fixture(),learner=await ui('sbc-am-academy',f),{dom,d}=learner;
 try{
  await wait(()=>d.querySelectorAll('#quizQuestions input').length===15,'initial lesson — five questions');assert.equal(d.querySelectorAll('#moduleNav button').length,3);assert.equal(d.querySelectorAll('#moduleNav button:disabled').length,0);assert.equal(d.querySelectorAll('#stageNav button').length,12);assert.equal(d.querySelectorAll('#stageNav button:disabled').length,0);assert.match(d.querySelector('#stageNav button[aria-current="step"]').textContent,/Chapter 1/);assert.equal(d.querySelectorAll('#academyDeepResults .chapter-reference-card').length,1);assert.equal(d.getElementById('classroomProgress').value,0);assert.equal(d.querySelectorAll('#quizQuestions fieldset:not([hidden])').length,1);assert(d.getElementById('quizNextQuestion').disabled);assert.equal(d.getElementById('labSubmit').disabled,true);
  click(d,'clockInAcademy');await wait(()=>!d.getElementById('labSubmit').disabled,'official clock');click(d,'filStudyLoad');await wait(()=>d.querySelectorAll('#filStudyLessons details').length===12,'Filipino guide');assert.equal(d.querySelectorAll('#filCase option').length,8);assert.equal(d.getElementById('aiPracticeBox').hidden,true);assert(d.getElementById('filPrompt').textContent.includes('Instagram'));d.querySelector('#filChoices button').click();assert(d.getElementById('filFeedback').textContent.includes('Tamang desisyon'));d.querySelector('#filChoices button').click();assert(d.getElementById('filPrompt').textContent.includes('Tapos ang pagsasanay'));assert.equal(G.hasClearance(T.ensureState(f.db),f.db,'am'),false);
  click(d,'expertLoad');await wait(()=>d.querySelectorAll('#expertList a').length===67,'authenticated expert catalog');
  d.getElementById('expertLanguage').value='fil';d.getElementById('expertLanguage').dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  assert(d.querySelector('#expertList a').textContent.includes('industriya'));assert.equal(d.querySelectorAll('#expertList a[href*="5O-sLe6iOns"]').length,10);assert.equal(d.querySelectorAll('#expertList .expert-practice').length,10);assert(d.querySelector('#expertList .expert-practice').textContent.includes('Itanong'));assert(d.querySelector('#expertList a').href.startsWith('https://www.youtube.com/watch?v='));
  d.getElementById('quizLanguage').value='fil';d.getElementById('quizLanguage').dispatchEvent(new dom.window.Event('change',{bubbles:true}));await wait(()=>d.querySelector('#quizQuestions legend')?.textContent.includes('tungkulin')&&d.getElementById('labTitle').textContent.includes('Katawanin'),'Filipino official assessments');d.getElementById('quizLanguage').value='auto';click(d,'langEs');await wait(()=>d.documentElement.lang==='es'&&d.querySelector('#quizQuestions legend')?.textContent.includes('función'),'Spanish questions');
  assert.match(d.getElementById('academyDeepSummary').textContent,/Guía del capítulo/);assert.equal(d.querySelectorAll('#academyDeepResults .chapter-reference-card').length,1);assert.match(d.querySelector('#academyDeepResults .eyebrow').textContent,/1 \/ 4/);
  const search=d.getElementById('academyDeepSearch');search.value='alojamiento';search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));const expected=A.COURSE.modules.find(m=>m.id==='am-01').translations.es.deepDive.filter(x=>x.toLocaleLowerCase().includes('alojamiento'));assert(expected.length>0);assert.equal(d.querySelector('#academyDeepResults .chapter-reference-card>p:not(.eyebrow)').textContent,expected[0]);assert.match(d.querySelector('#academyDeepResults .eyebrow').textContent,new RegExp('1 / '+expected.length+'$'));search.value='';search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.match(d.querySelector('#academyDeepResults .eyebrow').textContent,/1 \/ 4/);d.querySelector('#academyDeepResults .chapter-reference-controls button:last-child').click();assert.match(d.querySelector('#academyDeepResults .eyebrow').textContent,/2 \/ 4/);
  for(const [id,[decisions,answers]] of Object.entries(plans)){
   await wait(()=>d.querySelector('input[name="quiz-'+id+'-q5"]'),'lesson '+id+' — all five questions');assert.equal(answers.length,id==='am-06'?27:5);assert.equal(d.querySelectorAll('#quizQuestions input').length,answers.length*3);
   click(d,'tabKnowledge');d.getElementById('proofSample').open=true;for(const [key,value] of Object.entries(decisions))check(d,'lab-'+key,value);d.getElementById('caseArtifact').value=note;
   if(['am-08','am-12'].includes(id)){for(let n=0;n<3;n++)d.querySelector('#dialogueChoices button').click();}
   if(id==='am-07'){
    assert.match(d.getElementById('sbcPracticeGuide').textContent,/Paso 1/);assert.match(d.getElementById('sbcRoleplaySubmissionGuide').textContent,/Paso 2/);assert.equal(d.querySelectorAll('#sbcRoleplaySubmissionGuide details').length,0);
    check(d,'lab-preview',0);submit(dom,'labForm');await wait(()=>d.getElementById('labFeedback').textContent.startsWith('REPETIR · 67%'),'website preview retry');
    await wait(()=>!d.getElementById('labSubmit').disabled,'retry available');const feedback=d.getElementById('labFeedback').textContent;
    assert.match(feedback,/Pregunta 1/);assert.match(feedback,/Decir que ya está publicado/);assert.match(feedback,/ERROR CRÍTICO/);assert.match(feedback,/Solo se califican las decisiones/);assert.equal(d.getElementById('caseArtifact').value,note);check(d,'lab-preview',2);
   }
   submit(dom,'labForm');await wait(()=>d.getElementById('labFeedback').textContent.startsWith('APROBADO'),'sample '+id);await wait(()=>!d.getElementById('submitPractice').disabled,'sample saved');assert.equal(d.getElementById('proofSample').hidden,false);assert.equal(d.getElementById('proofRoleplay').hidden,true);click(d,'labContinue');assert.equal(d.getElementById('proofRoleplay').hidden,false);
   d.getElementById('practiceResponse').value=note;click(d,'submitPractice');await wait(()=>d.getElementById('practiceStatus').textContent.includes('guardada'),'practice '+id);await wait(()=>!d.getElementById('quizSubmit').disabled,'practice saved');assert.equal(d.getElementById('proofRoleplay').hidden,false);click(d,'practiceContinue');assert.equal(d.getElementById('proofQuiz').hidden,false);
   click(d,'tabKnowledge');answers.forEach((n,i)=>check(d,'quiz-'+id+'-q'+(i+1),n));submit(dom,'quiz');await wait(()=>d.getElementById('quizFeedback').textContent.startsWith('APROBADO'),'knowledge '+id);await wait(()=>!d.getElementById('nextLesson').disabled&&!d.getElementById('nextLesson').hidden&&d.getElementById('quizSubmit').hidden,'lesson persisted');
   assert.equal(d.getElementById('quizSubmit').disabled,true);assert.equal(d.getElementById('quizQuestions').hidden,true);
   click(d,'nextLesson');
   const boundary={'am-05':['day1-match'],'am-06':['day2-quotes'],'am-09':['day3-barber','day3-auto','day3-restaurant'],'am-12':['day4-exam']}[id]||[];
   for(const key of boundary){
    await wait(()=>d.getElementById('guidedPracticumPanel').dataset.activity===key,'guided '+key);
    assert.equal(d.getElementById('panelLesson').hidden,true);assert.equal(d.getElementById('proofPanel').hidden,true);
    if(key==='day1-match'||key==='day4-exam'){
     const answers=key==='day1-match'?[0,1,2,1,2]:A.QUESTIONS['am-06'].map(q=>q.correct);
     for(const answer of answers){d.querySelectorAll('#guidedActivityBody [data-guided-choice]')[answer].click();click(d,'guidedContinue');await wait(()=>!d.getElementById('guidedContinue').disabled,'guided choice saved');}
    }else if(key==='day2-quotes'){
     for(const total of [249,149,909]){d.getElementById('guidedQuoteAmount').value=String(total);d.getElementById('guidedQuoteVerify').value='0';click(d,'guidedContinue');await wait(()=>!d.getElementById('guidedContinue').disabled,'guided quote saved');}
    }else{
     const K=require('../enterprise/sbc-am-kim-simulator-v1.cjs'),persona=K.PERSONAS.find(p=>p.id===({'day3-barber':'skeptical-barber','day3-auto':'busy-mechanic','day3-restaurant':'budget-restaurant'}[key]));
     click(d,'guidedContinue');await wait(()=>d.querySelectorAll('#guidedActivityBody [data-guided-choice]').length>0,'guided call started');
     if(key==='day3-restaurant'){
      // Reproduce a missing pre-upgrade/expired session in the actual UI; completed checkpoints remain saved.
      T.ensureState(f.db).amGuidedKimSessions=[];
      d.querySelectorAll('#guidedActivityBody [data-guided-choice]')[0].click();click(d,'guidedContinue');
      await wait(()=>d.getElementById('guidedContinue').textContent==='Resume simulated call'&&!d.getElementById('guidedContinue').disabled,'restaurant recovery');
      assert.match(d.getElementById('guidedActivityStatus').textContent,/Earlier completed checkpoints are unaffected/);
      assert.equal(require('../enterprise/sbc-am-guided-practicum-v1.cjs').status(T.ensureState(f.db),'am').next,'day3-restaurant');
      click(d,'guidedContinue');await wait(()=>d.querySelectorAll('#guidedActivityBody [data-guided-choice]').length>0&&!d.getElementById('guidedContinue').disabled,'restaurant resumed');
     }
     for(const choice of [0,1,persona.pitch.correct,...persona.objections.map(o=>o.correct),persona.close.correct]){
      d.querySelectorAll('#guidedActivityBody [data-guided-choice]')[choice].click();click(d,'guidedContinue');await wait(()=>!d.getElementById('guidedContinue').disabled,'guided call response');
     }
    }
    await wait(()=>d.getElementById('guidedActivityStatus').textContent.includes('100%'),'guided passed '+key);click(d,'guidedContinue');
   }
  }
  assert.equal(require('../enterprise/sbc-am-guided-practicum-v1.cjs').status(T.ensureState(f.db),'am').ready,true);
  assert.equal(d.getElementById('percent').textContent,'100%');assert.equal(G.hasClearance(T.ensureState(f.db),f.db,'am'),false);
  await wait(()=>d.getElementById('academyGraduation')&&!d.getElementById('academyGraduation').hidden&&!d.getElementById('graduationSubmit').disabled,'graduation available');
  assert.match(d.getElementById('academyGraduation').textContent,/12 \/ 12/);
  const before=JSON.stringify(f.db.settings.v9.timeEntries);
  click(d,'graduationSubmit');await wait(()=>d.getElementById('graduationStatus').textContent.includes('Pendiente de revisión'),'review receipt');
  const retry=await f.fetch(P+'/graduation/request',{method:'POST',body:'{}'});assert.equal(retry.ok,true);
  assert.equal(T.ensureState(f.durable()).events.filter(e=>e.type==='am_graduation_requested').length,1);
  assert.equal(JSON.stringify(f.db.settings.v9.timeEntries),before);assert.equal(G.hasClearance(T.ensureState(f.db),f.db,'am'),false);
  assert.deepEqual(learner.errors,[]);
 }finally{dom.window.close();}
 f.owner();const owner=await ui('sbc-am-academy-owner',f),od=owner.d;
 try{
  await wait(()=>od.querySelectorAll('#rubricFields select').length===7,'owner roster');assert.equal(od.getElementById('certifySubmit').disabled,true);
  assert.match(od.getElementById('ownerGraduation').textContent,/Pending owner review/);
  for(const select of od.querySelectorAll('#rubricFields select'))select.value='4';od.getElementById('observationMethod').value='live_observed';od.getElementById('observedEnglish').checked=true;od.getElementById('observedSpanish').checked=true;od.getElementById('observationEvidence').value='Fictional observed session A with Jonathan';od.getElementById('reviewNotes').value='Observed discovery, demonstration, payment boundaries and account handoff in professional English and Spanish.';submit(owner.dom,'rubricForm');await wait(()=>!od.getElementById('certifySubmit').disabled,'rubric pass');
  assert(od.getElementById('reviewHistory').textContent.includes('100%'));assert(od.getElementById('assessmentHistory').textContent.includes('am-01'));
  od.getElementById('extensionMinutes').value='60';od.getElementById('extensionShifts').value='1';od.getElementById('extensionReason').value='One targeted supervised practice extension approved.';submit(owner.dom,'extensionForm');await wait(()=>od.getElementById('ownerStats').textContent.includes('/1500'),'actual extension');
  od.getElementById('certificationReason').value='All practical knowledge and observed bilingual evidence meets the standard.';click(od,'certifySubmit');await wait(()=>G.hasClearance(T.ensureState(f.db),f.db,'am'),'certification');await wait(()=>od.getElementById('certificationHistory').textContent.includes('Certified'),'certificate history');
  assert.equal(G.hasClearance(T.ensureState(f.durable()),f.durable(),'am'),true,'clearance survives serialized restart');assert.deepEqual(owner.errors,[]);
  f.learner();for(const e of f.db.settings.v9.timeEntries)if(!e.clockOut)e.clockOut=new Date().toISOString();
  let result=await f.fetch(P+'/product-study');assert.equal(result.ok,true,'optional off-clock reference access');assert.equal((await result.json()).practiceAccess,'OPTIONAL_STUDY');result=await f.fetch(P+'/kim-simulator',{method:'POST',body:JSON.stringify({action:'start',personaId:'busy-mechanic'})});assert.equal(result.ok,true,'fictional practice without clock');assert.equal(f.db.settings.v9.timeEntries.filter(e=>!e.clockOut).length,0);
  f.db.settings.v9.timeEntries.push({id:'selling-shift',userId:'am',mode:'calling',clockIn:new Date(Date.now()-1000).toISOString()});
  result=await f.fetch(P+'/product-study');assert.equal(result.ok,true,'certified employee can study on selling shift');
  const study=await result.json();assert.equal(study.practiceAccess,'IN_SHIFT_REINFORCEMENT');assert.equal(study.acceleratedPath.targetMinutes,1080);assert.equal(study.acceleratedPath.maximumPlannedMinutes,1440);
  result=await f.fetch(P+'/kim-simulator',{method:'POST',body:JSON.stringify({action:'start',personaId:'busy-mechanic'})});assert.equal(result.ok,true,'certified employee can practice Kim on selling shift');
  f.db.settings.v9.timeEntries.at(-1).activeBreak={start:new Date().toISOString()};
  result=await f.fetch(P+'/product-study');assert.equal(result.ok,true,'optional reference access during break');assert.equal((await result.json()).practiceAccess,'OPTIONAL_STUDY');
  delete f.db.settings.v9.timeEntries.at(-1).activeBreak;
  T.ensureState(f.db).certifications.at(-1).status='Revoked';
  result=await f.fetch(P+'/product-study');assert.equal(result.ok,true,'revoked clearance does not remove optional study');assert.equal((await result.json()).practiceAccess,'OPTIONAL_STUDY');assert.equal(G.hasClearance(T.ensureState(f.db),f.db,'am'),false);

 }finally{owner.dom.window.close();}
});

test('verified Standard owner desk certifies English and safe handoff without Spanish fluency and blocks stale revision',async()=>{
 let profile={managerId:'am',tenantId:1,tier:'standard',revision:3};
 const f=fixture(async()=>profile);const state=T.ensureState(f.db),PRACTICE=require('../enterprise/sbc-am-practice-v2.cjs');
 for(const id of G.MODULES){
  T.upsertProgress(state,{userId:'am',courseId:A.COURSE_ID,moduleId:id,status:'completed'});
  state.attempts.push({id:'quiz-'+id,userId:'am',courseId:A.COURSE_ID,moduleId:id,type:'sbc_am_objective',passed:true,score:100},
  {id:'sample-'+id,userId:'am',courseId:A.COURSE_ID,moduleId:id,type:'sbc_am_work_sample',passed:true,score:100,response:note,workSample:{version:PRACTICE.VERSION,critical:[]}},
  {id:'practice-'+id,userId:'am',courseId:A.COURSE_ID,moduleId:id,type:'sbc_am_roleplay_for_owner_review',response:note});
 }
 f.owner();const owner=await ui('sbc-am-academy-owner',f),d=owner.d;
 try{
  await wait(()=>d.querySelector('#rubricFields select[name="languageHandoff"]'),'Standard rubric');
  assert.equal(d.getElementById('observedSpanish').required,false);assert(d.getElementById('observedSpanish').closest('label').hidden);
  assert(!d.querySelector('#rubricFields select[name="bilingual"]'));
  for(const select of d.querySelectorAll('#rubricFields select'))select.value='4';
  d.getElementById('observationMethod').value='live_observed';d.getElementById('observedEnglish').checked=true;
  d.getElementById('observationEvidence').value='Fictional observed training session A';
  d.getElementById('reviewNotes').value='Observed English discovery and safe Spanish callback routing in a fictional account.';
  submit(owner.dom,'rubricForm');await wait(()=>!d.getElementById('certifySubmit').disabled,'Standard rubric pass');
  d.getElementById('certificationReason').value='All Standard evidence and safe language handoff reviewed.';
  profile={...profile,revision:4};click(d,'certifySubmit');
  await wait(()=>d.getElementById('ownerNotice').textContent.includes('ACADEMY_PROFILE_REVISION_MISMATCH'),'stale certification rejected');
  assert.equal(G.hasClearance(T.ensureState(f.db),f.db,'am',profile),false);
  assert.deepEqual(owner.errors,[]);
 }finally{owner.dom.window.close();}
});

test('Filipino static-label pilot is mirrored on all five workstations and Academy without rewriting operational values',()=>{
 const files=["index.html","lead-research.html","hr-workstation.html","sbc-production-workstation.html","sbc-account-manager-v1.html","sbc-am-academy.html"];
 const src=fs.readFileSync(path.join(root,'public/sbc-fil-labels-v1.js'),'utf8');
 assert.equal(src,fs.readFileSync(path.join(root,'browser_public/sbc-fil-labels-v1.js'),'utf8'));
 for(const file of files){const html=fs.readFileSync(path.join(root,'public',file),'utf8');assert.equal(html,fs.readFileSync(path.join(root,'browser_public',file),'utf8'));assert(html.includes(file==='index.html'?'sbc-lazy-fil-labels':'sbc-fil-labels-v1.js'));assert((html.match(/data-sbc-fil=/g)||[]).length>=3,file);}
 const dom=new JSDOM('<body><header></header><button data-sbc-en="Sign out" data-sbc-fil="Mag-sign out">Sign out</button><input value="Sign out"><div id="record">Sign out</div></body>',{url:'https://academy.test',runScripts:'outside-only'});const d=dom.window.document;
 try{dom.window.eval(src);d.dispatchEvent(new dom.window.Event('DOMContentLoaded'));const s=d.querySelector('#sbcFilLabels select'),b=d.querySelector('button');s.value='fil';s.dispatchEvent(new dom.window.Event('change'));assert.equal(b.textContent,'Mag-sign out');assert.equal(d.querySelector('input').value,'Sign out');assert.equal(d.querySelector('#record').textContent,'Sign out');s.value='original';s.dispatchEvent(new dom.window.Event('change'));assert.equal(b.textContent,'Sign out');}finally{dom.window.close()}
});

test('completed recovery offers a chapter picker rather than restarting missing historical work',async()=>{
 const f=fixture(),state=T.ensureState(f.db);
 const row=require('../enterprise/sbc-am-recovery-checkpoint-v1.cjs').assign(state,{tenant:1,userId:'am',ownerId:'owner',key:'day3-restaurant',reference:'Documented previous restaurant practice checkpoint.'});
 row.result={score:100,passed:true,certificationCredit:false};
 const {dom,d}=await ui('sbc-am-academy',f);
 try{
  await wait(()=>d.getElementById('notice').textContent.includes('Choose the training section'),'recovery chooser');
  assert(d.getElementById('academyLessonMap').open);assert(d.getElementById('panelLesson').hidden);assert(d.getElementById('proofPanel').hidden);
  assert.equal(d.getElementById('classroomProgress').value,0);
  d.querySelector('#stageNav button:nth-child(2)').click();
  await wait(()=>d.querySelector('input[name="quiz-am-02-q5"]'),'selected connected systems');
  assert.equal(d.getElementById('panelLesson').hidden,false);assert.equal(state.attempts.length,0);
 }finally{dom.window.close();}
});
test('saved written conversation is visibly preserved and cannot be accidentally resubmitted',async()=>{
 const f=fixture(),state=T.ensureState(f.db),id='am-01';
 state.attempts.push({id:'saved-roleplay',userId:'am',courseId:A.COURSE_ID,moduleId:id,type:'sbc_am_roleplay_for_owner_review',response:note});
 const {dom,d}=await ui('sbc-am-academy',f);
 try{
  await wait(()=>d.querySelector('input[name="quiz-am-01-q5"]'),'saved lesson');
  assert.equal(d.getElementById('practiceResponse').value,note);assert(d.getElementById('practiceResponse').readOnly);assert(d.getElementById('submitPractice').disabled);
  assert.match(d.getElementById('practiceStatus').textContent,/Already saved/);assert.match(d.getElementById('proofChapterContext').textContent,/Chapter 1/);
  assert.equal(state.attempts.filter(a=>a.id==='saved-roleplay').length,1);
 }finally{dom.window.close();}
});

test('quiz detour retains selected answers and exact question without earning credit',async()=>{
 const f=fixture(),{dom,d}=await ui('sbc-am-academy',f);
 try{
  await wait(()=>d.querySelector('input[name="quiz-am-01-q5"]'),'first quiz');
  d.querySelector('#quizQuestions fieldset input').click();
  click(d,'quizNextQuestion');
  d.querySelectorAll('#quizQuestions fieldset')[1].querySelectorAll('input')[1].click();
  click(d,'quizNextQuestion');
  click(d,'quizChooseChapter');
  assert(d.getElementById('academyLessonMap').open);
  d.querySelector('#stageNav button:last-child').click();
  await wait(()=>d.querySelector('input[name="quiz-am-12-q5"]'),'detour');
  d.querySelector('#stageNav button').click();
  await wait(()=>d.querySelector('input[name="quiz-am-01-q5"]'),'return');
  assert.match(d.getElementById('quizQuestionProgress').textContent,/Question 3 /);
  assert(d.querySelectorAll('#quizQuestions fieldset')[0].querySelectorAll('input')[0].checked);
  assert(d.querySelectorAll('#quizQuestions fieldset')[1].querySelectorAll('input')[1].checked);
  assert.equal(d.getElementById('classroomProgress').value,0);
  assert.equal(T.ensureState(f.db).attempts.length,0);
  assert.equal(f.db.settings.v9.timeEntries.length,0);
 }finally{dom.window.close();}
});

 test('graduation request cannot invent missing training or bypass owner authorization',async()=>{const f=fixture();let r=await f.fetch(P+'/graduation/request',{method:'POST',body:'{}'});assert.equal(r.status,409);f.owner();r=await f.fetch(P+'/graduation/request',{method:'POST',body:'{}'});assert.equal(r.status,403);assert.equal(G.isTrainingSafeRoute('POST',P+'/graduation/request'),true);assert.equal(G.isTrainingSafeRoute('POST',P+'/graduation/other'),false);});

 test('owner lesson override records completion without creating scores, certification, or time',async()=>{
 const f=fixture(),url=P+'/owner/lesson-completion/am/am-07',body=JSON.stringify({reason:'Owner verified the employee completed this lesson; completion record was missing.',confirm:true});
 let r=await f.fetch(url,{method:'POST',body});assert.equal(r.status,403);
 f.owner();r=await f.fetch(url,{method:'POST',body:'{}'});assert.equal(r.status,400);
 r=await f.fetch(url,{method:'POST',body});assert.equal(r.ok,true);const receipt=await r.json();assert.equal(receipt.evidenceComplete,false);
 r=await f.fetch(url,{method:'POST',body});assert.equal(r.ok,true);
 const s=T.ensureState(f.durable());assert.equal(T.progressFor(s,'am',A.COURSE_ID,'am-07').status,'completed');
 assert.equal(s.attempts.length,0);assert.equal(s.certifications.length,0);assert.equal(f.db.settings.v9.timeEntries.length,0);
 assert.equal(G.readiness(s,f.db,'am').done,0);assert.equal(G.hasClearance(s,f.db,'am'),false);
 assert.equal(s.events.filter(e=>e.type==='am_owner_lesson_completion').length,1);
 });
