'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createWorkstationRenderers}=require('../routes/sbc-workstation-renderers-v1.cjs');
const fs=require('node:fs'),path=require('node:path');
test('demo renderer keeps provider request behind approved and checkout-enabled state',()=>{
 const calls=[];
 const renderer=createWorkstationRenderers(()=>({SBC_PROSPECT_SITE:{renderPage:(demo,page)=>{calls.push(page);return '<html><body>private site</body></html>';}}}));
 const draft={slug:'bad<script>token',customer:{businessName:'Test & Co'},requestedPage:'services',status:'Draft',checkoutEnabled:true};
 assert.equal(renderer.buildDemoHtml(draft),'<html><body>private site</body></html>');
 assert.equal(renderer.buildDemoHtml({...draft,status:'Approved',checkoutEnabled:false}),'<html><body>private site</body></html>');
 const approved=renderer.buildDemoHtml({...draft,status:'Approved'});
 assert.match(approved,/data-sbc-checkout/);assert.match(approved,/const slug='badscript token'|const slug='badscripttoken'/);
 assert(!approved.includes('bad<script>token'));assert.deepEqual(calls,['services','services','services']);
});
test('presentation token is sanitized and existing password and access rails remain',()=>{
 const renderer=createWorkstationRenderers(()=>({}));
 const output=renderer.v437PublicHtml('x_1-<bad>');
 assert.match(output,/const token="x_1-bad"/);assert.match(output,/type="password"/);
 assert.match(output,/\/api\/public\/presentation\//);assert.match(output,/Authorization/);
});
test('executive page uses request-time release context and owner route remains protected',()=>{
 let version='fixture-A';const renderer=createWorkstationRenderers(()=>({BUILD_VERSION:version}));
 assert.match(renderer.executiveCommandHtml(),/fixture-A/);version='fixture-B';assert.match(renderer.executiveCommandHtml(),/fixture-B/);
 const server=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
 assert(server.includes("app.get('/executive-command',auth,ownerOnly,(req,res)=>res.send(SBC_WORKSTATION_RENDERERS.executiveCommandHtml()));"));
});

test('new employee accounts explicitly choose one of the four retained roles; no legacy caller default',()=>{
 const server=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
 const begin=server.indexOf("app.post('/api/users',auth,ownerOnly"),end=server.indexOf("app.put('/api/users/:id'",begin);
 const route=server.slice(begin,end);assert.match(route,/WORKFORCE_ROLE_REQUIRED/);
 assert.match(route,/\['account_manager','lead_researcher','fulfillment','hr_manager'\]/);
 assert.doesNotMatch(route,/\?'caller'|:'caller'/);
 for(const dir of ['public','browser_public']){
  const js=fs.readFileSync(path.resolve(__dirname,'../'+dir+'/app.js'),'utf8');
  const form=js.slice(js.indexOf('function newCallerUser(){'),js.indexOf('function editCallerUser('));
  assert.match(form,/name="role"/);
  for(const role of ['account_manager','lead_researcher','fulfillment','hr_manager'])assert.ok(form.includes('value="'+role+'"'),role);
  assert.doesNotMatch(form,/value="(?:caller|manager|sales_manager)"/);
 }
});

test('production workstation reveals only same-tenant owner-assigned open work',()=>{
 const vm=require('node:vm'),server=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
 const start=server.indexOf("app.get('/api/production-workstation/tasks'"),end=server.indexOf('// SBC production lifecycle reuses',start);
 assert.ok(start>=0&&end>start);let handler;
 const actor={id:'p1',role:'fulfillment',tenantId:1,active:true},db={users:[actor],tasks:[
 {id:'mine',tenantId:1,assignedTo:'p1',title:'Prepare proof',status:'Open',privateInternalField:'not returned'},
 {id:'other',tenantId:1,assignedTo:'p2',status:'Open'},
 {id:'foreign',tenantId:2,assignedTo:'p1',status:'Open'},
 {id:'closed',tenantId:1,assignedTo:'p1',status:'Completed'}]};
 const sandbox={app:{get:(_url,_auth,h)=>handler=h},auth:()=>{},db,sbcTaskRequestTenant:()=>1,sbcTaskUnique:(rows,id)=>rows.find(x=>x.id===id),sbcTaskTenant:x=>x.tenantId,sbcTaskOwnership:x=>x.tenantId,sbcTaskError:(r,n,e)=>r.status(n).json({error:e}),MYSQL_RECOVERY_EVALUATED:true,MYSQL_RECOVERY_REQUIRED:false,mysqlPool:{}};
 vm.runInNewContext(server.slice(start,end),sandbox);
 let code=200,body;const res={setHeader(){},status(n){code=n;return this},json(x){body=x;return this}};
 handler({user:actor},res);assert.equal(body.total,1);assert.equal(body.tasks[0].id,'mine');assert.equal(body.tasks[0].privateInternalField,undefined);
 handler({user:{id:'p1',role:'lead_researcher'}},res);assert.equal(code,403);
 for(const name of ['sbc-production-workstation.html','sbc-production-workstation.js'])assert.equal(fs.readFileSync(path.resolve(__dirname,'../public/'+name),'utf8'),fs.readFileSync(path.resolve(__dirname,'../browser_public/'+name),'utf8'));
 assert.match(server,/PRODUCTION_WORKSTATION_ONLY/);assert.match(server,/redirect\(302,'\/sbc-production-workstation\.html'\)/);
});

test('both account administration surfaces offer the same four staff roles and let the owner migrate an existing legacy account',()=>{
 for(const dir of ['public','browser_public']){
  const team=fs.readFileSync(path.resolve(__dirname,'../'+dir+'/v10.js'),'utf8');
  const ui=fs.readFileSync(path.resolve(__dirname,'../'+dir+'/app.js'),'utf8');
  const teamForm=team.slice(team.indexOf('function addWorker11(existing)'),team.indexOf('function editWorker11('));
  const editForm=ui.slice(ui.indexOf('function editCallerUser('),ui.indexOf('async function loadV22_0Executive'));
  for(const form of [teamForm,editForm]){
   for(const role of ['account_manager','lead_researcher','fulfillment','hr_manager'])assert.ok(form.includes('value="'+role+'"'),role);
   assert.doesNotMatch(form,/value="(?:caller|manager|sales_manager|demo)"/);
   assert.match(form,/name="role" required/);
  }
 }
});

{
const vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../public/sbc-production-workstation.js'),'utf8');
function element(){return {children:[],textContent:'',disabled:false,hidden:false,setAttribute(){},addEventListener(){},append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items}}}
async function desk({assignments,clockStatus=()=>({open:null}),post=()=>({id:'clock1'}),readOnly=false,role='fulfillment',theme}={}){
 const nodes=Object.fromEntries(['status','tasks','count','clock','in','out','refresh','logout','desk','access','identity','clockSection','ownerBack'].map(k=>[k,element()]));
 let posts=0,reads=0;
 vm.runInNewContext(source,{SBCWorkforceTheme:theme,document:{getElementById:id=>nodes[id],createElement:element},location:{replace(){}},fetch:async(url,opt)=>{
  let v;if(url==='/api/me')v={authenticated:true,user:{id:'p',role,active:true,name:'Fixture'},readOnly};
  else if(url==='/api/production-workstation/lifecycle'){reads++;v=typeof assignments==='function'?await assignments():assignments;v={readOnly,...v};}
  else if(url==='/api/v9/time/status')v=clockStatus();
  else if(url==='/api/v9/time/clock'){posts++;v=await post();}
  else throw Error('Unexpected route '+url);
  return {ok:true,json:async()=>v};
 }});
 await new Promise(setImmediate);
 return {nodes,posts:()=>posts,reads:()=>reads};
}
const assignment=(id,dueAt)=>({id,title:id,dueAt,status:'Open'});
test('optional workforce theme attaches to the verified identity and cannot block assignments or the clock',async()=>{
 const calls=[],assignments={ok:true,total:0,tasks:[]};
 const themed=await desk({assignments,theme:{attach(...args){calls.push(args);}}});
 assert.deepEqual(calls,[['fulfillment','p']]);assert.equal(themed.reads(),1);assert.match(themed.nodes.clock.textContent,/clocked out/i);
 const failedTheme=await desk({assignments,theme:{attach(){throw Error('Theme unavailable');}}});
 assert.equal(failedTheme.reads(),1);assert.match(failedTheme.nodes.count.textContent,/0 assignments/);assert.match(failedTheme.nodes.clock.textContent,/clocked out/i);
});
test('production desk rejects a duplicate or unconfirmed task response, not a fake empty queue',async()=>{
 for(const assignments of [{ok:true,total:2,tasks:[assignment('a',''),assignment('a','')]},{ok:true,total:1,tasks:[]},{total:0,tasks:[]},{ok:true,total:0,tasks:[assignment('a','')]}]){
  const {nodes}=await desk({assignments});assert.match(nodes.count.textContent,/unavailable/i);assert.equal(nodes.tasks.children.length,0);
 }
});
test('production desk prioritizes dated jobs and labels the next assignment without another navigation page',async()=>{
 const {nodes}=await desk({assignments:{ok:true,total:3,tasks:[assignment('undated',''),assignment('later','2027-01-01T12:00:00Z'),assignment('earlier','2026-12-01T12:00:00Z')]}});
 assert.match(nodes.tasks.children[0].children[0].textContent,/Next assignment.*earlier/);assert.equal(nodes.tasks.children[1].children[0].textContent,'later');assert.equal(nodes.tasks.children[2].children[0].textContent,'undated');
});
test('clock readback must confirm the requested action; successful HTTP alone is not confirmation',async()=>{
 const d=await desk({assignments:{ok:true,total:0,tasks:[]}});await d.nodes.in.onclick();assert.equal(d.posts(),1);assert.match(d.nodes.status.textContent,/not confirmed/i);assert.doesNotMatch(d.nodes.status.textContent,/saved|confirmed clock-in/i);
});
test('clock status with missing open field cannot be displayed as clocked out',async()=>{
 const {nodes}=await desk({assignments:{ok:true,total:0,tasks:[]},clockStatus:()=>({})});assert.match(nodes.clock.textContent,/unavailable/i);assert.equal(nodes.in.disabled,true);assert.equal(nodes.out.disabled,true);
});
test('read-only production employee cannot issue clock mutations',async()=>{
 const d=await desk({assignments:{ok:true,total:0,tasks:[]},readOnly:true});await d.nodes.in.onclick();assert.equal(d.posts(),0);assert.equal(d.nodes.in.disabled,true);
});
test('repeated refresh is single-flight and leaves the previous job list until a verified response arrives',async()=>{
 let release,first=true;const d=await desk({assignments:()=>first?(first=false,{ok:true,total:1,tasks:[assignment('initial','')]}):new Promise(resolve=>release=resolve)});
 const a=d.nodes.refresh.onclick();const b=d.nodes.refresh.onclick();assert.equal(d.reads(),2);assert.equal(d.nodes.tasks.children.length,1);release({ok:true,total:0,tasks:[]});await Promise.all([a,b]);assert.match(d.nodes.count.textContent,/0 assignments and retained lifecycle records/);
});
}


