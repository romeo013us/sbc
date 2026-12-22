'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('owner portfolio shortcut is present in the persistent header and lazy loads only for the current owner',async()=>{
 const html=read('public/index.html');assert.equal(html,read('browser_public/index.html'));
 const header=html.slice(html.indexOf('<header class="topbar">'),html.indexOf('</header>'));
 assert.match(header,/id="sbc-owner-portfolios-topbar"[^>]*hidden/);
 const start=html.indexOf('<script id="sbc-lazy-account-portfolios">'),end=html.indexOf('</script>',start);
 const listeners={},events={},button={hidden:true,addEventListener(type,fn){listeners[type]=fn;}};
 const w={state:{me:null},document:{getElementById:id=>id==='sbc-owner-portfolios-topbar'?button:null},addEventListener(type,fn){events[type]=fn;}};
 let loads=0,opens=0;w.sbcLoadWorkstation=async name=>{assert.equal(name,'account-portfolios');loads++;w.SBC_ACCOUNT_PORTFOLIOS={open(){opens++;}};};
 vm.runInNewContext(html.slice(html.indexOf('>',start)+1,end),{window:w,console});
 assert.equal(button.hidden,true);w.state.me={role:'account_manager'};events['sbc:authenticated']();assert.equal(button.hidden,true);await listeners.click();assert.equal(loads,0);
 w.state.me={role:'owner'};events['sbc:authenticated']();assert.equal(button.hidden,false);await listeners.click();assert.equal(loads,1);assert.equal(opens,1);
 w.state.me=null;events['sbc:view-rendered']();assert.equal(button.hidden,true);await listeners.click();assert.equal(opens,1);
});
test('portfolio assignment is above coaching and audit, defaults to 50, requires a manager, and displays a nearby receipt',()=>{
 const js=read('public/sbc-account-portfolios-v1.js');assert.equal(js,read('browser_public/sbc-account-portfolios-v1.js'));
 const start=js.indexOf('<form id="sbcPortfolioBatch"'),end=js.indexOf('</form>',start);assert.ok(start>=0&&start<js.indexOf('Daily call performance and coaching'));
 const form=js.slice(start,end);assert.match(form,/value="50" required/);assert.match(form,/Select account manager/);assert.match(form,/id="sbcPortfolioBatchStatus"/);assert.match(js,/request\('\/assign-batch'/);
});

test('owner assignment opens with only the portfolio summary and optional reports load on demand',()=>{
 const js=read('public/sbc-account-portfolios-v1.js');
 assert.doesNotMatch(js,/void run\(refresh\);/);
 assert.doesNotMatch(js,/void (?:loadSupply|loadRetention|refresh)\(\);/);
 assert.match(js,/if\(!b\|\|b\.disabled\)return;/);
 assert.match(js,/result\.durable!==true/);
 assert.match(js,/result\.shortfall/);
 assert.match(js,/result\.holds/);
 const source=read('routes/account-portfolios-v1.cjs');
 assert.match(source,/const queueDayFormatter=new Intl\.DateTimeFormat/);
 assert.match(source,/const allocationHistory=indexAllocationLogs\(callLogs,tenantId\)/);
 assert.match(source,/allocationHistory\.get\(String\(r\.id\)\)/);
});

test('owner portfolio keeps assignment responsive and loads expensive reports on demand',()=>{
 const js=read('public/sbc-account-portfolios-v1.js');
 assert.equal(js,read('browser_public/sbc-account-portfolios-v1.js'));
 assert.doesNotMatch(js,/void (?:loadSupply|loadRetention)\(\)/);
 assert.doesNotMatch(js,/^\s*void (?:run\(refresh\)|refresh\(\));/m);
 assert.doesNotMatch(js,/btn\.addEventListener\('click',refresh\);void refresh\(\)/);
 const start=js.indexOf('function formatBatchReceipt('),end=js.indexOf('\nfunction ',start+1);
 assert.ok(start>=0&&end>start);
 const format=new Function(js.slice(start,end)+';return formatBatchReceipt;')();
 const valid={ok:true,durable:true,assigned:0,requested:25,shortfall:25,accountIds:[],managerId:'jm',managerName:'JM',holds:{LANGUAGE_UNCONFIRMED:40,RESEARCH_UNVERIFIED:6}};
 assert.match(format(valid,'jm',25),/0 of 25 assigned/);
 assert.match(format(valid,'jm',25),/Language not confirmed: 40/);
 assert.throws(()=>format({...valid,durable:false},'jm',25));
 assert.throws(()=>format({...valid,assigned:25,shortfall:0},'jm',25));
});

test('legacy Sales Command Center explains unfilled assignment batches and verifies durable receipts',()=>{
 const js=read('public/app.js');
 const start=js.indexOf('function describeLeadCenterAssignment('),end=js.indexOf('\nasync function assignCallBatch()',start);
 assert.ok(start>=0&&end>start);
 const describe=new Function(js.slice(start,end)+';return describeLeadCenterAssignment;')();
 const r={ok:true,durable:true,managerId:'jm',managerName:'JM',requested:25,assigned:0,shortfall:25,accountIds:[],holds:{LANGUAGE_UNCONFIRMED:300,RESEARCH_UNVERIFIED:40,PHONE_MISSING:9}};
 assert.match(describe(r,'jm',25),/0 of 25 prospects assigned/);
 assert.match(describe(r,'jm',25),/Language not confirmed: 300/);
 assert.match(describe(r,'jm',25),/Research not verified: 40/);
 assert.throws(()=>describe({...r,durable:false},'jm',25));
 assert.throws(()=>describe({...r,assigned:1,shortfall:24},'jm',25));
 assert.throws(()=>describe({...r,managerId:'other'},'jm',25));
 const owned={...r,requested:3,assigned:3,shortfall:0,accountIds:['a','b','c'],ownershipOnly:true,salesReady:1,reviewRequired:2,reviewBreakdown:{PHONE_MISSING:1,SPANISH_QUEUE:1}};
 assert.match(describe(owned,'jm',3),/Full requested portfolio assigned/);
 assert.match(describe(owned,'jm',3),/Phone missing: 1/);
 assert.doesNotMatch(describe(owned,'jm',3),/Eligibility holds/);
 assert.throws(()=>describe({...owned,reviewRequired:1},'jm',3));
 assert.equal(js,read('browser_public/app.js'));
 assert.match(js,/id="sbcLeadCenterAssignmentStatus"/);
 assert.match(js,/assignmentBatchBusy/);
});

test('Lead Center defaults to ownership-first allocation with a strict sales-ready option and bounded pipeline pages',()=>{
 const js=read('public/app.js');
 assert.match(js,/onclick="assignCallBatch\('sales'\)"/);
 assert.match(js,/purpose=arguments\[0\]\?\?'portfolio'/);
 assert.match(js,/Assign Account Portfolio \(fill batch\)/);
 assert.match(js,/id="sbcLeadCenterReviewButton"/);
 const start=js.indexOf('function crmPipelinePage('),end=js.indexOf('\nfunction ',start+1);
 assert.ok(start>=0&&end>start);
 const page=new Function(js.slice(start,end)+';return crmPipelinePage;')();
 const rows=Array.from({length:823},(_,i)=>({id:i}));
 assert.equal(page(rows,0).rows.length,25);
 assert.equal(page(rows,1).rows[0].id,25);
 assert.equal(page(rows,999).rows.at(-1).id,822);
 assert.equal(page([],0).rows.length,0);
 assert.equal(page(rows,-1).page,0);
 assert.match(js,/page\.rows\.map\(/);
 const action=js.slice(js.indexOf('async function assignCallBatch('),js.indexOf('function crmPortfolioStaff('));
 assert.doesNotMatch(action,/await load\(\)/);
 assert.match(action,/purpose/);
 assert.equal(js,read('browser_public/app.js'));
});
