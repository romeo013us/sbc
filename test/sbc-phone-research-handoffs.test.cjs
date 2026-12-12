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
 const pool={query:async(sql,args)=>{if(sql.includes('sbc_customers'))return [db.customers.map(row)];if(sql.includes('sbc_workspace'))return [[{payload:JSON.stringify({tasks:durable})}]];throw Error('unexpected query');}};
 const run=()=>R.cycle({pool,tenant:1,getDb:()=>db,canWrite:()=>allowed,serialize:fn=>fn(),save:async()=>{writes++;durable=JSON.parse(JSON.stringify(db.tasks));},clock:()=>Date.parse('2026-12-12T15:00:00Z')});
 const first=await run();assert.equal(first.created,1);assert.equal(db.tasks[0].assignedTo,'lorna');assert.equal(db.tasks[0].customerId,'a');assert.equal(db.tasks[0].contactAuthorized,false);assert.equal(durable.length,1);
 const again=await run();assert.equal(again.created,0);assert.equal(writes,1);
 db.tasks[0].status='Completed';durable[0].status='Completed';const closed=await run();assert.equal(closed.held,1);assert.equal(writes,1);
 allowed=false;await assert.rejects(run(),/WRITER_CLOSED/);assert.equal(writes,1);
});
