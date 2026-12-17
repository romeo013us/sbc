'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
test('Lorna My Training embeds Academy 360 media and does not render legacy catalog',()=>{
 const html=read('public/lead-research.html'),js=read('public/lead-research.js');
 assert.match(html,/<section class="pane" data-pane="training" hidden>[\s\S]*?id="academy360EmployeeFrame"[^>]*src="\/sbc-academy360-employee-training\.html"/);
 const panel=html.split('<section class="pane" data-pane="training" hidden>')[1].split('</section>')[0];
 assert.doesNotMatch(panel,/id="training-list"|id="training-detail"|My Learning Library/);
 assert.match(js,/async function loadTraining\(\)\{[\s\S]{0,600}academy360EmployeeFrame/);
});
test('Sales Caller Test My Training shows Academy 360 inline, not 12-hour legacy lessons',()=>{
 const html=read('public/sales-caller.html'),js=read('public/sales-caller.js');
 const pane=html.split('<section id="training" data-page hidden>')[1].split('</section>')[0];
 assert.match(pane,/id="academy360CallerFrame"[^>]*src="\/sbc-academy360-employee-training\.html"/);
 assert.doesNotMatch(pane,/Legacy caller training|Legacy SBC Academy|id="training-list"|id="training-detail"/);
 assert.match(js,/async function renderTraining\(\)\{[\s\S]{0,700}academy360CallerFrame/);
});
test('Dedicated account_manager receives scored Academy embedded in existing workstation view',()=>{
 const html=read('public/sbc-account-manager-v1.html'),js=read('public/sbc-account-manager-v1.js');
 assert.match(html,/data-view="academy"[^>]*>🎓/);
 assert.match(html,/id="view-academy" class="view" hidden>[\s\S]*?src="\/sbc-am-academy\.html"/);
 assert.doesNotMatch(html,/<a class="tab" href="\/sbc-am-academy\.html"/);
 assert.match(js,/document\.querySelectorAll\('\.tab\[data-view\]'\)/);
 assert.match(js,/\.top-actions \[data-view="academy"\]/);
});
test('Command Center Training renders embedded Academy 360 owner pages, not older trainingV2View catalog',()=>{
 const app=read('public/app.js'),fn=app.split('function sbcAcademy360EmbeddedOwnerTraining(){')[1].split('window.sbcOpenTrainingSafe=')[0];
 assert(fn.includes('src=\\"/sbc-am-academy.html')||fn.includes('/sbc-am-academy.html'));
 assert(fn.includes('src=\\"/sbc-am-academy-owner.html')||fn.includes('/sbc-am-academy-owner.html'));
 assert.match(fn,/Academy 360 · Official Training/);
 assert.doesNotMatch(fn,/trainingV2View|Training Library|openTrainingCourseV2/);
 assert.match(app,/function sbcCanonicalTrainingView\(\)\{[\s\S]{0,290}return sbcAcademy360EmbeddedOwnerTraining\(\);/);
 assert.match(read('public/v9.js'),/window\.trainingV2View=training/);
 assert.doesNotMatch(fn,/return training\(\)/);
 assert.match(app,/training:typeof window\.sbcCanonicalTrainingView/);
 assert.match(app,/window\.location\.replace\('\/sbc-account-manager-v1\.html'\)/);
});
test('embedded legacy-role viewer has actual bilingual media and discloses non-graded status',()=>{
 const html=read('public/sbc-academy360-employee-training.html'),js=read('public/sbc-academy360-employee-training.js');
 assert.match(html,/Academy 360/);
 assert.match(html,/id="academyRoleMessage"/);
 assert.match(html,/id="academyVideo"/);
 assert.match(html,/id="academyAudio"/);
 assert.match(html,/id="academyPhotos"/);
 assert.match(js,/account_manager/);
 assert.match(js,/Certification is not available under a caller or research account/);
 assert.match(js,/\/academy-media\/academy360\//);
 assert.match(js,/El estándar SBC · Because Why Not/);
 assert.match(js,/Investigación, permiso y contacto seguro/);
 assert.doesNotMatch(js,/training\/progress|roleplay|submitAttempt|certification\/|window\/start/);
});
test('workstation and in-app Academy surface changes remain mirrored for GoDaddy',()=>{
 for(const f of ['lead-research.html','lead-research.js','sales-caller.html','sales-caller.js','sbc-account-manager-v1.html','sbc-academy360-employee-training.html','sbc-academy360-employee-training.js'])assert.equal(read('public/'+f),read('browser_public/'+f),f);
});

test('owner focus reconciliation leaves Academy at a stable direct sibling of Daily work',()=>{
 const vm=require('node:vm'),main={id:'sbcFocusNav',querySelector(){return null}},advanced={id:'sbcAdvancedNav'},training={dataset:{view:'training'},classList:{add(){}}},extra={};
 const nav={children:[main,training,advanced,extra],querySelector(){return null}};
 for(const n of nav.children)n.parentElement=nav;
 Object.defineProperty(main,'nextSibling',{get(){return nav.children[nav.children.indexOf(main)+1]||null;}});
 const groups={children:[],appendChild(node){node.parentElement.children=node.parentElement.children.filter(x=>x!==node);this.children.push(node);node.parentElement=this;}};
 const s=read('public/sbc-command-center-focus-v1.js'),part=s.slice(s.indexOf('var ownerNavSlots='),s.indexOf('function simplifyPageActions('))+s.slice(s.indexOf('function watchLateNavigation('),s.indexOf('function watchPage('));
 const ctx={nav,main,advanced,groups,owner:()=>true,compact:()=>true,document:{getElementById:()=>null},window:{state:{me:{role:'owner',id:'owner-test'}},addEventListener(){}},MutationObserver:class{observe(){}},settleLateNav:null,queueMicrotask:fn=>fn()};
 vm.runInNewContext(part+'\nwatchLateNavigation(nav,main,advanced,groups);',ctx);
 assert.equal(training.parentElement,nav);assert.equal(main.nextSibling,training);assert.equal(extra.parentElement,groups);
 const snapshot=nav.children.slice();for(let i=0;i<20;i++)ctx.settleLateNav();assert.deepEqual(nav.children,snapshot);assert.equal(groups.children.includes(training),false);
});
test('all five active workstations have a direct shared study entry and keep the official AM course',()=>{
 for(const file of ['app.js','hr-workstation.html','sbc-production-workstation.html','sbc-account-manager-v1.html','lead-research.html']){
  const a=read('public/'+file);assert.match(a,/sbc-academy360-employee-training\.html/);assert.equal(a,read('browser_public/'+file));
 }
 assert.match(read('public/hr-workstation.html'),/data-hr-tab="academy"/);assert.match(read('public/hr-workstation.html'),/data-hr-panel="academy"/);
 const app=read('public/app.js');assert.match(app,/sbcOwnerAcademySession===academyActor/);assert.match(app,/Open standalone owner review/);
});

test('role study exposes only the assigned path except for owner overview; every path has six trilingual practical lessons',()=>{
 const {ROLE_GUIDES,EXPERT_CLIPS,allowedTracks}=require('../public/sbc-academy360-employee-training.js');
 const roles=['owner','lead_researcher','account_manager','hr_manager','fulfillment'];assert.deepEqual(allowedTracks('owner'),roles);
 for(const role of roles.slice(1))assert.deepEqual(allowedTracks(role),[role]);
 assert.deepEqual(allowedTracks('demo'),[]);assert.deepEqual(allowedTracks('toString'),[]);assert.deepEqual(allowedTracks('caller'),['account_manager']);
 for(const role of roles){const g=ROLE_GUIDES[role];assert.equal(g.lessons.length,6);assert.equal(g.title.length,3);for(const l of g.lessons){assert.equal(l.text.length,3);assert(l.text.every(t=>t.length===2&&t[0].length>0&&t[1].length>50));}}
 const match=read('routes/sbc-am-academy-v1.cjs').match(/const EXPERT_STUDY=Object\.freeze\((\{[^\n]+\})\);/);assert(match);assert.deepEqual(EXPERT_CLIPS,JSON.parse(match[1]).clips);assert.equal(EXPERT_CLIPS.length,67);assert.equal(new Set(EXPERT_CLIPS.map(c=>c.creator)).size,5);
 assert.match(read('public/sbc-academy360-employee-training.html'),/id="roleStudy"[^>]*hidden/);
 assert.doesNotMatch(read('public/sbc-academy360-employee-training.js'),/method:\s*['"]POST['"]/);
});

test('AM onboarding matches the training-first launch and offers direct official course access',()=>{
 const html=read('public/sbc-account-manager-v1.html'),pane=html.slice(html.indexOf('id="view-academy"'),html.indexOf('id="view-controls"'));
 assert.doesNotMatch(pane,/12 hours; 85% passing threshold/);
 assert.match(pane,/18-hour target/);assert.match(pane,/24-hour planned budget/);assert.match(pane,/including the product exam, at 95% or higher/);assert.match(pane,/optional study/i);
 assert.match(pane,/<a[^>]*href="\/sbc-am-academy\.html"[^>]*>Open Academy 360/);
});

test('AM uses one persistent Academy 360 navigation control in the top taskbar',()=>{
 const html=read('public/sbc-account-manager-v1.html');
 assert.equal((html.match(/<button\b[^>]*\bdata-view="academy"/g)||[]).length,1);
 assert.match(html,/<div class="top-actions">[\s\S]*?data-view="academy"[^>]*>🎓\s*<span>Academy 360<\/span>/);
 assert.match(html,/<iframe[^>]*src="\/sbc-am-academy\.html"/);
 assert.equal(html,read('browser_public/sbc-account-manager-v1.html'));
});
