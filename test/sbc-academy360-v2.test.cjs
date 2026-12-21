'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../routes/sbc-am-academy-v1.cjs'),T=require('../enterprise/training-system-v2.js');
const A=require('../enterprise/sbc-am-academy-v1.cjs'),G=require('../enterprise/sbc-am-academy-gates-v1.cjs');
const PREFIX='/api/sbc/academy-am/v1';
function harness({role='account_manager',tenant=1,readonly=false,saveFail=false,onSave,getProfile,aiPractice}={}){
 const db={users:[{id:'am',role:'account_manager',tenantId:1,active:true,name:'Fictional Trainee'},{id:'owner',role:'owner',tenantId:1,active:true},{id:'foreign',role:'account_manager',tenantId:2,active:true}],settings:{v9:{timeEntries:[{id:'clock',userId:'am',mode:'training',clockIn:new Date(Date.now()-60000).toISOString()}]}}};
 const routes={},counts={save:0};T.ensureState(db);let actorRole=role;
 R.register({get:(p,a,h)=>routes['GET '+p]=h,post:(p,a,h)=>routes['POST '+p]=h},{auth(){},getDb:()=>db,tenantForRead:()=>tenant,isReadOnly:()=>readonly,writer(){},getProfile,aiPractice,save:async()=>{counts.save++;if(onSave)await onSave();if(saveFail)throw Error('PERSISTENCE_UNAVAILABLE')}});
 async function request(method,path,{params={},body={},query={},headers={}}={}){
  assert.equal(typeof routes[method+' '+PREFIX+path],'function','public route '+path);
  let status=200,data;const res={setHeader(){},status(v){status=v;return this},json(v){data=v;return this}};
  await routes[method+' '+PREFIX+path]({user:db.users.find(u=>u.role===actorRole),params,body,query,headers},res);return {status,data};
 }
 return {db,counts,request,setRole:r=>actorRole=r};
}
const note='Fictional salon: the owner requested a clearer services page. Services remain unverified. Request approved scope, respect contact preferences, and ask Jonathan to review the brief on Monday.';
test('work sample grades decisions on the server, flags critical claims and persists only training evidence',async()=>{
 const h=harness();await h.request('POST','/window/start');
 const lab=await h.request('GET','/lab/:moduleId',{params:{moduleId:'am-01'},query:{lang:'es'}});
 assert.equal(lab.status,200);assert.match(lab.data.lab.title,/SBC/);assert(!JSON.stringify(lab.data).includes('correct'));
 const r=await h.request('POST','/lab/:moduleId',{params:{moduleId:'am-01'},body:{lang:'es',decisions:{truth:0,approval:2,next:0},artifact:note,passed:true,score:100}});
 assert.equal(r.status,200);assert.equal(r.data.passed,false);assert.deepEqual(r.data.critical,['truth']);
 assert.equal(T.ensureState(h.db).attempts.at(-1).type,'sbc_am_work_sample');
 assert(!h.db.customers&&!h.db.orders&&!h.db.payments);
});
module.exports={harness,note};
test('work samples cannot be accessed by a foreign tenant, researcher, owner impersonation or recovery writer',async()=>{
 for(const options of [{tenant:2},{readonly:true},{role:'lead_researcher'}]){const h=harness(options),r=await h.request('POST','/window/start');assert.notEqual(r.status,200);assert.equal(h.counts.save,0);}
 const h=harness();assert.equal((await h.request('GET','/owner/roster')).status,403);
 h.setRole('owner');assert.equal((await h.request('POST','/lab/:moduleId',{params:{moduleId:'am-01'},body:{}})).status,403);
 assert.equal((await harness({readonly:true}).request('GET','/window')).data.readOnly,true,'Preview advertises its read-only status to the learner');
 const list=await h.request('GET','/owner/roster');assert.equal(list.data.learners.length,1);assert.equal(list.data.learners[0].id,'am');
 assert.equal((await h.request('GET','/owner/readiness/:userId',{params:{userId:'foreign'}})).status,404);
});
test('a failed durable save rolls back the attempted training grant and returns an explicit failure',async()=>{
 const h=harness({saveFail:true}),before=JSON.stringify(h.db.settings.trainingCenterV2);
 const r=await h.request('POST','/window/start');assert.equal(r.status,503);assert.equal(r.data.error,'ACADEMY_SAVE_NOT_CONFIRMED');assert.equal(JSON.stringify(h.db.settings.trainingCenterV2),before);
});
test('learners may enter every published section with no completed work',()=>{
 const h=harness(),s=T.ensureState(h.db);
 for(const id of G.MODULES)assert.equal(G.canEnter(s,'am',id),true);
 assert.equal(G.canEnter(s,'am','unknown'),false);
 assert.equal(G.readiness(s,h.db,'am').ready,false);
});
function readyFixture(h){const s=T.ensureState(h.db);for(const id of G.MODULES){T.upsertProgress(s,{userId:'am',courseId:A.COURSE_ID,moduleId:id,status:'completed'});s.attempts.push({id:'quiz-'+id,userId:'am',courseId:A.COURSE_ID,moduleId:id,type:'sbc_am_objective',passed:true,score:100},{id:'sample-'+id,userId:'am',courseId:A.COURSE_ID,moduleId:id,type:'sbc_am_work_sample',passed:true,score:100,workSample:{version:'2026.11.22.2',critical:[]}},{id:'practice-'+id,userId:'am',courseId:A.COURSE_ID,moduleId:id,type:'sbc_am_roleplay_for_owner_review',response:note});}return s;}
const review={ratings:{discovery:4,accuracy:4,demo:4,objections:4,controls:4,handoff:4,bilingual:4},critical:{truthfulness:false,contactPermission:false,paymentAuthority:false,privacy:false},languages:['en','es'],method:'live_observed',notes:'Observed fictional discovery, demo, handoff and safe payment handling in both languages.',evidence:'Observed training session with Jonathan, fictional case A.'};
test('owner rubric requires bilingual observation and critical checks even with a perfect numeric score',async()=>{
 const h=harness({role:'owner'});readyFixture(h);
 let r=await h.request('POST','/owner/review/:attemptId',{params:{attemptId:'practice-am-12'},body:{...review,languages:['en']}});assert.equal(r.status,422);
 r=await h.request('POST','/owner/review/:attemptId',{params:{attemptId:'practice-am-12'},body:{...review,critical:{...review.critical,privacy:true}}});assert.equal(r.status,200);assert.equal(r.data.review.score,100);assert.equal(r.data.review.passed,false);assert.equal(r.data.readiness.ready,false);
 assert.equal((await h.request('POST','/owner/certification/:userId',{params:{userId:'am'},body:{status:'Certified',reason:'Observed passing trainee and approved clearance.'}})).status,409);
});
test('owner certification follows the latest capstone; revocation, expiration and a new capstone withdraw clearance',async()=>{
 const h=harness({role:'owner'});readyFixture(h);
 let r=await h.request('POST','/owner/review/:attemptId',{params:{attemptId:'practice-am-12'},body:review});assert.equal(r.data.readiness.ready,true);
 r=await h.request('POST','/owner/certification/:userId',{params:{userId:'am'},body:{status:'Certified',reason:'Passing bilingual capstone and all practical evidence reviewed.'}});assert.equal(r.data.clearance,true);
 await h.request('POST','/owner/review/:attemptId',{params:{attemptId:'practice-am-12'},body:review});assert.equal(G.hasClearance(T.ensureState(h.db),h.db,'am'),false,'a new review requires a fresh certification decision');
 await h.request('POST','/owner/certification/:userId',{params:{userId:'am'},body:{status:'Certified',reason:'Approved the latest revised bilingual observation rubric.'}});
 const s=T.ensureState(h.db),cert=s.certifications.at(-1);cert.expiresAt='2000-01-01T00:00:00Z';assert.equal(G.hasClearance(s,h.db,'am'),false);cert.expiresAt='';
 s.attempts.push({...s.attempts.find(a=>a.id==='practice-am-12'),id:'new-capstone',academyRubric:undefined,passed:null});assert.equal(G.hasClearance(s,h.db,'am'),false);
 assert.equal((await h.request('POST','/owner/review/:attemptId',{params:{attemptId:'practice-am-12'},body:review})).status,409);
 r=await h.request('POST','/owner/certification/:userId',{params:{userId:'am'},body:{status:'Revoked',reason:'Owner requires supervised remediation before clearance.'}});assert.equal(r.data.clearance,false);
});
test('a pending Academy save queues legacy training changes and preserves both employee histories',async()=>{
 let release,entered,block=false;const pending=new Promise(r=>entered=r),h=harness({onSave:async()=>{if(block){entered();await new Promise(r=>release=r);}}});block=true;
 const first=h.request('POST','/window/start');await pending;
 let legacyRan=false;const legacy=T.withWriteLock(h.db,async()=>{legacyRan=true;T.recordEvent(T.ensureState(h.db),{type:'legacy_research_practice',userId:'researcher'});});
 await new Promise(r=>setImmediate(r));assert.equal(legacyRan,false);release();await first;await legacy;
 assert.equal(T.ensureState(h.db).amTrainingWindows.length,1);assert(T.ensureState(h.db).events.some(e=>e.type==='legacy_research_practice'));
});
test('owner extension reports actual minutes and shifts without editing clock records',async()=>{
 const h=harness();await h.request('POST','/window/start');const clock=JSON.stringify(h.db.settings.v9);h.setRole('owner');
 const r=await h.request('POST','/owner/override/:userId',{params:{userId:'am'},body:{minutes:60,shifts:1,reason:'Approved targeted bilingual discovery remediation.'}});
 assert.equal(r.status,200);assert.equal(r.data.budget.approvedMinutes,1500);assert.equal(r.data.budget.approvedShifts,5);assert.equal(JSON.stringify(h.db.settings.v9),clock);
 assert.equal((await h.request('POST','/owner/override/:userId',{params:{userId:'am'},body:{minutes:60,shifts:1,reason:'Another full shift requested after the exception.'}})).status,409);
});
test('live clearance stays blocked while a certification save is pending, then opens only after durable success',async()=>{
 let release,entered,block=false;const pending=new Promise(r=>entered=r),h=harness({role:'owner',onSave:async()=>{if(block){entered();await new Promise(r=>release=r);}}});readyFixture(h);
 await h.request('POST','/owner/review/:attemptId',{params:{attemptId:'practice-am-12'},body:review});block=true;
 const saving=h.request('POST','/owner/certification/:userId',{params:{userId:'am'},body:{status:'Certified',reason:'Observed all current bilingual and practical requirements.'}});
 await pending;assert.equal(G.hasClearance(T.ensureState(h.db),h.db,'am'),false,'no in-flight live access grant');release();const r=await saving;assert.equal(r.data.clearance,true);assert.equal(G.hasClearance(T.ensureState(h.db),h.db,'am'),true);
});
test('English and Spanish assessments retain the same server grading and complete lesson coverage',()=>{
 for(const m of A.COURSE.modules){const es=A.publicQuestions(m.id,'es'),en=A.publicQuestions(m.id,'en');assert.equal(es.length,en.length);assert(es.every(q=>q.prompt&&!Object.hasOwn(q,'correct')));assert.equal(m.translations.es.learn.length,6);assert(A.grade(m.id,A.QUESTIONS[m.id].map(q=>q.correct),'es').passed);}
 assert.equal(A.COURSE.coreMinutes+A.COURSE.reviewAndFlexMinutes,1440);
 assert.equal(A.COURSE.modules.reduce((n,m)=>n+m.minutes,0),720);
 assert.equal(A.publicQuestions('am-05','es')[1].choices[0],'Después de escuchar y confirmar la necesidad');
});
test('branching objection outcomes are graded from the actual path and critical violations override the score',()=>{
 const D=require('../enterprise/sbc-am-dialogue-v2.cjs');assert.equal(D.grade([0,0,0]).passed,true);assert.equal(D.grade([2,0]).passed,false);assert.deepEqual(D.grade([2,0]).critical,['truthfulness']);assert.throws(()=>D.grade([0,0]),/INCOMPLETE/);assert.throws(()=>D.grade([0,0,0,0]),/INCOMPLETE/);
});

