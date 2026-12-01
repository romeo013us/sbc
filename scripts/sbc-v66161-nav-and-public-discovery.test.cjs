'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
function source(p){return fs.readFileSync(path.join(root,p),'utf8');}
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.parentElement=null;this.dataset={};this.className='';this.classList={add:()=>{}};this._listeners={};}
 appendChild(child){return this.insertBefore(child,null);}
 insertBefore(child,reference){
  if(reference!==null&&reference!==undefined&&reference.parentElement!==this)throw new Error('NotFoundError: insertBefore reference is not a direct child');
  if(child.parentElement){const previous=child.parentElement;previous.children=previous.children.filter(x=>x!==child)}
  const index=reference==null?this.children.length:this.children.indexOf(reference);
  if(index<0)throw new Error('NotFoundError');
  this.children.splice(index,0,child);child.parentElement=this;return child;
 }
 get nextSibling(){if(!this.parentElement)return null;return this.parentElement.children[this.parentElement.children.indexOf(this)+1]||null;}
 get nextElementSibling(){return this.nextSibling;}
 get previousElementSibling(){if(!this.parentElement)return null;return this.parentElement.children[this.parentElement.children.indexOf(this)-1]||null;}
 addEventListener(type,cb){this._listeners[type]=cb;}
 querySelector(selector){
  const m=selector.match(/\[data-view=["']([^"']+)["']\]/);
  if(!m)return null;
  const visit=node=>{for(const el of node.children){if(el.dataset.view===m[1])return el;const descendant=visit(el);if(descendant)return descendant}return null};
  return visit(this);
 }
}
function fixture(){
 const nav=new Element('nav'),group=new Element('div'),home=new Element('button'),other=new Element('button');
 home.dataset.view='dashboard';other.dataset.view='crm';group.appendChild(home);group.appendChild(other);nav.appendChild(group);
 const body=new Element('body');const document={readyState:'complete',body,
  querySelector(selector){return selector==='.sidebar nav'?nav:null},
  querySelectorAll(){return []},
  getElementById(id){if(id==='v322Nav')return nav.querySelector('[data-view="ops360"]');return null},
  createElement(tag){return new Element(tag)},addEventListener(){} };
 const window={state:{view:'settings'},dashboard9:null};
 const context={document,window,state:window.state,MutationObserver:class{observe(){}},setTimeout(){},clearTimeout(){},console:{log(){}}};
 context.window.window=context.window;return {nav,group,home,other,context};
}
test('legacy Operations 360 installs safely when Dashboard sits inside a grouped nav',()=>{
 const f=fixture();assert.doesNotThrow(()=>vm.runInNewContext(source('public/v32-2-upgrade.js'),f.context));
 assert.equal(f.nav.querySelector('[data-view="ops360"]').parentElement,f.nav);
});
test('Owner Workspace binds navigation safely and remains idempotent with grouped nav',()=>{
 const f=fixture();vm.runInNewContext(source('public/v56-13-3-owner-workspace-fix.js'),f.context);
 assert.doesNotThrow(()=>f.context.window.SBC_OWNER_WORKSPACE_FIX.bind());
 assert.equal(f.nav.querySelector('[data-view="training"]').parentElement,f.nav);
 assert.doesNotThrow(()=>f.context.window.SBC_OWNER_WORKSPACE_FIX.bind());
 assert.equal(f.nav.children.filter(x=>x.dataset.view==='training').length,1);
});
test('agentic files declare only public access terms; private APIs stay undiscoverable',()=>{
 const llms=source('public/llms.txt'),manifest=JSON.parse(source('public/.well-known/ard.json'));
 assert.match(llms,/^#\s+.+/m);assert.match(llms,/\[[^\]]+\]\(https:\/\/[^)]+\)/);
 assert.match(llms,/private|authentication/i);
 assert.deepEqual(manifest.entries,[]);
 const html=source('public/index.html');assert.match(html,/rel="ard"[^>]*href="\/\.well-known\/ard\.json"/);
 const route=require('../routes/sbc-public-discovery-v1.cjs');
 assert.equal(typeof route.register,'function');
});
test('login contrast improvements are scoped and mirror safe',()=>{
 const css=source('public/sbc-light-contrast-v6601.css');
 assert.match(css,/#login:not\(\.hidden\) \.login-card/);
 assert.match(css,/#login:not\(\.hidden\) \.login-card p/);
 assert.match(css,/#login:not\(\.hidden\) \.login-card label/);
 for(const pathSuffix of ['v32-2-upgrade.js','v56-13-3-owner-workspace-fix.js','sbc-light-contrast-v6601.css'])
  assert.equal(source('public/'+pathSuffix),source('browser_public/'+pathSuffix));
});

test('AM public website reference links remain available outside view tabs and open safely',()=>{
 const name='sbc-account-manager-v1.html';
 const html=source('public/'+name);
 assert.equal(html,source('browser_public/'+name));
 const panel=html.match(/<section id="sbcAmPublicSites"[^>]*>[\s\S]*?<\/section>/);
 assert.ok(panel,'Missing public website reference panel');
 assert.ok(html.indexOf(panel[0])<html.indexOf('id="view-accounts"'),'Reference must remain visible across views');
 const links=[...panel[0].matchAll(/<a\b[^>]*>/g)].map(m=>m[0]);
 assert.equal(links.length,2);
 assert.deepEqual(links.map(a=>a.match(/href="([^"]+)"/)?.[1]),['https://sbcmia.com/','https://sbcwebsites.com/']);
 for(const a of links){
  assert.match(a,/target="_blank"/);
  assert.match(a,/rel="noopener noreferrer"/);
  assert.doesNotMatch(a,/\bdata-view=|\bonclick=|\bclass="tab\b/);
 }
});

test('authenticated AM policy guide includes all ten sales success topics and secondary source pricing rules',()=>{
 const f=source('public/sbc-workforce-policy-guide-v3.js');
 assert.equal(f,source('browser_public/sbc-workforce-policy-guide-v3.js'));
 assert.match(f,/if\(role==='account_manager'\)salesSuccess\(\)/);
 for(let i=1;i<=10;i++)assert.ok(f.includes("part('"+i+" ·"),'missing topic '+i);
 assert.match(f,/GoDaddy is an internal secondary reference/);
 assert.match(f,/Reseller checkout total is not automatically SBC revenue/);
 assert.match(f,/actual customer-specific preview exists/);
 for(const dir of ['public','browser_public'])assert.match(source(dir+'/sbc-account-manager-v1.html'),/sbc-workforce-policy-guide-v3\.js\?v=20261130-sales-r2/);
});

test('first-day AM has a dedicated searchable resource tab, owner preview and practical answers',()=>{
 const html=source('public/sbc-account-manager-v1.html'),guide=source('public/sbc-workforce-policy-guide-v3.js'),am=source('public/sbc-account-manager-v1.js');
 assert.equal(html,source('browser_public/sbc-account-manager-v1.html'));
 assert.equal(guide,source('browser_public/sbc-workforce-policy-guide-v3.js'));
 assert.equal(am,source('browser_public/sbc-account-manager-v1.js'));
 assert.match(html,/class="tab" data-view="resources"/);
 assert.match(html,/<section id="view-resources"[^>]*>[\s\S]*?id="sbcPolicyGuide"/);
 assert.match(am,/view==='resources'[\s\S]{0,220}guide\.open=true/);
 assert.match(guide,/id='sbcAmResourceSearch'/);
 assert.match(guide,/addEventListener\('input',filter\)/);
 assert.match(guide,/First shift/);
 assert.match(guide,/No results/);
 assert.match(guide,/Owner preview/);
 assert.match(guide,/Customer update template/);
 assert.match(guide,/Escalation template/);
 assert.match(guide,/Glossary/);
 assert.match(guide,/Quote checklist/);
});

test('AM resource search reveals relevant answers, clears on empty search, and owner sees identical topics',async()=>{
 class Node{
  constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.style={};this.hidden=false;this.open=false;this.value='';this._text='';}
  set textContent(v){this._text=String(v);this.children=[];}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join(' ');}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;this._text='';}
  addEventListener(event,fn){this.listeners[event]=fn;}
  setAttribute(){}
 }
 const flatten=n=>[n,...n.children.flatMap(flatten)];
 async function mount(role){
  const guide=new Node('details'),body=new Node('div'),status=new Node('p'),handlers={};guide.open=true;
  guide.querySelector=s=>s==='[data-policy-body]'?body:status;
  const document={getElementById:id=>id==='sbcPolicyGuide'?guide:id==='view-resources'?new Node('section'):null,createElement:tag=>new Node(tag),addEventListener(){}};
  const window={addEventListener:(name,fn)=>handlers[name]=fn};
  const fetch=async url=>url==='/api/me'?{ok:true,json:async()=>({authenticated:true,user:{id:'sample',role,active:true}})}:{ok:false,json:async()=>({})};
  vm.runInNewContext(source('public/sbc-workforce-policy-guide-v3.js'),{document,window,fetch,Intl});
  await new Promise(resolve=>setImmediate(resolve));return {body,guide,status,handlers};
 }
 const am=await mount('account_manager'),owner=await mount('owner'),hr=await mount('hr_manager');
 const topics=x=>flatten(x.body).find(n=>n.id==='sbcAmSalesSuccess')?.children.filter(n=>n.tag==='details')||[];
 assert.equal(topics(am).length,20);
 assert.deepEqual(topics(owner).map(n=>n.children[0].textContent),topics(am).map(n=>n.children[0].textContent));
 assert.equal(topics(hr).length,0);
 const search=flatten(am.body).find(n=>n.id==='sbcAmResourceSearch');
 search.value='refund';search.listeners.input();
 assert(topics(am).some(n=>n.hidden)&&topics(am).some(n=>!n.hidden&&n.open));
 assert(topics(am).filter(n=>!n.hidden).every(n=>n.textContent.toLowerCase().includes('refund')));
 search.value='not-a-real-sbc-topic-0000';search.listeners.input();
 assert(topics(am).every(n=>n.hidden));assert.match(am.body.textContent,/No results/);
 search.value='';search.listeners.input();
 assert(topics(am).every(n=>!n.hidden&&!n.open));
 am.handlers.pagehide();assert.equal(am.body.children.length,0);
});
