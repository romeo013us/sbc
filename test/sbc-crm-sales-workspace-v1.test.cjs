'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

test('owner CRM lead list is a responsive relationship workspace, not a wide data table',()=>{
 const app=read('public/app.js');
 const start=app.indexOf('function customers(){');
 const end=app.indexOf('function isActiveSalesLead(',start);
 assert.ok(start>=0&&end>start);
 const view=app.slice(start,end);
 assert.match(view,/data-sbc-crm-workspace="owner"/);
 assert.match(view,/id="customerRows"[^>]*class="[^"]*sbc-crm-card-grid/);
 assert.match(view,/customerSearch/);
 assert.match(view,/customerStatus/);
 assert.match(view,/customerTemperature/);
 assert.match(view,/<details class="sbc-crm-bulk-tools">/);
 assert.match(view,/selectAllCustomers/);
 assert.match(view,/deleteSelectedCustomers/);
 assert.ok(view.includes('<option>Proposal</option>'));
 assert.match(view,/data-crm-scope="assigned"/);
 assert.match(view,/data-crm-scope="followups"/);
 assert.match(app,/function sbcCrmBusinessDate\(\)/,'CRM due dates use the Miami business date');
 assert.match(app,/customerScope==='followups'&&\(!c\.followUp\|\|String\(c\.followUp\)\.slice\(0,10\)>sbcCrmBusinessDate\(\)\)/);
 assert.match(app,/const overdue=list\.filter\(x=>x\.followUp&&String\(x\.followUp\)\.slice\(0,10\)<sbcCrmBusinessDate\(\)\)\.length/);
 assert.match(app,/\$\$\('\[data-crm-scope\]'\)\.forEach/,'saved-view buttons must bind as a collection, not a single DOM element');
 assert.doesNotMatch(app,/(?<!\$)\$\('\[data-crm-scope\]'\)\.forEach/,'single-element selector cannot be iterated');
 assert.doesNotMatch(view,/<table class="table">/);
 const rowStart=app.indexOf('function customerRows(');
 const rowEnd=app.indexOf('function isActiveSalesLead(',rowStart);
 assert.match(app.slice(rowStart,rowEnd),/class="sbc-crm-card(?:\s|\$\{)/);
 assert.match(app.slice(rowStart,rowEnd),/openCustomer360Safe/);
 assert.doesNotMatch(app.slice(rowStart,rowEnd),/deleteCustomer/,'destructive deletion stays inside Customer 360');
 assert.equal(app,read('browser_public/app.js'),'owner bundle mirror');
});

test('AM sales desk visual layer preserves existing account, call and profile behavior',()=>{
 const html=read('public/sbc-account-manager-v1.html');
 const css=read('public/sbc-account-manager-v1.css');
 const crmCss=read('public/sbc-crm-sales-workspace-v1.css');
 assert.match(html,/sbc-crm-sales-workspace-v1\.css/);
 assert.match(crmCss,/data-sbc-am-sales-desk/);
 assert.match(html,/id="view-today"/);
 assert.match(html,/id="view-accounts"/);
 assert.match(html,/id="view-calls"/);
 assert.match(html,/id="accountDetail"/);
 assert.match(html,/id="sbcAmIndependentPhoneHost"/);
 assert.equal(html,read('browser_public/sbc-account-manager-v1.html'),'AM HTML mirror');
 assert.equal(css,read('browser_public/sbc-account-manager-v1.css'),'legacy AM CSS mirror');
 assert.equal(crmCss,read('browser_public/sbc-crm-sales-workspace-v1.css'),'CRM workspace CSS mirror');
});

test('AM My Day is a prioritized sales desk rather than stacked diagnostic dashboards',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 const start=js.indexOf(' function renderProfessionalWorkspace(){');
 const end=js.indexOf(' function renderProductPlaybook(',start);
 assert.ok(start>=0&&end>start);
 const renderer=js.slice(start,end);
 assert.match(renderer,/sbc-am-sales-desk-intro/);
 assert.match(renderer,/NEXT BEST ACTION/);
 assert.match(renderer,/Remaining calls/);
 assert.doesNotMatch(renderer,/stat\('Ready for call review',activity\.remaining\.length\)/,'remaining queue is not the same as verified call eligibility');
 assert.doesNotMatch(renderer,/work\.ready/,'do not present a different readiness metric on My Day');
 assert.match(renderer,/m\.overdue\[0\]\|\|m\.today\[0\]\|\|activity\.remaining\[0\]/,'next action falls back to the next remaining relationship when no callback is due');
 assert.doesNotMatch(renderer,/Lead Recovery 360|Sales Performance 360|End-of-day Intelligence 360|Integrated automation audit/);
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'),'AM renderer mirror');
});