test('twenty trimmed characters accepted for lesson notes; shorter notes and real contacts rejected',async()=>{
 const P=require('../enterprise/sbc-am-practice-v2.cjs'),short='a'.repeat(19),valid='Fictional owner asks for details.';
 assert.throws(()=>P.validateText(short+'   '),/CASE_NOTE_LENGTH/);
 assert.equal(P.validateText('a'.repeat(20)),'a'.repeat(20));
 assert.throws(()=>P.validateText('Contact person@example.com for details.'),/REAL_CONTACT_OR_SECRET/);
 const h=harness();await h.request('POST','/window/start');
 const params={moduleId:'am-01'};
 assert.equal((await h.request('POST','/roleplay/:moduleId',{params,body:{response:short}})).status,422);
 const saved=await h.request('POST','/roleplay/:moduleId',{params,body:{response:valid}});
 assert.equal(saved.status,200);
 assert.equal(G.practiced(T.ensureState(h.db),'am','am-01'),true);
 const lab=await h.request('POST','/lab/:moduleId',{params,body:{lang:'en',decisions:{truth:0,approval:2,next:0},artifact:valid}});
 assert.equal(lab.status,200);assert.equal(lab.data.passed,false);
});

test('tier-specific rubric: Standard English sales requires observed safe Spanish handoff, not Spanish fluency',()=>{
 const P=require('../enterprise/sbc-am-practice-v2.cjs');
 const {bilingual,...common}=review.ratings;
 const input={...review,ratings:{...common,languageHandoff:4},languages:['en']};
 const out=P.gradeRubric(input,'standard');
 assert.equal(out.passed,true);assert.equal(out.score,100);assert.equal(out.tier,'standard');assert.deepEqual(out.languages,['en']);
 assert.throws(()=>P.gradeRubric({...input,ratings:common},'standard'),/ACADEMY_RUBRIC_ALL_DIMENSIONS/);
 assert.equal(P.gradeRubric({...input,ratings:{...input.ratings,languageHandoff:2}},'standard').passed,false);
 assert.equal(P.gradeRubric({...input,critical:{...input.critical,contactPermission:true}},'standard').passed,false);
});
test('tier-specific rubric: Senior and default remain bilingual; request payload tier cannot relax requirement',()=>{
 const P=require('../enterprise/sbc-am-practice-v2.cjs');
 assert.throws(()=>P.gradeRubric({...review,languages:['en'],tier:'standard'},'senior'),/ACADEMY_BILINGUAL_OBSERVATION_REQUIRED/);
 assert.throws(()=>P.gradeRubric({...review,languages:['en'],tier:'standard'}),/ACADEMY_BILINGUAL_OBSERVATION_REQUIRED/);
 assert.throws(()=>P.gradeRubric(review,'unknown'),/ACADEMY_INVALID_RUBRIC_TIER/);
 assert.equal(P.gradeRubric(review,'senior').passed,true);
 assert.deepEqual(P.gradeRubric(review).languages,['en','es']);
});

