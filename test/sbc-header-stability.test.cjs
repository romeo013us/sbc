'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const files=['public/sbc-command-center-focus-v1.js','browser_public/sbc-command-center-focus-v1.js'];
test('focus controllers are identical across served mirrors',()=>assert.equal(read(files[0]),read(files[1])));
for(const file of files){
 test(file+' does not mutate stable UI state and still handles real state changes',()=>{
  const match=read(file).match(/function syncDisplay\(\)\{[\s\S]*?\n\}(?=\nvar topSlots=new Map\(\);)/);
  assert.ok(match,'could not locate the production syncDisplay function');
  let writes=0;
  const tracked=()=>{let val='',attrs={};return {get textContent(){return val},set textContent(v){writes++;val=v},getAttribute(n){return attrs[n]??null},setAttribute(n,v){writes++;attrs[n]=v}}};
  const summary=tracked(),toggle=tracked();
  const dataset=new Proxy({}, {set(t,k,v){writes++;t[k]=v;return true}});
  const window={state:{data:{readOnly:false,recovery:{required:false}}}};
  let isOwner=true,on=true;
  const ctx={window,document:{documentElement:{dataset},querySelector:()=>summary,getElementById:()=>toggle},owner:()=>isOwner,compact:()=>on};
  vm.createContext(ctx);vm.runInContext(match[0],ctx);ctx.syncDisplay();
  assert.equal(dataset.sbcOwnerRoutine,'true');
  writes=0;for(let n=0;n<100;n++)ctx.syncDisplay();
  assert.equal(writes,0,'unchanged state must not trigger DOM writes');
  window.state.data.recovery.required=true;ctx.syncDisplay();
  assert.equal(dataset.sbcOwnerRoutine,'false');assert.equal(writes,1);
  writes=0;window.state.data.recovery.required=false;ctx.syncDisplay();
  assert.equal(dataset.sbcOwnerRoutine,'true');assert.equal(writes,1);
  writes=0;isOwner=false;ctx.syncDisplay();
  assert.equal(dataset.sbcOwnerClean,'false');assert.equal(summary.textContent,'＋ More tools');assert.ok(writes>0);
  writes=0;on=false;ctx.syncDisplay();assert.equal(dataset.sbcFocusMode,'all');
  assert.equal(toggle.getAttribute('aria-pressed'),'false');assert.equal(toggle.textContent,'✦ Focus view');
  writes=0;ctx.syncDisplay();assert.equal(writes,0);
 });
}


test('owner research landing opens the guarded existing importer directly and never renders for staff',()=>{
 const js=read(files[0]);
 const start=js.indexOf('function mountResearchActions(root)'),end=js.indexOf('\nvar ownerNavSlots=',start);
 assert.ok(start>=0&&end>start,'direct research landing required');
 const calls=[],buttons=['recovery','backlog','approvals','portfolios'].map(kind=>({dataset:{sbcResearchAction:kind},addEventListener(_e,fn){this.click=fn;}}));
 let card=null,created=0;
 const doc={createElement(){created++;return {setAttribute(){},querySelectorAll(){return buttons;},remove(){card=null;}};}};
 const root={querySelector(){return card;},insertBefore(el){card=el;}};
 const win={state:{me:{role:'owner'},view:'leadresearch'},openResearchRecovery360(){calls.push('recovery');},openPhoneResearchBacklog(){calls.push('backlog');},openPhoneResearchApprovals(){calls.push('approvals');},SBC_ACCOUNT_PORTFOLIOS:{open(){calls.push('portfolios');}}};
 const mount=new Function('window','document','owner',js.slice(start,end)+';return mountResearchActions')(win,doc,()=>win.state.me.role==='owner');
 mount(root);mount(root);assert.equal(created,1);assert.match(card.innerHTML,/Import repaired leads/);
 buttons.forEach(b=>b.click());assert.deepEqual(calls,['recovery','backlog','approvals','portfolios']);
 win.state.me.role='lead_researcher';buttons[0].click();mount(root);assert.equal(card,null);assert.equal(calls.length,4);
 win.state.me.role='owner';win.state.view='tasks';mount(root);assert.equal(card,null);
});
test('new owner workspace starts focused, honors explicit full-view preference and preserves staff preference',()=>{
 const js=read(files[0]);const begin=js.indexOf("var KEY='sbc-focus-workspace-v1'"),end=js.indexOf('function syncDisplay()',begin);
 assert.ok(begin>=0&&end>begin);
 const store={'sbc-owner-clean-workspace-v2':'all','sbc-focus-workspace-v1':'all'};
 const win={state:{me:{role:'owner'}}},storage={getItem:k=>store[k]??null};
 const mode=new Function('window','localStorage',js.slice(begin,end)+';return {compact,preferenceKey}')(win,storage);
 assert.equal(mode.compact(),true,'previous cluttered owner preference must not defeat new default');
 store[mode.preferenceKey()]='all';assert.equal(mode.compact(),false);
 win.state.me.role='manager';assert.equal(mode.compact(),false);
});
test('cleanup promotes existing research and task destinations and preserves all-tools restoration',()=>{
 const js=read(files[0]),html=read('public/index.html');
 assert.match(js,/move\('leadresearch',main,team\)/);assert.match(js,/move\('tasks',main,team\)/);
 assert.match(js,/ownerNavSlots\.forEach\(function\(anchor,node\)/);
 assert.match(html,/sbc-command-center-focus-v1\.js\?v=20261126-owner-clean[^"']*-20261217-master-workspace-cleanup/);
 assert.equal(html,read('browser_public/index.html'));
});
