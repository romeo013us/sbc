'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {defaultMarketRefresh,createMarketRefreshWorker,createDurableMarketCycle}=require('../enterprise/sbc-market-intelligence.cjs');
const {createReceiptRefresh}=require('../routes/sbc-marketing-receipts.cjs');
const root=path.resolve(__dirname,'..'),time=Date.parse('2026-11-29T23:00:00Z');
function timers(){let next=0;const jobs=new Map();return {schedule(fn,delay){const id=++next;jobs.set(id,{fn,delay});return id;},cancel:id=>jobs.delete(id),jobs,async tick(){const [id,job]=jobs.entries().next().value;jobs.delete(id);await job.fn();return job.delay;}};}
test('unattended public refresh defaults on only for production writer wiring and supports explicit opt-out',()=>{
 const env={NODE_ENV:'production',SBC_RUNTIME_ROLE:'writer'};
 assert.equal(defaultMarketRefresh(env,()=>true),true);
 assert.equal(defaultMarketRefresh({...env,SBC_MARKET_BACKGROUND_REFRESH:'false'},()=>true),false);
 assert.equal(defaultMarketRefresh({...env,SBC_RUNTIME_ROLE:'readonly',SBC_MARKET_BACKGROUND_REFRESH:'true'},()=>true),false);
 assert.equal(defaultMarketRefresh({...env,NODE_ENV:'test'},()=>true),false);
 assert.equal(defaultMarketRefresh(env,null),false);
});
test('missing evidence schema permits only labeled public cache warming; no DDL or false persistence',async()=>{
 let reads=0,writes=0,allowed=true;
 const t=timers(),cx={query:async({sql})=>{if(sql.includes('GET_LOCK'))return [[{acquired:1}]];if(sql.includes('RELEASE_LOCK'))return [[{released:1}]];if(!/^SELECT/.test(sql))writes++;throw Object.assign(Error('missing'),{code:'ER_NO_SUCH_TABLE'});},release(){},destroy(){}};
 const read=async()=>{reads++;return {status:'available'};};
 const cycle=createDurableMarketCycle({getPool:()=>({getConnection:async()=>cx}),canWrite:()=>allowed,readNational:read,readRadar:read,clock:()=>time});
 const w=createMarketRefreshWorker({readNational:read,readRadar:read,clock:()=>time,schedule:t.schedule,cancel:t.cancel,durableCycle:cycle,canWarmPublicCache:()=>allowed});
 w.start();await t.tick();assert.equal(reads,2);assert.equal(writes,0);assert.equal(w.status().lastOutcome,'storage_unavailable');assert.equal(w.status().lastCacheOutcome,'available');assert.equal(w.status().lastPersistedAt,null);assert.equal(w.status().lastCacheRefreshAt,new Date(time).toISOString());
 allowed=false;await t.tick();assert.equal(reads,2);assert.equal(w.status().lastOutcome,'writer_unavailable');w.stop();assert.equal(t.jobs.size,0);
});
test('receipt refresh runs unattended, reconciles only existing provider IDs, respects writer loss and never publishes',async()=>{
 let allowed=true;const t=timers(),days=[],saved=[];
 const w=createReceiptRefresh({read:async day=>{days.push(day);return {day,channels:[{platform:'facebook',status:'READ_BACK',receipts:[{id:'p1'}]}]};},getPool:()=>({}),canWrite:()=>allowed,tenant:1,reconcile:async(pool,tenant,report,gate)=>{assert.equal(gate(),true);saved.push([tenant,report.day]);},clock:()=>time,schedule:t.schedule,cancel:t.cancel});
 w.start();w.start();await t.tick();assert.deepEqual(days,['2026-11-29','2026-11-28']);assert.equal(saved.length,2);assert.equal(w.status().lastOutcome,'readback_completed');assert.equal(w.status().lastCompletedAt,new Date(time).toISOString());assert.equal([...t.jobs.values()][0].delay,14400000);
 allowed=false;await t.tick();assert.equal(days.length,2);assert.equal(w.status().lastOutcome,'writer_unavailable');w.stop();assert.equal(t.jobs.size,0);
});
test('automatic market refresh protects hidden views, focused controls and open details',()=>{
 const source=fs.readFileSync(path.join(root,'public/sbc-market-intelligence.js'),'utf8');
 const start=source.indexOf('function mayAutoRefresh('),end=source.indexOf('\n  function mount(',start);assert(start>=0&&end>start);
 const can=vm.runInNewContext(source.slice(start,end)+'\nmayAutoRefresh');
 const view={isConnected:true,closest:()=>null,contains:()=>false,querySelector:()=>null};
 assert.equal(can(view,{hidden:false},true),true);assert.equal(can(view,{hidden:true},true),false);assert.equal(can(view,{hidden:false},false),false);
 assert.equal(can({...view,closest:()=>({})},{hidden:false},true),false);assert.equal(can({...view,contains:()=>true},{hidden:false,activeElement:{}},true),false);assert.equal(can({...view,querySelector:()=>({})},{hidden:false},true),false);
 assert.equal(source,fs.readFileSync(path.join(root,'browser_public/sbc-market-intelligence.js'),'utf8'));
});
test('missing content table no longer blocks independent provider analytics',()=>{
 const stage=require('../scripts/v66-stage-market-intelligence.cjs');
 const source=fs.readFileSync(path.join(root,'server.js'),'utf8'),staged=stage.patchServer(source);
 assert.equal(stage.patchServer(staged),staged);
 const start=staged.indexOf("app.get('/api/marketing/analytics'"),end=staged.indexOf('\nasync function sbcProcessDueMarketingPosts',start);const route=staged.slice(start,end);
 assert.match(route,/contentStorage/);assert.match(route,/ER_NO_SUCH_TABLE/);assert.match(route,/rows===null\?null:/);new vm.Script(staged);
});
test('marketing tab polling pauses for editing, hidden views and non-owner sessions',()=>{
 const source=fs.readFileSync(path.join(root,'public/sbc-v6567-marketing-hub.js'),'utf8'),start=source.indexOf('function mayAutoRefreshHub('),end=source.indexOf('\nasync function refreshVisibleHub(',start);assert(start>=0&&end>start);
 const may=vm.runInNewContext(source.slice(start,end)+'\nmayAutoRefreshHub');const view={isConnected:true,hidden:false,querySelector:()=>null};
 assert.equal(may(view,{hidden:false},true,false),true);assert.equal(may(view,{hidden:false},true,true),false);assert.equal(may(view,{hidden:true},true,false),false);assert.equal(may(view,{hidden:false},false,false),false);assert.equal(may({...view,hidden:true},{hidden:false},true,false),false);assert.equal(may({...view,querySelector:()=>({})},{hidden:false},true,false),false);
 assert.equal(source,fs.readFileSync(path.join(root,'browser_public/sbc-v6567-marketing-hub.js'),'utf8'));
});