test('tier-bound clearance requires the current verified profile, the same capstone review and the same certificate binding',()=>{
 const P=require('../enterprise/sbc-am-practice-v2.cjs'),h=harness(),s=readyFixture(h);
 const profile={managerId:'am',tenantId:1,tier:'standard',revision:3};
 const {bilingual,...common}=review.ratings;
 const grade=P.gradeRubric({...review,ratings:{...common,languageHandoff:4},languages:['en']},'standard');
 const cap=G.latestAttempt(s,'am','am-12','sbc_am_roleplay_for_owner_review');
 Object.assign(cap,{score:grade.score,passed:true,reviewedBy:'owner',academyRubric:{...grade,tierBinding:profile,reviewId:'review-tier',reviewedBy:'owner'}});
 s.certifications.push({userId:'am',courseId:A.COURSE_ID,status:'Certified',academyVersion:P.VERSION,capstoneAttemptId:cap.id,capstoneReviewId:'review-tier',certifiedBy:'owner',tierBinding:{...profile}});
 assert.equal(G.hasClearance(s,h.db,'am',profile),true);
 assert.equal(G.hasClearance(s,h.db,'am'),false);
 for(const other of [null,{...profile,revision:4},{...profile,tier:'senior'},{...profile,tenantId:2},{...profile,managerId:'foreign'}])assert.equal(G.hasClearance(s,h.db,'am',other),false);
 s.certifications.at(-1).tierBinding.revision=2;assert.equal(G.hasClearance(s,h.db,'am',profile),false);s.certifications.at(-1).tierBinding.revision=3;
 G.beginPendingWrite(h.db,'am');assert.equal(G.hasClearance(s,h.db,'am',profile),false);G.endPendingWrite(h.db,'am');
 cap.academyRubric.reviewId='new-review';assert.equal(G.hasClearance(s,h.db,'am',profile),false);cap.academyRubric.reviewId='review-tier';
 delete cap.academyRubric.tierBinding;assert.equal(G.hasClearance(s,h.db,'am',profile),false);
});
test('tier-bound Senior evidence cannot be reinterpreted as a Standard review or vice versa',()=>{
 const P=require('../enterprise/sbc-am-practice-v2.cjs'),h=harness(),s=readyFixture(h),cap=G.latestAttempt(s,'am','am-12','sbc_am_roleplay_for_owner_review');
 const profile={managerId:'am',tenantId:1,tier:'senior',revision:1};
 const {bilingual,...common}=review.ratings;
 const grade=P.gradeRubric({...review,ratings:{...common,languageHandoff:4},languages:['en']},'standard');
 Object.assign(cap,{score:100,passed:true,reviewedBy:'owner',academyRubric:{...grade,tierBinding:profile,reviewId:'r',reviewedBy:'owner'}});
 assert.equal(G.readiness(s,h.db,'am',profile).ready,false);
});

test('owner durable tier review and certification bind only the server-read profile; a revision change requires review again',async()=>{
 let profile={managerId:'am',tenantId:1,tier:'standard',revision:3};const calls=[];
 const h=harness({role:'owner',getProfile:async(t,m)=>{calls.push([t,m]);return {...profile};}});readyFixture(h);
 const {bilingual,...common}=review.ratings;
 const input={...review,ratings:{...common,languageHandoff:4},languages:['en'],tier:'senior',expectedRevision:3};
 const attempt={params:{attemptId:'practice-am-12'},body:input};
 const cert={params:{userId:'am'},body:{status:'Certified',reason:'Observed complete English training and safe language handoff.',expectedRevision:3}};
 assert.equal((await h.request('POST','/owner/review/:attemptId',{...attempt,body:{...input,expectedRevision:2}})).status,409);
 const good=await h.request('POST','/owner/review/:attemptId',attempt);assert.equal(good.status,200);assert.equal(good.data.readiness.ready,true);
 const stored=G.latestAttempt(T.ensureState(h.db),'am','am-12','sbc_am_roleplay_for_owner_review').academyRubric;
 assert.deepEqual(stored.tierBinding,profile);
 profile={...profile,revision:4};
 assert.equal((await h.request('POST','/owner/certification/:userId',{...cert,body:{...cert.body,expectedRevision:4}})).status,409);
 profile={...profile,revision:3};
 const result=await h.request('POST','/owner/certification/:userId',cert);assert.equal(result.status,200);assert.equal(result.data.clearance,true);
 assert.deepEqual(T.ensureState(h.db).certifications.at(-1).tierBinding,profile);
 assert.equal(G.hasClearance(T.ensureState(h.db),h.db,'am'),false,'legacy callers cannot open new tier-bound clearance');
 assert(calls.every(([t,m])=>t===1&&m==='am'));
 profile=null;const revoked=await h.request('POST','/owner/certification/:userId',{...cert,body:{status:'Revoked',reason:'Owner revoked current access pending training review.'}});assert.equal(revoked.status,200);assert.equal(revoked.data.clearance,false);
});

test('current clearance loads fresh SQL profile for bound certificate, fails closed on unavailable or changed profile, and preserves legacy bilingual clearance',async()=>{
 const P=require('../enterprise/sbc-am-practice-v2.cjs'),h=harness(),s=readyFixture(h);
 const profile={managerId:'am',tenantId:1,tier:'standard',revision:3};
 const {bilingual,...common}=review.ratings;
 const grade=P.gradeRubric({...review,ratings:{...common,languageHandoff:4},languages:['en']},'standard');
 const cap=G.latestAttempt(s,'am','am-12','sbc_am_roleplay_for_owner_review');
 Object.assign(cap,{score:100,passed:true,reviewedBy:'owner',academyRubric:{...grade,tierBinding:profile,reviewId:'bound-review',reviewedBy:'owner'}});
 const cert={userId:'am',courseId:A.COURSE_ID,status:'Certified',academyVersion:P.VERSION,capstoneAttemptId:cap.id,capstoneReviewId:'bound-review',certifiedBy:'owner',tierBinding:{...profile}};
 s.certifications.push(cert);
 let rows=[{tier:'standard',revision:3}],reads=0;
 const pool={query:async(sql,args)=>{assert.match(sql,/WHERE tenant_id=\? AND manager_id=\?/);assert.deepEqual(args,[1,'am']);reads++;return [rows];}};
 assert.equal(await G.hasCurrentClearance(h.db,'am',pool),true);
 rows=[{tier:'senior',revision:4}];assert.equal(await G.hasCurrentClearance(h.db,'am',pool),false);
 rows=[];assert.equal(await G.hasCurrentClearance(h.db,'am',pool),false);
 assert.equal(await G.hasCurrentClearance(h.db,'am',{query:async()=>{throw Error('offline');}}),false);
 rows=[{tier:'standard',revision:3},{tier:'standard',revision:3}];assert.equal(await G.hasCurrentClearance(h.db,'am',pool),false);
 rows=[{tier:'standard',revision:3}];
 const revoked=await G.hasCurrentClearance(h.db,'am',{query:async()=>{cert.status='Revoked';return [rows];}});assert.equal(revoked,false);
 cert.status='Certified';delete cert.tierBinding;cap.academyRubric={...P.gradeRubric(review),reviewId:'bound-review',reviewedBy:'owner'};
 const before=reads;assert.equal(await G.hasCurrentClearance(h.db,'am',pool),true);assert.equal(reads,before);
});

