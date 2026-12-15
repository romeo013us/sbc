'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('../enterprise/sbc-research-recovery-360.cjs');
const stamp='2026-12-14T23:59:00Z';
const header=['#','Action','Business','City and ZIP','Status','Verified phone','Public source URL','Checked on','Find listing','CRM ID','Industry','Possible phone • unverified','Source or caution','Research notes'];
const line=(id,name='Example',status='Verified',phone='1 202-555-0101')=>['1','Start here',name,'Miami, FL',status,phone,'https://example.org/#contact','Dec 14, 2026','Maps',id,'Services','','','Matched exact location'];
const tsv=rows=>[header,...rows].map(r=>r.map(s=>'"'+s.replace(/"/g,'""')+'"').join('\t')).join('\n');
const c={id:'c1',tenantId:1,businessName:'Example',phone:'',status:'Lead',assignedTo:'jm'};
const row={id:'c1',tenant_id:1,business_name:'Example',phone:'',status:'Lead',assigned_to:'jm'};
const plan=(input,extra={})=>R.plan({input,tenant:1,customers:[c],rows:[row],tasks:[],stamp,...extra});
test('verified sheet rows stage evidence only, never mutate CRM or infer consent',()=>{
 const p=plan(tsv([line('c1')]));
 assert.equal(p.items[0].state,'READY_FOR_OWNER_REVIEW');
 assert.equal(p.items[0].evidence.phone,'+12025550101');
 assert.equal(p.items[0].evidence.sourceUrl,'https://example.org/');
 assert.equal(p.contactAuthorized,false);assert.equal(c.phone,'');assert.equal(row.phone,'');
 assert.match(p.revision,/^[a-f0-9]{64}$/);
});
test('holds mismatches, duplicates, existing numbers, suppression, and already assigned research',()=>{
 for(const extra of [
  {customers:[{...c,businessName:'Other'}]},
  {rows:[{...row,assigned_to:'other'}]},
  {customers:[{...c,doNotContact:true}]},
  {rows:[{...row,phone:'+12025550199'}],customers:[{...c,phone:'+12025550199'}]},
  {rows:[row,{...row,id:'c2',phone:'+12025550101'}]},
  {tasks:[{id:'t1',tenantId:1,customerId:'c1',phoneResearchHandoff:true,status:'Open'}]}
 ]) assert.notEqual(plan(tsv([line('c1')]),extra).items[0].state,'READY_FOR_OWNER_REVIEW');
 assert.notEqual(plan(tsv([line('c1'),line('c1')])).items[0].state,'READY_FOR_OWNER_REVIEW');
 assert.equal(plan(tsv([line('c1','Example','Closed business','')])).items[0].state,'REPORTED_EXCEPTION');
});
test('quoted tabs, multiline notes, and exact header accepted; malformed inputs refused',()=>{
 const a=line('c1');a[13]='Matched address\nSecond source\tchecked';
 assert.match(plan(tsv([a])).items[0].evidence.notes,/Second source/);
 assert.throws(()=>plan('not a sheet'));
 assert.throws(()=>plan(tsv([line('c1')]).replace('CRM ID','Unknown ID')));
});

test('matching open research assignment can receive worksheet evidence without creating a duplicate',()=>{
 const task={id:'t1',tenantId:1,customerId:'c1',assignedTo:'r1',phoneResearchHandoff:true,contactAuthorized:false,status:'Open'};
 const p=plan(tsv([line('c1')]),{tasks:[task],persistedTasks:[{...task}]});
 assert.equal(p.items[0].state,'READY_FOR_EXISTING_ASSIGNMENT');
 assert.equal(p.items[0].taskId,'t1');
 assert.equal(p.items[0].researcherId,'r1');
 assert.equal(task.status,'Open');
 for(const changed of [{...task,status:'In Progress'},{...task,assignedTo:'r2'},{...task,researchDecision:{decision:'RECORD_NO_CHANGE'}}]){
  assert.notEqual(plan(tsv([line('c1')]),{tasks:[task],persistedTasks:[changed]}).items[0].state,'READY_FOR_EXISTING_ASSIGNMENT');
 }
 assert.notEqual(plan(tsv([line('c1')]),{tasks:[task],persistedTasks:[]}).items[0].state,'READY_FOR_EXISTING_ASSIGNMENT');
});

test('legacy intelligence uses recorded capture evidence and never counts unpaid/test orders as fulfillment',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
 const s=read('server.js'),a=s.indexOf("app.get('/api/intelligence',auth"),b=s.indexOf('// SBC_OWNER_CRM_EXPORT_SCOPE',a),route=s.slice(a,b);
 assert.match(route,/TRUTH\.paidSummary/);
 assert.match(route,/grossContribution=null/);
 assert.match(route,/fulfillmentAging=paidOrders\.filter/);
 assert.match(route,/healthList=customers\.filter/);
 const bi=read('public/bi.js');
 assert.equal(bi,read('browser_public/bi.js'));
 assert.match(bi,/Verified paid orders/);
 assert.match(bi,/Unverified/);
});

test('owner onboarding loads actual roster and does not infer academy state from legacy certification',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
 const v=read('public/v10.js');
 assert.equal(v,read('browser_public/v10.js'));
 assert.match(v,/api\('\/api\/v9\/onboarding'\)/);
 assert.match(v,/Academy 360.*readiness/);
 assert.match(v,/Onboarding records unavailable/);
});

test('reordered JSON from MySQL is the same assignment, different evidence is not',()=>{
 const task={id:'t1',tenantId:1,customerId:'c1',assignedTo:'r1',phoneResearchHandoff:true,contactAuthorized:false,status:'Open'};
 const durable=Object.fromEntries(Object.entries(task).reverse());
 const run=()=>plan(tsv([line('c1')]),{tasks:[task],persistedTasks:[durable]}).items[0].state;
 assert.equal(run(),'READY_FOR_EXISTING_ASSIGNMENT');
 durable.notes='different';assert.equal(run(),'EXISTING_RESEARCH_TASK');
 const duplicate=line('c2');duplicate[4]=' Verified ';
 assert.equal(plan(tsv([line('c1'),duplicate])).items[0].state,'INVALID_OR_DUPLICATE_PHONE');
 for(const flag of ['isSuppressed','do_not_call'])assert.equal(plan(tsv([line('c1')]),{customers:[{...c,[flag]:true}]}).items[0].state,'RESTRICTED');
});

test('mixed batch removes only its new rows and restores original fields after confirmed save failure',async()=>{
 for(const result of [{skipped:true},{ok:false},{persisted:false},null]){
  const task={id:'old',status:'Open',updatedAt:'yesterday',notes:'retain'},tasks=[task],original=structuredClone(tasks);
  const opts={tasks,created:[{id:'new'}],updated:[{task,fields:{status:'Completed',updatedAt:'today',researchEvidence:{}}}],
   save:async()=>{tasks.push({id:'unrelated'});if(!result)throw Error('lock timeout');return result;},readTasks:async()=>original};
  await assert.rejects(R.saveBatch(opts));
  assert.deepEqual(tasks,[...original,{id:'unrelated'}]);assert.equal(tasks[0],task);
 }
});
test('committed or uncertain reports stay held for reconciliation on readback failure',async()=>{
 for(const mode of ['committed','unreadable','read failure after save']){
  const task={id:'old',status:'Open'},tasks=[task];
  await assert.rejects(R.saveBatch({tasks,created:[{id:'new'}],updated:[{task,fields:{status:'Completed'}}],
   save:async()=>{if(mode!=='read failure after save')throw Error('connection closed');},
   readTasks:async()=>{if(mode!=='committed')throw Error('read failed');return structuredClone(tasks);}}));
  assert.equal(tasks.length,2);assert.equal(task.status,'Completed');
 }
});
