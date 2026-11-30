'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const file=(dir,name)=>fs.readFileSync(path.join(root,dir,name),'utf8');

test('Lorna production HTML explicitly loads the working handoff panel before the researcher script',()=>{
 for(const dir of ['public','browser_public']){
  const html=file(dir,'lead-research.html');
  const helper=html.indexOf('/sbc-lorna-handoff-v1.js');
  const researcher=html.indexOf('/lead-research.js');
  assert(helper>=0,dir+' must load the real handoff asset (button is otherwise hidden)');
  assert(researcher>helper,dir+' must load handoff before lead-research.js runs');
  assert(html.includes('/sbc-lorna-handoff-v1.css'),dir+' must style the working handoff panel');
  assert(html.includes('defer src="/sbc-lorna-handoff-v1.js'),dir+' must use deferred script ordering');
  const source=file(dir,'sbc-lorna-handoff-v1.js');
  assert.match(source,/SBCLornaHandoff=Object\.freeze\(\{openForLead\}\)/);
 }
 assert.equal(file('public','lead-research.html'),file('browser_public','lead-research.html'));
});

test('all five workstations open the same read-only handbook and SOP reference',()=>{
 const pages=["index.html","lead-research.html","sbc-account-manager-v1.html","hr-workstation.html","sbc-production-workstation.html"];
 const shared='sbc-academy360-employee-training.html';
 for(const name of [...pages,shared])assert.equal(file('public',name),file('browser_public',name),name+' mirrors');
 for(const name of pages)assert.ok(file('browser_public',name).includes('href="/sbc-academy360-employee-training.html#sbc-team-handbook" target="_blank" rel="noopener noreferrer"'),name+' opens handbook without replacing the workstation');
 const html=file('browser_public',shared),start=html.indexOf('id="roleStudy"'),handbook=html.indexOf('id="sbc-team-handbook"'),end=html.indexOf('id="roleLessons"');
 assert.ok(start>=0&&start<handbook&&handbook<end);
 assert.match(html,/<section id="roleStudy"[^>]* hidden>/);
 for(const code of ["SOP-HR-01","SOP-LR-01","SOP-AM-01","SOP-AM-02","SOP-PROD-01","SOP-PF-01","SOP-MKT-01","SOP-SEC-01"])assert.ok(html.includes(code),code);
 assert.match(html,/Operational reference draft/);
 assert.match(html,/Current approved policies, signed agreements and applicable law control/);
});

test('account manager handbook does not increase the tablet header action width',()=>{for(const dir of ['public','browser_public']){const html=file(dir,'sbc-account-manager-v1.html');const header=html.slice(html.indexOf('<div class="top-actions">'),html.indexOf('</header>'));assert(!header.includes('#sbc-team-handbook'));assert.match(html,/<div class="sidebar-bottom"><a class="back" href="\/sbc-academy360-employee-training\.html#sbc-team-handbook"/);}});