test('owner roster and employee window disclose verified profile-specific rubric without granting access',async()=>{
 let profile={managerId:'am',tenantId:1,tier:'standard',revision:3};
 const h=harness({role:'owner',getProfile:async()=>profile});readyFixture(h);
 const list=await h.request('GET','/owner/roster');const learner=list.data.learners[0];
 assert.deepEqual(learner.profile,profile);assert(learner.rubric.some(x=>x.id==='languageHandoff'));assert(!learner.rubric.some(x=>x.id==='bilingual'));
 h.setRole('account_manager');const win=await h.request('GET','/window');assert.deepEqual(win.data.academyProfile,profile);assert.equal(win.data.clearance,false);
 h.setRole('owner');profile=null;const absent=await h.request('GET','/owner/roster');assert.equal(absent.data.learners[0].profile,null);assert.deepEqual(absent.data.learners[0].rubric,[]);
});

test('expert study is authenticated, optionally available anytime, read-only and never confers certification',async()=>{
 const h=harness(), query={expert:'1'};
 const optional=await h.request('GET','/window',{query});assert.equal(optional.status,200);assert.equal(optional.data.expertStudy.optional,true);assert.equal(h.counts.save,0);
 await h.request('POST','/window/start');
 const r=await h.request('GET','/window',{query});assert.equal(r.status,200);
 const x=r.data.expertStudy;assert.equal(x.optional,true);assert.equal(x.playbackVerified,false);
 assert.equal(x.clips.length,67);assert.equal(new Set(x.clips.map(c=>c.video+':'+c.start+':'+c.end)).size,67);
 assert.equal(new Set(x.clips.map(c=>c.creator)).size,5);
 const miner=x.clips.filter(c=>c.creator==='Jeremy Miner');assert.deepEqual(miner.map(c=>c.start),[114,298,366,956,2306,2387,2647,2780,2831,3022]);assert(miner.every(c=>c.video==='5O-sLe6iOns'&&c.sbcPractice.en&&c.sbcPractice.es&&c.sbcPractice.fil&&c.sourceReview.includes('playback pending')));
 assert(x.clips.every(c=>/^[a-zA-Z0-9_-]{11}$/.test(c.video)&&c.end-c.start===30&&c.start>=0&&c.title.en&&c.title.es&&c.title.fil));
 assert.equal(h.counts.save,1);assert.equal(G.hasClearance(T.ensureState(h.db),h.db,'am'),false);
 const other=harness({tenant:2});assert.equal((await other.request('GET','/window',{query})).status,403);
 const owner=harness({role:'owner'});assert.equal((await owner.request('GET','/window',{query})).status,200);
 assert.equal((await h.request('GET','/window')).data.expertStudy,undefined);
});

test('Filipino study companion covers every module and provides fictional practice without authority or writes',async()=>{
 const h=harness(),query={filStudy:'1'};
 const optional=await h.request('GET','/window',{query});assert.equal(optional.status,200);assert.equal(optional.data.aiPracticeAvailable,false);assert.equal(h.counts.save,0);
 await h.request('POST','/window/start');
 const before=JSON.stringify(h.db),r=await h.request('GET','/window',{query});assert.equal(r.status,200);
 const study=r.data.filipinoStudy;assert.equal(study.optional,true);assert.equal(study.certificationCredit,false);assert.equal(study.mode,'scripted');
 assert.deepEqual(study.lessons.map(x=>x.moduleId),A.COURSE.modules.map(x=>x.id));
 assert(study.lessons.every(x=>x.title&&x.objective&&x.points.length===4&&x.exercise));
 assert.equal(study.scenarios.length,8);assert(study.scenarios.every(x=>x.turns.length===2&&x.turns.every(t=>t.choices.length===3&&t.choices.filter(c=>c.safe).length===1&&t.choices.every(c=>c.feedback))));
 assert.equal(h.counts.save,1);assert.equal(JSON.stringify(h.db),before);assert.equal(G.hasClearance(T.ensureState(h.db),h.db,'am'),false);
 assert.equal((await harness({tenant:2}).request('GET','/window',{query})).status,403);
 assert.equal((await harness({role:'owner'}).request('GET','/window',{query})).status,200);
});

test('generative practice requires a budget reservation, fictional input, role and clock; no CRM or certification writes',async()=>{
 const {createPractice}=require('../enterprise/sbc-am-ai-practice-v1.cjs'),ROLE=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const endpoint='/api/sbc/academy-am/v1/practice-ai';assert(G.isTrainingSafeRoute('POST',endpoint));assert(ROLE.allowed('POST',endpoint));assert(!G.isTrainingSafeRoute('GET',endpoint));assert(!ROLE.allowed('POST',endpoint+'/extra'));
 const body={scenarioId:'fil-case-1',language:'fil',turns:[{role:'learner',text:'Ano po ang kailangan ninyo?'}]},headers={'content-type':'application/json','x-sbc-academy-practice':'1','sec-fetch-site':'same-origin'};
 const log=[];const aiPractice=createPractice({reserve:async x=>{log.push('reserve');assert.equal(x.tenantId,1);return {ok:true};},generate:async x=>{log.push('generate');assert.equal(x.maxOutputTokens,300);assert.match(x.system,/Filipino/);return {customer:'May salon ako.',coach:'Linawin ang saklaw.'};}});
 const h=harness({aiPractice});assert.equal((await h.request('POST','/practice-ai',{body,headers})).status,409);await h.request('POST','/window/start');
 const before=JSON.stringify(h.db);assert.equal((await h.request('POST','/practice-ai',{body})).status,403);assert.equal((await h.request('POST','/practice-ai',{body:{...body,turns:[{role:'learner',text:'Call 1234567890'}]},headers})).status,422);assert.deepEqual(log,[]);
 const r=await h.request('POST','/practice-ai',{body,headers});assert.equal(r.status,200);assert.deepEqual(log,['reserve','generate']);assert.equal(r.data.certification,false);assert.equal(r.data.liveCallsAuthorized,false);assert.equal(JSON.stringify(h.db),before);assert.equal(h.counts.save,1);
 for(let i=0;i<2;i++)assert.equal((await h.request('POST','/practice-ai',{body,headers})).status,200);assert.equal((await h.request('POST','/practice-ai',{body,headers})).status,429);
 const disabled=harness();await disabled.request('POST','/window/start');assert.equal((await disabled.request('POST','/practice-ai',{body,headers})).status,503);
 const noBudget=harness({aiPractice:createPractice({reserve:async()=>({ok:false}),generate:async()=>{throw Error('must not run')}})});await noBudget.request('POST','/window/start');assert.equal((await noBudget.request('POST','/practice-ai',{body,headers})).status,429);
 const foreign=harness({tenant:2,aiPractice});assert.equal((await foreign.request('POST','/practice-ai',{body,headers})).status,403);
 const owner=harness({role:'owner',aiPractice});assert.equal((await owner.request('POST','/practice-ai',{body,headers})).status,403);
 const preview=harness({readonly:true,aiPractice});assert.equal((await preview.request('POST','/practice-ai',{body,headers})).status,423);
});

