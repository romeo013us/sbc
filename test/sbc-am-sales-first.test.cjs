'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('both AM mirrors expose a compact, phone-first sales workspace with optional reference panels',()=>{
 for(const dir of ['public','browser_public']){
  const h=read(dir+'/sbc-account-manager-v1.html'),j=read(dir+'/sbc-account-manager-v1.js');
  assert.match(h,/<details[^>]*id="sbcAmReferenceLinks"/);
  assert.match(h,/<details[^>]*id="sbcAmHeadsetDetails"/);
  assert.match(h,/<details[^>]*id="sbcAmAdvancedAccount"/);
  assert.ok(h.indexOf('id="accountFacts"')<h.indexOf('id="sbcAmAdvancedAccount"'));
  assert.match(j,/guide\.open=false/);
  assert.match(j,/Phone not recorded/);
  assert.match(j,/sbcAmAdvancedAccount/);
  assert.match(j,/sbcAmPhoneFirst/);
  assert.match(j,/SBCCallCommandLiveV3\?\.isBusy\(\)/);
 }
});
