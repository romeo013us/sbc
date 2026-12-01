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
 assert.match(js,/SBCCallCommand\?\.reviewQueue\(state\.accounts\)/);
 assert.match(js,/sbcAmCallsHost/);assert.match(js,/state\.role==='account_manager'/);
 assert.match(js,/ACCOUNT_MANAGER_ACADEMY_CERTIFICATION_REQUIRED/);
 const live=read('public','sbc-call-command-live-v3.js');assert.match(live,/button\.disabled=!call/);assert.match(live,/if\(digit&&call\)/);
});
test('changed AM assets remain mirrored',()=>{
 for(const file of ['sbc-account-manager-v1.html','sbc-account-manager-v1.js','sbc-account-manager-v1.css','sbc-call-command-live-v3.js'])assert.equal(read('public',file),read('browser_public',file),file);
});
