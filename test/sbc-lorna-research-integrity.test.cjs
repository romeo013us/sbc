'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const S=require('../enterprise/integration/sbc-snapshot-tenants.cjs');
test('research address, city, ZIP and source survive a relational snapshot and restart',async()=>{
 const c={id:'lead1',tenantId:1,businessName:'Fixture',address:'100 Example Street',city:'Miami, FL',zip:'33101',verificationSource:'https://example.org/contact',leadIntelligence:{researchSubmittedBy:'r1',researchBrief:{googleBusinessUrl:'https://maps.google.com/'}}};
 let stored;
 const conn={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return [[]];if(sql.startsWith('INSERT INTO sbc_customers')){const keys=sql.match(/\((.*?)\) VALUES/)[1].split(', ');stored=Object.fromEntries(keys.map((k,i)=>[k,args[i]]));}return [{affectedRows:1}];}};
 await S.persist(conn,S.prepare({customers:[c]},1),{sqlDate:()=>null,sqlDateTime:()=>null,now:()=>''});
 assert(stored);
 assert.deepEqual(S.researchFieldsFromRow(stored),{address:c.address,city:c.city,zip:c.zip,verificationSource:c.verificationSource});
 assert.equal(JSON.parse(stored.lead_intelligence_json).researchSubmittedBy,'r1');
 assert.equal(c.leadIntelligence.researchLocationV1,undefined,'snapshot must not mutate live object');
});
test('legacy addresses survive and explicit clears do not resurrect a stale relational address',()=>{
 assert.deepEqual(S.researchFieldsFromRow({address:'Existing street',city:'Existing city',zip:'00123',lead_intelligence_json:'{}'}),{address:'Existing street',city:'Existing city',zip:'00123',verificationSource:''});
 assert.equal(S.researchFieldsFromRow({address:'Old address',lead_intelligence_json:JSON.stringify({researchLocationV1:{address:''}})}).address,'');
});
test('research editor guard defers redraw while editing or saving and protects drafts on navigation',()=>{
 const source=read('public/lead-research.js'),a=source.indexOf('function researchEditorProtected('),b=source.indexOf('function setTab(',a);
 assert(a>=0&&b>a);let confirmed=0;
 const context={researchEditor:null,window:{confirm(){confirmed++;return false;}}};
 vm.runInNewContext(source.slice(a,b),context);
 assert.equal(context.researchEditorProtected(),false);
 context.researchEditor={form:{isConnected:true},dirty:true,saving:false};
 assert.equal(context.researchEditorProtected(),true);
 assert.equal(context.canCloseResearchEditor(),false);assert.equal(confirmed,1);
 context.researchEditor.saving=true;assert.equal(context.canCloseResearchEditor(),false);assert.equal(confirmed,1);
});
test('both workstations share protected editor, save-next and server receipt validation',()=>{
 const ui=read('public/lead-research.js');assert.equal(ui,read('browser_public/lead-research.js'));new vm.Script(ui);
 assert.match(ui,/function drawLeads\(\)\{\s*if\(researchEditorProtected\(\)\)return;/);
 assert.match(ui,/Save & open next/);assert.match(ui,/receipt\.persistence\?\.verified!==true/);
 assert.match(ui,/researchEditor\.dirty=true/);
 assert.match(read('server.js'),/SNAPSHOT_TENANTS\.researchFieldsFromRow\(r\)/);
});

test('revision tracks editable research and assignment changes, not unrelated timestamp noise',()=>{
 const c={id:'c1',tenantId:1,businessName:'Business',phone:'3055550111',assignedTo:'r1',verificationStatus:'Needs Verification'};
 assert.match(S.researchRevision(c),/^[a-f0-9]{64}$/);
 assert.equal(S.researchRevision(c),S.researchRevision({...c,updatedAt:'later'}));
 for(const change of [{phone:'3055550112'},{assignedTo:'jm'},{doNotCall:true},{address:'New address'},{verificationStatus:'Sales Ready'}])
  assert.notEqual(S.researchRevision(c),S.researchRevision({...c,...change}));
});
test('actual correction route requires writer, revision and matching durable readback',async()=>{
 const source=read('server.js'),a=source.indexOf("app.post('/api/v9/lead-verification/:id',auth,"),b=source.indexOf('// SBC PHONE RECOVERY:',a);
 assert(a>=0&&b>a);
 function fixture({writer=true,match=true}={}){
  const c={id:'c1',tenantId:1,researcherId:'r1',businessName:'Business',phone:'3055550111',assignedTo:'r1',status:'Lead',verificationStatus:'Needs Verification',leadIntelligence:{}};
  let handler,writes=0;
  const context={app:{post(_p,_a,fn){handler=fn}},auth(){},db:{customers:[c]},sbcLornaRole:u=>u.role==='lead_researcher',requireRequestTenant:r=>r.tenantId,sbcTaskWriterReady:()=>writer,SNAPSHOT_TENANTS:S,normalizeLeadQuality(){},now:()=> '2026-12-13T16:00:00Z',audit(){},enqueueLeadAssist(){},saveData:async()=>{writes++;},mysqlPool:{query:async(sql,args)=>{assert.match(sql,/WHERE id=\? AND tenant_id=\?/);assert.deepEqual(Array.from(args),['c1',1]);return [[{id:'c1',tenant_id:1,address:'',phone:match?c.phone:'old',lead_intelligence_json:JSON.stringify({researchLocationV1:{address:c.address||''}})}]];}},require:p=>{assert.equal(p,'./enterprise/crm-text-integrity-v66140.cjs');return require('../enterprise/crm-text-integrity-v66140.cjs');}};
  vm.runInNewContext(source.slice(a,b),context);
  return {c,writes:()=>writes,call:async(body)=>{const out={code:200};await handler({user:{id:'r1',role:'lead_researcher'},params:{id:'c1'},tenantId:1,body},{setHeader(){},status(n){out.code=n;return this},json(v){out.body=v;return this}});return out;}};
 }
 let f=fixture({writer:false});assert.equal((await f.call({phone:'3055550122',researchRevision:S.researchRevision(f.c)})).code,423);assert.equal(f.writes(),0);
 f=fixture();assert.equal((await f.call({phone:'3055550122',researchRevision:'bad'})).code,409);assert.equal(f.writes(),0);
 let result=await f.call({phone:'3055550122',address:'New street',researchRevision:S.researchRevision(f.c)});assert.equal(result.code,200);assert.equal(result.body.persistence.verified,true);
 f=fixture({match:false});result=await f.call({phone:'3055550122',researchRevision:S.researchRevision(f.c)});assert.equal(result.code,503);assert.equal(result.body.ok,false);
});


async function exerciseAssignmentMutation(source, assert, compile, fail=false){
 const a=source.indexOf('var assignedTaskSequence=0'),b=source.indexOf('function renderDailyPlan',a);
 assert.ok(a>=0&&b>a);
 function element(tag,cls,text){return {tag,cls,text,children:[],disabled:false,append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes}}}
 const list=element('div'),status=element('p'),button=element('button'),nodes={'assigned-task-list':list,'assigned-task-status':status,'assigned-task-refresh':button};
 const tasks=[{id:'one',title:'First',status:'Open'},{id:'two',title:'Second',status:'Open'}];
 let gets=0,posts=0,resolveWrite;
 const api=async(_path,opts)=>{if(opts){posts++;return new Promise(resolve=>{resolveWrite=resolve})}gets++;return {ok:true,tasks,total:tasks.length}};
 const load=compile(source.slice(a,b),{user:{id:'r1'},$:id=>nodes[id],api,element,txt(){},window:{confirm:()=>true},phoneResearchDrafts:new Map(),errorMessage:e=>e.message});
 await load();
 const first=list.children[0].children[1].children[0],second=list.children[1].children[1].children[0];
 first.onclick();
 await load();
 assert.equal(gets,1,'refresh must not replace rows while assignment write is pending');
 second.onclick();
 assert.equal(posts,1,'a different task must not start another write before the first settles');
 resolveWrite(fail?{ok:false}:{ok:true,task:{id:'one',status:'In Progress'}});
 for(let i=0;i<20;i++)await Promise.resolve();
 if(fail){assert.equal(gets,1);assert.equal(button.disabled,false);first.onclick();assert.equal(posts,2,'failed write releases lock');resolveWrite({ok:true,task:{id:'one',status:'In Progress'}});for(let i=0;i<20;i++)await Promise.resolve();}
 assert.equal(gets,2,'confirmed write triggers one refresh');
}

