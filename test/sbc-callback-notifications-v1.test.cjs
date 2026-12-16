'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const N=require('../enterprise/sbc-callback-notifications-v1.cjs'),C=require('../enterprise/sbc-callback-coverage-v1.cjs');
const jm={id:'jm',role:'account_manager',tenantId:1},bob={id:'bob',role:'account_manager',tenantId:1},foreign={id:'foreign',role:'account_manager',tenantId:2},owner={id:'owner',role:'owner',tenantId:1};
const users=[jm,bob,foreign,owner],date='2026-12-16',now=Date.parse('2026-12-16T23:05:00Z');
const item={id:'a',businessName:'Synthetic business',managerId:'jm',dueDate:date,callbackBrief:{date,time:'18:30'},callbackCoverage:{commitmentId:'note1',status:'COVERAGE_REQUIRED',workState:'NONE',schedule:C.DEFAULT_ROSTER}};
const args={items:[item],users,tenantId:1,now};
test('uncovered callback prompts coverage, never a call or external message',()=>{const n=N.plan(args);assert.equal(n.length,2);assert(n.every(x=>x.kind==='COVERAGE_REQUIRED'&&!x.contactSent&&!x.contactAuthorized));assert.deepEqual(N.plan(args),n);assert.notEqual(N.plan({...args,items:[{...item,callbackCoverage:{...item.callbackCoverage,commitmentId:'note2'}}]})[0].id,n[0].id);});
test('approved shift, due reminder and unresolved escalation remain distinct',()=>{const a={...item,callbackCoverage:{...item.callbackCoverage,workState:'APPROVED'}};assert.deepEqual(new Set(N.plan({...args,items:[a]}).map(x=>x.kind)),new Set(['APPROVED_SESSION','CALLBACK_UPCOMING']));const late=N.plan({...args,items:[a],now:Date.parse('2026-12-17T00:00:00Z')});assert(late.every(x=>x.kind==='CALLBACK_UNRESOLVED'));assert.equal(N.plan({...args,items:[]}).length,0);});
test('delegated notices expose only the named recipient, owner sees pending exception',()=>{const a={...item,callbackCoverage:{...item.callbackCoverage,workState:'DELEGATE_OFFERED',work:{delegateId:'bob',delegationId:'grant-a'}}};const n=N.plan({...args,items:[a]});assert(n.some(x=>x.kind==='DELEGATE_OFFER'&&x.recipientId==='bob'));assert(!n.some(x=>x.recipientId==='foreign'));const view=N.actorView({view:{items:[],delegatedCallbacks:[{id:'a',businessName:'Synthetic business',managerId:'jm',date,time:'18:30',commitmentId:'note1',state:'DELEGATE_OFFERED',delegationId:'grant-a'}]},actor:bob,users,tenantId:1,now});assert.equal(view.items.length,1);assert.equal(view.items[0].kind,'DELEGATE_OFFER');assert.equal(view.items[0].recipientId,undefined);});
test('date-only, invalid DST and foreign assignment fail safe',()=>{const d={...item,callbackBrief:{date,time:''}};assert(N.plan({...args,items:[d]}).every(n=>n.kind==='DATE_REVIEW'));assert.equal(N.plan({...args,items:[{...item,managerId:'foreign'}]}).length,0);assert.equal(N.plan({...args,items:[{...item,dueDate:'2026-11-01',callbackBrief:{date:'2026-11-01',time:'01:30'}}],now:Date.parse('2026-11-01T06:30:00Z')}).length,0);});
test('background sweep persists deduplicated receipt, rechecks row and respects stop gate',async()=>{
 let at=now,enabled=true,record=[],row={id:'a',business_name:'Synthetic business',tenant_id:1,assigned_to:'jm',status:'Lead',follow_up:date,account_notes_json:JSON.stringify([{id:'note1',followUp:date,outcome:'FOLLOW_UP_REQUESTED',callbackBrief:{date,time:'18:30'}}])};
 const getDb=()=>({users,customers:[{id:'a',tenantId:1,assignedTo:'jm',status:'Lead'}]});
 const query=async(sql,p)=>{
  if(sql.startsWith('SELECT id,business_name'))return [row?[row]:[]];
  if(sql.startsWith('SELECT id,tenant_id,meta_json')&&sql.includes('activity_type=? ORDER BY'))return [[]];
  if(sql.startsWith('SELECT id,tenant_id FROM'))return [record.map(n=>({id:n.id,tenant_id:1}))];
  if(sql.startsWith('SELECT id,tenant_id,meta_json FROM'))return [record.filter(n=>n.id===p[1]).map(n=>({id:n.id,tenant_id:1,meta_json:n}))];
  if(sql.startsWith('INSERT INTO sbc_activities')){const n=JSON.parse(p[3]);assert.equal(n.contactSent,false);assert.equal(n.businessName,undefined);assert(!record.some(x=>x.id===n.id));record.push(n);return [{affectedRows:1}];}
  throw Error(sql);
 };
 const pool={query,getConnection:async()=>({query,beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){}})};
 const run=N.createSweep({clock:()=>at}),opts={pool,tenant:1,getDb,canWrite:()=>enabled};
 const first=await run(opts);assert.equal(first.created,2);assert.equal(record.length,2);assert.equal((await run(opts)).skipped,true);
 at+=6*60000;assert.equal((await run(opts)).created,0);
 row=null;at+=6*60000;assert.equal((await run(opts)).eligible,0);
 enabled=false;await assert.rejects(run(opts),/AUTONOMY_WRITER_CLOSED/);
});