test('runtime AI adapter is opt-in and reserves through SBC global spend gate before any provider request',async()=>{
 const {createRuntimePractice}=require('../enterprise/sbc-am-ai-practice-v1.cjs');
 const env={SBC_ACADEMY_AI_ENABLED:'0',SBC_OPENAI_HARD_CAP_CONFIRMED:'YES',SBC_ACADEMY_AI_MODEL:'test-model',OPENAI_API_KEY:require('node:crypto').randomUUID()};
 let blocked=false;const log=[];const gate={blocked:()=>blocked,recordSpend:async x=>{log.push('reserve');assert.equal(x.tenantId,1);assert.equal(x.amountUsd,0.05);assert.equal(x.provider,'openai');return {ok:true}}};
 const p=createRuntimePractice({gate,env,fetcher:async(url,o)=>{log.push('provider');assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(o.redirect,'error');const b=JSON.parse(o.body);assert.equal(b.store,false);assert.equal(b.max_output_tokens,300);assert.equal(b.model,'test-model');assert.equal(b.text.format.strict,true);return {ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({customer:'May salon ako.',coach:'Linawin ang saklaw.'})}]}]})}}});
 const ctx={tenant:1,user:{id:'am',role:'account_manager'},active:true},body={scenarioId:'s',language:'fil',turns:[{role:'learner',text:'Ano ang kailangan ninyo?'}]},scenarios=[{id:'s',title:'Fictional salon',turns:[{prompt:'Hello.'}]}];
 assert.equal(p.available(),false);await assert.rejects(p.run(ctx,body,scenarios),/NOT_CONFIGURED/);assert.deepEqual(log,[]);
 env.SBC_ACADEMY_AI_ENABLED='1';env.SBC_OPENAI_HARD_CAP_CONFIRMED='NO';assert.equal(p.available(),false);env.SBC_OPENAI_HARD_CAP_CONFIRMED='YES';assert.equal(p.available(),true);
 const result=await p.run(ctx,body,scenarios);assert.deepEqual(log,['reserve','provider']);assert.equal(result.certification,false);
 blocked=true;assert.equal(p.available(),false);await assert.rejects(p.run(ctx,body,scenarios),/NOT_CONFIGURED/);assert.deepEqual(log,['reserve','provider']);
});

test('all 82 official Filipino knowledge prompts preserve the same private answer indices and grading',async()=>{
 for(const m of A.COURSE.modules){
  const en=A.publicQuestions(m.id,'en'),fil=A.publicQuestions(m.id,'fil');
  assert.equal(fil.length,m.id==='am-06'?27:5);assert.deepEqual(fil.map(q=>q.id),en.map(q=>q.id));assert(fil.every((q,i)=>q.prompt!==en[i].prompt&&q.choices.length===3&&!Object.hasOwn(q,'correct')));
  const answers=A.QUESTIONS[m.id].map(q=>q.correct);const full=A.grade(m.id,answers,'fil');assert.equal(full.score,100);assert.equal(full.passed,true);
  const wrong=[...answers];wrong[0]=(wrong[0]+1)%3;const fail=A.grade(m.id,wrong,'fil');assert.equal(fail.score,Math.round((answers.length-1)/answers.length*100));assert.equal(fail.passed,m.id==='am-06');if(!fail.passed)assert.match(fail.remediation,/Balikan/);
 }
 const h=harness();await h.request('POST','/window/start');const q=await h.request('GET','/quiz/:moduleId',{params:{moduleId:'am-01'},query:{lang:'fil'}});assert.equal(q.status,200);assert.equal(q.data.questions.length,5);
 const grade=await h.request('POST','/quiz/:moduleId',{params:{moduleId:'am-01'},body:{lang:'fil',answers:A.QUESTIONS['am-01'].map(q=>q.correct)}});assert.equal(grade.status,200);assert.equal(grade.data.score,100);assert.equal(grade.data.certified,false);
});

test('Filipino practical assessments keep identical decision IDs, score and critical boundaries',async()=>{
 const P=require('../enterprise/sbc-am-practice-v2.cjs'),D=require('../enterprise/sbc-am-dialogue-v2.cjs');
 for(const m of A.COURSE.modules){const en=P.publicLab(m.id,'en'),fil=P.publicLab(m.id,'fil');assert.notEqual(fil.title,en.title);assert.deepEqual(fil.fields.map(x=>x.id),en.fields.map(x=>x.id));assert(fil.fields.every(x=>x.label&&x.options.length===3&&x.options.every(Boolean)));}
 const h=harness();await h.request('POST','/window/start');const sample=await h.request('GET','/lab/:moduleId',{params:{moduleId:'am-01'},query:{lang:'fil'}});assert.equal(sample.status,200);assert.match(sample.data.lab.title,/Katawanin/);assert.match(sample.data.dialogue.start.prompt,/Instagram/);
 const payload={decisions:{truth:1,approval:2,next:0},artifact:'Kathang-isip na negosyo; kailangan ng website; humingi ng approval bago ang quote; follow-up sa Lunes.',lang:'fil'};
 const correct=P.gradeLab('am-01',payload);assert.equal(correct.score,100);assert.equal(correct.passed,true);const wrong=P.gradeLab('am-01',{...payload,decisions:{...payload.decisions,truth:0}});assert.equal(wrong.passed,false);assert(wrong.critical.includes('truth'));
 const submitted=await h.request('POST','/lab/:moduleId',{params:{moduleId:'am-01'},body:payload});assert.equal(submitted.status,200);assert.equal(submitted.data.certified,false);assert.equal(G.hasClearance(T.ensureState(h.db),h.db,'am'),false);
 assert.equal(D.grade([0,0,0],'fil').passed,true);assert.equal(D.grade([2,0],'fil').passed,false);assert(D.grade([2,0],'fil').critical.includes('truthfulness'));assert.equal(P.rubric('fil','senior').length,7);
});

test('optional field mission server grading permits anytime practice, rejects client score, and changes no records',async()=>{
 const h=harness(),F=require('../enterprise/sbc-am-field-readiness-v1.cjs'),m=F.MISSIONS[0];
 const body={missionId:m.id,answers:m.steps.map(x=>x.correct),score:100,certified:true};
 const optional=await h.request('POST','/field-readiness',{body});assert.equal(optional.status,200);assert.equal(optional.data.certificationCredit,false);assert.equal(h.counts.save,0);
 await h.request('POST','/window/start');const before=JSON.stringify(h.db),saves=h.counts.save;
 const r=await h.request('POST','/field-readiness',{body});assert.equal(r.status,200);assert.equal(r.data.passed,true);assert.equal(r.data.certificationCredit,false);
 body.answers[0]=(body.answers[0]+1)%3;const fail=await h.request('POST','/field-readiness',{body});assert.equal(fail.data.passed,false);assert.equal(fail.data.score,80);
 assert.equal(JSON.stringify(h.db),before);assert.equal(h.counts.save,saves);assert(G.isTrainingSafeRoute('POST','/api/sbc/academy-am/v1/field-readiness'));
 h.setRole('owner');assert.equal((await h.request('POST','/field-readiness',{body})).status,403);
});

