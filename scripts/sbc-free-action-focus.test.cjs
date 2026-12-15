'use strict';
// Synthetic, no network, no MySQL writes, no SMS/email, no AI APIs.
const assert=require('node:assert/strict');
const {planActions}=require('../enterprise/sbc-free-action-focus.cjs');
const register=require('../routes/sbc-free-action-focus.cjs').register;
const now='2026-11-21';
const rows=[
 {id:'lead_due_0001',tenant_id:7,business_name:'South Beach Auto',phone:'3055551212',status:'Lead',assigned_to:'manager_001',follow_up:'2026-11-20'},
 {id:'lead_block_002',tenant_id:7,business_name:'Blocked Lead',phone:'3055559999',status:'Do Not Call',assigned_to:'manager_001',follow_up:'2026-11-19'},
 {id:'lead_new_0003',tenant_id:7,business_name:'New Prospect',phone:'3055554444',status:'Lead',assigned_to:'',follow_up:null},
 {id:'lead_future_4',tenant_id:7,business_name:'Future Customer',phone:'3055551717',status:'Customer',assigned_to:'manager_001',follow_up:'2026-11-24'},
 {id:'lead_other_05',tenant_id:7,business_name:'Other Manager',phone:'3055558333',status:'Lead',assigned_to:'manager_002',follow_up:'2026-11-19'},
 {id:'lead_bad_0006',tenant_id:7,business_name:'Broken Date',phone:'',status:'Lead',assigned_to:'manager_001',follow_up:'not-a-date'}
];
const actor={id:'manager_001',role:'account_manager',active:true};
const manager=planActions({tenantId:7,actor,rows,today:now,limit:25});
assert.equal(manager.ok,true);
assert.equal(manager.readOnly,true);
assert.equal(manager.requiresAi,false);
assert.equal(manager.messagesSent,0);
assert.equal(manager.actions.every(a=>a.accountId!=='lead_new_0003'&&a.accountId!=='lead_other_05'),true);
assert.equal(manager.actions.find(a=>a.accountId==='lead_due_0001').code,'FOLLOW_UP_DUE');
assert.equal(manager.actions.find(a=>a.accountId==='lead_block_002').code,'CONTACT_RESTRICTION_REVIEW');
assert.equal(manager.actions.find(a=>a.accountId==='lead_bad_0006').code,'FOLLOW_UP_DATE_REVIEW');
assert.equal(manager.actions.find(a=>a.accountId==='lead_future_4').code,'FOLLOW_UP_UPCOMING');
assert.equal(manager.actions.some(a=>a.code==='ASSIGN_MANAGER'),false);
assert.equal(manager.actions.every(a=>/^[\w.:-]+$/.test(a.accountId)),true);
assert.equal(JSON.stringify(manager).includes('305555'),false,'no phone contact values in action response');
assert.deepEqual(planActions({tenantId:7,actor,rows,today:now,limit:25}),manager,'stable deterministic output');
const owner=planActions({tenantId:7,actor:{id:'owner_001',role:'owner',active:true},rows,today:now});
assert.equal(owner.actions.find(a=>a.code==='UNASSIGNED_QUEUE_REVIEW').batchCount,1);
assert.equal(owner.actions.find(a=>a.accountId==='lead_other_05').code,'FOLLOW_UP_DUE');
assert.equal(owner.actions.length,6);
const limited=planActions({tenantId:7,actor,rows,today:now,limit:2});
assert.equal(limited.actions.length,2);
assert.equal(limited.total,4);
for(const fail of [
 {tenantId:0,actor,rows,today:now},
 {tenantId:7,actor:{id:'x',role:'lead_researcher'},rows,today:now},
 {tenantId:7,actor:{id:'x',role:'owner',active:false},rows,today:now},
 {tenantId:7,actor,rows:[...rows,{...rows[0],tenant_id:999}],today:now},
 {tenantId:7,actor,rows:null,today:now}
])assert.throws(()=>planActions(fail));
assert.equal(planActions({tenantId:7,actor,rows:[],today:now}).total,0);
// The sealed owner shell must keep its fixed CSS/JS tag counts. The existing
// focus loader attaches new assets only after the owner nav is present.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const file=n=>fs.readFileSync(path.join(root,n),'utf8');
for(const name of ['index.html','sbc-account-manager-v1.html','sbc-command-center-focus-v1.js','sbc-free-actions-v1.js','sbc-free-actions-v1.css']){
 assert.equal(file('public/'+name),file('browser_public/'+name),'published/browser mirror mismatch: '+name);
}
const index=file('public/index.html');
assert(!index.includes('<script defer src="/sbc-free-actions-v1.js'),'do not expand sealed owner bundle script counts');
assert(!index.includes('<link rel="stylesheet" href="/sbc-free-actions-v1.css'),'do not expand sealed owner bundle CSS count');
const bootstrap=file('public/sbc-command-center-focus-v1.js');
assert(bootstrap.includes("actionScript.src='/sbc-free-actions-v1.js?v=1'"));
assert(bootstrap.includes("actionStyle.href='/sbc-free-actions-v1.css?v=1'"));
const amHtml=file('public/sbc-account-manager-v1.html');
assert(amHtml.includes('src="/sbc-free-actions-v1.js?v=1"'));
assert(amHtml.includes('href="/sbc-free-actions-v1.css?v=1"'));
const css=file('public/sbc-free-actions-v1.css');
assert(css.includes('prefers-reduced-motion:reduce'));
assert(css.includes(':focus-visible'));
assert(!/https?:\/\//i.test(css),'all motion styles must be self-hosted');

// Automatic CRM-commit -> next-action refresh must be strictly read-only,
// emitted only AFTER durable server confirmation. No polling or paid AI.
const managerJs=file('public/sbc-account-manager-v1.js');
const helper=managerJs.slice(managerJs.indexOf(' function finishQuickOutcome('),managerJs.indexOf(' let spanishHandoffBusy='));
const spanish=managerJs.slice(managerJs.indexOf(' async function reportSpanishBarrier('),managerJs.indexOf(' async function submitQuickOutcome('));
const outcome=managerJs.slice(managerJs.indexOf(' async function submitQuickOutcome('),managerJs.indexOf(' function amWorkspaceModel('));
const event="document.dispatchEvent(new Event('sbc:crm-committed'))";
for(const [body,guard,call] of [[outcome,"if(!res.ok||data.ok!==true||data.durable!==true)","finishQuickOutcome(account,form,status,receipt)"],[spanish,"if(!res.ok||d.ok!==true||d.durable!==true)","finishQuickOutcome(account,form,status,"]]){
 const confirmed=body.indexOf(guard),finished=body.indexOf(call),caught=body.indexOf('}catch',finished);
 assert(confirmed>=0&&finished>confirmed&&caught>finished,'only durable account outcomes may signal a CRM refresh');
 assert(!body.slice(caught).includes('finishQuickOutcome('),'failed saves must not signal a confirmed outcome');
 assert(!body.includes(event),'use the shared confirmed-outcome helper');
}
assert(helper.indexOf("status.dataset.saved='yes'")>=0&&helper.indexOf(event)>helper.indexOf("status.dataset.saved='yes'"),'refresh must follow the confirmed receipt');
assert(helper.indexOf(event)<helper.indexOf('void loadAccountHistoryV5(id)')&&helper.indexOf(event)>=0,'update next actions immediately after durable CRM commit');
assert.equal(managerJs.split(event).length,2,'one shared CRM commit event emitter');
const trace=[],form={dataset:{saving:'yes'},reset(){trace.push('reset')}},status={dataset:{}},state={selected:'a'};
const finish=new Function('state','setQuickSaving','updateQuickForm','renderAccountGrid','renderProfessionalWorkspace','document','window','loadAccountHistoryV5','Event','replenishQualifiedQueue',"let pendingQuick={};const draftStore=()=>({remove(id){if(id!==\'a\')throw Error(\'wrong draft\');}});"+helper+';return finishQuickOutcome;')(state,(f)=>{f.dataset.saving='';},()=>{},()=>{},()=>{},{dispatchEvent(){trace.push('commit')}},{SBCCallCommand:{saved(id){assert.equal(form.dataset.saving,'');assert.equal(status.dataset.saved,'yes');trace.push('saved:'+id);}}},()=>trace.push('history'),class{},()=>trace.push('replenish'));
finish({id:'foreign'},form,status,'Saved');assert.deepEqual(trace,[]);
finish({id:'a'},form,status,'Saved');assert.deepEqual(trace,['reset','commit','saved:a','replenish','history']);
const boardScript=file('public/sbc-free-actions-v1.js');
assert(boardScript.includes("document.addEventListener('sbc:crm-committed'"),'read-only action panel must listen for committed CRM changes');
assert(boardScript.includes("document.addEventListener('visibilitychange'"),'returning to a workspace must refresh stale priorities');
assert(boardScript.includes('refreshPending'),'an update during an in-flight read must not be lost');
assert(!/setInterval\s*\(/.test(boardScript),'no perpetual polling or extra hosting workload');
assert(!/openai|anthropic|api\.openai/i.test(boardScript),'never call paid AI from action panel');

const handlers=new Map(),queries=[];
const app={get:(p,...args)=>handlers.set(p,args.at(-1))};
const users=[{id:'manager_001',role:'account_manager',tenantId:7,active:true}];
let unavailable=false;
register(app,{auth:()=>{},tenantForRead:()=>7,getContext:()=>({
 db:{users},
 mysqlPool:{query:async(sql,args)=>{if(unavailable)throw Error('MYSQL_UNAVAILABLE');assert.match(sql,/^SELECT /);queries.push({sql,args});return [rows.filter(r=>!sql.includes('assigned_to=?')||r.assigned_to===args[1])];}}
})});
const route=handlers.get('/api/sbc/free-actions/today');assert.equal(typeof route,'function');
function res(){return {code:200,headers:{},setHeader(k,v){this.headers[k]=v;return this},status(n){this.code=n;return this},json(x){this.body=x;return this}}}
(async()=>{
 let reply=res();await route({user:{id:'manager_001',role:'account_manager',active:true},query:{limit:'10'}},reply);
 assert.equal(reply.code,200);assert.equal(reply.headers['Cache-Control'],'no-store');
 assert.equal(reply.body.total,4);
 assert.equal(queries[0].args[0],7);assert.equal(queries[0].args[1],'manager_001');
 assert.match(queries[0].sql,/assigned_to=\?/);
 reply=res();await route({user:{id:'owner_001',role:'owner',active:true},query:{}},reply);
 assert.equal(reply.code,200);assert.equal(reply.body.total,6);
 reply=res();await route({user:{id:'researcher',role:'lead_researcher'},query:{}},reply);
 assert.equal(reply.code,403);
 unavailable=true;reply=res();await route({user:{id:'owner_001',role:'owner',active:true},query:{}},reply);
 assert.equal(reply.code,503,'backend outage is NOT zero work');
 assert.equal(reply.body.ok,false);
 console.log('[SUPER SBC NO-PAID-AI] PASS: owner/manager scoped rules, no contact, no writes, predictable next actions, fail closed');
})().catch(e=>{console.error(e.stack||e);process.exitCode=1});

;(()=>{
 const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const root=path.resolve(__dirname,'..'),css=fs.readFileSync(path.join(root,"public/sbc-free-actions-v1.css"),'utf8');
 const start='/* SBC DESIGN CONTRACT V1 BEGIN */',end='/* SBC DESIGN CONTRACT V1 END */';
 assert.equal(css.split(start).length,2,'exactly one shared workspace design contract');
 assert.equal(css.split(end).length,2,'exactly one end marker');
 const shared=css.slice(css.indexOf(start),css.indexOf(end)+end.length);
 const canonical=fs.readFileSync(path.join(root,'design-system/workspace-v1.css'),'utf8').trim();
 assert.equal(shared,canonical,'the delivered styles must contain the exact checked-in shared contract');
 for(const token of ['--sbc-ds-space-4','--sbc-ds-touch','--sbc-ds-radius-panel','--sbc-ds-type-title','--sbc-ds-focus-ring','--sbc-ds-motion'])assert(shared.includes(token),token);
 assert(shared.includes('prefers-reduced-motion:reduce'));assert(shared.includes('forced-colors:active'));assert(shared.includes('aria-pressed=true'));
 assert(shared.includes('.sbc-actions-board'));assert(shared.includes('#officeBoxDailyFocus'));
 assert.equal(css,fs.readFileSync(path.join(root,'browser_public/sbc-free-actions-v1.css'),'utf8'),'deployed mirrors must match');
 console.log('SBC SHARED DESIGN V1 PASS',crypto.createHash('sha256').update(shared).digest('hex'));
})();
