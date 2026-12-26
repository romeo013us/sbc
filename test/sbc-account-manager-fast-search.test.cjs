'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

function harness(accounts,language='en'){
 const ui=read('public/sbc-account-manager-v1.js');
 const start=ui.indexOf('function productionReview(');
 const end=ui.indexOf('async function load(',start);
 assert(start>=0&&end>start,'account search must have a directly testable renderer');
 const nodes={sbcAccountSearch:{value:''},sbcAccountCount:{textContent:''},accountGrid:{innerHTML:''},sbcApexAccountPager:{hidden:true},sbcApexPrev:{},sbcApexNext:{},sbcApexPageStatus:{}};
 const state={accounts,lang:language,portfolioStatus:'verified'};
 const scope={state,$:id=>nodes[id],String,Math,escapeHtml:value=>String(value??'')
   .replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))};
 const helperStart=ui.indexOf(' function apexNext('),helperEnd=ui.indexOf(' function renderProfessionalWorkspace()',helperStart);
 assert(helperStart>=0&&helperEnd>helperStart);
 const dateStart=ui.indexOf(' function miamiToday()'),dateEnd=ui.indexOf(' const amProducts=',dateStart);
 assert(dateStart>=0&&dateEnd>dateStart,'real Miami date helper is required');
 vm.runInNewContext(ui.slice(helperStart,helperEnd)+'\n'+ui.slice(dateStart,dateEnd)+'\n'+ui.slice(start,end)+'\n;globalThis.setPage=i=>{apexIndex=i;};',scope,{filename:'sbc-manager-search-extracted.js'});
 return {render:scope.renderAccountGrid,setPage:scope.setPage,nodes,state};
}

test('large assigned portfolios stay fast with a bounded set of visible account cards',()=>{
 const accounts=Array.from({length:180},(_,i)=>({
  id:'c'+i,businessName:'Business '+i,status:'Lead',phone:'305-555-'+String(i).padStart(4,'0')
 }));
 const h=harness(accounts);h.render();
 const cardCount=(h.nodes.accountGrid.innerHTML.match(/<article class="[^"]*\baccount-card\b[^"]*">/g)||[]).length;
 assert.equal(cardCount,10,'compact page renders exactly ten of 180 accounts');
 assert.match(h.nodes.accountGrid.innerHTML,/Business 9<\/h3>/);
 assert.doesNotMatch(h.nodes.accountGrid.innerHTML,/Business 10<\/h3>/);
 assert.match(h.nodes.sbcAccountCount.textContent,/180/);
 assert.match(h.nodes.sbcAccountCount.textContent,/Search|search/);
});

test('typed business name, CRM ID or phone finds the authorized account beyond the first page',()=>{
 const accounts=Array.from({length:120},(_,i)=>({
  id:'crm-'+i,businessName:'Account '+i,phone:'305-555-'+String(i).padStart(4,'0')
 }));
 accounts[118]={id:'crm-118',businessName:'Miranda Maintenance & Repair',phone:'305-922-0061'};
 const h=harness(accounts);
 for(const value of ['miranda','CRM-118','922-0061']){
  h.nodes.sbcAccountSearch.value=value;h.render();
  assert.match(h.nodes.accountGrid.innerHTML,/Miranda Maintenance/);
  assert.doesNotMatch(h.nodes.accountGrid.innerHTML,/Account 1<\/h3>/);
  assert.match(h.nodes.sbcAccountCount.textContent,/1/);
 }
});

test('search shows useful empty states without confusing no-match with no assigned accounts',()=>{
 const h=harness([{id:'c1',businessName:'A Barber Shop'}],'es');
 h.nodes.sbcAccountSearch.value='wrong';h.render();
 assert.match(h.nodes.accountGrid.innerHTML,/No se encontraron|Sin resultados/);
 assert.match(h.nodes.sbcAccountCount.textContent,/0/);
 const no=harness([]);no.render();
 assert.match(no.nodes.accountGrid.innerHTML,/No accounts have been assigned/);
});

