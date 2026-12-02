'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
test('Legacy caller workstation does not impersonate the Account Manager training role',()=>{
 const html=read('public/sales-caller.html'),js=read('public/sales-caller.js');
 assert.match(html,/>Legacy Sales Caller Workspace</);
 assert.match(js,/result\.role==='caller'\?'Legacy Sales Caller'/);
 assert.doesNotMatch(js,/result\.role==='caller'\?'Account Manager'/);
 assert.doesNotMatch(html,/Legacy caller training — not Academy 360|Legacy SBC Academy/);
 assert.match(html,/src="\/sbc-academy360-employee-training\.html"/);
 assert.doesNotMatch(html,/href="\/sbc-am-academy\.html"/);
 for(const file of ['sales-caller.html','sales-caller.js'])
  assert.equal(read('public/'+file),read('browser_public/'+file),file+' mirrored');
});
test('A verified account_manager entering the old caller desk is returned to the real AM workstation with inline Academy 360',()=>{
 const js=read('public/sales-caller.js');
 assert.match(js,/me\?\.role==='account_manager'&&!preview\)\{location\.replace\('\/sbc-account-manager-v1\.html'\);return;\}/);
 assert.match(js,/if\(!preview&&me\?\.role!=='caller'\)throw Error/);
});
test('Real Account Manager desk links directly to the multimedia Academy and preserves independent certification',()=>{
 const html=read('public/sbc-account-manager-v1.html'),academy=read('public/sbc-am-academy.html');
 assert.match(html,/data-view="academy"/);
 assert.match(html,/src="\/sbc-am-academy\.html"/);
 assert.match(academy,/<video id="academyRecording"/);
 assert.match(academy,/<audio id="academyAudioRecording"/);
 assert.match(academy,/id="academyPhotoGallery"/);
 assert.match(academy,/id="academyMediaRewind"/);
 assert.match(academy,/id="academyMediaForward"/);
});
test('Every bilingual media lesson is physically available in both GoDaddy asset roots',()=>{
 const locations=['public','browser_public'],prefix='academy-media/academy360/';
 const manifest=JSON.parse(read(locations[0]+'/'+prefix+'AUTO_GENERATED_MANIFEST.json'));
 assert.equal(manifest.lessons.length,24);
 assert.equal(manifest.files.length,168);
 assert.equal(manifest.authenticatedEmployeeRecording,false);
 for(const id of Array.from({length:12},(_,i)=>'am-'+String(i+1).padStart(2,'0')))
 for(const lang of ['en','es']){
  const base=id+'-'+lang,files=[base+'.mp4',base+'-audio.webm',base+'.vtt',...Array.from({length:4},(_,i)=>base+'-'+String(i+1).padStart(2,'0')+'.webp')];
  for(const file of files)for(const dir of locations){
   const full=path.join(root,dir,prefix,file);
   assert(fs.existsSync(full),dir+'/'+file);
   assert(fs.statSync(full).size>400,dir+'/'+file);
  }
 }
});

