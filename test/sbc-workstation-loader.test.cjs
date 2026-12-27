'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createLoader}=require('../public/sbc-workstation-loader-v1.js');
const manifest=Object.freeze({marketing:Object.freeze(['/market.js?v=1','/hub.js?v=1'])});
test('workstations load only after explicit activation, serially and once',async()=>{
 const requested=[],pending=[];
 const loader=createLoader(manifest,url=>new Promise((resolve,reject)=>{requested.push(url);pending.push({resolve,reject})}));
 assert.deepEqual(requested,[]);
 const a=loader('marketing'),b=loader('marketing');
 assert.equal(a,b);await Promise.resolve();assert.deepEqual(requested,['/market.js?v=1']);
 pending[0].resolve();await new Promise(r=>setImmediate(r));assert.deepEqual(requested,['/market.js?v=1','/hub.js?v=1']);
 pending[1].resolve();await Promise.all([a,b]);await loader('marketing');assert.equal(requested.length,2);
});
test('unknown keys and off-origin assets fail closed; retry resumes failed dependency',async()=>{
 const requested=[];let fail=true;
 const loader=createLoader(manifest,async url=>{requested.push(url);if(url.includes('hub')&&fail)throw Error('offline')});
 await assert.rejects(loader('__proto__'),/WORKSTATION_UNKNOWN/);
 await assert.rejects(loader('marketing'),/offline/);fail=false;await loader('marketing');
 assert.deepEqual(requested,['/market.js?v=1','/hub.js?v=1','/hub.js?v=1']);
 for(const url of ['https://example.invalid/a.js','//evil.invalid/a.js','/../x.js','/x.js?redirect=https://other.invalid','/x.js#x'])assert.throws(()=>createLoader({bad:[url]},async()=>{}),/WORKSTATION_ASSET_INVALID/);
});

test('both HTML mirrors load only the lightweight bootstrap at startup',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const root=path.resolve(__dirname,'..');
 for(const dir of ['public','browser_public']){
  const html=fs.readFileSync(path.join(root,dir,'index.html'),'utf8');
  const tags=[...html.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g)].map(m=>m[1]);
  assert.equal(tags.filter(t=>t.startsWith('/sbc-workstation-loader-v1.js?')).length,1);
  assert.ok(!tags.some(t=>/\/sbc-(?:market-intelligence|v6567-marketing-hub)\.js/.test(t)));
  assert.equal(tags.length,76);
  assert.ok(!tags.some(t=>/\/sbc-ai-(?:human-review-center|account-manager-workstation)-v1\.js/.test(t)),'owner AI panels must lazy-load, not count against startup budget');
  assert.match(html,/id="sbc-lazy-ai-owner-panels"/);
 }
});

test('browser bootstrap shows navigation without loading marketing, then opens after explicit activation',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const buttons=new Map(),assets=[],listeners={};let opens=0;
 const root={state:{me:{id:'owner',role:'owner'}},location:{hash:''},addEventListener:(name,fn)=>listeners[name]=fn};
 const nav={appendChild(b){buttons.set(b.id,b)}};
 const doc={readyState:'complete',getElementById:id=>buttons.get(id),querySelector:()=>nav,
  createElement:tag=>({tag,addEventListener(name,fn){this[name]=fn},setAttribute(){},removeAttribute(){},focus(){},remove(){}}),
  head:{appendChild(tag){assets.push(tag.src);if(tag.src.includes('marketing-hub'))root.SBCMarketingHub={open:()=>opens++};queueMicrotask(()=>tag.onload())}}
 };
 const timers=new Map();let seq=0;
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../public/sbc-workstation-loader-v1.js'),'utf8'),{window:root,document:doc,setInterval:fn=>{timers.set(++seq,fn);return seq},clearInterval:id=>timers.delete(id)});
 assert.deepEqual(assets,[]);assert.equal(opens,0);
 const button=buttons.get('sbcMarketingHubNav');assert.ok(button);
 root.state.me=null;button.click();await new Promise(r=>setImmediate(r));assert.deepEqual(assets,[]);
 root.state.me={id:'owner',role:'owner'};button.click();await new Promise(r=>setImmediate(r));
 assert.equal(opens,1);assert.equal(assets.length,2);assert.match(assets[0],/market-intelligence/);assert.match(assets[1],/marketing-hub/);
 button.click();await new Promise(r=>setImmediate(r));assert.equal(opens,2);assert.equal(assets.length,2);
 root.location.hash='#marketing-hub';listeners.hashchange();await new Promise(r=>setImmediate(r));assert.equal(opens,3);assert.equal(assets.length,2);
});