test('confirmed receipt operations resume polling without clearing newer unsaved edits',async()=>{
 const source=fs.readFileSync(path.join(root,'public/sbc-v6567-marketing-hub.js'),'utf8');
 function setup(fetch){
  const window={state:{me:{id:'owner',tenantId:1,role:'owner'}}};
  const sandbox={window,document:{readyState:'loading',addEventListener(){}},localStorage:{getItem(){return null},setItem(){}},fetch};
  vm.runInNewContext(source.replace(/\}\)\(\);\s*$/,"render=()=>{};state.activeTab='receipts';window.receiptTest={loadReceipts,saveReceipt,dirty(){return hubDirty},edit(){hubDirty=true;if(typeof hubEditRevision!=='undefined')hubEditRevision++;}};})();"),sandbox);
  return window.receiptTest;
 }
 const reply=(body,ok=true)=>({ok,json:async()=>body});
 const report={ok:true,channels:[],day:'2026-11-29'};
 const read=setup(async()=>reply(report));read.edit();await read.loadReceipts();assert.equal(read.dirty(),false,'confirmed date read resumes polling');
 const save=setup(async(url,opts)=>reply(opts.method==='POST'?{ok:true}:report));save.edit();await save.saveReceipt('',{});assert.equal(save.dirty(),false,'confirmed save resumes polling');
 const rejected=setup(async()=>reply({ok:false,error:'not saved'},false));rejected.edit();await rejected.saveReceipt('',{});assert.equal(rejected.dirty(),true,'failed save must not clear dirty state');
 let finish;const pending=setup(()=>new Promise(resolve=>{finish=resolve}));pending.edit();const action=pending.loadReceipts();pending.edit();finish(reply(report));await action;assert.equal(pending.dirty(),true,'later edit remains protected');
});

test('stale automatic receipts never overwrite a completed manual date selection or its polling cadence',async()=>{
 const source=fs.readFileSync(path.join(root,'public/sbc-v6567-marketing-hub.js'),'utf8');
 for(const reject of [false,true]){
  const requests=[],window={state:{me:{id:'owner',tenantId:1,role:'owner'}}};
  const sandbox={window,document:{readyState:'loading',hidden:false,addEventListener(){}},localStorage:{getItem(){return null},setItem(){}},AbortSignal,fetch(url){return new Promise((resolve,reject)=>requests.push({url,resolve,reject}));}};
  vm.runInNewContext(source.replace(/\}\)\(\);\s*$/,"render=()=>{};root={isConnected:true,hidden:false,querySelector(){return null}};state.activeTab='receipts';receiptDay='2026-11-29';window.receiptTest={refreshVisibleHub,select(day){hubDirty=true;hubEditRevision++;receiptDay=day;return loadReceipts();},current(){return {day:receiptDay,report:receiptReport,notice:state.notice,poll:hubLastPoll.receipts};}};})();"),sandbox);
  const api=window.receiptTest,reply=day=>({ok:true,json:async()=>({ok:true,day,channels:[]})});
  const pending=api.refreshVisibleHub();assert.equal(requests.length,1);
  const manual=api.select('2026-11-28');assert.equal(requests.length,2);
  requests[1].resolve(reply('2026-11-28'));await manual;
  const before=api.current();assert.equal(before.day,'2026-11-28');assert.equal(before.report.day,'2026-11-28');assert(before.poll);
  if(reject)requests[0].reject(Error('stale failure'));else requests[0].resolve(reply('2026-11-29'));
  await pending;const after=api.current();assert.equal(after.day,before.day);assert.equal(after.report,before.report);assert.equal(after.notice,before.notice);assert.equal(after.poll,before.poll);
 }
});
