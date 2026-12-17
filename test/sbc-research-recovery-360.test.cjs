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

test('business intelligence executes once, separates call sources and holds missing evidence',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
 const source=read('public/bi.js'),win={},state={me:{role:'owner',tenantId:1}};
 const record={id:'cust',tenantId:1,status:'Customer',businessName:'Example',assignedTo:'m'};
 const today=new Date(Date.now()-1000).toISOString();
 const paid={tenantId:1,id:'a',customerId:'cust',total:199,squareOrderId:'o1',squarePaymentId:'p1',squarePaymentStatus:'COMPLETED',squarePaymentCompletedAt:today};
 const db={customers:[record,{...record,id:'qa',testOnly:true}],users:[{id:'m',name:'Manager',tenantId:1,role:'account_manager'},{id:'other',tenantId:2,name:'Foreign'}],
  orders:[paid,{...paid,id:'b',squareOrderId:'o2',squarePaymentId:'p2',isTest:true},{id:'c',tenantId:1,customerId:'cust',price:999,paymentStatus:'Pending'}],
  auditLog:[{tenantId:2,message:'Unrelated'}],callReports:[{userId:'m',tenantId:2},{tenantId:1,userId:'m',outcome:'Won',amount:8000}]};
 const server=read('server.js'),start=server.indexOf("app.get('/api/intelligence',auth"),end=server.indexOf('// SBC_OWNER_CRM_EXPORT_SCOPE',start);
 let handler,data;
 new Function('app','auth','require','requireRequestTenant','db','megaData','money','orderParsed','BUILD_VERSION',server.slice(start,end))(
  {get:(_path,_auth,fn)=>{handler=fn;}},()=>{},require('node:module').createRequire(path.resolve(__dirname,'../server.js')),()=>1,db,()=>({}),n=>Number(n||0),()=>({}),'test');
 await handler({user:state.me},{json:v=>{data=v;},setHeader(){}});
 assert.equal(data.financial.revenue30,199);assert.equal(data.financial.grossContribution,null);
 assert.equal(data.operations.openFulfillment,1);assert.equal(data.operations.unverifiedOrderCount,1);
 assert.equal(data.sales.bySalesperson.length,1);assert.equal(data.sales.bySalesperson[0].legacyReports,1);
 assert.equal(data.security.audit.length,0);assert.equal(data.customer.total,1);
 const report={ok:true,readOnly:true,payrollAuthorized:false,source:'MYSQL_SIGNED_CALLS_AND_MANUAL_ACTIVITY_V9_SHIFTS',date:require('../enterprise/sbc-am-daily-report-v1.cjs').day(data.generatedAt),timeZone:'America/New_York',
  managers:[{name:'<Example>',calls:{attempts:7,connected:3,pending:1},manual:{total:4}}]};
 let available=true;
 new Function('window','state','api',source)(win,state,async url=>{
  if(url==='/api/intelligence')return data;
  if(!available)throw Error('offline');
  if(url.endsWith('daily-report'))return report;
  return {ok:true,mode:'enabled',heartbeatState:'STALE',lastCompletedAt:data.generatedAt};
 });
 assert.equal(win.metrics11,win.sbcBusinessIntelligence);
 const html=await win.metrics11();
 assert.equal((html.match(/Executive signal/g)||[]).length,1);
 assert.match(html,/\$199\.00/);assert.match(html,/&lt;Example&gt;<\/td><td>7<\/td><td>3<\/td><td>1<\/td><td>4/);
 assert.match(html,/Recent cycle unverified/);assert.doesNotMatch(html,/Foreign|Unrelated|8,000/);
 available=false;const partial=await win.metrics11();assert.match(partial,/Call activity unverified/);assert.match(partial,/\$199\.00/);
});