test('Academy lesson enhancement is activated only for an authenticated mounted lesson',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const assets=[],buttons=new Map();let lesson=false,observer;
 const root={state:{me:null},location:{hash:''},addEventListener(){}};
 const nav={appendChild(b){buttons.set(b.id,b)}};
 const doc={readyState:'complete',body:{},getElementById:id=>buttons.get(id),
 querySelector:s=>s==='.academy9-lessonview'?(lesson?{}:null):nav,
 createElement:()=>({addEventListener(){},setAttribute(){},removeAttribute(){},focus(){},remove(){}}),
 head:{appendChild(tag){assets.push(tag.src);queueMicrotask(()=>tag.onload())}}};
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../public/sbc-workstation-loader-v1.js'),'utf8'),{window:root,document:doc,setInterval:()=>1,clearInterval(){},MutationObserver:class{constructor(fn){observer=fn}observe(){}}});
 assert.deepEqual(assets,[]);lesson=true;observer();await new Promise(r=>setImmediate(r));assert.deepEqual(assets,[]);
 lesson=false;root.state.me={id:'owner'};observer();await new Promise(r=>setImmediate(r));assert.deepEqual(assets,[]);
 lesson=true;observer();observer();await new Promise(r=>setImmediate(r));assert.deepEqual(assets,['/sbc-training-read-aloud.js?v=20261125-lazy-academy']);
 lesson=false;observer();lesson=true;observer();await new Promise(r=>setImmediate(r));assert.equal(assets.length,1);
});

test('Website Studio compatibility entry points load only on authenticated demand and forward original arguments',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'public/index.html'),'utf8');
 const body=html.match(/<script id="sbc-lazy-website-studio">([\s\S]*?)<\/script>/)[1];
 const requests=[],calls=[],notices=[];
 const state={me:null},window={toast:m=>notices.push(m)};
 vm.runInNewContext(body,{window,state,console});
 assert.equal(typeof window.generateWebsiteDemo,'function');
 assert.deepEqual(requests,[]);
 await window.generateWebsiteDemo('unauth');assert.deepEqual(requests,[]);
 state.me={id:'owner'};
 window.sbcLoadWorkstation=async key=>{requests.push(key);window.SBC_WEBSITE_PRODUCTION={build:(...args)=>calls.push(args)};};
 await window.generateWebsiteDemo('customer','starter',{hint:true});
 assert.deepEqual(requests,['website-studio']);assert.deepEqual(calls,[['customer','starter',{hint:true}]]);assert.deepEqual(notices,[]);
 for(const dir of ['public','browser_public']){
  const page=fs.readFileSync(path.join(root,dir,'index.html'),'utf8');
  assert(!/<script\b[^>]*\bsrc="\/sbc-website-production-v1\.js/.test(page));
  assert(page.includes('id="sbc-lazy-website-studio"'));
 }
});

test('real browser loader manifest requests Studio once only after compatibility invocation',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const root=path.resolve(__dirname,'..');
 const html=fs.readFileSync(path.join(root,'public/index.html'),'utf8');
 const stub=html.match(/<script id="sbc-lazy-website-studio">([\s\S]*?)<\/script>/)[1];
 const requests=[],calls=[],buttons=new Map();
 const state={me:null},window={state,location:{hash:''},addEventListener(){},toast:m=>assert.fail(m)};
 const nav={appendChild(b){buttons.set(b.id,b)}};
 const document={readyState:'complete',visibilityState:'visible',addEventListener(){},getElementById:id=>buttons.get(id),querySelector:()=>nav,
  createElement:()=>({addEventListener(){},setAttribute(){},removeAttribute(){},focus(){},remove(){}}),
  head:{appendChild(tag){requests.push(tag.src);window.SBC_WEBSITE_PRODUCTION={build:(...args)=>calls.push(args),openExisting:(...args)=>calls.push(args)};queueMicrotask(()=>tag.onload());}}};
 const context=vm.createContext({window,state,document,console,setInterval:()=>1,clearInterval(){}});
 vm.runInContext(stub,context);
 vm.runInContext(fs.readFileSync(path.join(root,'public/sbc-workstation-loader-v1.js'),'utf8'),context);
 assert.deepEqual(requests,[]);
 const build=window.generateWebsiteDemo,open=window.SBC_WEBSITE_PRODUCTION.openExisting;
 await build('unauth');assert.deepEqual(requests,[]);
 state.me={id:'owner'};
 await Promise.all([build('one','starter'),open('two',{hint:true})]);
 assert.deepEqual(requests,['/sbc-website-production-v1.js?v=20261116-zip-proposals']);
 assert.equal(calls.length,2);
 await build('three');assert.equal(requests.length,1);assert.equal(calls.length,3);
});

