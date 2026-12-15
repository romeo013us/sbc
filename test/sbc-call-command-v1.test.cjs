'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const command=require('../public/sbc-call-command-v1.js');
const now=new Date('2026-11-19T16:00:00Z');
test('E164 validation and server-owned call readiness',()=>{
 assert.equal(command.cleanPhone('(305) 555-0198'),'+13055550198');
 assert.equal(command.cleanPhone('911'),'');
 const lead={phone:'3055550198',status:'Lead'};
 assert.equal(command.callEligibility(lead,now).allowed,true);
 assert.match(command.callEligibility(lead,now).reason,/Call Console/);
});
test('suppressions override all calling flags',()=>{
 const a={id:'x',phone:'3055550198',status:'DNC',phoneVerified:true,dncChecked:true,callingAuthorized:true,prospectTimeZone:'America/New_York'};
 assert.equal(command.callEligibility(a,now).allowed,false);
});
test('account cockpit delegates time and provider checks to the live server',()=>{
 const a={id:'x',phone:'3055550198',phoneVerified:true,dncChecked:true,callingAuthorized:true,prospectTimeZone:'America/New_York'};
 assert.equal(command.callEligibility(a,now).allowed,true);
 assert.equal(command.callEligibility(a,new Date('2026-11-19T03:00:00Z')).allowed,true);
 assert.equal(command.callEligibility({...a,prospectTimeZone:''},now).allowed,true);
});
test('follow-ups first, suppressed and invalid accounts excluded',()=>{
 const a=[{id:'z',phone:'3055550123',businessName:'Zebra'},{id:'d',phone:'3055550144',status:'DNC'},{id:'b',phone:'3055550155',followUp:'2026-11-14'},{id:'f',phone:'bad'},{id:'a',phone:'3055550166',followUp:'2026-11-17'}];
 assert.deepEqual(command.reviewQueue(a,now).map(x=>x.id),['b','a','z']);
 assert.equal(command.nextAccountId(a,'b',now),'a');
 assert.equal(command.nextAccountId(a,'a',now,new Set(['b','z'])),'','session must not circle back to handled accounts');
});
test('unverified CRM data is escaped in account cockpit',()=>{
 const html=command.render({id:'x',businessName:'<img src=x>',phone:'3055550198'},[{id:'x',phone:'3055550198'}],'en',now);
 assert(!html.includes('<img'));assert(html.includes('&lt;img'));assert(html.includes('Open Call Console'));
});
test('Save & Next only advances once after matching durable confirmation',()=>{
 const coordinator=command.createSaveCoordinator();
 coordinator.arm('a');assert.equal(coordinator.confirm('b'),false);
 assert.equal(coordinator.confirm('a'),true);assert.equal(coordinator.confirm('a'),false);
 coordinator.arm('c');coordinator.clear();assert.equal(coordinator.confirm('c'),false);
});
test('mirrors and actual Account Manager integration are installed',()=>{
 for(const name of ['sbc-call-command-v1.js','sbc-call-command-v1.css','sbc-account-manager-v1.js','sbc-account-manager-v1.html'])
  assert.equal(read('public/'+name),read('browser_public/'+name),name+' must be mirrored');
 const html=read('public/sbc-account-manager-v1.html'),js=read('public/sbc-account-manager-v1.js');
 assert.match(html,/src="\/sbc-call-command-v1\.js\?v=[a-zA-Z0-9._-]+"/);
 assert(html.includes('/sbc-call-command-v1.css?v=1'));
 assert(js.includes('SBCCallCommand?.open'));
 assert(js.includes('SBCCallCommand?.saved'));
 assert(js.includes('SBCCallCommand?.failed'));
 assert(js.includes('SBCCallCommand?.clear'));
 assert.equal(read('public/sbc-call-command-v1.js'),read('browser_public/sbc-call-command-v1.js'));
 assert(read('public/sbc-call-command-v1.js').includes('SBCCallCommandLiveV3?.open'));
 assert(read('public/sbc-call-command-v1.js').includes('SBCCallCommandLiveV3?.close'));
 assert.equal(read('public/sbc-call-command-live-v3.js'),read('browser_public/sbc-call-command-live-v3.js'));
 assert.equal(read('public/sbc-call-command-live-v3.css'),read('browser_public/sbc-call-command-live-v3.css'));

 assert(js.includes("['owner','account_manager'].includes(state.role)"));
});

test('Spanish handoffs leave ordinary English review while assigned bilingual callbacks remain visible',()=>{
 const a={id:'a',phone:'3055550198',preferredContactLanguage:'es',salesQueueState:'spanish_callback'};
 const b={...a,id:'b',salesQueueState:'callback_assigned',spanishCallbackCallable:true};
 const c={id:'c',phone:'3055550199'};
 assert.deepEqual(command.reviewQueue([a,b,c],now).map(x=>x.id).sort(),['b','c']);
});

