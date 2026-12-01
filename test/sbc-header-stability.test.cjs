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