test('only current alert IDs receive scoped durable receipt readback',async()=>{
 const view=N.actorView({view:{items:[item]},actor:jm,users,tenantId:1,now});
 const recorded=N.plan(args).find(n=>n.recipientId==='jm');
 const conn={query:async(sql,p)=>{assert.deepEqual(p,[1,N.TYPE,recorded.id]);return [[{id:recorded.id,tenant_id:1,meta_json:JSON.stringify(recorded)}]];}};
 const result=await N.receiptView(conn,view,1);assert.equal(result.receiptStatus,'AVAILABLE');assert.equal(result.items[0].backgroundRecorded,true);
 const noReceipt=await N.receiptView({query:async()=>[[]]},view,1);assert.equal(noReceipt.items[0].backgroundRecorded,false);
 const foreign=await N.receiptView({query:async()=>[[{id:recorded.id,tenant_id:2,meta_json:recorded}]]},view,1);assert.equal(foreign.receiptStatus,'UNAVAILABLE');assert.equal(foreign.items[0].backgroundRecorded,null);
});
test('delegation receipt identity matches owner and delegate projections',()=>{
 const work={delegateId:'bob',delegationId:'grant-a',recordedAt:'2026-12-16T22:00:00Z'};
 const a={...item,callbackCoverage:{...item.callbackCoverage,workState:'DELEGATE_OFFERED',work,schedule:{...C.DEFAULT_ROSTER,revision:3}}};
 const record=N.plan({...args,items:[a]}).find(n=>n.recipientId==='bob');
 const view=N.actorView({view:{items:[],delegatedCallbacks:[{id:'a',businessName:'Synthetic business',managerId:'jm',date,time:'18:30',commitmentId:'note1',state:'DELEGATE_OFFERED',...work}]},actor:bob,users,tenantId:1,now});
 assert.equal(view.items[0].id,record.id);
});

test('accepted delegation is reminded only to the receiving manager',()=>{
 const work={delegateId:'bob',delegationId:'grant-a',recordedAt:'2026-12-16T22:00:00Z'};
 const a={...item,callbackCoverage:{...item.callbackCoverage,workState:'DELEGATE_ACCEPTED',work}};
 const alerts=N.plan({...args,items:[a]});assert.equal(alerts.length,1);assert.equal(alerts[0].recipientId,'bob');assert.equal(alerts[0].kind,'CALLBACK_UPCOMING');
 const j=N.actorView({view:{items:[a]},actor:jm,users,tenantId:1,now});assert.equal(j.total,0);
 const b=N.actorView({view:{items:[],delegatedCallbacks:[{id:'a',businessName:'Synthetic business',managerId:'jm',date,time:'18:30',commitmentId:'note1',state:'DELEGATE_ACCEPTED',...work}]},actor:bob,users,tenantId:1,now});assert.equal(b.items[0].id,alerts[0].id);
});