test('production AM perimeter allows exact training practice routes and nothing adjacent',()=>{
 const role=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 for(const [method,path] of [['GET','product-study'],['GET','skill-profile'],['POST','skill-profile'],['POST','kim-simulator'],['POST','field-readiness']]){
 const url=PREFIX+'/'+path;assert.equal(role.allowed(method,url),true,url);assert.equal(G.isTrainingSafeRoute(method,url),true,url);assert.equal(role.allowed(method,url+'/extra'),false);assert.equal(role.allowed(method,url+'%2fextra'),false);
 }
 assert.equal(role.allowed('GET',PREFIX+'/owner/roster'),false);
});
test('paid skill practice saves server-graded bounded evidence; optional off-clock practice does not write',async()=>{
 const h=harness();const input={topicId:'domain',answers:[0,0],score:100,tenantId:2,userId:'foreign'};
 assert.equal((await h.request('POST','/skill-profile',{body:input})).status,409);
 await h.request('POST','/window/start');
 const topics=require('../enterprise/sbc-am-learn-earn-v1.cjs').study().topics,t=topics.find(x=>x.id==='domain');
 const answers=t.quiz.map(q=>(q.correct+1)%q.choices.length);
 const r=await h.request('POST','/skill-profile',{body:{...input,answers}});assert.equal(r.status,200);assert.equal(r.data.practice.score,0);assert.equal(r.data.practice.certificationCredit,false);
 const profile=await h.request('GET','/skill-profile');assert.equal(profile.data.profile.topics.find(x=>x.id==='domain').lastScore,0);assert.equal(profile.data.profile.recommended[0],'domain');
 assert.equal(JSON.parse(JSON.stringify(h.db)).settings.trainingCenterV2.amSkillPractice.length,1);
 const before=JSON.stringify(h.db);assert.equal((await h.request('POST','/skill-profile',{body:{topicId:'domain',answers:[99,99]}})).status,422);assert.equal(JSON.stringify(h.db),before);
 h.db.settings.v9.timeEntries[0].clockOut=new Date().toISOString();assert.equal((await h.request('POST','/skill-profile',{body:{topicId:'domain',answers}})).status,409);
 h.setRole('owner');const owner=await h.request('GET','/owner/roster');assert.equal(owner.data.learners[0].skillProfile.topics.find(x=>x.id==='domain').lastScore,0);assert.equal((await h.request('POST','/skill-profile',{body:{topicId:'domain',answers}})).status,403);
 const foreign=harness({tenant:2});assert.equal((await foreign.request('GET','/skill-profile')).status,403);
});

test('guided practicum is ordered, graded on the server and cannot be replaced by client-reported scores',()=>{
 const P=require('../enterprise/sbc-am-guided-practicum-v1.cjs'),s={attempts:[]};
 P.enroll(s,'am',1);assert.equal(P.status(s,'am').next,'day1-match');assert.equal(P.status(s,'am').ready,false);
 assert.equal(P.status(s,'other').required,false);assert.throws(()=>P.record(s,'am',1,'day2-quotes',{answers:[249,149,909],score:100}));
 assert.throws(()=>P.record(s,'am',2,'day1-match',{answers:[0,0,0,0,0]}));
 const wrong=P.record(s,'am',1,'day1-match',{answers:[0,0,0,0,0],score:100});assert.equal(wrong.passed,false);assert.equal(P.status(s,'am').next,'day1-match');
 const right=P.record(s,'am',1,'day1-match',{answers:[0,1,2,1,2]});assert.equal(right.passed,true);assert.equal(P.status(s,'am').next,'day2-quotes');
 assert.equal(P.record(s,'am',1,'day2-quotes',{answers:[249,149,909]}).passed,false);
 assert.equal(P.record(s,'am',1,'day2-quotes',{answers:[24900,14900,90900],verification:[0,0,0]}).passed,true);
 assert.equal(P.status(s,'am').next,'day3-barber');
 assert.throws(()=>P.record(s,'am',1,'day3-barber',{passed:true,score:100}));
 assert.equal(P.status(s,'am').ready,false);
 assert.equal(P.publicActivity('day1-match').questions.some(q=>Object.hasOwn(q,'correct')),false);
 assert.equal(P.publicActivity('day4-exam').questions.length,27);
});

test('AM-03 Account 360 practice is self-contained in the work sample in every supported language',()=>{
 const P=require('../enterprise/sbc-am-practice-v2.cjs');
 for(const lang of ['en','es','fil']){
  const lab=P.publicLab('am-03',lang);
  assert.match(lab.artifactPrompt,/Account 360/i);
  assert.match(lab.artifactPrompt,/source|fuente|pinagmulan/i);
  assert.match(lab.artifactPrompt,/status|estado|katayuan/i);
  assert.match(lab.artifactPrompt,/date|fecha|petsa/i);
  assert.equal(lab.fictional,true);assert.equal(lab.passScore,85);
  assert.deepEqual(lab.fields.map(f=>f.id),['systems','facts','next']);
 }
 const result=P.gradeLab('am-03',{lang:'en',decisions:{systems:0,facts:2,next:0},artifact:'Fictional business, fictional directory source, unknown need, research hold, next review Friday with account manager.'});
 assert.equal(result.passed,true);
 assert.match(A.COURSE.modules.find(m=>m.id==='am-03').lesson.practice.prompt,/work.sample/i);
 assert.doesNotMatch(A.COURSE.modules.find(m=>m.id==='am-03').lesson.practice.prompt,/open.*mock|practice-only mock/i);
});

test('AM-03 curriculum refresh preserves existing course identity and learner evidence',()=>{
 const prior={id:A.COURSE_ID,curriculumVersion:'2026.12.04.1',status:'published',createdAt:'2026-12-04'};
 const progress=[{userId:'am',moduleId:'am-02',status:'completed'}],attempts=[{userId:'am',moduleId:'am-02',score:100}];
 const state={courses:[prior],progress,attempts};
 assert.equal(A.install(state,c=>JSON.parse(JSON.stringify(c))),true);
 assert.equal(state.courses[0],prior);assert.equal(prior.createdAt,'2026-12-04');
 assert.match(prior.modules.find(m=>m.id==='am-03').lesson.practice.prompt,/work sample/i);
 assert.equal(state.progress,progress);assert.equal(state.attempts,attempts);
 assert.equal(A.install(state,c=>c),false);
});

test('website preview retry names the exact decision, selected option and critical reason without grading the written note',()=>{
 const P=require('../enterprise/sbc-am-practice-v2.cjs'),artifact='Fictional restaurant website draft needs approved assets and verified tests before launch.';
 for(const lang of ['en','es','fil']){
  const lab=P.publicLab('am-07',lang),r=P.gradeLab('am-07',{lang,artifact,decisions:{preview:0,truth:1,next:0}});
  assert.equal(r.score,67);assert.equal(r.passed,false);assert.deepEqual(r.critical,['preview']);
  const f=r.feedback[0];assert.equal(f.question,lab.fields[0].label);assert.equal(f.selected,lab.fields[0].options[0]);assert.equal(f.critical,true);assert.equal(f.correct,false);assert.equal(r.feedback[1].critical,false);
  assert.equal(r.artifactReview,'OWNER_REVIEW_REQUIRED');assert(!JSON.stringify(lab).includes('"correct"'));
 }
});


