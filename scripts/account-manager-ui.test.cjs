'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('manager workstation is standalone, session-driven, bilingual, and contains no embedded client data',()=>{
 const html=read('public/sbc-account-manager-v1.html'),js=read('public/sbc-account-manager-v1.js');
 new vm.Script(js,{filename:'sbc-account-manager-v1.js'});
 for(const id of ['accountGrid','handoffList','socialCustomer','socialChannel','socialForm','socialList','noteForm','lang-en','lang-es','alert'])assert(html.includes(`id="${id}"`),'UI missing '+id);
 assert(html.includes('name="robots" content="noindex,nofollow"'));
 assert(js.includes("credentials:'same-origin'"));assert(js.includes('escapeHtml'));assert(!/localStorage|sessionStorage/.test(js),'no CRM data stored in browser');
 assert(js.includes('Mis cuentas'),'bilingual workspace labels');
 assert(js.includes("api('/api/v6606/crm/account-portfolios/mine')"),'CRM portfolio must use the canonical authenticated route for both roles');
 assert(!js.includes('/api/account-social/v1/portfolio'),'optional Social Studio must not block CRM');
 assert(js.includes('/api/account-social/v1/research/queue'));
 assert(js.includes('/api/account-social/v1/posts'));assert(!js.includes('example.com/customer'));
});
test('Lorna extension is optional and never replaces her original workspace',()=>{
 const addon=read('public/sbc-lorna-handoff-v1.js');new vm.Script(addon,{filename:'sbc-lorna-handoff-v1.js'});
 assert(addon.includes('nav[aria-label="Research navigation"]'));
 assert(addon.includes('/api/account-social/v1/research'));
 assert(!addon.includes('localStorage')&&!addon.includes('sessionStorage'));
 for(const asset of ['sbc-account-manager-v1.html','sbc-account-manager-v1.css','sbc-account-manager-v1.js','sbc-lorna-handoff-v1.js','sbc-lorna-handoff-v1.css'])
  assert.equal(read('public/'+asset),read('browser_public/'+asset),'asset trees must be mirrored: '+asset);
});
test('Account Manager follow-up uses an inline accessible date-and-reason form, not browser prompts',()=>{
 const js=fs.readFileSync(path.join(__dirname,'../public/sbc-account-manager-v1.js'),'utf8');
 const mirrored=fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-manager-v1.js'),'utf8');
 assert.equal(js,mirrored,'GoDaddy release mirror must be byte-identical');
 assert.match(js,/id="sbcV5FollowUpForm"/);
 assert.match(js,/name="dueDate" type="date"/);
 assert.match(js,/name="purpose" rows="2" minlength="12" maxlength="500"/);
 assert.match(js,/form\?\.addEventListener\('submit',async event/);
 assert.doesNotMatch(js,/window\.prompt\('Follow-up date/);
 assert.match(js,/saved\.durable!==true/,'only persisted CRM follow-ups may report success');
});

test('Account Manager UI derives role from authenticated server and never offers owner-only approval to manager',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 assert(js.includes("fetch('/api/me',{credentials:'same-origin'"),'must resolve actual authenticated role');
 assert(js.includes("state.role=identity.user.role"),'role must not come from query string or localStorage');
 assert(js.includes("state.role==='owner'"),'owner-only actions must be hidden for managers');
 assert(js.includes("h.status==='READY_FOR_REVIEW'&&state.role==='owner'"),'manager cannot self-assign research handoffs');
 assert(js.includes("p.status==='PENDING_APPROVAL'&&state.role==='owner'"),'manager cannot approve social post');
 assert(js.includes("p.status==='APPROVED'&&state.role==='owner'"),'manager cannot schedule social post');
});

test('account manager workstation opens assigned-account website ZIP handoff without owner release',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 assert.match(js,/data-action="generate-website"/);
 assert.match(js,/async function openAccountWebsite\(id\)/);
 assert.match(js,/SBC_AI_SITE_HANDOFF\.open/);
 assert.match(js,/state\.accounts\.find/);
 assert.match(js,/Website ZIP/);
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'),'AM workstation assets must remain mirrored');
});
