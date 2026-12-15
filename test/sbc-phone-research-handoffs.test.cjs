'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../enterprise/sbc-phone-research-handoffs.cjs');
const user=(id,role,extra={})=>({id,role,tenantId:1,active:true,...extra});
const customer=(id,phone,extra={})=>({id,tenantId:1,assignedTo:'jm',status:'Lead',businessName:'Test '+id,phone,...extra});
const row=c=>({id:c.id,tenant_id:c.tenantId,assigned_to:c.assignedTo,status:c.status,phone:c.phone});
test('only genuinely absent phones in partially healthy portfolios qualify; missing cache and restrictions hold',()=>{
 const customers=[customer('a',''),customer('b','3055550199'),customer('c','3055550198'),customer('d','',{doNotContact:true}),customer('e','',{assignedTo:'other'})];
 const rows=[row(customers[0]),row(customers[1]),{...row(customers[2]),phone:''},row(customers[3]),row(customers[4]),{id:'f',tenant_id:1,assigned_to:'jm',status:'Lead',phone:''}];
 const p=R.plan({tenant:1,rows,customers,users:[user('jm','account_manager'),user('other','account_manager'),user('lorna','lead_researcher')]});
 assert.deepEqual(p.candidates.map(c=>c.id),['a']);assert.equal(p.assignee.id,'lorna');assert.equal(p.systemHeld,1);
 assert.equal(R.plan({tenant:1,rows,customers,users:[user('jm','account_manager'),user('other','account_manager'),user('lorna','lead_researcher'),user('other-research','lead_researcher')]}).assignee,null);
});
test('existing task center assignment persists once, master switch blocks, and self-reported completion is not verified phone evidence',async()=>{
 const db={users:[user('jm','account_manager'),user('lorna','lead_researcher')],customers:[customer('a',''),customer('b','3055550199')],tasks:[]};
 let durable=[],writes=0,allowed=true;
 const pool={query:async(sql,args)=>{if(sql.includes('sbc_customers'))return [db.customers.map(row)];if(sql.includes('sbc_workspace'))return [[{tasks:JSON.stringify(durable)}]];throw Error('unexpected query');}};
 const run=()=>R.cycle({pool,tenant:1,getDb:()=>db,canWrite:()=>allowed,serialize:fn=>fn(),save:async()=>{writes++;durable=JSON.parse(JSON.stringify(db.tasks));},clock:()=>Date.parse('2026-12-12T15:00:00Z')});
 const first=await run();assert.equal(first.created,1);assert.equal(db.tasks[0].assignedTo,'lorna');assert.equal(db.tasks[0].customerId,'a');assert.equal(db.tasks[0].contactAuthorized,false);assert.equal(durable.length,1);
 const again=await run();assert.equal(again.created,0);assert.equal(writes,1);
 db.tasks[0].status='Completed';durable[0].status='Completed';const closed=await run();assert.equal(closed.held,1);assert.equal(writes,1);
 allowed=false;await assert.rejects(run(),/WRITER_CLOSED/);assert.equal(writes,1);
});
const staff=()=>[user('jm','account_manager'),user('lorna','lead_researcher')];
function portfolio(n,missing){
 const customers=Array.from({length:n},(_,i)=>customer('acct'+i,i<missing?'':'3055550199'));
 return {customers,rows:customers.map(row),users:staff(),tasks:[]};
}
test('portfolio work stays linear with 200 or 999 missing of 1,000, and at the 5,000 row limit',()=>{
 for(const [n,missing] of [[1000,200],[1000,999],[5000,1000]]){
  const db=portfolio(n,missing);let reads=0;
  const customers=db.customers.map(c=>({...c,get id(){reads++;return c.id;}}));
  const plan=R.plan({tenant:1,...db,customers});
  assert.equal(plan.candidates.length,missing);assert.ok(reads<=4*n,'customer lookups grew beyond 4 per customer');
 }
 assert.throws(()=>R.plan({tenant:1,...portfolio(5001,250)}),/UNVERIFIED/);
});
test('1,000 leads, 200 blank phones, ten bounded saves and a clean replay without customer or assignment edits',async()=>{
 const db=portfolio(1000,200),before=structuredClone(db.customers);let durable=[],writes=0;
 const pool={query:async(sql,args)=>{
  if(sql.includes('sbc_customers')){assert.deepEqual(args,[1]);return [db.rows];}
  assert.match(sql,/JSON_EXTRACT.*tasks/);return [[{tasks:durable}]];
 }};
 const run=()=>R.cycle({pool,tenant:1,getDb:()=>db,canWrite:()=>true,serialize:fn=>fn(),save:async()=>{
  writes++;durable=structuredClone(db.tasks);
 }});
 for(let batch=0;batch<10;batch++){
  const r=await run();
  assert.equal(r.created,20);assert.equal(r.existing,batch*20);assert.equal(r.remaining,180-batch*20);
  assert.equal(r.held,0);assert.equal(r.externalCalls,0);
 }
 const replay=await run();assert.equal(replay.existing,200);assert.equal(replay.created,0);assert.equal(writes,10);
 assert.equal(new Set(durable.map(x=>x.customerId)).size,200);assert.deepEqual(db.customers,before);
 assert.ok(durable.every(t=>t.contactAuthorized===false&&t.assignedTo==='lorna'));
 durable.push({...durable[0]});
 await assert.rejects(run(),/RESEARCH_TASK_CONFLICT/);assert.equal(writes,10);
});
test('ambiguous assignment, restrictions and changed evidence block automatic research',async()=>{
 const db=portfolio(5,4);db.customers.push({...db.customers[1]});db.customers[2].emailOptOut=true;
 db.customers[3].smsOptOut=true;
 assert.deepEqual(R.plan({tenant:1,...db}).candidates.map(x=>x.id),['acct0']);
 assert.equal(R.plan({tenant:1,...db,users:[...db.users,user('jm','account_manager')]}).candidates.length,0);
 let queries=0;
 const pool={query:async sql=>{
  if(!sql.includes('sbc_customers'))return [[{tasks:[]}]];
  if(++queries===2)db.customers[0].businessName='Updated';
  return [db.rows];
 }};
 await assert.rejects(R.cycle({pool,tenant:1,getDb:()=>db,canWrite:()=>true,serialize:fn=>fn(),save:async()=>assert.fail()}),/SOURCE_CHANGED/);
 assert.equal(db.tasks.length,0);
});