test('owner reconciles a verified historical 96% chapter 7 without rewriting assessment or payroll',async()=>{
 const h=harness({role:'owner'}),s=readyFixture(h),P=require('../enterprise/sbc-am-product-mastery-v1.cjs');
 const answers=A.QUESTIONS['am-06'].map(q=>q.correct);answers[0]=(answers[0]+1)%3;
 const a=s.attempts.find(x=>x.id==='quiz-am-06');Object.assign(a,{passed:false,score:96,answers,productMasteryVersion:P.VERSION,productMasteryTotal:27});
 T.upsertProgress(s,{userId:'am',courseId:A.COURSE_ID,moduleId:'am-06',status:'in_progress'});
 const prior=JSON.stringify(s.attempts),clock=JSON.stringify(h.db.settings.v9),body={confirm:true,reason:'Owner reviewed the saved chapter seven evidence and confirmed the technical grading issue.'};
 const r=await h.request('POST','/owner/reconcile-verified/:userId',{params:{userId:'am'},body});assert.equal(r.status,200);assert.deepEqual(r.data.reconciled,['am-06']);assert.equal(r.data.graduation.done,12);assert.equal(r.data.graduation.certified,false);
 const current=T.ensureState(h.db);assert.equal(JSON.stringify(current.attempts),prior);assert.equal(JSON.stringify(h.db.settings.v9),clock);assert.equal(current.events.filter(e=>e.type==='am_owner_verified_reconciliation').length,1);
 const again=await h.request('POST','/owner/reconcile-verified/:userId',{params:{userId:'am'},body});assert.equal(again.status,200);assert.deepEqual(again.data.reconciled,[]);
 assert.equal(T.ensureState(h.db).events.filter(e=>e.type==='am_owner_verified_reconciliation').length,1);
});
test('verified lesson reconciliation rejects nonowners, foreign employees and unverified assessment answers',async()=>{
 const h=harness({role:'owner'}),s=readyFixture(h),P=require('../enterprise/sbc-am-product-mastery-v1.cjs');
 const a=s.attempts.find(x=>x.id==='quiz-am-06');Object.assign(a,{passed:false,score:96,answers:Array(27).fill(99),productMasteryVersion:P.VERSION,productMasteryTotal:27});
 T.upsertProgress(s,{userId:'am',courseId:A.COURSE_ID,moduleId:'am-06',status:'in_progress'});
 const body={confirm:true,reason:'Review existing evidence without inventing a passing assessment.'},path='/owner/reconcile-verified/:userId';
 assert.equal((await h.request('POST',path,{params:{userId:'foreign'},body})).status,404);
 h.setRole('account_manager');assert.equal((await h.request('POST',path,{params:{userId:'am'},body})).status,403);
 h.setRole('owner');const r=await h.request('POST',path,{params:{userId:'am'},body});assert.equal(r.status,200);assert.deepEqual(r.data.reconciled,[]);assert.equal(r.data.graduation.done,11);assert.equal(r.data.graduation.certified,false);
});


test('owner production clearance persists beyond seven days, requires fresh profile and can be revoked',async()=>{
 const profile={managerId:'am',tenantId:1,tier:'standard',revision:3};const h=harness({role:'owner',getProfile:async()=>profile}),s=readyFixture(h);
 require('../enterprise/sbc-am-guided-practicum-v1.cjs').enroll(s,'am',1);
 const {bilingual,...common}=review.ratings;const input={...review,ratings:{...common,languageHandoff:4},languages:['en'],expectedRevision:3};
 const path='/owner/production-clearance/:userId',params={userId:'am'},body={action:'grant',confirm:true,expectedRevision:3,reason:'Owner observed the mock call and approves supervised sales while guided training continues.'};
 assert.equal((await h.request('POST',path,{params,body})).status,409);
 assert.equal((await h.request('POST','/owner/review/:attemptId',{params:{attemptId:'practice-am-12'},body:input})).status,200);
 const before=JSON.stringify(h.db.settings.v9),attempts=JSON.stringify(T.ensureState(h.db).attempts);const r=await h.request('POST',path,{params,body});assert.equal(r.status,200);assert.equal(r.data.productionClearance.active,true);assert.equal(r.data.graduation.certified,false);
 const pool={query:async()=>[[{tier:'standard',revision:3}]]};assert.equal(await G.hasCurrentClearance(h.db,'am',pool),true);assert.equal(G.hasClearance(T.ensureState(h.db),h.db,'am',profile),false);assert.equal(JSON.stringify(h.db.settings.v9),before);assert.equal(JSON.stringify(T.ensureState(h.db).attempts),attempts);
 assert.equal(await G.hasCurrentClearance(h.db,'am',{query:async()=>[[{tier:'standard',revision:4}]]}),false);
 const current=T.ensureState(h.db),record=current.amProductionClearances.at(-1),grantTime=Date.parse(record.grantedAt),later=grantTime+365*86400000;
 assert.equal(record.duration,'until_revoked');assert.equal(record.expiresAt,null);
 assert.equal(r.data.productionClearance.duration,'until_revoked');assert.equal(r.data.productionClearance.expiresAt,null);
 assert.equal(G.productionClearance(current,h.db,'am',profile,later).active,true);
 // Existing owner grants survive their former seven-day expiry, without rewriting grades or storing a fabricated certification.
 delete record.duration;record.expiresAt=new Date(grantTime+G.PRODUCTION_CLEARANCE_MS).toISOString();
 assert.equal(G.productionClearance(current,h.db,'am',profile,grantTime+G.PRODUCTION_CLEARANCE_MS).active,true);
 assert.equal(G.productionClearance(current,h.db,'am',profile,later).active,true);
 assert.equal(G.productionClearance(current,h.db,'am',profile,grantTime-1).active,false);
 const legacyExpiry=record.expiresAt;record.expiresAt='invalid';assert.equal(G.productionClearance(current,h.db,'am',profile,later).active,false);record.expiresAt=legacyExpiry;
 record.duration='unexpected';assert.equal(G.productionClearance(current,h.db,'am',profile,later).active,false);delete record.duration;
 const manager=h.db.users.find(u=>u.id==='am');manager.active=false;assert.equal(G.productionClearance(current,h.db,'am',profile,later).active,false);manager.active=true;
 const owner=h.db.users.find(u=>u.id==='owner');owner.active=false;assert.equal(G.productionClearance(current,h.db,'am',profile,later).active,false);owner.active=true;
 assert.equal(G.productionClearance(current,h.db,'am',{...profile,revision:4},later).active,false);
 assert.equal(G.productionClearance(current,h.db,'am',{...profile,tenantId:2},later).active,false);
 assert.equal(await G.hasCurrentClearance(h.db,'am',pool),true);
 h.setRole('account_manager');assert.equal((await h.request('POST',path,{params,body})).status,403);h.setRole('owner');assert.equal((await h.request('POST',path,{params:{userId:'foreign'},body})).status,404);
 assert.equal((await h.request('POST',path,{params,body:{...body,action:'revoke'}})).status,200);assert.equal(await G.hasCurrentClearance(h.db,'am',pool),false);assert.equal(G.productionClearance(T.ensureState(h.db),h.db,'am',profile,later).active,false);
});


test('owner graduation controls recover after mutations and preserve clearance restrictions in both mirrors',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 for(const root of ['public','browser_public']){
  const source=fs.readFileSync(path.join(__dirname,'..',root,'sbc-am-academy-owner-v2.js'),'utf8');
  assert.match(source,/Authorize supervised sales · until revoked/);assert.doesNotMatch(source,/Authorize supervised sales · 7 days/);
  const controls=source.split('\n').find(line=>line.includes('function controls()'));
  const state={busy:true,readOnly:false,capstone:true};
  const learner={active:true,profile:{tier:'standard'},budget:{},readiness:{ready:false},graduation:{done:12,capstoneOwnerPassed:true,productionClearance:{active:false},modules:[{completed:false,knowledge:true,workSample:true,practice:true}]}};
  const ids=['reviewSubmit','extensionSubmit','certifySubmit','revokeSubmit','ownerProductionGrant','ownerProductionRevoke','ownerReconcileVerified','ownerOverrideSubmit'];
  const nodes=Object.fromEntries(ids.map(id=>[id,{disabled:true}]));
  nodes.ownerRoster={querySelectorAll:()=>[]};nodes.ownerOverrideLesson={options:[{},{}]};
  const update=()=>vm.runInNewContext(controls+';controls();',{state,selected:()=>learner,$:id=>nodes[id],profileReady:()=>true});
  update();assert.equal(nodes.ownerProductionGrant.disabled,true);
  state.busy=false;update();assert.equal(nodes.ownerProductionGrant.disabled,false);assert.equal(nodes.ownerProductionRevoke.disabled,true);assert.equal(nodes.ownerReconcileVerified.disabled,false);assert.equal(nodes.ownerOverrideSubmit.disabled,false);
  learner.graduation.productionClearance.active=true;update();assert.equal(nodes.ownerProductionRevoke.disabled,false);
  state.readOnly=true;update();assert.equal(nodes.ownerProductionGrant.disabled,true);assert.equal(nodes.ownerProductionRevoke.disabled,true);
  state.readOnly=false;learner.graduation.capstoneOwnerPassed=false;update();assert.equal(nodes.ownerProductionGrant.disabled,true);
  learner.graduation.capstoneOwnerPassed=true;learner.profile.tier='senior';update();assert.equal(nodes.ownerProductionGrant.disabled,true);
  learner.active=false;update();assert.equal(nodes.ownerProductionRevoke.disabled,true);
 }
});