test('ordinary CSV export, preamble, BOM, multiline cells and omitted trailing notes parse without altering CRM identity',()=>{
 const a=line('c1');a[5]='\n1 202-555-0101 ';a[13]='Matched address\nSecond source, "quoted"';
 const csv=rows=>rows.map(r=>r.map(s=>'"'+s.replace(/"/g,'""')+'"').join(',')).join('\r\n');
 const exported='\uFEFF'+csv([['Phone research'],['Instructions'],['Summary'],header,a]);
 assert.throws(()=>R.parse(exported.replace('CRM ID','Unknown ID')));
 assert.deepEqual(R.parse(exported),[a]);
 assert.equal(plan(exported).items[0].state,'READY_FOR_OWNER_REVIEW');
 const trimmed=line('c1').slice(0,13);
 assert.deepEqual(R.parse(csv([header,trimmed])),[[...trimmed,'']]);
 const order=header.map((_,i)=>i).reverse();
 assert.deepEqual(R.parse(csv([order.map(i=>header[i]),order.map(i=>a[i])])),[a]);
 assert.throws(()=>R.parse(csv([header,a.slice(0,9)])));
 assert.throws(()=>R.parse(csv([header,[...a,'unexpected']])));
 assert.throws(()=>R.parse(csv([header,a,header])));
 assert.throws(()=>R.parse(csv([header,a])+'\\n"unterminated'));
});


test('Research Recovery UI accepts original text exports and rejects unsupported files',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
 const source=read('public/app.js');assert.equal(source,read('browser_public/app.js'));
 const start=source.indexOf('async function openResearchRecovery360(){'),end=source.indexOf('\nasync function openPhoneResearchApprovals',start);
 const elements={},el=()=>({value:'',disabled:false,replaceChildren(){},querySelectorAll(){return[];}});
 const $=id=>elements[id]??(elements[id]=el());let html='';
 const open=new Function('openModal','$','api','esc',source.slice(start,end)+';return openResearchRecovery360;')((_title,h)=>html=h,$,async()=>{},String);
 await open();assert.match(html,/id="sbcRecoveryFile"/);
 const file=$('#sbcRecoveryFile'),input=$('#sbcRecoveryInput'),status=$('#sbcRecoveryStatus');
 file.files=[{name:'research.csv',size:20,text:async()=> 'a,b\n1,2'}];await file.onchange();
 assert.equal(input.value,'a,b\n1,2');assert.match(status.textContent,/Loaded research.csv/);
 file.files=[{name:'wrong.xlsx',size:100,text:async()=>''}];await file.onchange();
 assert.equal(input.value,'');assert.match(status.textContent,/Choose a CSV/);
 assert.equal(file.disabled,false);assert.equal($('#sbcRecoveryPreview').disabled,false);
});


test('bulk phone approval validates eligible rows, reuses guarded decisions and halts on unconfirmed persistence',async()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.resolve(__dirname,'../public/app.js'),'utf8');
 const begin=source.indexOf('function sbcDamagedTaskIdentity('),end=source.indexOf('async function openPhoneResearchApprovals(',begin);
 assert.ok(begin>=0&&end>begin,'bulk approval is required');
 const {pick,run,damaged}=new Function(source.slice(begin,end)+';return {pick:sbcPhoneBatchCandidates,run:sbcApprovePhoneBatch,damaged:sbcDamagedTaskIdentity}')();
 const row=(i)=>({id:'t'+i,customerId:'c'+i,businessName:'Business '+i,linked:true,currentPhone:'',revision:'rev'+i,evidence:{outcome:'FOUND',phone:'+13055550'+String(i).padStart(3,'0'),businessName:'Business '+i,sourceUrl:'https://example.com'}});
 const rows=Array.from({length:23},(_,i)=>row(i));
 assert.equal(pick(rows,false).length,23);assert.equal(pick(rows,true).length,0);
 assert.equal(pick([...rows,{...rows[0],id:'duplicate'}],false).length,22);
 assert.equal(pick([{...row(0),currentPhone:'existing'},{...row(1),linked:false},{...row(2),businessName:'different'},{...row(3),evidence:{...row(3).evidence,outcome:'NOT_FOUND'}}],false).length,0);
 assert.equal(damaged('Café Álvarez'),false);assert.equal(damaged('broken\uFFFD'),true);
 const calls=[];const send=async(url,opt)=>{const x=rows[calls.length];calls.push(url);assert.deepEqual(JSON.parse(opt.body),{decision:'APPROVE_PHONE',revision:x.revision});return {ok:true,persistence:{verified:true},contactAuthorized:false,decision:{decision:'APPROVE_PHONE',customerId:x.customerId,phone:x.evidence.phone}};};
 const all=await run(rows,send,()=>true,()=>{});assert.equal(all.approved.length,23);assert.equal(calls.length,23);
 calls.length=0;const halted=await run(rows,async(url,opt)=>{if(calls.length===2)throw Error('persistence unknown');return send(url,opt);},()=>true,()=>{});
 assert.equal(halted.approved.length,2);assert.equal(halted.unconfirmed.item.id,'t2');assert.equal(halted.notAttempted.length,20);
 const stopped=await run(rows,send,()=>false,()=>{});assert.equal(stopped.notAttempted.length,23);
 assert.match(source,/id="sbcResearchApproveBatch"/);
 assert.match(source,/Identity review required · damaged CRM text/);
});