test('search rendering escapes CRM strings and uses current authenticated accounts only',()=>{
 const h=harness([{id:'c1',businessName:'<script>evil()</script>',phone:'<img src=x>'}]);
 h.render();
 assert.doesNotMatch(h.nodes.accountGrid.innerHTML,/<script>/);
 assert.doesNotMatch(h.nodes.accountGrid.innerHTML,/<img/);
 assert.match(h.nodes.accountGrid.innerHTML,/&lt;script&gt;/);
 const js=read('public/sbc-account-manager-v1.js');
 assert.equal(js,read('browser_public/sbc-account-manager-v1.js'));
 assert(!/localStorage|sessionStorage/.test(js),'never persist CRM account details in browser storage');
 assert.match(js,/state\.accounts=\[\]/,'clear formerly displayed accounts after authentication failure');
 assert.match(js,/state\.selected=null/,'clear selected CRM customer after authentication failure');
 assert.match(js,/state\.handoffs=\[\]/,'clear stale research handoffs after authentication failure');
 assert.match(js,/['"]socialCustomer['"]/,'account page has a targeted customer-select cleanup');
});

test('find-account field is keyboard accessible and bilingual',()=>{
 const html=read('public/sbc-account-manager-v1.html');
 assert.equal(html,read('browser_public/sbc-account-manager-v1.html'));
 assert.match(html,/id="sbcAccountSearch"/);
 assert.match(html,/type="search"/);
 assert.match(html,/id="sbcAccountCount"/);
 assert.match(html,/aria-controls="accountGrid"/);
 assert.match(html,/data-t="accountSearch"/);
 const js=read('public/sbc-account-manager-v1.js');
 assert.match(js,/accountSearch:'Buscar cuenta/i);
 assert.match(js,/\$\('sbcAccountSearch'\)\.addEventListener\('input',\(\)=>\{apexIndex=0;renderAccountGrid\(\);\}\)/);
 const css=read('public/sbc-account-manager-v1.css');
 assert.match(css,/#sbcAccountSearch:focus-visible/);
 assert.equal(css,read('browser_public/sbc-account-manager-v1.css'));
});

test('post-delivery tasks appear only on assigned cards, with escaped evidence and suppression guidance',()=>{
 const h=harness([{id:'c1',businessName:'First',doNotContact:true,productionFollowups:[{orderId:'<img src=x>',dueAt:'2026-12-01T15:00:00Z'}]},{id:'c2',businessName:'Second'}]);
 h.render();assert.match(h.nodes.accountGrid.innerHTML,/Post-delivery satisfaction/);assert.match(h.nodes.accountGrid.innerHTML,/Contact suppressed/);assert.match(h.nodes.accountGrid.innerHTML,/&lt;img src=x&gt;/);assert.doesNotMatch(h.nodes.accountGrid.innerHTML,/<img/);
 h.nodes.sbcAccountSearch.value='Second';h.render();assert.doesNotMatch(h.nodes.accountGrid.innerHTML,/Post-delivery satisfaction/);
});

test('pagination reaches later assigned records, bounds rendering and resets for a narrow search',()=>{
 const h=harness(Array.from({length:180},(_,i)=>({id:'c'+i,businessName:'Business '+i})));
 h.render();assert.equal(h.nodes.sbcApexAccountPager.hidden,false);assert.equal(h.nodes.sbcApexPrev.disabled,true);
 const seen=[];
 for(let page=0;page<18;page++){
  h.setPage(page);h.render();
  const indices=Array.from(h.nodes.accountGrid.innerHTML.matchAll(/<h3>Business (\d+)<\/h3>/g),m=>Number(m[1]));
  assert.equal(indices.length,10);
  assert.deepEqual(indices,Array.from({length:10},(_,i)=>page*10+i));
  assert.equal(h.nodes.sbcApexNext.disabled,page===17);
  seen.push(...indices);
 }
 assert.equal(new Set(seen).size,180,'all assigned accounts reachable without duplicates');
 assert.match(h.nodes.accountGrid.innerHTML,/Business 179<\/h3>/);
 assert.doesNotMatch(h.nodes.accountGrid.innerHTML,/Business 0<\/h3>/);
 h.nodes.sbcAccountSearch.value='Business 12';h.setPage(0);h.render();assert.match(h.nodes.accountGrid.innerHTML,/Business 12<\/h3>/);
});

 test('account cards display recorded outcomes and next actions without opening a customer',()=>{
 const h=harness([{id:'c1',businessName:'Worked account',status:'Lead',activity:{complete:true,last:{day:'2026-12-15',outcome:'No answer',source:'manager'}},callQueueReason:'LANGUAGE_REVIEW'},{id:'c2',businessName:'Fresh account',activity:{complete:true,last:null}},{id:'c3',businessName:'Unknown account'}]);
 h.render();assert.match(h.nodes.accountGrid.innerHTML,/No answer/);assert.doesNotMatch(h.nodes.accountGrid.innerHTML,/Verify language/,'blank language must not create a research blocker');assert.match(h.nodes.accountGrid.innerHTML,/Review next step/);assert.match(h.nodes.accountGrid.innerHTML,/Not worked · no record/);assert.match(h.nodes.accountGrid.innerHTML,/History unverified/);
 h.nodes.sbcAccountSearch.value='No answer';h.render();assert.match(h.nodes.accountGrid.innerHTML,/Worked account/);assert.doesNotMatch(h.nodes.accountGrid.innerHTML,/Fresh account/);
 });