test('AM My Accounts and Call Center have distinct focused queue headers and retain existing queue controls',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 const accountsStart=js.indexOf(' function renderAccountActivityFilters(');
 const accountsEnd=js.indexOf(' function accountActivityNext(',accountsStart);
 const callsStart=js.indexOf(' function renderCallQueueRecovery(');
 const callsEnd=js.indexOf(' function renderAccountGrid(',callsStart);
 assert.ok(accountsStart>=0&&accountsEnd>accountsStart);
 assert.ok(callsStart>=0&&callsEnd>callsStart);
 const accounts=js.slice(accountsStart,accountsEnd),calls=js.slice(callsStart,callsEnd);
 assert.match(accounts,/MY ACCOUNTS · RELATIONSHIP WORKLIST/);
 assert.match(accounts,/data-activity-filter/);
 assert.match(accounts,/batchControlMarkup\(\)/);
 assert.match(calls,/CALL CENTER · LIVE WORK QUEUE/);
 assert.match(calls,/sbcCallRecoveryFilter/);
 assert.doesNotMatch(calls,/batchControlMarkup|bindBatchControls/,'batch maintenance belongs in My Accounts, not Call Center');
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'),'AM renderer mirror');
});

test('owner relationship cards preserve the business address as visible CRM data',()=>{
 const app=read('public/app.js');
 const start=app.indexOf('function customerRows('),end=app.indexOf('function isActiveSalesLead(',start);
 const cards=app.slice(start,end);
 assert.match(cards,/sbc-crm-address/);
 assert.match(cards,/Business address/);
 assert.match(cards,/Address not recorded/);
 assert.match(cards,/c\.address/);
});
test('owner CRM stays within the canonical five stylesheet requests',()=>{
 const html=read('public/index.html');
 assert.match(html,/sbc-v6636-styles/);
 assert.doesNotMatch(html,/href="\/sbc-crm-sales-workspace-v1\.css/,'owner CSS stays within the canonical stylesheet budget');
 assert.match(html,/<style id="sbc-crm-sales-workspace-owner-inline">/);
 assert.match(html,/sbc-crm-card-grid/);
 assert.equal(html,read('browser_public/index.html'),'owner HTML mirror');
});
test('AM My Day keeps secondary support tools available but collapsed by default',()=>{
 const html=read('public/sbc-account-manager-v1.html');
 const start=html.indexOf('id="view-today"'),end=html.indexOf('id="view-pipeline"',start);
 const view=html.slice(start,end);
 assert.match(view,/<details class="panel sbc-am-support-details">/);
 assert.match(view,/id="sbcEmployeeFeedback"/);
 assert.match(view,/Quick navigation/);
 assert.equal(html,read('browser_public/sbc-account-manager-v1.html'),'AM HTML mirror');
});

test('AM account cards expose contact, address, phone and relationship history without language blockers',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 const start=js.indexOf('function renderAccountGrid(){'),end=js.indexOf('async function signOut()',start);
 assert.ok(start>=0&&end>start);
 const renderer=js.slice(start,end);
 assert.match(renderer,/sbc-am-row-contact/);
 assert.match(renderer,/sbc-am-row-address/);
 assert.match(renderer,/Business address not recorded/);
 assert.match(renderer,/accountActivityMarkup\(a\)/);
 assert.match(renderer,/Blank and non-Spanish language values are not blockers/);
 assert.doesNotMatch(renderer,/English-confirmed and valid-phone worklist requirements/);
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'),'AM renderer mirror');
});

test('AM English workspace hides confirmed Spanish handoffs while keeping blank and other languages visible',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 assert.match(js,/function isSpanishAssignedAccount\(/);
 assert.match(js,/replace\(\/_\/g,'-'\)/);
 assert.match(js,/language==='español'/);
 assert.match(js,/function amEnglishWorkspaceAccounts\(/);
 assert.match(js,/amEnglishWorkspaceAccounts\(state\.accounts\)/);
 assert.doesNotMatch(js,/spanish:'Spanish-language handoffs'/);
 assert.doesNotMatch(js,/language:'Language review'/);
 assert.doesNotMatch(js,/LANGUAGE_REVIEW/,'AM UI must not expose language research as a blocker or handoff');
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'),'AM language visibility mirror');
});

test('Spanish handoffs cannot be opened through a direct AM account link',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 const start=js.indexOf('function openAccount('),end=js.indexOf('function ',start+20);
 const open=js.slice(start,end);
 assert.match(open,/isSpanishAssignedAccount\(a\)/);
 assert.match(open,/not available in the English workspace/);
 assert.match(js,/const visibleAccounts=amEnglishWorkspaceAccounts\(state\.accounts\)/);
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'),'AM direct-link guard mirror');
});