test('owner portfolio launcher loads actual module once, denies nonowners and rechecks session after load',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
 const stub=read('public/index.html').match(/<script id="sbc-lazy-account-portfolios">([\s\S]*?)<\/script>/);
 assert(stub,'owner portfolio compatibility launcher must exist');
 const requests=[],modals=[],buttons=new Map(),notices=[];let pending;
 const state={me:null,data:{users:[],customers:[{id:'fixture',businessName:'Fixture Co'}]}};
 const window={state,location:{hash:''},addEventListener(){},setInterval:()=>1,clearInterval(){},toast:m=>notices.push(m),openModal:(...args)=>modals.push(args)};
 const nav={appendChild(b){buttons.set(b.id,b)}};
 const document={readyState:'complete',getElementById:id=>buttons.get(id),querySelector:()=>nav,addEventListener(){},removeEventListener(){},
  createElement:()=>({addEventListener(){},setAttribute(){},removeAttribute(){},focus(){},remove(){}}),
  head:{appendChild(tag){requests.push(tag.src);pending=tag;}}};
 window.document=document;
 const context=vm.createContext({window,document,console,setInterval:()=>1,clearInterval(){},fetch:()=>assert.fail('unexpected request')});
 const instrumentedStub=stub[1].replace("w.toast('Account Manager Portfolios unavailable. Please retry.')","w.toast('Account Manager Portfolios unavailable: '+String(e.message||e))");
 assert.notEqual(instrumentedStub,stub[1],'test harness must expose the underlying lazy-load error');
 vm.runInContext(instrumentedStub,context);
 vm.runInContext(read('public/sbc-workstation-loader-v1.js'),context);
 const open=window.SBC_ACCOUNT_PORTFOLIOS.open;
 await open('fixture');state.me={id:'am',role:'account_manager'};await open('fixture');assert.deepEqual(requests,[]);
 state.me={id:'owner',role:'owner'};const a=open('fixture'),b=open('fixture');await new Promise(r=>setImmediate(r));
 assert.deepEqual(requests,['/sbc-account-portfolios-v1.js?v=20261215-portfolio-recovery']);
 state.me={id:'other',role:'owner'};vm.runInContext(read('public/sbc-account-portfolios-v1.js'),context);pending.onload();await Promise.all([a,b]);
 assert.equal(modals.length,0,'do not replay previous session intent');
 assert.notEqual(window.SBC_ACCOUNT_PORTFOLIOS.open,open);
 await open('fixture');assert.equal(modals.length,1);assert.match(modals[0][1],/Fixture Co/);assert.equal(requests.length,1);assert.deepEqual(notices,[]);
 for(const dir of ['public','browser_public']){
  const html=read(dir+'/index.html');assert(!/<script\b[^>]*\bsrc="\/sbc-account-portfolios-v1\.js/.test(html));assert(html.includes('id="sbc-lazy-account-portfolios"'));
 }
});

test('owner Filipino labels use the existing lazy loader without an extra startup script request',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'public/index.html'),'utf8');
 assert(!/<script\b[^>]*src="\/sbc-fil-labels-v1\.js/.test(html));
 const body=html.match(/<script id="sbc-lazy-fil-labels">([\s\S]*?)<\/script>/)[1];let click,removed=false,loads=[];
 const button={addEventListener:(n,f)=>{if(n==='click')click=f},disabled:false,remove(){removed=true},textContent:''};
 const window={state:{me:null},sbcLoadWorkstation:async k=>{loads.push(k)}};
 vm.runInNewContext(body,{window,document:{getElementById:()=>button}});
 await click();assert.deepEqual(loads,[]);window.state.me={id:'owner',role:'owner'};await click();assert.deepEqual(loads,['fil-labels']);assert.equal(removed,true);
});