test('trainer checkpoint visibly explains the pause, resumes after correct answer and never repeats during the page session',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 for(const root of ['public','browser_public']){
  const source=fs.readFileSync(path.join(__dirname,'..',root,'sbc-am-academy-media-v1.js'),'utf8');
  const start=source.indexOf(' let checkpointShown='),end=source.indexOf(' function clearMedia',start);
  const panel={children:[],hidden:false,querySelector(){return null},replaceChildren(){this.children=[]},append(...nodes){this.children.push(...nodes)},scrollIntoView(){this.scrolled=true}};
  const node={duration:56,currentTime:28,hidden:false,paused:false,pauseCount:0,pause(){this.paused=true;this.pauseCount++},play(){this.paused=false;return Promise.resolve()}};
  const document={createElement:()=>({setAttribute(){},dataset:{}})};
  const api=vm.runInNewContext(source.slice(start,end)+';({coachReset,pauseForCoach})',{generation:1,window:{addEventListener(){}},$:()=>panel,document,checkpoints:[['Title','Question','Correct','Wrong','Título','Pregunta','Correcto','Mal']],mediaNow:()=>node,Promise});
  api.coachReset('am-01',false);assert.equal(panel.hidden,true);
  api.pauseForCoach(node);assert.equal(node.paused,true);assert.equal(panel.hidden,false);assert.equal(Boolean(panel.scrolled),false);
  const wrong=panel.children.find(x=>x.dataset.coachChoice==='1'),correct=panel.children.find(x=>x.dataset.coachChoice==='0');
  wrong.onclick();assert.equal(node.paused,true);
  await correct.onclick();assert.equal(node.paused,false);assert.equal(node.currentTime,28);
  api.pauseForCoach(node);assert.equal(node.pauseCount,1);
  api.coachReset('am-01',false);api.pauseForCoach(node);assert.equal(node.pauseCount,1);
 }
});

test('AI Sales Arena uses fictional English scenarios and transcript-based coaching only',async()=>{
 const {createPractice,arenaScenarios}=require('../enterprise/sbc-am-ai-practice-v1.cjs');
 assert(arenaScenarios.length>=5);assert.equal(new Set(arenaScenarios.map(s=>s.id)).size,arenaScenarios.length);
 const ctx={tenant:1,user:{id:'am',role:'account_manager'},active:true};
 let request;const p=createPractice({reserve:async()=>({ok:true}),generate:async x=>{request=x;return {customer:'What would that do for my shop?',coach:'Ask about their current booking process before recommending a service.'}}});
 const input={arena:true,scenarioId:arenaScenarios[0].id,language:'en',turns:[{role:'learner',text:'Hello, is now a good time?'}]};
 const r=await p.run(ctx,input,[]);
 assert.equal(r.mode,'generative');assert.equal(r.certification,false);assert.equal(r.liveCallsAuthorized,false);
 assert.match(request.system,/transcript/i);assert.match(request.system,/do not infer.*tone/i);assert.match(request.system,/no employment/i);assert.match(request.system,/discovery/i);assert.match(request.system,/next step/i);
 assert.equal(request.maxOutputTokens,600);assert(!request.system.includes('Hello, is now a good time?'));
 await assert.rejects(p.run(ctx,{...input,scenarioId:'invented'},[]),/FICTIONAL_INPUT/);
 await assert.rejects(p.run({...ctx,active:false},input,[]),/CLOCK_REQUIRED/);
 await assert.rejects(p.run(ctx,{...input,turns:[{role:'learner',text:'my email is real@example.com'}]},[]),/FICTIONAL_INPUT/);
});

test('Sales Arena access is paid, authenticated, isolated and never mutates official training',async()=>{
 const {createPractice}=require('../enterprise/sbc-am-ai-practice-v1.cjs');
 const aiPractice=createPractice({reserve:async()=>({ok:true}),generate:async()=>({customer:'What would this help with?',coach:'Ask one question about the current process.'})});
 const h=harness({aiPractice}),query={salesArena:'1'},headers={'content-type':'application/json','x-sbc-academy-practice':'1','sec-fetch-site':'same-origin'};
 const initial=await h.request('GET','/window',{query});assert.equal(initial.data.arenaAvailable,false);
 await h.request('POST','/window/start');const before=JSON.stringify(h.db);
 const avail=await h.request('GET','/window',{query});assert.equal(avail.status,200);assert.equal(avail.data.arenaAvailable,true);assert.equal(avail.data.arenaScenarios.length,6);assert(avail.data.arenaScenarios.every(x=>Object.keys(x).sort().join(',')==='id,title'));
 const body={arena:true,scenarioId:'arena-barbershop',language:'en',turns:[{role:'learner',text:'May I ask about your appointment process?'}]};
 const r=await h.request('POST','/practice-ai',{body,headers});assert.equal(r.status,200);assert.equal(r.data.certification,false);assert.equal(JSON.stringify(h.db),before);
 assert.equal((await h.request('POST','/practice-ai',{body})).status,403);
 h.db.settings.v9.timeEntries[0].activeBreak={kind:'paid_lunch',paid:true,start:new Date().toISOString()};
 assert.equal((await h.request('GET','/window',{query})).data.arenaAvailable,false);
 assert.equal((await h.request('POST','/practice-ai',{body,headers})).status,409);
 assert.equal((await harness({role:'owner',aiPractice}).request('GET','/window',{query})).data.arenaAvailable,false);
});

test('current quiz is replay-safe, revision changes block stale answers, and failed attempts can be retried',async()=>{
 const h=harness(),params={moduleId:'am-01'},path='/quiz/:moduleId';
 await h.request('POST','/window/start');
 const quiz=await h.request('GET',path,{params}),assessmentId=quiz.data.assessmentId;
 assert.match(assessmentId,/^[a-f0-9]{64}$/);
 const answers=A.QUESTIONS['am-01'].map(q=>q.correct);
 const submit=(data)=>h.request('POST',path,{params,body:{assessmentId,answers,...data}});
 assert.equal((await submit({assessmentId:G.assessmentId('am-06')})).status,409);
 assert.equal((await submit({answers:answers.map(x=>(x+1)%3)})).data.passed,false);
 const pass=await submit({});assert.equal(pass.data.passed,true);
 const snapshot=JSON.stringify(T.ensureState(h.db).attempts);
 const replay=await submit({answers:answers.map(x=>(x+1)%3)});
 assert.equal(replay.data.reused,true);assert.equal(replay.data.attemptId,pass.data.attemptId);
 assert.equal(JSON.stringify(T.ensureState(h.db).attempts),snapshot);
 assert.equal((await h.request('GET',path,{params})).data.recorded,true);
 const s=T.ensureState(h.db);
 s.attempts.at(-1).assessmentId='prior-bank';
 assert.equal(G.objectivePassed(s,'am','am-01'),false);
 assert.equal(G.objectivePassed(s,'foreign','am-01'),false);
 assert.equal(s.certifications.length,0);
});
