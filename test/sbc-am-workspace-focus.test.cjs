'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=(dir,file)=>fs.readFileSync(path.join(__dirname,'..',dir,file),'utf8');
test('AM shortcuts and readiness are in sidebar, not above every workspace page',()=>{
 const html=read('public','sbc-account-manager-v1.html'),side=html.slice(html.indexOf('<aside class="sidebar">'),html.indexOf('</aside>'));
 for(const id of ['sbcAmPublicSites','sbcMyAwards','sbcMyAcademyReadiness','sbcMyTrialProgress','sbcMyWorkstationProfile'])assert(side.includes('id="'+id+'"'),id);
 assert.match(side,/data-view="calls"/);assert.match(html,/<section id="view-calls"/);assert.match(html,/<button[^>]+id="sbcAmHeaderTheme"[^>]+data-sbc-theme-toggle/);
 assert.match(html,/id="sbcAmSalesFilm"/);
});
test('call center reuses assigned portfolio and existing guarded console; does not add arbitrary dialing',()=>{
 const js=read('public','sbc-account-manager-v1.js');
 assert.match(js,/SBCCallCommand\?\.reviewQueue\(visibleAccounts\)/);
 assert.match(js,/queueRecovery\?\.\(visibleAccounts\)/);
 assert.match(js,/amEnglishWorkspaceAccounts\(state\.accounts\)/);
 assert.match(js,/sbcAmCallsHost/);assert.match(js,/state\.role==='account_manager'/);
 assert.match(js,/ACCOUNT_MANAGER_ACADEMY_CERTIFICATION_REQUIRED/);
 const live=read('public','sbc-call-command-live-v3.js');assert.match(live,/button\.disabled=!call/);assert.match(live,/if\(digit&&call\)/);
});
test('changed AM assets remain mirrored',()=>{
 for(const file of ['sbc-account-manager-v1.html','sbc-account-manager-v1.js','sbc-account-manager-v1.css','sbc-call-command-live-v3.js'])assert.equal(read('public',file),read('browser_public',file),file);
});

