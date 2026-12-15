'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'../public/sbc-master-control-theme-v56-25-3.js'),'utf8');
function fixture(){
 let now=0,calls=0,limited=false;
 const window={addEventListener(){}},document={querySelector(){return null},addEventListener(){}};
 const fetch=async url=>{calls++;const isSettings=url==='/api/settings';return {status:limited?429:200,ok:!limited,headers:{get:()=>limited?'90':null},text:async()=>JSON.stringify(limited?{error:'Rate limit'}:isSettings?{settings:{automationEnabled:true}}:{ok:true,recoveryRequired:false})};};
 vm.runInNewContext(code,{window,document,fetch,Date:{now:()=>now}});
 return {refresh:window.sbcRefreshMasterControl,calls:()=>calls,advance:ms=>now+=ms,limit:()=>limited=true};
}
test('concurrent master refreshes share one two-request flight',async()=>{const f=fixture();await Promise.all(Array.from({length:20},()=>f.refresh()));assert.equal(f.calls(),2);await f.refresh();assert.equal(f.calls(),2);f.advance(30001);await f.refresh();assert.equal(f.calls(),4);});
test('429 stays fail-closed and respects Retry-After on remount',async()=>{const f=fixture();f.limit();assert.equal(await f.refresh(),false);f.advance(60001);assert.equal(await f.refresh(),false);assert.equal(f.calls(),2);f.advance(30000);assert.equal(await f.refresh(),false);assert.equal(f.calls(),4);});

test('hidden or signed-out owner shell does not poll master status; foreground owner resumes',async()=>{
 const callbacks={},timers=[];let calls=0;
 const window={state:{me:null},addEventListener(n,f){callbacks[n]=f}};
 const document={visibilityState:'hidden',querySelector:()=>null,addEventListener(n,f){callbacks[n]=f},body:{dataset:{}}};
 const fetch=async url=>{calls++;return {status:200,ok:true,headers:{get:()=>null},text:async()=>JSON.stringify(url==='/api/settings'?{ok:true,settings:{automationEnabled:true}}:{ok:true,recoveryRequired:false,recoveryEvaluated:true,writerLeaseReady:true,productionReady:true,database:'connected'})}};
 vm.runInNewContext(code,{window,document,fetch,localStorage:{getItem:()=>null,setItem(){}},setTimeout(){},setInterval(f,ms){timers.push({f,ms})},Date:{now:()=>0}});
 callbacks.DOMContentLoaded();const poll=timers.find(x=>x.ms===30000);assert(poll);await poll.f();assert.equal(calls,0);
 window.state.me={role:'owner'};await poll.f();assert.equal(calls,0);
 document.visibilityState='visible';await callbacks.visibilitychange();assert.equal(calls,2);
});
test('Agent OS performs no automatic read in focus mode or hidden tabs; full mode remains available',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../public/sbc-agent-os-v56-25-3.js'),'utf8'),timers=[],callbacks={};let calls=0;
 const window={state:{me:{role:'owner'}},addEventListener(n,f){callbacks[n]=f}};
 const document={visibilityState:'visible',documentElement:{dataset:{sbcFocusMode:'focus'}},querySelector:()=>null,addEventListener(n,f){callbacks[n]=f}};
 const fetch=async()=>{calls++;return {ok:true,status:200,text:async()=>'{"metrics":{}}'}};
 vm.runInNewContext(source,{window,document,fetch,AbortController,setTimeout(){},clearTimeout(){},setInterval(f,ms){timers.push({f,ms})}});
 const poll=timers.find(x=>x.ms===60000);assert(poll);
 await poll.f();assert.equal(calls,0);
 document.documentElement.dataset.sbcFocusMode='all';document.visibilityState='hidden';await poll.f();assert.equal(calls,0);
 document.visibilityState='visible';await poll.f();assert.equal(calls,1);
 window.state.me=null;await poll.f();assert.equal(calls,1);
});