test('AM first login provides self-only onboarding and does not open customer or owner APIs',()=>{
 const gate=require('../enterprise/sbc-am-academy-gates-v1.cjs'), role=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const user={id:'am1',role:'account_manager',active:true};
 for(const [method,url] of [['GET','/api/v9/onboarding'],['PUT','/api/v9/onboarding/am1']]){
  assert.equal(gate.isTrainingSafeRoute(method,url),true);
  assert.equal(role.allowAccountManager(user,method,url),true);
 }
 assert.equal(role.allowAccountManager(user,'PUT','/api/v9/onboarding/other'),false);
 for(const [method,url] of [['POST','/api/v9/onboarding/am1/verify'],['POST','/api/v9/onboarding/am1/reset'],['GET','/api/users'],['GET','/api/v6606/crm/account-portfolios/mine']]){
  assert.equal(gate.isTrainingSafeRoute(method,url),false);
 }
 assert.equal(role.allowAccountManager({...user,active:false},'GET','/api/v9/onboarding'),false);
 assert.equal(gate.isTrainingSafeRoute('PUT','/api/v9/onboarding/am1%2fverify'),false);
});
test('AM Academy contains a real self-service profile, save status and existing training iframe in both roots',()=>{
 for(const rootName of ['public','browser_public']){
  const html=read(rootName+'/sbc-account-manager-v1.html'),js=read(rootName+'/sbc-account-manager-v1.js');
  assert.match(html,/id="sbcAmOnboardingForm"/);
  assert.match(html,/id="sbcAmOnboardingStatus"/);
  assert.match(html,/src="\/sbc-am-academy\.html"/);
  assert.match(js,/\/api\/v9\/onboarding/);
  assert.match(js,/loadAmOnboarding\(identity\.user\)/);
  assert.match(js,/credentials:'same-origin'/);
 }
 assert.equal(read('public/sbc-account-manager-v1.html'),read('browser_public/sbc-account-manager-v1.html'));
 assert.equal(read('public/sbc-account-manager-v1.js'),read('browser_public/sbc-account-manager-v1.js'));
});

test('AM professional workspace offers Today, pipeline, follow-up queues, product playbook and account-linked actions in both roots',()=>{
 for(const dir of ['public','browser_public']){
  const html=read(dir+'/sbc-account-manager-v1.html'),js=read(dir+'/sbc-account-manager-v1.js');
  for(const id of ['view-today','view-pipeline','view-followups','view-playbook','sbcAmTodaySummary','sbcAmPipelineBoard','sbcAmFollowupList','sbcAmProductGuide','sbcAmAccountActions']) assert(html.includes('id="'+id+'"'),id);
  assert.match(js,/function amWorkspaceModel\(/);assert.match(js,/function renderProfessionalWorkspace\(/);
  assert.match(js,/function openWorkspaceAccount\(/);assert.match(js,/\/api\/v6606\/crm\/account-portfolios\/.*\/follow-up/);
  const vm=require('node:vm'),start=js.indexOf('function amWorkspaceModel('),end=js.indexOf('\n function renderProfessionalWorkspace(',start);
  assert(start>=0&&end>start);
  const model=vm.runInNewContext(js.slice(start,end)+'\namWorkspaceModel');
  const a=model([{id:'a',status:'Lead',followUp:'2026-12-01'},{id:'b',status:'Customer'},{id:'c',status:'Do Not Call',followUp:'2026-12-01'},{id:'d',status:'Qualified',followUp:'2026-12-02'},{id:'e',status:'Mystery'}],'2026-12-02');
  assert.equal(a.total,5);assert.equal(a.customers,1);assert.equal(a.restricted,1);assert.equal(a.overdue.length,1);assert.equal(a.today.length,1);assert.equal(a.stages.find(x=>x.key==='review').accounts.length,1);assert(!a.overdue.some(x=>x.id==='c'));
 }
 assert.equal(read('public/sbc-account-manager-v1.js'),read('browser_public/sbc-account-manager-v1.js'));
 assert.equal(read('public/sbc-account-manager-v1.html'),read('browser_public/sbc-account-manager-v1.html'));
});
test('pre-certification allows only self read-only workforce readiness and keeps customer actions gated',()=>{
 const gate=require('../enterprise/sbc-am-academy-gates-v1.cjs');
 for(const route of ['/api/sbc/sales/workforce/trial/me','/api/sbc/sales/workforce/awards/me','/api/sbc/sales/workstation/me','/api/sbc/sales/compensation/me']){
  assert.equal(gate.isTrainingSafeRoute('GET',route),true);assert.equal(gate.isTrainingSafeRoute('POST',route),false);
 }
 for(const route of ['/api/v6606/crm/account-portfolios/mine','/api/sbc/sales/actions/today','/api/appointments','/api/owner/sales-command/workstation/profile'])assert.equal(gate.isTrainingSafeRoute('GET',route),false);
});