test('AM CRM connection distinguishes verified empty portfolio from missing evidence and independent service health',()=>{
 const vm=require('node:vm');
 for(const root of ['public','browser_public']){
  const html=fs.readFileSync(path.resolve(__dirname,'../'+root+'/sbc-account-manager-v1.html'),'utf8');
  const js=fs.readFileSync(path.resolve(__dirname,'../'+root+'/sbc-account-manager-v1.js'),'utf8');
  assert.doesNotMatch(html,/>Connected to SBC CRM</);
  assert.match(html,/id="sbcAmCrmConnection"[^>]*>Checking CRM portfolio/);
  assert.doesNotMatch(js,/state\.accounts=p\.accounts\|\|\[\]/);
  const start=js.indexOf(' function verifiedPortfolioAccounts('),end=js.indexOf(' function renderProfessionalWorkspace(){',start);
  assert.ok(start>=0&&end>start);
  const state={portfolioStatus:'pending',lang:'en'},nodes={sbcAmCrmConnection:{},sbcAmCrmIndicator:{style:{}}};
  const sandbox={state,$:id=>nodes[id]};
  const helperStart=js.indexOf(' const isSpanishLanguage='),helperEnd=js.indexOf('\n function apexPage',helperStart);
  assert.ok(helperStart>=0&&helperEnd>helperStart,'Spanish visibility helpers must be included in the isolated CRM renderer scope');
  vm.runInNewContext(js.slice(helperStart,helperEnd)+'\n'+js.slice(start,end),sandbox);
  assert.throws(()=>sandbox.verifiedPortfolioAccounts({}),/ACCOUNT_PORTFOLIO_RESPONSE_UNVERIFIED/);
  assert.throws(()=>sandbox.verifiedPortfolioAccounts({accounts:null}),/ACCOUNT_PORTFOLIO_RESPONSE_UNVERIFIED/);
  const empty=[];assert.equal(sandbox.verifiedPortfolioAccounts({accounts:empty}),empty);
  for(const status of ['pending','training','unavailable','verified']){
   state.portfolioStatus=status;sandbox.renderCrmConnection();
   assert.equal(nodes.sbcAmCrmIndicator.style.visibility,status==='verified'?'visible':'hidden');
   assert.equal(nodes.sbcAmCrmConnection.textContent==='CRM portfolio verified',status==='verified');
  }
  state.lang='es';sandbox.renderCrmConnection();assert.equal(nodes.sbcAmCrmConnection.textContent,'Cartera CRM verificada');
  state.lang='en';state.accounts=[{phoneStatus:'missing'},{phoneStatus:'invalid'}];sandbox.renderCrmConnection();
  assert.match(nodes.sbcAmCrmConnection.textContent,/all phone fields require owner review/);
  assert.equal(nodes.sbcAmCrmIndicator.style.visibility,'hidden');
  state.accounts=[{phoneStatus:'recorded'},{phoneStatus:'missing'}];sandbox.renderCrmConnection();
  assert.equal(nodes.sbcAmCrmIndicator.style.visibility,'visible');
  state.accounts=[];sandbox.renderCrmConnection();
  assert.equal(nodes.sbcAmCrmConnection.textContent,'CRM portfolio verified');

  assert.match(js,/state\.accounts=verifiedPortfolioAccounts\(p\);[\s\S]*?draftStore\(\)\?\.retain\(state\.accounts\.map\(a=>a\.id\)\);[\s\S]*?state\.portfolioStatus='verified'/);
  assert.match(js,/function renderProfessionalWorkspace\(\)\{\s*renderCrmConnection\(\)/);
 }
});

test('AM sales resources include a clearly fictional multi-service coaching exercise without live customer audio or clearance',()=>{
 for(const root of ['public','browser_public']){
  const source=fs.readFileSync(path.resolve(__dirname,'../'+root+'/sbc-account-manager-v1.html'),'utf8');
  const start=source.indexOf('<details id="sbcAmCallCoaching"'),end=source.indexOf('</details>',start);
  assert.ok(start>=0&&end>start);
  const section=source.slice(start,end);
  assert.match(section,/Fictional practice scenario — not a real customer recording or transcript/);
  assert.match(section,/website, two professional email addresses and Google Business Profile setup/);
  assert.match(section,/appropriate consent and access controls/);
  assert.match(section,/does not grant live calling clearance/);
  assert.doesNotMatch(section,/<(?:audio|video|iframe|script)\b|\bsrc\s*=/i);
  assert.match(section,/one strength, one improvement and one action/);
 }
});


test('AM practice review refuses incomplete evidence, calculates weighted feedback and clears temporary results',()=>{
 const vm=require('node:vm');
 for(const root of ['public','browser_public']){
  const source=fs.readFileSync(path.resolve(__dirname,'../'+root+'/sbc-account-manager-v1.js'),'utf8');
  const html=fs.readFileSync(path.resolve(__dirname,'../'+root+'/sbc-account-manager-v1.html'),'utf8');
  const start=source.indexOf('/* SBC practice-only call review; no transport or persistence. */');
  assert.ok(start>=0);
  const end=source.indexOf('/* Employee Feedback 360 — no customer records or paid AI. */',start);
  const code=source.slice(start,end<0?source.length:end);
  assert.doesNotMatch(code,/\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage|sendBeacon)\b/);
  const nodes={};const fields=['rapport','discovery','listening','fit','pricing','objections','closing','documentation'];
  for(const id of ['sbcAmCoachReview','sbcAmCoachResult','sbcAmCoachSummary','sbcAmCoachReset',...fields.map(key=>'sbcAmCoach-'+key)]){
   assert.ok(html.includes('id="'+id+'"'));
   nodes[id]={textContent:'',value:'',addEventListener(type,fn){this[type]=fn;}};
  }
  vm.runInNewContext(code,{document:{getElementById:id=>nodes[id]}});
  const score=nodes.sbcAmCoachResult,summary=nodes.sbcAmCoachSummary;
  assert.match(score.textContent,/Not scored/);
  for(const key of fields)nodes['sbcAmCoach-'+key].value='2';
  nodes.sbcAmCoachReview.click();assert.match(score.textContent,/100\/100/);assert.match(summary.value,/Practice coaching only/);
  nodes['sbcAmCoach-discovery'].value='0';nodes.sbcAmCoachReview.click();assert.match(score.textContent,/85\/100/);assert.match(summary.value,/Focus: Discovery/);
  nodes['sbcAmCoach-fit'].value='';nodes['sbcAmCoach-fit'].change();assert.match(score.textContent,/Not scored/);assert.equal(summary.value,'');
  nodes['sbcAmCoach-fit'].value='3';nodes.sbcAmCoachReview.click();assert.match(score.textContent,/Not scored/);assert.equal(summary.value,'');
  nodes.sbcAmCoachReset.click();assert.ok(fields.every(k=>nodes['sbcAmCoach-'+k].value===''));assert.equal(summary.value,'');
 }
});


test('quote-to-fulfillment reference provides fictional decision checkpoints without live transaction controls',()=>{
 for(const root of ['public','browser_public']){
  const html=fs.readFileSync(path.resolve(__dirname,'../'+root+'/sbc-account-manager-v1.html'),'utf8');
  const start=html.indexOf('<details id="sbcAmQuotePractice"'),end=html.indexOf('<section id="sbcAmSalesFilm"',start);
  assert.ok(start>=0&&end>start);
  const section=html.slice(start,end);
  assert.match(section,/Fictional training only/);
  assert.match(section,/verified captured payment and required owner clearance/);
  assert.match(section,/hold fulfillment and escalate/);
  assert.match(section,/Do not create a duplicate/);
  assert.match(section,/Receiving department/);
  assert.equal((section.match(/<summary>/g)||[]).length,5);
  assert.doesNotMatch(section,/<(?:form|input|button|script|iframe|a)\b|\bhref\s*=|\bsrc\s*=/i);
  assert.match(section,/No checkout, fulfillment, certification or customer communication is triggered/);
 }
});