test('Filipino labels preserve the owner five-stylesheet contract and use identical scoped CSS',()=>{
 const fs=require('node:fs'),path=require('node:path');const root=path.resolve(__dirname,'..');
 for(const dir of ['public','browser_public']){
  const html=fs.readFileSync(path.join(root,dir,'index.html'),'utf8');
  assert.equal([...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gi)].length,5);
  const style=html.match(/<style id="sbc-fil-labels-inline">([\s\S]*?)<\/style>/);
  assert(style);assert.equal(style[1],fs.readFileSync(path.join(root,dir,'sbc-fil-labels-v1.css'),'utf8'));
 }
});

test('owner AI panel bootstrap recovers from logout, role change and failed loads',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../public/index.html'),'utf8');
 const stub=html.match(/<script id="sbc-lazy-ai-owner-panels">([\s\S]*?)<\/script>/)?.[1];
 assert.ok(stub,'lazy owner panel bootstrap must exist');
 const tick=()=>new Promise(r=>setImmediate(r));
 function harness(initialMe){
  const calls=[],pending=[],listeners={};
  const owner={id:'owner-1',role:'owner'};
  const window={state:{me:initialMe===undefined?owner:initialMe,view:'dashboard'},addEventListener:(n,fn)=>listeners[n]=fn,
   sbcLoadWorkstation:key=>{calls.push(key);return new Promise((resolve,reject)=>pending.push({key,resolve,reject}));}};
  window.MutationObserver=class{constructor(fn){this.fn=fn;}observe(){}};
  const document={documentElement:{},getElementById:id=>id==='sbc-owner-daily-home'?{}:null};
  vm.runInNewContext(stub,{window,document,console,queueMicrotask});
  return {calls,pending,listeners,window,owner,
   settle:async()=>{while(pending.length){pending.shift().resolve();await tick();}}};
 }
 // Non-owner never initiates owner-panel requests.
 {
  const h=harness({id:'am-1',role:'account_manager'});h.listeners['sbc:state-updated']();await tick();
  assert.deepEqual(h.calls,[]);
 }
 // Logout during first load, then owner re-login: panels load again.
 {
  const h=harness();assert.deepEqual(h.calls,['ai-human-review']);
  h.window.state.me=null;h.pending.shift().resolve();await tick();await tick();
  assert.deepEqual(h.calls,['ai-human-review'],'second panel must not load after logout');
  h.window.state.me=h.owner;h.listeners['sbc:state-updated']();await tick();
  assert.deepEqual(h.calls,['ai-human-review','ai-human-review']);
  await h.settle();assert.deepEqual(h.calls,['ai-human-review','ai-human-review','ai-account-manager']);
 }
 // Role change during load blocks second panel; restoring owner recovers.
 {
  const h=harness();h.window.state.me={id:'owner-1',role:'account_manager'};
  h.pending.shift().resolve();await tick();await tick();
  assert.deepEqual(h.calls,['ai-human-review']);
  h.window.state.me=h.owner;h.listeners['sbc:state-updated']();await tick();await h.settle();
  assert.deepEqual(h.calls,['ai-human-review','ai-human-review','ai-account-manager']);
 }
 // Leaving dashboard during load resets; returning loads both.
 {
  const h=harness();h.window.state.view='crm';h.pending.shift().resolve();await tick();await tick();
  assert.deepEqual(h.calls,['ai-human-review']);
  h.window.state.view='dashboard';h.listeners['sbc:state-updated']();await tick();await h.settle();
  assert.deepEqual(h.calls,['ai-human-review','ai-human-review','ai-account-manager']);
 }
 // Failed load retries on next state update.
 {
  const h=harness();h.pending.shift().reject(new Error('offline'));await tick();await tick();
  h.listeners['sbc:state-updated']();await tick();await h.settle();
  assert.deepEqual(h.calls,['ai-human-review','ai-human-review','ai-account-manager']);
 }
});