test('account detail is an independent workspace page, not appended after the portfolio queue',()=>{
 const html=read('public','sbc-account-manager-v1.html');
 const list=html.slice(html.indexOf('<section id="view-accounts"'),html.indexOf('<section id="view-account"'));
 const detail=html.slice(html.indexOf('<section id="view-account"'),html.indexOf('<section id="view-calls"'));
 assert.match(list,/id="accountGrid"/);
 assert.doesNotMatch(list,/id="accountDetail"/);
 assert.match(detail,/^<section id="view-account"[^>]*hidden/);
 assert.match(detail,/id="accountDetail"/);
 assert.match(detail,/id="closeDetail"/);
 assert.doesNotMatch(detail,/id="accountGrid"|id="sbcApexAccountPager"|id="sbcAmManualNumber"/);
});
test('dedicated account navigation preserves the originating queue and blocks leaving during calls',()=>{
 const js=read('public','sbc-account-manager-v1.js');
 assert.match(js,/function returnToAccountQueue\(/);
 assert.match(js,/function openAccount\(id\)[\s\S]*?page\('account'\)/);
 assert.match(js,/if\(view==='account'&&!state\.selected\)return/);
 assert.match(js,/if\(view!==state\.view&&window\.SBCCallCommandLiveV3\?\.isBusy\(\)\)/);
 assert.match(js,/if\(view==='accounts'\|\|view==='calls'\)/);
 assert.match(js,/accountOrigin/);
 assert.match(js,/onNext:openAccount/);
});

test('account page hides both queues, blocks navigation during active calls and restores queue position',()=>{
 const js=read('public','sbc-account-manager-v1.js');
 const start=js.indexOf(' function setAccountLocation(id)'),end=js.indexOf('\n }',js.indexOf(' function page(view)'))+3;
 assert.ok(start>=0&&end>start);
 const run=new Function('assert',`
 const state={view:'calls',selected:'a',portfolioStatus:'verified'};let accountOrigin='calls',accountQueueScroll=384,pendingQuick={},apexIndex=1,busy=false,draftPreserved=true,clears=0,scroll=0;
 const nodes=Object.fromEntries(['view-calls','view-accounts','view-account','sbcAmPortfolioContent','sbcAmCallsHost','sbcAmPortfolioHome','metrics','accountDetail','detailTitle','pageTitle','accountGrid'].map(id=>[id,{id,hidden:false,children:[],textContent:id==='detailTitle'?'Example business':'',querySelectorAll:()=>[],appendChild(n){n.parentElement=this;}}]));
 nodes.sbcAmPortfolioContent.parentElement=nodes.sbcAmCallsHost;
 const $=id=>nodes[id],document={getElementById:$,body:{dataset:{}},querySelectorAll:q=>q==='main .view'?[nodes['view-calls'],nodes['view-accounts'],nodes['view-account']]:[],querySelector:()=>null};
 const window={SBCCallCommandLiveV3:{isBusy:()=>busy,close(){}},SBCCallCommand:{clear(){clears++}},scrollTo(x,y){scroll=y},history:{replaceState(){},state:null}};
 const location={href:'https://sbc.test/am'},message=()=>{},renderAccountGrid=()=>{},renderProfessionalWorkspace=()=>{},preserveQuickDraft=()=>draftPreserved;
 `+js.slice(start,end)+`
 page('account');
 assert.ok(nodes['view-calls'].hidden&&nodes['view-accounts'].hidden&&!nodes['view-account'].hidden);
 assert.equal(nodes.sbcAmPortfolioContent.parentElement,nodes.sbcAmCallsHost);
 busy=true;returnToAccountQueue();assert.equal(state.view,'account');assert.equal(state.selected,'a');
 busy=false;draftPreserved=false;returnToAccountQueue();assert.equal(state.view,'account');assert.equal(state.selected,'a');
 draftPreserved=true;returnToAccountQueue();assert.equal(state.view,'calls');assert.equal(state.selected,null);
 assert.ok(nodes['view-account'].hidden&&!nodes['view-calls'].hidden);
 assert.equal(apexIndex,1);assert.equal(scroll,384);assert.equal(clears,1);
 `);
 run(assert);
});

test('call center starts in the contact queue, with separate dialer and research sections',()=>{
 const h=read('public','sbc-account-manager-v1.html'),j=read('public','sbc-account-manager-v1.js'),c=read('public','sbc-account-manager-v1.css');
 const call=h.slice(h.indexOf('<section id="view-calls"'),h.indexOf('<section id="view-sales"'));
 assert.match(call,/data-am-pane="queue"/);
 for(const p of ['queue','dialer','review'])assert.match(call,new RegExp('data-am-pane-choice="'+p+'"'));
 assert.match(call,/id="sbcAmDialerPane"/);
 assert.match(j,/function selectAmPane\(/);
 assert.match(j,/apexPage\(matches,apexIndex,10\)/);
 assert.match(c,/#view-calls\[data-am-pane="dialer"\] #sbcAmCallsHost/);
 assert.match(c,/#view-calls\[data-am-pane="queue"\] #sbcFreeActionsBoard/);
 assert.match(c,/#view-calls\[data-am-pane="review"\] #accountGrid/);
 assert.match(c,/#accountGrid \.sbc-am-account-row/);
});
test('compact ten-row pagination reaches every account in the verified loaded queue',()=>{
 const j=read('public','sbc-account-manager-v1.js'),a=j.indexOf(' function apexPage('),b=j.indexOf(' function apexBrief(',a);
 const page=new Function(j.slice(a,b)+';return apexPage')();
 const rows=Array.from({length:75},(_,i)=>i);
 assert.deepEqual(page(rows,0,10).rows,rows.slice(0,10));
 assert.deepEqual(page(rows,99,10).rows,rows.slice(70));
 assert.equal(page(rows,99,10).total,8);
});

test('switching call sections never hides a busy phone, and research only refreshes when selected',()=>{
 const js=read('public','sbc-account-manager-v1.js'),start=js.indexOf(' function selectAmPane('),end=js.indexOf('\n }',start)+3;
 assert.ok(start>=0&&end>start);
 const buttons=['queue','dialer','review'].map(x=>({dataset:{amPaneChoice:x},setAttribute(k,v){this[k]=v}}));
 const root={id:'view-calls',dataset:{amPane:'queue'},querySelectorAll:()=>buttons};
 let busy=false,renders=0,reviews=0;
 const select=new Function('window','message','renderAccountGrid',js.slice(start,end)+';return selectAmPane')(
  {SBCCallCommandLiveV3:{isBusy:()=>busy},SBC_FREE_ACTIONS_V1:{refresh:()=>reviews++}},()=>{},()=>renders++);
 assert.equal(select(root,'dialer'),true);assert.equal(root.dataset.amPane,'dialer');
 busy=true;assert.equal(select(root,'queue'),false);assert.equal(root.dataset.amPane,'dialer');
 busy=false;assert.equal(select(root,'review'),true);assert.equal(reviews,1);
 assert.equal(select(root,'queue'),true);assert.equal(renders,1);assert.equal(buttons[0]['aria-pressed'],'true');
 assert.equal(select(root,'invalid'),false);
});

test('pre-call research brief is prominent and does not infer missing websites',()=>{
 const h=read('public','sbc-account-manager-v1.html'),j=read('public','sbc-account-manager-v1.js');
 assert.match(h,/id="sbcAmPreCallBrief"/);
 assert.match(j,/function renderPreCallBrief\(/);
 assert.match(j,/research_reported_not_found/);
 assert.match(j,/Website not yet verified/);
 assert.match(j,/sourceNotes/);
 assert.match(j,/sbc:spanish-language-report/);
 assert.equal(j,read('browser_public','sbc-account-manager-v1.js'));
 assert.equal(h,read('browser_public','sbc-account-manager-v1.html'));
});

test('sales workflow provides direct existing account actions and durable internal handoffs',()=>{
 const h=read('public','sbc-account-manager-v1.html'),j=read('public','sbc-account-manager-v1.js'),s=read('.','server.js');
 assert.match(h,/id="sbcAmExecutionDesk"/);
 assert.match(j,/function renderExecutionDesk\(/);
 assert.match(j,/api\/workforce\/account-handoffs/);
 assert.match(j,/handoffSaved!==true/);
 assert.match(s,/app\.post\('\/api\/workforce\/account-handoffs',auth/);
 assert.match(s,/accountHandoffV1/);
 const start=s.indexOf('function sbcAccountHandoffInput('),end=s.indexOf('\napp.post(\'/api/workforce/account-handoffs\'',start);
 assert.ok(start>=0&&end>start);
 const build=new Function(s.slice(start,end)+';return sbcAccountHandoffInput')();
 const data=build({kind:'quote',customerId:'cust-1',product:'Website',note:'Customer requested a website quote.'});
 assert.equal(data.kind,'quote');assert.equal(data.customerId,'cust-1');
 assert.throws(()=>build({kind:'quote',customerId:'cust-1',product:'Website',note:'short'}));
 assert.throws(()=>build({kind:'support',customerId:'cust-1',note:'Customer needs assistance.',assignedTo:'foreign'}));
 assert.throws(()=>build({kind:'payment',customerId:'cust-1',note:'Customer requested payment.'}));
});

test('outcome and navigation are together; lead contact identity is visible without inventing ownership',()=>{
 const h=read('public','sbc-account-manager-v1.html'),j=read('public','sbc-account-manager-v1.js');
 const form=h.slice(h.indexOf('id="sbcManagerOutcomeForm"'),h.indexOf('</form>',h.indexOf('id="sbcManagerOutcomeForm"')));
 assert.match(form,/id="sbcQuickSaveNext"/);assert.match(form,/id="sbcQuickNext"/);
 assert.doesNotMatch(form,/minlength="12"/);
 assert.match(j,/Business owner \/ contact/);assert.match(j,/Owner not confirmed/);
});
test('local call-start sound volume is bounded and independent of call audio',()=>{
 const j=read('public','sbc-call-command-live-v3.js'),a=j.indexOf(' function clampRingVolume('),b=j.indexOf('\n function readRingVolume(',a);
 assert.ok(a>=0&&b>a);
 const clamp=new Function(j.slice(a,b)+';return clampRingVolume')();
 assert.equal(clamp(-10),0);assert.equal(clamp(150),100);assert.equal(clamp('25'),25);assert.equal(clamp('bad'),20);
 assert.match(j,/id="sbcCcV3RingVolume"/);assert.match(j,/\.audio\?\.outgoing\?\.\(false\)/);
 assert.doesNotMatch(j,/setInputVolume|setOutputVolume|\.getRemoteStream\(/);
});

test('employee feedback validates input, separates owner resolution from employee verification',()=>{
 const s=read('.','server.js'),h=read('public','sbc-account-manager-v1.html'),j=read('public','sbc-account-manager-v1.js'),o=read('public','sbc-account-portfolios-v1.js');
 const a=s.indexOf('function sbcFeedbackInput('),b=s.indexOf('function sbcFeedbackActor(',a);
 assert.ok(a>=0&&b>a);
 const helpers=new Function(s.slice(a,b)+';return {input:sbcFeedbackInput,transition:sbcFeedbackTransition};')();
 assert.equal(helpers.input({category:'workflow',title:'Outcome button',detail:'Move the next account button closer.',requestId:'a'.repeat(32)}).category,'workflow');
 assert.throws(()=>helpers.input({category:'workflow',title:'Test',detail:'Suggestion',requestId:'a'.repeat(32),actorId:'someone'}));
 assert.equal(helpers.transition('SUBMITTED','review','owner'),'IN_REVIEW');
 assert.equal(helpers.transition('IN_REVIEW','resolve','owner'),'AWAITING_VERIFICATION');
 assert.equal(helpers.transition('AWAITING_VERIFICATION','verify','account_manager'),'VERIFIED');
 assert.equal(helpers.transition('AWAITING_VERIFICATION','reopen','account_manager'),'IN_REVIEW');
 assert.throws(()=>helpers.transition('SUBMITTED','verify','account_manager'));
 assert.throws(()=>helpers.transition('AWAITING_VERIFICATION','verify','owner'));
 assert.match(h,/id="sbcEmployeeFeedbackForm"/);
 assert.match(j,/\/api\/workforce\/feedback/);
 assert.match(o,/\/api\/owner\/workforce\/feedback/);
 assert.match(s,/accountFeedbackV1/);
});