test('assigned task writes serialize refresh and other task mutations until confirmed',async()=>{
 const compile=(code,context)=>vm.runInNewContext(code+'\nloadAssignedTasks',context);
 await exerciseAssignmentMutation(read('public/lead-research.js'),assert,compile);
});
test('failed assigned task write releases the mutation lock and permits a retry',async()=>{
 const compile=(code,context)=>vm.runInNewContext(code+'\nloadAssignedTasks',context);
 await exerciseAssignmentMutation(read('public/lead-research.js'),assert,compile,true);
});


function assignmentSearchFixture(source, compile){
 const a=source.indexOf("app.get('/api/workforce/assigned-tasks',auth,"),b=source.indexOf('// Dedicated production staff',a);
 if(a<0||b<a)throw Error('route missing');
 const actor={id:'r1',tenantId:1,role:'researcher',active:true};
 const customers=Array.from({length:243},(_,i)=>({id:'crm-'+i,tenantId:1,businessName:'Shop '+i,phone:i===240?'3055550123':''}));
 customers.push({id:'foreign',tenantId:2,businessName:'Secret foreign'});
 const tasks=customers.map((c,i)=>({id:'task-'+i,customerId:c.id,tenantId:c.tenantId,assignedTo:'r1',status:'Open',phoneResearchHandoff:true,dueAt:'2026-12-14'}));
 tasks.push({id:'other',customerId:'crm-240',tenantId:1,assignedTo:'r2',status:'Open',phoneResearchHandoff:true});
 const db={customers,tasks,users:[actor]};let handler;
 compile(source.slice(a,b),{app:{get(_p,_a,fn){handler=fn}},auth(){},db,sbcTaskRequestTenant:r=>r.tenantId,sbcTaskUnique:(rows,id)=>{const m=rows.filter(r=>r.id===id);return m.length===1?m[0]:null},sbcTaskTenant:r=>r.tenantId,sbcTaskOwnership:r=>r.tenantId,sbcTaskWriterReady:()=>true,MYSQL_RECOVERY_EVALUATED:true,MYSQL_RECOVERY_REQUIRED:false,mysqlPool:{},sbcTaskError:(res,status,error)=>res.status(status).json({error})});
 return query=>{let out;handler({tenantId:1,user:actor,query},{setHeader(){},status(){return this},json(v){out=v}});return out};
}
function exerciseAssignmentSearch(source,assert,compile){
 const run=assignmentSearchFixture(source,compile);
 let r=run({q:'crm-240'});assert.equal(r.total,1,'exact CRM ID finds a record beyond initial 100');assert.equal(r.tasks[0].researchLead.id,'crm-240');assert.equal(r.tasks[0].researchLead.phone,'3055550123');
 r=run({q:'SHOP 240'});assert.equal(r.total,1);assert.equal(r.tasks[0].id,'task-240');
 r=run({page:'3'});assert.equal(r.tasks.length,43);assert.equal(r.total,243);
 r=run({q:'foreign'});assert.equal(r.total,0);
 r=run({q:'other'});assert.equal(r.total,0);
}

