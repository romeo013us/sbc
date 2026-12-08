'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const files=['public/sbc-master-control-theme-v56-25-3.js','browser_public/sbc-master-control-theme-v56-25-3.js'];
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
test('automation control mirrors match',()=>assert.equal(read(files[0]),read(files[1])));
for(const file of files)test(file+' keeps stable recovery status without DOM churn and replays status on remount',()=>{
 const source=read(file);
 const start=source.indexOf('  let lastMasterState=null;');
 const end=source.indexOf('  async function authoritativeRecoveryRequired',start);
 assert.ok(start>=0&&end>start);
 let writes=0;
 function node(){
  const attrs={};let text='',title='',disabled=false,label=null;
  return {dataset:new Proxy({}, {set(t,k,v){writes++;t[k]=v;return true}}),
   getAttribute(k){return attrs[k]??null},setAttribute(k,v){writes++;attrs[k]=v},
   get title(){return title},set title(v){writes++;title=v},
   get disabled(){return disabled},set disabled(v){writes++;disabled=v},
   get textContent(){return text},set textContent(v){writes++;text=v},
   set innerHTML(v){writes++;label=node();label.textContent=v.match(/sbc-power-label">([^<]+)/)[1]},
   querySelector(){return label}};
 }
 const elements={ '#sbcSystemMasterButton':node(), '#sbcSystemMasterSwitch':node(), '#sbcSystemMasterStatus':node() };
 const ctx={window:{},qs:s=>elements[s]};vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);
 const msg='Recovery status unavailable; routine automation stays OFF until status can be verified.';
 ctx.setMasterUI(false,true,msg);assert.equal(elements['#sbcSystemMasterStatus'].textContent,msg);
 assert.equal(elements['#sbcSystemMasterSwitch'].disabled,true);
 writes=0;for(let i=0;i<100;i++)ctx.setMasterUI(false,true,msg);
 assert.equal(writes,0,'stable recovery state must not rewrite DOM');
 elements['#sbcSystemMasterStatus']=node();ctx.replayMasterUI();assert.equal(elements['#sbcSystemMasterStatus'].textContent,msg);
 ctx.setMasterUI(true,false);assert.equal(elements['#sbcSystemMasterSwitch'].disabled,false);
 assert.equal(elements['#sbcSystemMasterButton'].querySelector().textContent,'SYSTEM ON');
 assert.match(source,/content\.prepend\(panel\);replayMasterUI\(\);window\.sbcRefreshMasterControl\(\)/);
 assert.match(source,/replayMasterUI\(\);window\.sbcRefreshMasterControl\(\);\n  \}\n  function injectDashboardPanel/);
});
