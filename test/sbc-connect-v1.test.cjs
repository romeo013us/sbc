'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),P=require('../enterprise/sbc-connect-policy-v1.cjs');
const people=P.directory([{id:'a',tenantId:1,role:'account_manager'},{id:'b',tenantId:1,role:'fulfillment'},{id:'x',tenantId:2,role:'owner'},{id:'z',tenantId:1,role:'owner',active:false}],1);
test('directory and recipient validation isolate tenants and active roles',()=>{assert.deepEqual(people.map(x=>x.id),['a','b']);const m={id:'a1234567-1234-4234-8234-123456789abc',to:'b',message:'test',priority:'action'};assert.equal(P.validate(m,people[0],people).to,'b');for(const to of ['a','x','z'])assert.throws(()=>P.validate({...m,to},people[0],people));});
test('exact route allowlist does not grant general access',()=>{assert(P.allowed('GET','/api/sbc/connect/v1/inbox'));assert(P.allowed('POST','/api/sbc/connect/v1/send'));assert(!P.allowed('GET','/api/sbc/connect/v1/send'));assert(!P.allowed('POST','/api/sbc/connect/v1/admin'));});
test('automatic alerts stay inside assigned work and tenant',()=>{const tasks=[{id:'a1',tenantId:1,assignedTo:'a',dueAt:'2020-01-01'},{id:'b1',tenantId:1,assignedTo:'b',dueAt:'2020-01-01'},{id:'foreign',tenantId:2,assignedTo:'a',dueAt:'2020-01-01'}];assert.deepEqual(P.taskAlerts(tasks,1,people[0],people).map(x=>x.ref),['a1']);});
test('all five workstations include mirrored Connect UI',()=>{for(const name of ['index.html','lead-research.html','sbc-account-manager-v1.html','hr-workstation.html','sbc-production-workstation.html','sbc-connect-v1.js','sbc-connect-v1.css']){const a=fs.readFileSync('public/'+name,'utf8'),b=fs.readFileSync('browser_public/'+name,'utf8');assert.equal(a,b);if(name.endsWith('.html')){assert.match(a,/id="sbcConnectEntry"/);if(name==='index.html'){assert.match(a,/id="sbc-lazy-connect-360"/);assert.doesNotMatch(a,/<script\b[^>]*src="\/sbc-connect-v1\.js/);assert.equal([...a.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g)].length,76);assert.equal([...a.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].length,5);}else assert.match(a,/src="\/sbc-connect-v1\.js\?v=20261130-r2"/);}}});
test('routes mount behind authenticated CRM boundary',()=>{const seen=[],app={get:(...x)=>seen.push(x),post:(...x)=>seen.push(x)},auth=()=>{};require('../routes/sbc-connect-v1.cjs').register(app,{auth,getContext:()=>({}),tenantForRead:()=>1});assert.equal(seen.length,3);assert(seen.every(r=>r[1]===auth));});

test('default CRM route contract unchanged; explicit opt-in mounts precisely three authenticated Connect endpoints',()=>{const register=require('../routes/crm.js'),auth=()=>{},getContext=()=>({}),make=()=>{const seen=[];return {seen,get:(...x)=>seen.push(x),post:(...x)=>seen.push(x)}};const off=make(),on=make();register(off,{auth,getContext,connectEnabled:false});register(on,{auth,getContext,connectEnabled:true});const added=on.seen.filter(x=>x[0].startsWith('/api/sbc/connect/v1/'));assert.equal(off.seen.filter(x=>x[0].startsWith('/api/sbc/connect/v1/')).length,0);assert.deepEqual(added.map(x=>x[0]).sort(),['/api/sbc/connect/v1/inbox','/api/sbc/connect/v1/read','/api/sbc/connect/v1/send']);assert(added.every(x=>x[1]===auth));});
test('AM Connect entry does not occupy tablet header action row',()=>{for(const dir of ['public','browser_public']){const a=fs.readFileSync(dir+'/sbc-account-manager-v1.html','utf8');assert(!a.slice(a.indexOf('<div class="top-actions">'),a.indexOf('</header>')).includes('sbcConnectEntry'));assert.match(a,/<div class="sidebar-bottom"><a class="back"[^>]*#sbc-team-handbook[^>]*>[^<]*<\/a><span id="sbcConnectEntry"/);}});

test('combined release retains the handbook and communication access for every workstation',()=>{for(const name of ['index.html','lead-research.html','sbc-account-manager-v1.html','hr-workstation.html','sbc-production-workstation.html']){const a=fs.readFileSync('public/'+name,'utf8');assert.match(a,/href="\/sbc-academy360-employee-training\.html#sbc-team-handbook"/);assert.match(a,/id="sbcConnectEntry"/);}});
test('Connect rejects unauthenticated, cross-tenant, inactive and read-only writes before SQL',async()=>{
 const {runWithTenantContext}=require('../enterprise/tenant-context.cjs');let calls=0,writer=false;
 const users=[{id:'a',tenantId:1,role:'account_manager'},{id:'b',tenantId:1,role:'fulfillment'},{id:'x',tenantId:2,role:'owner'},{id:'z',tenantId:1,role:'owner',active:false}];
 const map=new Map(),app={get:(p,...h)=>map.set(p,h.at(-1)),post:(p,...h)=>map.set(p,h.at(-1))};
 const context={db:{users,tasks:[]},mysqlPool:{query:async()=>{calls++;throw Error('unexpected SQL');}},connectWriterReady:()=>writer};
 require('../routes/sbc-connect-v1.cjs').register(app,{auth:()=>{},getContext:()=>context,tenantForRead:()=>1});
 const res=()=>({code:200,status(n){this.code=n;return this;},json(v){this.body=v;return this;},setHeader(){}});
 const route=map.get('/api/sbc/connect/v1/send'),request=(u)=>({user:u,body:{id:'a1234567-1234-4234-8234-123456789abc',to:'b',message:'hi',priority:'action'}});
 for(const u of [users[2],users[3]]){const r=res();await runWithTenantContext({tenantId:1,actorId:u.id,role:u.role},()=>route(request(u),r));assert.equal(r.code,403);}
 const r=res();await runWithTenantContext({tenantId:1,actorId:'a',role:'account_manager'},()=>route(request(users[0]),r));assert.equal(r.code,423);
 assert.equal(calls,0);
});

async function exercise(assert,register,withIdentity){
 const rows=new Map();let calls=0,writer=true;
 const users=[{id:'am',tenantId:1,role:'account_manager'},{id:'prod',tenantId:1,role:'fulfillment'},{id:'owner',tenantId:1,role:'owner'},{id:'foreign',tenantId:2,role:'owner'}];
 const pool={async query(sql,args){
  calls++;const [tenant,x,y,z]=args;const matches=(fn)=>[...rows.values()].filter(r=>r.tenant_id===tenant&&fn(r));
  if(sql.startsWith('INSERT INTO ')){const [t,id,sender,recipient,message,priority]=args,key=[t,sender,id].join('|');if(rows.has(key))throw Object.assign(Error('duplicate'),{code:'ER_DUP_ENTRY'});rows.set(key,{tenant_id:t,id,sender_id:sender,recipient_id:recipient,message,priority,created_at:'2026-11-30 12:00:00',read_at:null});return [{affectedRows:1}];}
  if(sql.startsWith('UPDATE ')){const r=rows.get([tenant,y,z].join('|'));if(r&&r.recipient_id===x){r.read_at||='2026-11-30 12:05:00';return [{affectedRows:1}];}return [{affectedRows:0}];}
  if(sql.startsWith('SELECT id,recipient_id,message,priority '))return [matches(r=>r.sender_id===x&&r.id===y)];
  if(sql.startsWith('SELECT read_at '))return [matches(r=>r.recipient_id===x&&r.sender_id===y&&r.id===z)];
  if(sql.includes('FROM sbc_customers'))return [[]];
  if(sql.includes('COUNT(*)'))return [[{total:matches(r=>r.recipient_id===x&&!r.read_at).length}]];
  if(sql.includes('recipient_id=?'))return [matches(r=>r.recipient_id===x)];
  if(sql.includes('sender_id=?'))return [matches(r=>r.sender_id===x)];
  throw Error('unexpected SQL '+sql);
 }};
 const handlers=new Map(),app={get:(p,...h)=>handlers.set(p,h.at(-1)),post:(p,...h)=>handlers.set(p,h.at(-1))};
 register(app,{auth:()=>{},getContext:()=>({db:{users,tasks:[]},mysqlPool:pool,connectWriterReady:()=>writer}),tenantForRead:()=>1});
 async function invoke(path,user,body,tenant=1,identity=true){
  const res={code:200,status(n){this.code=n;return this;},json(v){this.body=v;return this;},setHeader(){}};
  const fn=()=>handlers.get('/api/sbc/connect/v1/'+path)({user,body},res);
  if(identity)await withIdentity({tenantId:tenant,actorId:user.id,role:user.role},fn);else await fn();return res;
 }
 const message={id:'a1234567-1234-4234-8234-123456789abc',to:'prod',message:'Order update',priority:'action'};
 let r=await invoke('send',users[0],message,1,false);assert.equal(r.code,403);
 r=await invoke('send',users[0],message,2);assert.equal(r.code,403);assert.equal(calls,0);
 r=await invoke('send',users[0],message);assert.equal(r.body.stored,true);
 r=await invoke('send',users[0],message);assert.equal(r.body.stored,true);assert.equal(rows.size,1);
 r=await invoke('send',users[0],{...message,message:'Changed'});assert.equal(r.code,409);assert.equal(rows.size,1);
 r=await invoke('inbox',users[1]);assert.equal(r.body.unread,1);assert.equal(r.body.received[0].message,'Order update');
 r=await invoke('read',users[2],{id:message.id,sender:'am'});assert.equal(r.code,404);
 r=await invoke('read',users[1],{id:message.id,sender:'am'});assert.equal(r.body.acknowledged,true);
 r=await invoke('inbox',users[1]);assert.equal(r.body.unread,0);
 r=await invoke('inbox',users[0]);assert.equal(r.body.sent[0].read_at,'2026-11-30 12:05:00');
 writer=false;const previous=calls;r=await invoke('send',users[0],message);assert.equal(r.code,423);assert.equal(calls,previous);
}
test('Connect API round-trip, retry deduplication, participant read receipts and writer protection',()=>exercise(assert,require('../routes/sbc-connect-v1.cjs').register,require('../enterprise/tenant-context.cjs').runWithTenantContext));

async function checkRevenueAlerts(assert,collect){
 const calls=[];
 const pool={async query(sql,args){calls.push({sql,args});if(sql.includes('FROM sbc_renewals'))return [[
 {id:'r1',customer_id:'c1',tenant_id:1,assigned_to:'am',due_date:'2026-12-04',status:'Upcoming'},
 {id:'r2',customer_id:'c2',tenant_id:1,assigned_to:'other',due_date:'2026-12-05',status:'Upcoming'},
 {id:'r3',customer_id:'c3',tenant_id:2,assigned_to:'am',due_date:'2026-12-05',status:'Upcoming'},
 {id:'r4',customer_id:'c4',tenant_id:1,assigned_to:'am',due_date:'2026-12-06',status:'Paid'},
 {id:'r5',customer_id:'c5',tenant_id:1,assigned_to:'am',due_date:'2027-07-01',status:'Upcoming'}]];
 if(sql.includes('FROM sbc_research_feedback_v1'))return [[{id:'f1',tenant_id:1,researcher_id:'lorna',status:'OPEN'},{id:'f2',tenant_id:1,researcher_id:'other',status:'OPEN'},{id:'f3',tenant_id:2,researcher_id:'lorna',status:'OPEN'}]];
 if(sql.includes('FROM sbc_lead_handoffs_v1'))return [[{id:'h1',tenant_id:1,status:'ASSIGNED',manager_id:'am',assigned_to:'am',ownership_manager:'am'},{id:'h2',tenant_id:1,status:'ASSIGNED',manager_id:'am',assigned_to:'other',ownership_manager:'am'},{id:'h3',tenant_id:1,status:'READY_FOR_REVIEW'},{id:'h4',tenant_id:2,status:'READY_FOR_REVIEW'}]];
 throw Error('unexpected query');}};
 let r=await collect({pool,tenant:1,actor:{id:'am',role:'account_manager'},today:'2026-11-30'});
 assert.deepEqual(r.alerts.map(a=>a.ref),['r1','h1']);
 assert.equal(r.sources.renewals,'available');assert.equal(r.sources.handoffs,'available');
 assert(calls.every(c=>c.args[0]===1));
 assert(calls.some(c=>c.sql.includes('c.assigned_to=?')&&c.args.includes('am')));
 r=await collect({pool,tenant:1,actor:{id:'lorna',role:'lead_researcher'},today:'2026-11-30'});assert.deepEqual(r.alerts.map(a=>a.ref),['f1']);
 r=await collect({pool,tenant:1,actor:{id:'owner',role:'owner'},today:'2026-11-30'});assert.deepEqual(r.alerts.map(a=>a.ref),['r1','r2','h3']);
 const start=calls.length;r=await collect({pool,tenant:1,actor:{id:'hr',role:'hr_manager'},today:'2026-11-30'});assert.equal(r.alerts.length,0);assert.equal(calls.length,start);
 r=await collect({pool:{query:async()=>{throw Error('missing table');}},tenant:1,actor:{id:'am',role:'account_manager'},today:'2026-11-30'});assert.equal(r.sources.renewals,'unavailable');assert.equal(r.sources.handoffs,'unavailable');assert.equal(r.alerts.length,0);
}
test('revenue alerts project renewals and research work to the responsible role without contact or assignment changes',()=>checkRevenueAlerts(assert,require('../enterprise/sbc-connect-revenue-alerts.cjs').collect));