test('Spanish relationships are filtered from AM pipeline, callbacks, revenue actions and social account selection',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 assert.match(js,/for\(const a of visibleAccounts\)/);
 assert.match(js,/const accountById=new Map\(state\.accounts\.map/);
 assert.match(js,/isSpanishAssignedAccount\(accountById\.get/);
 assert.match(js,/function accountOptions\(\)\{return amEnglishWorkspaceAccounts/);
 assert.match(js,/const visibleAction=row=>/);
 assert.match(js,/const visibleNotices=/);
 assert.match(js,/const visible=amEnglishWorkspaceAccounts\(state\.accounts\);if\(!select\.value&&visible\.length\)/);
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'),'AM English workspace filters mirror');
});

test('English AM workspace removes the Spanish queue panel but retains the handoff action',()=>{
 const html=read('public/sbc-account-manager-v1.html');
 const js=read('public/sbc-account-manager-v1.js');
 assert.doesNotMatch(html,/sbcSpanishAmQueue|sbc-spanish-am-queue-v1/);
 assert.match(html,/sbcSpanishHandoffQuick/);
 assert.match(js,/reportSpanishBarrier/);
 assert.equal(html,read('browser_public/sbc-account-manager-v1.html'),'AM Spanish queue removal mirror');
});

test('AM My Day uses one consistent review-queue count and hides secondary failures',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 assert.match(js,/Ready for call review/);
 assert.match(js,/Remaining calls/);
 assert.match(js,/sbc-am-revenue-error/);
 assert.match(js,/Time clock is temporarily unavailable/);
 assert.match(js,/support\.append\(panel\)/);
 assert.doesNotMatch(js,/host\.after\(panel\)/,'time clock must stay inside collapsed support tools');
});
test('Call Center hides the duplicate portfolio heading and uses call-specific search language',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 const html=read('public/sbc-account-manager-v1.html');
 assert.match(js,/Find a business to call/);
 assert.match(js,/sbc-am-call-queue-count/);
 assert.match(read('public/sbc-crm-sales-workspace-v1.css'),/#view-calls #sbcAmPortfolioContent > \.section-head\{display:none\}/);
 assert.match(read('public/sbc-crm-sales-workspace-v1.css'),/#view-today \.section-head/);
});

test('AM remaining-call counters exclude Spanish relationships hidden from the English workspace',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 assert.doesNotMatch(js,/remainingBatch\(state\.accounts\)/,'Call Center and batch counters must not count hidden Spanish records');
 assert.equal((js.match(/remainingBatch\(amEnglishWorkspaceAccounts\(state\.accounts\)\)/g)||[]).length,2,
  'Call Center and My Accounts batch counters use the same visible English account set');
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'),'AM queue count mirror');
});

test('AM My Accounts keeps the primary worklist simple and tucks evidence filters into an optional disclosure',()=>{
 const js=read('public/sbc-account-manager-v1.js');
 const start=js.indexOf('function renderAccountActivityFilters('),end=js.indexOf('function accountActivityNext(',start);
 const renderer=js.slice(start,end);
 assert.match(renderer,/sbc-am-activity-more/);
 assert.match(renderer,/Activity history &amp; review/);
 assert.match(renderer,/activityLabels\.remaining/);
 assert.match(js,/remaining:'Remaining calls'/);
 assert.match(renderer,/All accounts/);
 assert.match(renderer,/activityLabels\.followups/);
 assert.match(js,/followups:'Follow-ups'/);
 assert.match(renderer,/These optional history filters do not block accounts from the worklist/);
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'),'AM account filters mirror');
});

test('owner CRM due-date boundary follows Miami time rather than UTC midnight',()=>{
 const app=read('public/app.js');
 const helper=app.split('\\n').find(line=>line.startsWith('function sbcCrmBusinessDate()'));
 assert.ok(helper,'Miami CRM business-date helper exists');
 class FixedDate extends Date{constructor(...args){super(...(args.length?args:['2026-12-26T00:30:00.000Z']));}}
 const date=vm.runInNewContext('('+helper+')()', {Intl,Date:FixedDate});
 assert.equal(date,'2026-12-25','00:30 UTC is still the prior business date in Miami');
});
