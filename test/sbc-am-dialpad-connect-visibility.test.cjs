'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=(d,p)=>fs.readFileSync(d+'/'+p,'utf8');
test('AM permanent dialpad is present in the call center without a selected account',()=>{
 const h=read('public','sbc-account-manager-v1.html');
 const call=h.slice(h.indexOf('id="view-calls"'),h.indexOf('id="view-sales"'));
 assert.match(call,/id="sbcAmManualNumber"/);assert.match(call,/id="sbcAmManualKeys"/);assert.match(call,/id="sbcAmManualReview"/);
 const js=read('public','sbc-account-manager-v1.js');assert.match(js,/SBCCallCommand\?\.cleanPhone/);assert.match(js,/state\.accounts\.filter/);assert.match(js,/openAccount\(matches\[0\]\.id\)/);
});
test('Lorna Connect entry is in sidebar and unread styling uses existing server counts',()=>{
 const h=read('public','lead-research.html');assert.match(h.slice(h.indexOf('<aside'),h.indexOf('</aside>')), /id="sbcConnectEntry"/);
 const j=read('public','sbc-connect-v1.js');assert.match(j,/host\.dataset\.connectAttention/);assert.match(j,/d\.unread/);
 assert.match(read('public','sbc-connect-v1.css'),/data-connect-attention="unread"/);
});
test('changed files mirror browser assets',()=>{for(const n of ['sbc-account-manager-v1.html','sbc-account-manager-v1.js','sbc-account-manager-v1.css','lead-research.html','sbc-connect-v1.js','sbc-connect-v1.css'])assert.equal(read('public',n),read('browser_public',n));});
