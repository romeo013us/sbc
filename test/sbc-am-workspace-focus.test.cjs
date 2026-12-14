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