test('assigned CRM lookup finds records across pages and denies other tenants and assignees',()=>{
 exerciseAssignmentSearch(read('server.js'),assert,(code,context)=>vm.runInNewContext(code,context));
});
test('both research views expose assigned search and CRM ID search',()=>{
 const js=read('public/lead-research.js'),html=read('public/lead-research.html');
 assert.equal(js,read('browser_public/lead-research.js'));assert.equal(html,read('browser_public/lead-research.html'));
 assert.match(js,/\[c\.id,c\.businessName/);assert.match(html,/id="assigned-task-search"/);assert.match(html,/Find assigned business/);
});


async function exerciseDurableDraft(source,assert,compile){
 const a=source.indexOf("app.post('/api/workforce/assigned-tasks/:id/draft',auth,"),b=source.indexOf('// Researcher readback uses',a);
 assert.ok(a>=0&&b>a,'authenticated draft route exists');
 const actor={id:'r1',tenantId:1,role:'researcher',active:true},task={id:'t1',tenantId:1,assignedTo:'r1',status:'In Progress',phoneResearchHandoff:true};
 const db={users:[actor],tasks:[task]};let handler,stored,fail=false;
 const context={app:{post(_p,_a,fn){handler=fn}},auth(){},db,sbcTaskSerialize:fn=>fn(),sbcTaskRequestTenant:r=>r.tenantId,sbcTaskUnique:(rows,id)=>rows.find(r=>r.id===id),sbcTaskTenant:r=>r.tenantId,sbcTaskOwnership:r=>r.tenantId,sbcTaskWriterReady:()=>true,sbcTaskError:(res,status,error)=>res.status(status).json({ok:false,error}),now:()=> '2026-12-13T22:00:00Z',saveData:async()=>{if(fail)throw Error('write failed');stored=JSON.parse(JSON.stringify(task));},mysqlPool:{query:async()=>[[{tasks:JSON.stringify(stored?[stored]:[])}]]}};
 compile(source.slice(a,b),context);
 async function call(body,tenantId=1){let output={status:200};await handler({tenantId,user:actor,params:{id:'t1'},body},{setHeader(){},status(n){output.status=n;return this},json(v){output.body=v;return this}});return output;}
 const fields={outcome:'',phone:'3055550123',notes:'Partial research',businessName:'Example'};
 let r=await call({version:0,fields});assert.equal(r.status,200);assert.equal(r.body.draft.version,1);assert.equal(stored.researchDraft.fields.notes,'Partial research');assert.equal(task.status,'In Progress');assert.equal(task.researchEvidence,undefined);
 r=await call({version:0,fields});assert.equal(r.status,409);
 r=await call({version:1,fields:{notes:'Changed'}},2);assert.equal(r.status,403);
 r=await call({version:1,fields:{notes:'x',assignedTo:'r2'}});assert.equal(r.status,400);
 fail=true;r=await call({version:1,fields:{notes:'Unsaved'}});assert.equal(r.status,503);assert.equal(task.researchDraft.version,1);assert.equal(task.researchDraft.fields.notes,'Partial research');
 fail=false;task.status='Completed';r=await call({version:1,fields});assert.equal(r.status,409);
}

test('unfinished phone research survives a confirmed durable save without completing the assignment',async()=>{
 await exerciseDurableDraft(read('server.js'),assert,(code,context)=>vm.runInNewContext(code,context));
});
test('research draft UI uses authenticated save, restores saved fields, and preserves mirrored assets',()=>{
 const ui=read('public/lead-research.js');assert.equal(ui,read('browser_public/lead-research.js'));new vm.Script(ui);
 assert.match(ui,/Save draft & resume later/);assert.match(ui,/task\.researchDraft\?\.fields/);assert.match(ui,/\/draft'/);
});


test('researcher role guard permits only scoped draft POST, not owner APIs',()=>{
 const src=read('server.js'),a=src.indexOf('function sbcLornaAllowedRequest('),b=src.indexOf('\n}',a)+2;
 const policy=vm.runInNewContext(src.slice(a,b)+'\nsbcLornaAllowedRequest',{require:()=>({allowed:()=>false})});
 const user={id:'r1'},path='/api/workforce/assigned-tasks/t1/draft';
 assert.equal(policy({path,method:'POST'},user),true);
 assert.equal(policy({path,method:'GET'},user),false);
 assert.equal(policy({path:'/api/owner/research-approvals',method:'POST'},user),false);
});
