'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const name='sbc-v6563-sales-operating-model.js';
const source=folder=>fs.readFileSync(path.join(__dirname,'..',folder,name),'utf8');
function render(s){
 const nodes=new Map(); const body={appendChild(node){nodes.set(node.id,node);}};
 let refresh; const document={readyState:'complete',documentElement:{},body,getElementById:id=>nodes.get(id),querySelector:()=>null,createElement:()=>({})};
 vm.runInNewContext(s,{document,MutationObserver:class{constructor(fn){refresh=fn;}observe(){}}});
 refresh(); assert.equal(nodes.size,1); return nodes.values().next().value.innerHTML;
}
test('sales model reflects account management without granting live calling clearance',()=>{
 const html=render(source('public'));
 assert.match(html,/Account Manager-led sales/);
 assert.match(html,/owner-approved training and readiness/);
 assert.doesNotMatch(html,/build toward 800 qualified leads/);
 assert.match(html,/800 qualified leads was the original planning milestone/);
 assert.match(html,/AI voice calling/);
 assert.match(html,/live test still required/);
 assert.match(html,/no call routing, credentials, CRM records, or recovery\/writer safeguards are changed/);
});
test('both deployed frontend mirrors render identical operating model',()=>{
 assert.equal(source('public'),source('browser_public'));
 assert.equal(render(source('public')),render(source('browser_public')));
});