test('research handoff holds when the account manager changes between two otherwise eligible snapshots',async()=>{
 const db={users:[...staff(),user('second','account_manager')],customers:[customer('a',''),customer('b','3055550199'),customer('c','3055550188',{assignedTo:'second'})],tasks:[]};
 let reads=0,writes=0;
 const pool={query:async sql=>{
  if(!sql.includes('sbc_customers'))return [[{tasks:[]}]];
  if(++reads===2)db.customers[0].assignedTo='second';
  return [db.customers.map(row)];
 }};
 await assert.rejects(R.cycle({pool,tenant:1,getDb:()=>db,canWrite:()=>true,serialize:fn=>fn(),save:async()=>{writes++;}}),/RESEARCH_SOURCE_CHANGED/);
 assert.equal(writes,0);assert.equal(db.tasks.length,0);
});

test('owner-imported report holds one slot while the next missing number is assigned',async()=>{
 const db=portfolio(3,2);let durable=[],writes=0;
 const pool={query:async sql=>sql.includes('sbc_customers')?[db.rows]:[[{tasks:durable}]]};
 const run=()=>R.cycle({pool,tenant:1,getDb:()=>db,canWrite:()=>true,serialize:fn=>fn(),limit:1,
  save:async()=>{writes++;durable=structuredClone(db.tasks);}});
 await run();
 const imported=db.tasks[0];
 Object.assign(imported,{createdBy:'owner',researchImportSource:'OWNER_STAGED_WORKSHEET_V1',status:'Completed',
  completionBasis:'research_evidence_owner_review',researchEvidence:{ownerReviewRequired:true,contactAuthorized:false}});
 durable=structuredClone(db.tasks);
 const result=await run();assert.equal(result.held,1);assert.equal(result.created,1);assert.equal(writes,2);
 assert.equal(db.tasks[0].customerId,'acct1');
 imported.researchEvidence.contactAuthorized=true;
 await assert.rejects(run(),/RESEARCH_TASK_CONFLICT/);assert.equal(writes,2);
});


test('autonomous phone research respects existing manual and imported handoffs by customer, not only canonical task ID',async()=>{
 const db=portfolio(4,3);
 const legacy=(id,customerId,extra={})=>({id,tenantId:1,customerId,type:'Research',phoneResearchHandoff:true,contactAuthorized:false,status:'Open',assignedTo:'lorna',createdBy:'owner',...extra});
 const manual=legacy('manual-a','acct0'),imported=legacy('imported-b','acct1',{status:'Completed'}),foreign=legacy('foreign','acct2',{tenantId:2});
 db.tasks=[manual,imported,foreign];
 let durable=structuredClone(db.tasks),writes=0;
 const pool={query:async sql=>sql.includes('sbc_customers')?[db.rows]:[[{tasks:durable}]]};
 const run=()=>R.cycle({pool,tenant:1,getDb:()=>db,canWrite:()=>true,serialize:fn=>fn(),save:async()=>{writes++;durable=structuredClone(db.tasks);}});
 const result=await run();
 assert.equal(result.created,1);
 assert.equal(result.held,2);
 assert.equal(db.tasks[0].customerId,'acct2','a foreign tenant task does not block this tenant');
 assert.equal(db.tasks.filter(t=>t.tenantId===1&&t.customerId==='acct0').length,1);
 assert.equal(db.tasks.filter(t=>t.tenantId===1&&t.customerId==='acct1').length,1);
 assert.equal(writes,1);
 assert.equal(manual.status,'Open');assert.equal(imported.status,'Completed');
 assert.ok(db.tasks.every(t=>t.contactAuthorized===false));
});
test('a durable-only manual handoff holds the whole creation batch rather than overwriting an uncertain task snapshot',async()=>{
 const db=portfolio(3,2);
 const durable=[{id:'manual-a',tenantId:1,customerId:'acct0',type:'Research',phoneResearchHandoff:true,contactAuthorized:false,status:'Open',assignedTo:'lorna',createdBy:'owner'}];
 let writes=0;
 const pool={query:async sql=>sql.includes('sbc_customers')?[db.rows]:[[{tasks:durable}]]};
 await assert.rejects(R.cycle({pool,tenant:1,getDb:()=>db,canWrite:()=>true,serialize:fn=>fn(),save:async()=>{writes++;}}),/RESEARCH_TASK_CONFLICT/);
 assert.equal(writes,0);assert.equal(db.tasks.length,0);assert.equal(durable.length,1);
});
