'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('owner workstation asset is loaded once in both published HTML mirrors',()=>{
 for(const dir of ['public','browser_public']){
  const html=fs.readFileSync(path.join(root,dir,'index.html'),'utf8');
  const tags=[...html.matchAll(/<script\\b[^>]*src="([^"]+)"[^>]*><\\/script>/g)].map(m=>m[1]);
  assert.equal(tags.filter(x=>x.split('?')[0]==='/sbc-ai-account-manager-workstation-v1.js').length,1);
 }
});
test('workstation is owner-only and uses authenticated no-store same-origin requests',()=>{
 for(const dir of ['public','browser_public']){
  const source=fs.readFileSync(path.join(root,dir,'sbc-ai-account-manager-workstation-v1.js'),'utf8');
  assert.match(source,/window\\.state\\?\\.me\\?\\.role!=='owner'/);
  assert.match(source,/credentials:'same-origin'/);
  assert.match(source,/cache:'no-store'/);
  assert.match(source,/\\/api\\/ai\\/account-manager\\/status/);
  assert.match(source,/conversationMemory/);
  assert.match(source,/\\/api\\/ai\\/account-manager\\/conversation-history/);
  assert.match(source,/\\/api\\/ai\\/account-manager\\/conversation-turn/);
  assert.match(source,/approveModelExecution:true/);
  assert.match(source,/100 weekly/);
  assert.match(source,/window\\.confirm/);
  assert.match(source,/deliveryAuthorized/);
  assert.match(source,/No customer message is sent/);
  assert.match(source,/textContent/);
  assert.doesNotMatch(source,/innerHTML\\s*=/);
 }
});