test('saved outcome advances without revalidation; drafts and pending saves cannot be discarded',()=>{
 const form={elements:{outcome:{value:''},note:{value:''},dueDate:{value:''}},dataset:{}};
 assert.equal(command.outcomeNavigation(form,true,'save-next'),'advance');
 assert.equal(command.outcomeNavigation(form,true,'next'),'advance');
 assert.equal(command.outcomeNavigation(form,false,'save-next'),'validate');
 form.elements.note.value='new draft';
 assert.equal(command.outcomeNavigation(form,true,'next'),'draft');
 assert.equal(command.outcomeNavigation(form,true,'save-next'),'validate');
 form.dataset.saving='yes';
 assert.equal(command.outcomeNavigation(form,true,'next'),'saving');
 assert.equal(command.outcomeNavigation(form,true,'save-next'),'saving');
});
test('confirmed normal and Spanish outcome use the same advance receipt and clear draft first',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 assert.match(js,/function finishQuickOutcome\(/);
 assert.match(js,/finishQuickOutcome\(account,form,status/);
 assert.match(js,/form\.reset\(\);[\s\S]*?SBCCallCommand\?\.saved\(id\)/);
 assert.match(js,/setQuickSaving\(form,true,account\)/);
});

test('deferred outcome remains account scoped in memory, including the original retry ID',()=>{
 const store=command.createOutcomeDraftStore();
 const make=()=>({elements:{outcome:{value:''},note:{value:''},dueDate:{value:''}},dataset:{}});
 const first=make();first.elements.outcome.value='FOLLOW_UP_REQUESTED';first.elements.note.value='Requested Tuesday';first.elements.dueDate.value='2026-12-22';
 const retry={id:'a',signature:'original',requestId:'sbc-action-original'};
 assert.equal(store.capture('a',first,retry),true);
 assert.equal(store.has('a'),true);
 assert.equal(store.has('b'),false);
 const second=make();assert.equal(store.restore('b',second),null);assert.equal(second.elements.note.value,'');
 assert.deepEqual(store.restore('a',second),retry);assert.equal(second.elements.note.value,'Requested Tuesday');assert.equal(second.elements.dueDate.value,'2026-12-22');
 second.dataset.saving='yes';second.elements.note.value='not safe yet';assert.equal(store.capture('a',second,retry),false);
 const again=make();store.restore('a',again);assert.equal(again.elements.note.value,'Requested Tuesday');
 store.remove('a');assert.equal(store.has('a'),false);
 store.capture('b',first,null);store.clear();assert.equal(store.has('b'),false);
});
test('deferred accounts are excluded from review and cannot be called through this cockpit until resolved',()=>{
 const a={id:'a',phone:'3055550198',outcomeDraftPending:true},b={id:'b',phone:'3055550199'};
 assert.deepEqual(command.reviewQueue([a,b],now).map(x=>x.id),['b']);
 assert.equal(command.callEligibility(a,now).allowed,false);
 assert.equal(command.nextAccountId([a,b],'a',now),'b');
});
test('navigation wires draft preservation to explicit Next, and never acknowledges it as a CRM save',()=>{
 const call=read('public/sbc-call-command-v1.js'),am=read('public/sbc-account-manager-v1.js');
 assert.match(call,/current\.onDefer\?\.\(\)/);
 assert.match(call,/if\(account\.outcomeDraftPending\)window\.SBCCallCommandLiveV3\?\.close\(\)/);
 assert.match(am,/onDefer:preserveQuickDraft/);
 assert.match(am,/draftStore\(\)\?\.restore\(/);
 assert.match(am,/draftStore\(\)\?\.remove\(id\)/);
 assert.match(am,/quickDrafts\?\.clear\(\)/);
 assert.match(am,/Unsaved draft/);
});

test('next account uses the assigned portfolio even when the strict review queue is empty',()=>{
 const a={id:'a',businessName:'Miami Artificial Grass',phone:'3055550101',callQueueEligible:false,callQueueReason:'ALREADY_WORKED_TODAY'};
 const b={id:'b',businessName:'Next assigned business',phone:'3055550102',callQueueEligible:false,callQueueReason:'LANGUAGE_REVIEW'};
 const c={id:'c',phone:'3055550103',callQueueEligible:false,callQueueReason:'RESEARCH_UNVERIFIED'};
 const rows=[a,b,c];
 assert.deepEqual(command.reviewQueue(rows,now),[]);
 assert.equal(command.nextAssignedAccountId(rows,'a',now,new Set(['a'])),'b');
 assert.equal(command.nextAssignedAccountId(rows,'b',now,new Set(['a','b'])),'c');
 assert.equal(command.nextAssignedAccountId(rows,'c',now,new Set(['a','b','c'])),'');
 const html=command.render(a,rows,'en',now,new Set(['a']));
 assert.match(html,/Next assigned account/);
 assert.match(html,/Next assigned business/);
 assert.doesNotMatch(html,/data-sbc-cc="next" disabled/);
});
test('assigned navigation does not recycle handled, restricted, Spanish, deferred, future or invalid-phone records',()=>{
 const base={phone:'3055550101',callQueueEligible:false,callQueueReason:'LANGUAGE_REVIEW'};
 const rows=[{...base,id:'a'},{...base,id:'blocked',doNotContact:true},{...base,id:'spanish',preferredContactLanguage:'es'},{...base,id:'draft',outcomeDraftPending:true},{...base,id:'future',callQueueReason:'FUTURE_FOLLOWUP'},{...base,id:'worked',callQueueReason:'ALREADY_WORKED_TODAY'},{...base,id:'bad',phone:'bad'},{...base,id:'b'}];
 assert.equal(command.nextAssignedAccountId(rows,'a',now),'b');
 assert.equal(command.nextAssignedAccountId(rows,'b',now,['a']),'');
 assert.deepEqual(command.reviewQueue(rows,now),[]);
});
test('saved callback uses assigned navigation and never opens another account before durable confirmation',()=>{
 const code=read('public/sbc-call-command-v1.js');
 const start=code.indexOf(' function saved(id)'),end=code.indexOf(' function refreshQueue()',start);
 assert.match(code.slice(start,end),/nextAssignedAccountId\(current\.accounts,id/);
 assert.match(code.slice(start,end),/if\(!coordinator\.confirm\(id\)\)/);
});

test('both next buttons navigate assigned accounts despite zero review-ready records, after save confirmation where required',()=>{
 const source=read('public/sbc-call-command-v1.js'),vm=require('node:vm');
 const calls=[],notices={textContent:''},handlers={};
 const form={dataset:{},elements:{outcome:{value:''},note:{value:''},dueDate:{value:''}},closest:()=>null,reportValidity:()=>true,requestSubmit(){calls.push('submit')}};
 const nextName={textContent:''},nextButton={disabled:false};
 const host={hidden:false,innerHTML:'',className:'',setAttribute(){},addEventListener(n,fn){handlers[n]=fn},querySelector:()=>nextName,querySelectorAll:()=>[nextButton],replaceChildren(){}};
 const nodes={accountDetail:{insertBefore(){}},sbcManagerOutcomeForm:form,sbcCallCommandStatus:notices};
 const window={document:{getElementById:id=>nodes[id]||null,createElement(){nodes.sbcCallCommandV1=host;return host;}},SBCCallCommandLiveV3:{isBusy:()=>false,open(){},close(){}}};
 vm.runInNewContext(source,{window});
 const C=window.SBCCallCommand;
 const rows=['a','b','c'].map(id=>({id,businessName:id,phone:'3055550101',callQueueEligible:false,callQueueReason:'RESEARCH_UNVERIFIED'}));
 const open=id=>C.open({account:rows.find(a=>a.id===id),accounts:rows,role:'account_manager',onNext:next=>{calls.push(next);open(next)},onDefer:()=>true});
 const click=action=>handlers.click({target:{closest:()=>({dataset:{sbcCc:action}})}});
 open('a');form.elements.outcome.value='NO_ANSWER';form.elements.note.value='No answer';
 click('save-next');assert.deepEqual(calls,['submit']);
 C.saved('wrong');assert.deepEqual(calls,['submit']);
 form.elements.outcome.value='';form.elements.note.value='';
 C.saved('a');assert.deepEqual(calls,['submit','b']);
 C.saved('b');assert.equal(nextButton.disabled,false);click('next');assert.deepEqual(calls,['submit','b','c']);
 click('next');assert.deepEqual(calls,['submit','b','c']);assert.match(notices.textContent,/No more unworked assigned accounts/);
});

test('callback details survive switching accounts before a durable save',()=>{
 const make=()=>({dataset:{},elements:Object.fromEntries(['outcome','note','dueDate','callbackTime','callbackContact','callbackRole','callbackResponsibility','callbackProduct','callbackNextAction','callbackCorrection'].map(k=>[k,{value:''}]))});
 const first=make();first.elements.outcome.value='FOLLOW_UP_REQUESTED';first.elements.dueDate.value='2026-12-15';first.elements.callbackTime.value='17:30';first.elements.callbackResponsibility.value='owner_help';first.elements.callbackNextAction.value='Ask for owner';
 const store=command.createOutcomeDraftStore();assert.equal(store.capture('a',first,null),true);
 const second=make();store.restore('a',second);assert.equal(second.elements.callbackTime.value,'17:30');assert.equal(second.elements.callbackResponsibility.value,'owner_help');assert.equal(second.elements.callbackNextAction.value,'Ask for owner');
});
