'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/sbc-account-manager-v1.js'),'utf8');
function socialFixture(){
 const state={portfolioStatus:'verified',role:'account_manager',accounts:[{id:'a'},{id:'b'}],channels:[],posts:[]};
 const nodes={socialCustomer:{value:'a'},socialChannel:{innerHTML:''},socialList:{innerHTML:''}};
 const pending=[];const api=route=>new Promise((resolve,reject)=>pending.push({route,resolve,reject}));
 const start=source.indexOf(' async function socialLoad()'),end=source.indexOf(' async function action(',start);
 assert(start>=0&&end>start);
 const social=new Function('state','$','api','escapeHtml','let socialRead=0;'+source.slice(start,end)+';return socialLoad')(state,id=>nodes[id],api,String);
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
 let busy=true,reads=0,release,notice='';
 const load=new Function('window','message','loadWorkspace','let workspaceLoad=null;'+source.slice(start,end)+';return load')({SBCCallCommandLiveV3:{isBusy:()=>busy}},s=>notice=s,()=>{reads++;return new Promise(resolve=>release=resolve)});
 await load();assert.equal(reads,0);assert.match(notice,/active call/i);
 busy=false;const a=load(),b=load();assert.equal(reads,1);release();await Promise.all([a,b]);const c=load();assert.equal(reads,2);release();await c;
});
test('published workstation source mirror is identical',()=>assert.equal(source,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-manager-v1.js'),'utf8')));
