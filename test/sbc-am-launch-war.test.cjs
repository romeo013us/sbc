'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/sbc-account-manager-v1.js'),'utf8');
function socialFixture(){
 const state={portfolioStatus:'verified',role:'account_manager',accounts:[{id:'a'},{id:'b'}],channels:[],posts:[]};
 const nodes={socialCustomer:{value:'a'},socialChannel:{innerHTML:''},socialList:{innerHTML:''},sbcAmSocialReview:{hidden:false},sbcAmSocialReviewSubmit:{disabled:false},sbcAmSocialReadiness:{textContent:''}};
 const pending=[];const api=route=>new Promise((resolve,reject)=>pending.push({route,resolve,reject}));
 const start=source.indexOf(' function renderSocialReview()'),end=source.indexOf(' async function action(',start);
 assert(start>=0&&end>start);
 const helperStart=source.indexOf(' const isSpanishLanguage='),helperEnd=source.indexOf('\n function apexPage',helperStart);
 assert(helperStart>=0&&helperEnd>helperStart,'Spanish visibility helpers must be available in the isolated social workspace');
  const social=new Function('state','$','api','escapeHtml',source.slice(helperStart,helperEnd)+';let socialRead=0;'+source.slice(start,end)+';return socialLoad')(state,id=>nodes[id],api,String);
 return {state,nodes,pending,social};
}
test('a slow previous customer response cannot overwrite the selected customer social workspace',async()=>{
 const f=socialFixture(),a=f.social();f.nodes.socialCustomer.value='b';const b=f.social();
 f.pending[2].resolve([{id:'b-channel',platform:'Facebook',providerAccountId:'b',status:'ACTIVE'}]);f.pending[3].resolve([]);await b;
 f.pending[0].resolve([{id:'a-channel',platform:'Facebook',providerAccountId:'a',status:'ACTIVE'}]);f.pending[1].resolve([]);await a;
 assert.equal(f.state.channels[0].id,'b-channel');assert(!f.nodes.socialChannel.innerHTML.includes('a-channel'));
});
test('a response after portfolio revocation cannot restore customer social data',async()=>{
 const f=socialFixture(),a=f.social();f.state.portfolioStatus='unavailable';f.state.role='';
 f.pending[0].resolve([{id:'a-channel'}]);f.pending[1].resolve([]);await a;
 assert.deepEqual(f.state.channels,[]);assert.equal(f.nodes.socialChannel.innerHTML,'');
});
test('refresh is blocked during calls and concurrent refreshes share one workspace read',async()=>{
 const start=source.indexOf('async function load(){'),end=source.indexOf('async function loadWorkspace(){',start);
 assert(start>=0&&end>start,'refresh must have an independently tested entry guard');
 let busy=true,reads=0,release,notice='',draftPreserved=true;
 const load=new Function('window','message','loadWorkspace','state','preserveQuickDraft','let workspaceLoad=null,workspaceRetryAt=0;'+source.slice(start,end)+';return load')({SBCCallCommandLiveV3:{isBusy:()=>busy}},s=>notice=s,()=>{reads++;return new Promise(resolve=>release=resolve)},{portfolioStatus:'verified'},()=>draftPreserved);
 await load();assert.equal(reads,0);assert.match(notice,/active call/i);
 busy=false;draftPreserved=false;await load();assert.equal(reads,0);assert.match(notice,/saving the current outcome/i);draftPreserved=true;const a=load(),b=load();assert.equal(reads,1);release();await Promise.all([a,b]);const c=load();assert.equal(reads,2);release();await c;
});
test('published workstation source mirror is identical',()=>assert.equal(source,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-manager-v1.js'),'utf8')));

const phoneSource=fs.readFileSync(path.join(__dirname,'../public/sbc-call-command-live-v3.js'),'utf8');
function phoneFixture({getUserMedia=async()=>({getAudioTracks:()=>[{readyState:'live',enabled:true}],getTracks:()=>[{stop(){}}]})}={}){
 const nodes=new Map(),pending=[],devices=[];
 function node(){return {dataset:{},hidden:false,disabled:false,textContent:'',innerHTML:'',appendChild(){},replaceChildren(){},remove(){},querySelector(){return null},addEventListener(){},querySelectorAll(){return []}};}
 const host=node(),root=node();nodes.set('sbcCallCommandLiveV3',host);nodes.set('sbcCallCommandV1',root);
 for(const id of ['sbcCcV3Status','sbcCcV3Call','sbcCcV3End','sbcCcV3Mute','sbcCcV3Timer','sbcCcV3Pill','sbcCcV3HistoryRows'])nodes.set(id,node());
 const W={isSecureContext:true,navigator:{mediaDevices:{getUserMedia}},crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000001'},document:{getElementById:id=>nodes.get(id)||null,removeEventListener(){}},
 fetch:async(url)=>{if(url.endsWith('/call-start'))return new Promise(resolve=>pending.push(data=>resolve({ok:true,json:async()=>data})));return {ok:true,json:async()=>({ok:true,liveCallAvailable:true,history:[]})}},
 Twilio:{Device:class {constructor(token){this.token=token;devices.push(this)}async connect(){this.connected=true;return {disconnect(){},on(){}}}destroy(){this.destroyed=true}}}};
 const mod={exports:{}};
 const exportContract='return Object.freeze({open,openManual,close,isBusy,render,statusText,readableReason,checkMicrophone});';
 assert(phoneSource.includes(exportContract),'phone fixture must instrument the actual exported console contract');
 const instrumented=phoneSource.replace(exportContract,'return Object.freeze({open,openManual,close,isBusy,render,statusText,readableReason,checkMicrophone,start,end,refresh});');
 new Function('window','module','setInterval','clearInterval',instrumented)(W,mod,()=>1,()=>{});
 const dialer=mod.exports;dialer.open({account:{id:'a'},role:'account_manager'});
 return {dialer,pending,devices,nodes};
}
async function flushMicrotasks(){for(let i=0;i<8;i++)await Promise.resolve();}
test('cancel while server authorization is pending does not instantiate a Twilio device',async()=>{
 const f=phoneFixture();await f.dialer.refresh();const attempt=f.dialer.start();await flushMicrotasks();
 assert.equal(f.pending.length,1);f.dialer.end();f.pending[0]({ok:true,token:'old-token',attemptId:'old'});
 await attempt;assert.equal(f.devices.length,0);assert.equal(f.dialer.isBusy(),false);
});
test('old authorization response cannot interrupt a subsequent call',async()=>{
 const f=phoneFixture();await f.dialer.refresh();const old=f.dialer.start();await flushMicrotasks();f.dialer.end();await f.dialer.refresh();
 const fresh=f.dialer.start();await flushMicrotasks();assert.equal(f.pending.length,2);
 f.pending[1]({ok:true,token:'new-token',attemptId:'new'});await fresh;assert.equal(f.dialer.isBusy(),true);
 f.pending[0]({ok:true,token:'old-token',attemptId:'old'});await old;
 assert.equal(f.devices.length,1);assert.equal(f.devices[0].token,'new-token');assert.equal(f.devices[0].destroyed,undefined);assert.equal(f.dialer.isBusy(),true);f.dialer.end();
});
test('cancel during microphone permission never requests authorization and releases late tracks',async()=>{
 let allow,stopped=0;
 const f=phoneFixture({getUserMedia:()=>new Promise(resolve=>{allow=resolve})});
 await f.dialer.refresh();const attempt=f.dialer.start();
 assert.equal(f.pending.length,0);assert.equal(f.dialer.isBusy(),true);
 f.dialer.end();allow({getAudioTracks:()=>[{readyState:'live',enabled:true}],getTracks:()=>[{stop(){stopped++}}]});
 await attempt;assert.equal(stopped,1);assert.equal(f.pending.length,0);assert.equal(f.devices.length,0);assert.equal(f.dialer.isBusy(),false);
});
test('denied microphone never requests authorization or starts Twilio',async()=>{
 const f=phoneFixture({getUserMedia:async()=>{throw Object.assign(Error('denied'),{name:'NotAllowedError'})}});
 await f.dialer.refresh();await f.dialer.start();
 assert.equal(f.pending.length,0);assert.equal(f.devices.length,0);assert.equal(f.dialer.isBusy(),false);
 assert.match(f.nodes.get('sbcCcV3Status').textContent,/Microphone permission denied/);
});
test('phone console mirrors match',()=>assert.equal(phoneSource,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-call-command-live-v3.js'),'utf8')));

test('workspace refresh respects rate-limit cooldown without issuing another read',async()=>{
 const start=source.indexOf('async function load(){'),end=source.indexOf('async function loadWorkspace(){',start);
 let now=1000,reads=0,notice='';
 const load=new Function('window','message','loadWorkspace','state','preserveQuickDraft','Date','let workspaceLoad=null,workspaceRetryAt=61000;'+source.slice(start,end)+';return load')({SBCCallCommandLiveV3:{isBusy:()=>false}},s=>notice=s,async()=>{reads++},{portfolioStatus:'verified'},()=>true,{now:()=>now});
 await load();assert.equal(reads,0);assert.match(notice,/temporarily rate limited/i);
 now=61000;await load();assert.equal(reads,1);
});
,'api','escapeHtml',source.slice(helperStart,helperEnd)+';let socialRead=0;'+source.slice(start,end)+';return socialLoad')(state,id=>nodes[id],api,String);
 return {state,nodes,pending,social};
}
test('a slow previous customer response cannot overwrite the selected customer social workspace',async()=>{
 const f=socialFixture(),a=f.social();f.nodes.socialCustomer.value='b';const b=f.social();
 f.pending[2].resolve([{id:'b-channel',platform:'Facebook',providerAccountId:'b',status:'ACTIVE'}]);f.pending[3].resolve([]);await b;
 f.pending[0].resolve([{id:'a-channel',platform:'Facebook',providerAccountId:'a',status:'ACTIVE'}]);f.pending[1].resolve([]);await a;
 assert.equal(f.state.channels[0].id,'b-channel');assert(!f.nodes.socialChannel.innerHTML.includes('a-channel'));
});
test('a response after portfolio revocation cannot restore customer social data',async()=>{
 const f=socialFixture(),a=f.social();f.state.portfolioStatus='unavailable';f.state.role='';
 f.pending[0].resolve([{id:'a-channel'}]);f.pending[1].resolve([]);await a;
 assert.deepEqual(f.state.channels,[]);assert.equal(f.nodes.socialChannel.innerHTML,'');
});
test('refresh is blocked during calls and concurrent refreshes share one workspace read',async()=>{
 const start=source.indexOf('async function load(){'),end=source.indexOf('async function loadWorkspace(){',start);
 assert(start>=0&&end>start,'refresh must have an independently tested entry guard');
 let busy=true,reads=0,release,notice='',draftPreserved=true;
 const load=new Function('window','message','loadWorkspace','state','preserveQuickDraft','let workspaceLoad=null,workspaceRetryAt=0;'+source.slice(start,end)+';return load')({SBCCallCommandLiveV3:{isBusy:()=>busy}},s=>notice=s,()=>{reads++;return new Promise(resolve=>release=resolve)},{portfolioStatus:'verified'},()=>draftPreserved);
 await load();assert.equal(reads,0);assert.match(notice,/active call/i);
 busy=false;draftPreserved=false;await load();assert.equal(reads,0);assert.match(notice,/saving the current outcome/i);draftPreserved=true;const a=load(),b=load();assert.equal(reads,1);release();await Promise.all([a,b]);const c=load();assert.equal(reads,2);release();await c;
});
test('published workstation source mirror is identical',()=>assert.equal(source,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-manager-v1.js'),'utf8')));

const phoneSource=fs.readFileSync(path.join(__dirname,'../public/sbc-call-command-live-v3.js'),'utf8');
function phoneFixture({getUserMedia=async()=>({getAudioTracks:()=>[{readyState:'live',enabled:true}],getTracks:()=>[{stop(){}}]})}={}){
 const nodes=new Map(),pending=[],devices=[];
 function node(){return {dataset:{},hidden:false,disabled:false,textContent:'',innerHTML:'',appendChild(){},replaceChildren(){},remove(){},querySelector(){return null},addEventListener(){},querySelectorAll(){return []}};}
 const host=node(),root=node();nodes.set('sbcCallCommandLiveV3',host);nodes.set('sbcCallCommandV1',root);
 for(const id of ['sbcCcV3Status','sbcCcV3Call','sbcCcV3End','sbcCcV3Mute','sbcCcV3Timer','sbcCcV3Pill','sbcCcV3HistoryRows'])nodes.set(id,node());
 const W={isSecureContext:true,navigator:{mediaDevices:{getUserMedia}},crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000001'},document:{getElementById:id=>nodes.get(id)||null,removeEventListener(){}},
 fetch:async(url)=>{if(url.endsWith('/call-start'))return new Promise(resolve=>pending.push(data=>resolve({ok:true,json:async()=>data})));return {ok:true,json:async()=>({ok:true,liveCallAvailable:true,history:[]})}},
 Twilio:{Device:class {constructor(token){this.token=token;devices.push(this)}async connect(){this.connected=true;return {disconnect(){},on(){}}}destroy(){this.destroyed=true}}}};
 const mod={exports:{}};
 const exportContract='return Object.freeze({open,openManual,close,isBusy,render,statusText,readableReason,checkMicrophone});';
 assert(phoneSource.includes(exportContract),'phone fixture must instrument the actual exported console contract');
 const instrumented=phoneSource.replace(exportContract,'return Object.freeze({open,openManual,close,isBusy,render,statusText,readableReason,checkMicrophone,start,end,refresh});');
 new Function('window','module','setInterval','clearInterval',instrumented)(W,mod,()=>1,()=>{});
 const dialer=mod.exports;dialer.open({account:{id:'a'},role:'account_manager'});
 return {dialer,pending,devices,nodes};
}
async function flushMicrotasks(){for(let i=0;i<8;i++)await Promise.resolve();}
test('cancel while server authorization is pending does not instantiate a Twilio device',async()=>{
 const f=phoneFixture();await f.dialer.refresh();const attempt=f.dialer.start();await flushMicrotasks();
 assert.equal(f.pending.length,1);f.dialer.end();f.pending[0]({ok:true,token:'old-token',attemptId:'old'});
 await attempt;assert.equal(f.devices.length,0);assert.equal(f.dialer.isBusy(),false);
});
test('old authorization response cannot interrupt a subsequent call',async()=>{
 const f=phoneFixture();await f.dialer.refresh();const old=f.dialer.start();await flushMicrotasks();f.dialer.end();await f.dialer.refresh();
 const fresh=f.dialer.start();await flushMicrotasks();assert.equal(f.pending.length,2);
 f.pending[1]({ok:true,token:'new-token',attemptId:'new'});await fresh;assert.equal(f.dialer.isBusy(),true);
 f.pending[0]({ok:true,token:'old-token',attemptId:'old'});await old;
 assert.equal(f.devices.length,1);assert.equal(f.devices[0].token,'new-token');assert.equal(f.devices[0].destroyed,undefined);assert.equal(f.dialer.isBusy(),true);f.dialer.end();
});
test('cancel during microphone permission never requests authorization and releases late tracks',async()=>{
 let allow,stopped=0;
 const f=phoneFixture({getUserMedia:()=>new Promise(resolve=>{allow=resolve})});
 await f.dialer.refresh();const attempt=f.dialer.start();
 assert.equal(f.pending.length,0);assert.equal(f.dialer.isBusy(),true);
 f.dialer.end();allow({getAudioTracks:()=>[{readyState:'live',enabled:true}],getTracks:()=>[{stop(){stopped++}}]});
 await attempt;assert.equal(stopped,1);assert.equal(f.pending.length,0);assert.equal(f.devices.length,0);assert.equal(f.dialer.isBusy(),false);
});
test('denied microphone never requests authorization or starts Twilio',async()=>{
 const f=phoneFixture({getUserMedia:async()=>{throw Object.assign(Error('denied'),{name:'NotAllowedError'})}});
 await f.dialer.refresh();await f.dialer.start();
 assert.equal(f.pending.length,0);assert.equal(f.devices.length,0);assert.equal(f.dialer.isBusy(),false);
 assert.match(f.nodes.get('sbcCcV3Status').textContent,/Microphone permission denied/);
});
test('phone console mirrors match',()=>assert.equal(phoneSource,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-call-command-live-v3.js'),'utf8')));

test('workspace refresh respects rate-limit cooldown without issuing another read',async()=>{
 const start=source.indexOf('async function load(){'),end=source.indexOf('async function loadWorkspace(){',start);
 let now=1000,reads=0,notice='';
 const load=new Function('window','message','loadWorkspace','state','preserveQuickDraft','Date','let workspaceLoad=null,workspaceRetryAt=61000;'+source.slice(start,end)+';return load')({SBCCallCommandLiveV3:{isBusy:()=>false}},s=>notice=s,async()=>{reads++},{portfolioStatus:'verified'},()=>true,{now:()=>now});
 await load();assert.equal(reads,0);assert.match(notice,/temporarily rate limited/i);
 now=61000;await load();assert.equal(reads,1);
});
