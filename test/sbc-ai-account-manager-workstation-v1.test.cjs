'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('owner workstation asset lazy-loads once in both published HTML mirrors',()=>{
 for(const dir of ['public','browser_public']){
  const html=fs.readFileSync(path.join(root,dir,'index.html'),'utf8');
  const tags=[...html.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g)].map(m=>m[1]);
  assert.equal(tags.filter(x=>x.split('?')[0]==='/sbc-ai-account-manager-workstation-v1.js').length,0,'workstation must not consume startup budget');
  assert.match(html,/id="sbc-lazy-ai-owner-panels"/);
  const loader=fs.readFileSync(path.join(root,dir,'sbc-workstation-loader-v1.js'),'utf8');
  assert.equal(loader.split("'ai-account-manager'").length-1,1);
  assert.match(loader,/\/sbc-ai-account-manager-workstation-v1\.js\?v=1\.0\.0/);
 }
});
test('workstation is owner-only and uses authenticated no-store same-origin requests',()=>{
 for(const dir of ['public','browser_public']){
  const source=fs.readFileSync(path.join(root,dir,'sbc-ai-account-manager-workstation-v1.js'),'utf8');
  assert.match(source,/window\.state\?\.me\?\.role!=='owner'/);
  assert.match(source,/credentials:'same-origin'/);
  assert.match(source,/cache:'no-store'/);
  assert.match(source,/\/api\/ai\/account-manager\/status/);
  assert.match(source,/conversationMemory/);
  assert.match(source,/\/api\/ai\/account-manager\/conversation-history/);
  assert.match(source,/\/api\/ai\/account-manager\/conversation-turn/);
  assert.match(source,/approveModelExecution:true/);
  assert.match(source,/100 weekly/);
  assert.match(source,/window\.confirm/);
  assert.match(source,/deliveryAuthorized/);
  assert.match(source,/No customer message is sent/);
  assert.match(source,/textContent/);
  assert.doesNotMatch(source,/innerHTML\s*=/);
 }
});

test('workstation keeps paid generation locked until provider, spend ledger and durable memory are all ready',()=>{
 const source=fs.readFileSync(path.join(root,'public','sbc-ai-account-manager-workstation-v1.js'),'utf8');
 assert.match(source,/data\.enabled!==true/);
 assert.match(source,/data\.conversationMemory!==true/);
 assert.match(source,/data\.spendLedger!==true/);
 assert.match(source,/function checkReady\(\)/);
 assert.match(source,/async function loadHistory\(\)/);
 assert.match(source,/send\.addEventListener\('click'/);
});
