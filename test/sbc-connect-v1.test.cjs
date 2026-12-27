'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),P=require('../enterprise/sbc-connect-policy-v1.cjs');
const people=P.directory([{id:'a',tenantId:1,role:'account_manager'},{id:'b',tenantId:1,role:'fulfillment'},{id:'x',tenantId:2,role:'owner'},{id:'z',tenantId:1,role:'owner',active:false}],1);
test('directory and recipient validation isolate tenants and active roles',()=>{assert.deepEqual(people.map(x=>x.id),['a','b']);const m={id:'a1234567-1234-4234-8234-123456789abc',to:'b',message:'test',priority:'action'};assert.equal(P.validate(m,people[0],people).to,'b');for(const to of ['a','x','z'])assert.throws(()=>P.validate({...m,to},people[0],people));});
test('exact route allowlist does not grant general access',()=>{assert(P.allowed('GET','/api/sbc/connect/v1/inbox'));assert(P.allowed('POST','/api/sbc/connect/v1/send'));assert(!P.allowed('GET','/api/sbc/connect/v1/send'));assert(!P.allowed('POST','/api/sbc/connect/v1/admin'));});
test('automatic alerts stay inside assigned work and tenant',()=>{const tasks=[{id:'a1',tenantId:1,assignedTo:'a',dueAt:'2020-01-01'},{id:'b1',tenantId:1,assignedTo:'b',dueAt:'2020-01-01'},{id:'foreign',tenantId:2,assignedTo:'a',dueAt:'2020-01-01'}];assert.deepEqual(P.taskAlerts(tasks,1,people[0],people).map(x=>x.ref),['a1']);});
test('all five workstations include mirrored Connect UI',()=>{for(const name of ['index.html','lead-research.html','sbc-account-manager-v1.html','hr-workstation.html','sbc-production-workstation.html','sbc-connect-v1.js','sbc-connect-v1.css']){const a=fs.readFileSync('public/'+name,'utf8'),b=fs.readFileSync('browser_public/'+name,'utf8');assert.equal(a,b);if(name.endsWith('.html')){assert.match(a,/id="sbcConnectEntry"/);if(name==='index.html'){assert.match(a,/id="sbc-lazy-connect-360"/);assert.doesNotMatch(a,/<script\b[^>]*src="\/sbc-connect-v1\.js/);assert.equal([...a.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g)].length,77);assert.match(a,/sbc-ai-human-review-center-v1\.js/);assert.equal([...a.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].length,5);}else assert.match(a,/src="\/sbc-connect-v1\.js\?v=20261216-connect-workflow-alerts"/);}}});
test('routes mount behind authenticated CRM boundary',()=>{const seen=[],app={get:(...x)=>seen.push(x),post:(...x)=>seen.push(x)},auth=()=>{};require('../routes/sbc-connect-v1.cjs').register(app,{auth,getContext:()=>({}),tenantForRead:()=>1});assert.equal(seen.length,4);assert(seen.some(r=>r[0]==='/api/sbc/connect/v1/workflow-alerts'));assert(seen.every(r=>r[1]===auth));});

test('default CRM route contract unchanged; explicit opt-in mounts precisely four authenticated Connect endpoints',()=>{const register=require('../routes/crm.js'),auth=()=>{},getContext=()=>({}),make=()=>{const seen=[];return {seen,get:(...x)=>seen.push(x),post:(...x)=>seen.push(x)}};const off=make(),on=make();register(off,{auth,getContext,connectEnabled:false});register(on,{auth,getContext,connectEnabled:true});const added=on.seen.filter(x=>x[0].startsWith('/api/sbc/connect/v1/'));assert.equal(off.seen.filter(x=>x[0].startsWith('/api/sbc/connect/v1/')).length,0);assert.deepEqual(added.map(x=>x[0]).sort(),['/api/sbc/connect/v1/inbox','/api/sbc/connect/v1/read','/api/sbc/connect/v1/send','/api/sbc/connect/v1/workflow-alerts']);assert(added.every(x=>x[1]===auth));});
test('AM Connect entry does not occupy tablet header action row',()=>{for(const dir of ['public','browser_public']){const a=fs.readFileSync(dir+'/sbc-account-manager-v1.html','utf8');assert(!a.slice(a.indexOf('<div class="top-actions">'),a.indexOf('</header>')).includes('sbcConnectEntry'));assert.match(a,/<\/nav><div id="sbcConnectEntry" class="sbc-connect-sidebar" aria-label="Team Messaging 360"><\/div>/);assert.equal((a.match(/id="sbcConnectEntry"/g)||[]).length,1);}});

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
 r=await collect({pool,tenant:1,actor:{id:'owner',role:'owner'},today:'2026-11-30'});assert.deepEqual(r.alerts.map(a=>a.ref),['r1','r2','h2','h3']);
 const start=calls.length;r=await collect({pool,tenant:1,actor:{id:'hr',role:'hr_manager'},today:'2026-11-30'});assert.equal(r.alerts.length,0);assert.equal(calls.length,start);
 r=await collect({pool:{query:async()=>{throw Error('missing table');}},tenant:1,actor:{id:'am',role:'account_manager'},today:'2026-11-30'});assert.equal(r.sources.renewals,'unavailable');assert.equal(r.sources.handoffs,'unavailable');assert.equal(r.alerts.length,0);
}
test('revenue alerts project renewals and research work to the responsible role without contact or assignment changes',()=>checkRevenueAlerts(assert,require('../enterprise/sbc-connect-revenue-alerts.cjs').collect));

function checkFollowup(assert,p){const staff=p.directory([{id:'am',tenantId:1,role:'account_manager'},{id:'owner',tenantId:1,role:'owner'},{id:'other',tenantId:1,role:'account_manager'}],1);const t={id:'review',tenantId:1,assignedTo:'am',status:'Open',dueAt:'2026-12-02T15:00:00Z',productionFollowUp:{orderId:'order1',contactAuthorized:false}};const now=Date.parse('2026-11-30T15:00:00Z');assert.deepEqual(p.taskAlerts([t],1,staff[0],staff,now).map(x=>x.kind),['postdelivery_review']);assert.equal(p.taskAlerts([t],1,staff[2],staff,now).length,0);assert.equal(p.taskAlerts([{...t,tenantId:2}],1,staff[0],staff,now).length,0);assert.equal(p.taskAlerts([{...t,status:'Completed'}],1,staff[0],staff,now).length,0);assert.equal(p.taskAlerts([t],1,staff[0],staff,Date.parse('2026-12-03T15:00:00Z'))[0].kind,'postdelivery_overdue');}
async function checkMismatch(assert,collect){const queries=[];const pool={async query(sql,args){queries.push({sql,args});if(sql.includes('FROM sbc_renewals'))return [[]];return [[{id:'h-bad',tenant_id:1,status:'ASSIGNED',manager_id:'am',assigned_to:'lorna',ownership_manager:'am'},{id:'h-good',tenant_id:1,status:'ASSIGNED',manager_id:'am',assigned_to:'am',ownership_manager:'am'},{id:'h-missing',tenant_id:1,status:'ASSIGNED',manager_id:'am',assigned_to:null,ownership_manager:null},{id:'h-foreign',tenant_id:2,status:'ASSIGNED',manager_id:'am',assigned_to:'other',ownership_manager:'am'}]];}};const out=await collect({pool,tenant:1,actor:{id:'owner',role:'owner'},today:'2026-11-30'});assert.deepEqual(out.alerts.map(x=>[x.kind,x.ref]),[['ownership_review','h-bad'],['ownership_review','h-missing']]);assert(queries.every(q=>q.args[0]===1));assert(queries.some(q=>q.sql.includes('LEFT JOIN sbc_account_ownership_v1')));}
test('postdelivery alerts are visible immediately, scoped and become overdue',()=>checkFollowup(assert,P));
test('owner sees conflicting research and CRM assignment without changing it',()=>checkMismatch(assert,require('../enterprise/sbc-connect-revenue-alerts.cjs').collect));

test('synthetic lifecycle: research handoff, customer inquiry, payment evidence, approval, delivery, retention and renewal alert',async()=>{
 const H=require('../enterprise/sbc-lorna-handoff-v1.cjs'),J=require('../enterprise/sbc-connected-journey.cjs'),F=require('../enterprise/sbc-production-followup.cjs'),P=require('../enterprise/sbc-connect-policy-v1.cjs'),A=require('../enterprise/sbc-connect-revenue-alerts.cjs');
 const at='2026-11-30T15:00:00.000Z',owner={id:'boss',tenantId:1,role:'owner',active:true},am={id:'am',tenantId:1,role:'account_manager',active:true},lorna={id:'lorna',tenantId:1,role:'lead_researcher',active:true};
 const customer={id:'c1',tenantId:1,assignedTo:'lorna',status:'Lead',businessName:'Synthetic business',email:'buyer@example.invalid',phone:'+13055550123',verificationStatus:'verified'};
 const hand=H.createMemoryHandoffRepository({customers:[customer],workers:[owner,am,lorna]}),service=H.createHandoffService({repository:hand,clock:()=>new Date(at)});
 const h=await service.submit(lorna,{customerId:customer.id,summary:'Synthetic research verified'});assert.equal(h.status,'READY_FOR_REVIEW');
 assert.equal((await service.assign(owner,{handoffId:h.id,managerId:am.id})).status,'ASSIGNED');
 assert.equal((await service.queue(am)).length,1);
 // Explicit test fixture boundary: simulate a separately authorized canonical CRM transfer.
 // Research assignment alone intentionally does NOT write sbc_customers.assigned_to.
 const db={users:[owner,am,lorna],customers:[{...customer,assignedTo:am.id}],orders:[],appointments:[],tasks:[],activities:[]};let seq=0;
 const journey=J.createService({db,id:p=>p+'_'+(++seq),now:()=>at,writerReady:()=>true,save:async()=>({persisted:true})});
 const inquiry={requestId:'synthetic_callback_123456789012',businessName:customer.businessName,contactName:'Synthetic buyer',email:customer.email,phone:customer.phone,intent:'callback',preferredWindow:'Monday afternoon',timeZone:'America/New_York',message:'Please call about website services.',serviceSlug:'website-design',packageId:'starter'};
 await journey.intake(1,inquiry);await journey.intake(1,inquiry);assert.equal(db.customers.length,1);assert.equal(db.tasks.length,1);assert.equal(db.tasks[0].assignedTo,am.id);
 const detail=()=>journey.detail(customer.id,am,1);
 await journey.review(customer.id,am,1,{inquiryId:detail().inquiries[0].id,verified:true});
 assert(db.tasks.some(t=>t.journeyTaskKey==='callback:'+customer.id&&t.assignedTo===am.id));
 // Synthetic capture record, never a real Square charge.
 const order={id:'order1',tenantId:1,customerId:customer.id,product:'Business Starter Website',price:199,paymentStatus:'Paid',notes:JSON.stringify({squareOrderId:'sqorder1',squarePaymentId:'sqpay1',squarePaymentStatus:'PAID',squarePaymentCompletedAt:at})};
 // Exercise genuinely uncollected, status-only and refunded orders before accepting recorded provider capture.
 const payment=require('../enterprise/v6640-payment-evidence.cjs');
 const noDelivery=()=>db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').length;
 db.orders.push({...order,paymentStatus:'Pending',notes:JSON.stringify({squareOrderId:'sqorder1',squarePaymentStatus:'PENDING'})});
 assert.equal(payment.providerCapturedSquare(db.orders[0]),false);await journey.reconcile(owner,1);assert.equal(noDelivery(),0);
 db.orders[0]={...order,paymentStatus:'Paid',notes:'{}'};assert.equal(payment.providerCapturedSquare(db.orders[0]),false);await journey.reconcile(owner,1);assert.equal(noDelivery(),0);
 db.orders[0]={...order,paymentStatus:'Refunded'};assert.equal(payment.providerCapturedSquare(db.orders[0]),false);await journey.reconcile(owner,1);assert.equal(noDelivery(),0);
 assert.equal(payment.providerCapturedSquare(order),true);
 db.orders[0]=order;await journey.reconcile(owner,1);await journey.reconcile(owner,1);assert.equal(db.tasks.filter(t=>t.journeyTaskKey==='delivery:order1').length,1);assert.equal(db.customers[0].assignedTo,am.id);
 const act=(actor,step,more={})=>journey.progress(order.id,actor,1,{step,expectedRevision:detail().orders[0].revision,...more});
 await assert.rejects(act(am,'delivery',{deliveryUrl:'https://example.invalid/site'}),/PREVIOUS_STEPS_REQUIRED/);
 await act(am,'intake');await act(am,'build');await act(am,'preview',{previewUrl:'https://example.invalid/preview'});await act(am,'qa');
 await journey.approve({portalCustomer:db.customers[0],portalAccount:{id:'portal1',customerId:customer.id,tenantId:1,active:true}},order.id,{expectedRevision:detail().orders[0].revision,decision:'approve'});
 await assert.rejects(act(am,'release'),/OWNER_REQUIRED/);await act(owner,'release');await act(owner,'delivery',{deliveryUrl:'https://example.invalid/site'});
 assert.equal(detail().orders[0].status,'Delivered');assert.equal(db.customers[0].assignedTo,am.id);assert(db.tasks.some(t=>t.journeyTaskKey==='handoff:order1'&&t.assignedTo===am.id));
 const review=F.plan({task:{id:'prod1',tenantId:1,customerId:customer.id,production:{orderId:order.id,phase:'DELIVERY_RECORDED'}},owner,manager:am,now:at});
 assert.equal(review.productionFollowUp.contactAuthorized,false);assert.equal(P.taskAlerts([review],1,am,P.directory(db.users,1),Date.parse(at))[0].kind,'postdelivery_review');
 const alerts=await A.collect({pool:{query:async(sql)=>sql.includes('FROM sbc_renewals')?[[{id:'renew1',customer_id:customer.id,tenant_id:1,assigned_to:am.id,due_date:'2026-12-07',status:'Upcoming'}]]:[[]]},tenant:1,actor:am,today:'2026-11-30'});
 assert(alerts.alerts.some(a=>a.kind==='renewal'&&a.ref==='renew1'));
 // No live external replies, production autoassignment, actual database or renewal sale proved by this fixture.
});

test('Connect dialog explicitly isolates text and form contrast from dashboard themes',()=>{
 const css=fs.readFileSync('public/sbc-connect-v1.css','utf8');
 for(const token of ['color-scheme:light!important','dialog.sbc-connect-dialog :is(select,textarea,option)','-webkit-text-fill-color:#17273c!important','dialog.sbc-connect-dialog :is(select,textarea):disabled','dialog.sbc-connect-dialog button:disabled'])assert.ok(css.includes(token),token);
 assert.equal(css,fs.readFileSync('browser_public/sbc-connect-v1.css','utf8'));
 for(const name of ['index.html','lead-research.html','sbc-account-manager-v1.html','hr-workstation.html','sbc-production-workstation.html']){
  for(const dir of ['public','browser_public'])assert.ok(fs.readFileSync(dir+'/'+name,'utf8').includes('sbc-connect-v1.css?v=20261130-r4'),dir+'/'+name);
 }
});

// No hosting credentials: persistent internal vault configuration is checked for each tenant.
test('vault activation is encrypted, persisted, tenant scoped, and fails closed',async()=>{
 const {read,activate}=require('../enterprise/sbc-connect-activation.cjs');
 const crypto=require('node:crypto'),key=crypto.randomBytes(32),rows=new Map();
 const encrypt=v=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);return [iv,c.update(v,'utf8'),c.final(),c.getAuthTag()].map(b=>b.toString('hex')).join('.');};
 const decrypt=v=>{const [iv,a,b,tag]=v.split('.').map(x=>Buffer.from(x,'hex')),d=crypto.createDecipheriv('aes-256-gcm',key,iv);d.setAuthTag(tag);return Buffer.concat([d.update(a),d.update(b),d.final()]).toString('utf8');};
 const pool={async query(sql,args){if(sql.startsWith('SELECT ')){const [tenant,name]=args,v=rows.get(tenant+':'+name);return [v?[{secret_ciphertext:v}]:[]];}if(sql.startsWith('INSERT INTO sbc_secret_vault')){const [,tenant,name,ciphertext]=args;rows.set(tenant+':'+name,ciphertext);return [{affectedRows:1}];}throw Error('unexpected query');}};
 assert.equal(await read(pool,1,decrypt),false);assert.equal(await activate(pool,1,encrypt,decrypt),true);assert.equal(await read(pool,1,decrypt),true);assert.equal(await read(pool,2,decrypt),false);assert.equal(rows.size,1);assert.notEqual([...rows.values()][0],'1');await activate(pool,1,encrypt,decrypt);assert.equal(rows.size,1);rows.set([...rows.keys()][0],'corrupt');await assert.rejects(read(pool,1,decrypt));await assert.rejects(activate({query:async()=>[[]]},1,encrypt,decrypt),/CONNECT_ACTIVATION_UNCONFIRMED/);
});
test('runtime activation mounts all six authenticated endpoints without new environment flags and blocks inactive tenants',async()=>{
 const register=require('../routes/crm.js'),map=new Map(),auth=()=>{},users=[{id:'owner',tenantId:1,role:'owner',active:true}];let queries=0,active=false;
 const app={get:(p,...h)=>map.set('GET '+p,h),post:(p,...h)=>map.set('POST '+p,h)};
 const context={db:{users},mysqlPool:{query:async()=>{queries++;throw Error('unexpected SQL');}},connectWriterReady:()=>true,connectActivation:{read:async()=>active}};
 register(app,{auth,getContext:()=>context,connectEnabled:true,connectMigrationEnabled:true,connectRequireActivation:true});
 const routes=[...map.entries()].filter(([p])=>p.includes('/connect/v1/')||p.includes('/connect-v1/migrate'));assert.equal(routes.length,6);assert(routes.every(([,h])=>h[0]===auth));
 const res=()=>({code:200,status(n){this.code=n;return this;},json(v){this.body=v;return this;},setHeader(){}});
 const invoke=async()=>{const r=res();await require('../enterprise/tenant-context.cjs').runWithTenantContext({tenantId:1,actorId:'owner',role:'owner'},()=>map.get('GET /api/sbc/connect/v1/inbox').at(-1)({user:users[0]},r));return r;};
 const alerts=res();await require('../enterprise/tenant-context.cjs').runWithTenantContext({tenantId:1,actorId:'owner',role:'owner'},()=>map.get('GET /api/sbc/connect/v1/workflow-alerts').at(-1)({user:users[0]},alerts));assert.equal(alerts.code,200);assert.equal(alerts.body.readOnly,true);assert.equal(alerts.body.messagingAvailability,'not_checked');assert.equal(queries,0);
 let r=await invoke();assert.equal(r.code,423);assert.equal(r.body.error,'CONNECT_ACTIVATION_REQUIRED');assert.equal(queries,0);active=true;r=await invoke();assert.equal(r.code,503);assert.equal(queries,1);
 const server=fs.readFileSync('server.js','utf8');assert.match(server,/connectRequireActivation:true/);assert.match(server,/connectActivation:\{read:/);
});


test('non-expiring workforce accounts using the canonical empty expiry can exchange messages',()=>{
 const now=Date.parse('2026-11-30T20:00:00Z');
 const users=[{id:'owner',tenantId:1,role:'owner',expiresAt:null},{id:'lorna',tenantId:1,role:'lead_researcher',active:true,expiresAt:''},{id:'new-am',tenantId:1,role:'account_manager',active:true,expiresAt:''},{id:'future',tenantId:1,role:'fulfillment',expiresAt:'2026-12-31'},{id:'expired',tenantId:1,role:'hr_manager',expiresAt:'2026-11-29'},{id:'invalid',tenantId:1,role:'account_manager',expiresAt:'invalid'},{id:'inactive',tenantId:1,role:'lead_researcher',active:false,expiresAt:''},{id:'demo',tenantId:1,role:'demo',expiresAt:''},{id:'foreign',tenantId:2,role:'owner',expiresAt:''},{id:'conflict',tenantId:1,tenant_id:2,role:'owner',expiresAt:''},{id:'duplicate',tenantId:1,role:'owner',expiresAt:''},{id:'duplicate',tenantId:1,role:'owner',expiresAt:''}];
 const staff=P.directory(users,1,now);
 assert.deepEqual(staff.map(x=>x.id),['owner','lorna','new-am','future']);
 const message={id:'a1234567-1234-4234-8234-123456789abc',message:'Synthetic internal message',priority:'normal'};
 assert.equal(P.validate({...message,to:'lorna'},staff[0],staff).to,'lorna');
 assert.equal(P.validate({...message,to:'owner'},staff[1],staff).to,'owner');
 for(const to of ['expired','invalid','inactive','demo','foreign','conflict','duplicate'])assert.throws(()=>P.validate({...message,to},staff[0],staff),/RECIPIENT_UNAVAILABLE/);
});


test('Connect has one owner launcher, blocks unverified writes, reports alert sources, and clears on logout',async()=>{
 const nodes=[],listeners={};function node(tag){const n={tag,children:[],hidden:false,disabled:false,value:'',textContent:'',open:false,dataset:{},append(...a){this.children.push(...a)},insertBefore(a,b){this.children.splice(this.children.indexOf(b),0,a)},replaceChildren(...a){this.children=a},setAttribute(k,v){this[k]=v},querySelectorAll(){return this.children.flatMap(c=>[c,...c.querySelectorAll()]).filter(c=>['select','textarea','button'].includes(c.tag))},showModal(){this.open=true},close(){this.open=false},focus(){}};nodes.push(n);return n;}
 const host=node('span'),launcher=node('button');host.append(launcher);const doc={body:node('body'),getElementById:id=>id==='sbcConnectEntry'?host:id==='sbcConnectLaunch'?launcher:null,createElement:node,addEventListener(k,fn){listeners[k]=fn},hidden:false};
 let mode='missing',sent=0;const response=(status,value)=>({ok:status===200,status,json:async()=>value});
 const fetch=async(path)=>{if(path.endsWith('/migrate'))return response(200,{ok:true,enabled:false,exists:false,writerReady:false});if(path.endsWith('/send')){sent++;return response(200,{ok:true,stored:true})}return mode==='missing'?response(404,{ok:false}):response(200,{ok:true,unread:0,alerts:[],received:[],sent:[],people:mode==='empty'?[]:[{id:'lorna',name:'Lorna',role:'lead_researcher'}],sources:{handoffs:'unavailable',tasks:'available'},readOnly:mode==='locked'});};
 const win={state:{me:{role:'owner',id:'owner'}}};new Function('document','window','fetch','setInterval','crypto',fs.readFileSync('public/sbc-connect-v1.js','utf8'))(doc,win,fetch,()=>{}, {randomUUID:()=> 'a1234567-1234-4234-8234-123456789abc'});
 const flush=()=>new Promise(setImmediate);await flush();win.SBCConnect360.open();await flush();
 const form=nodes.find(n=>n.tag==='form'),submit=nodes.find(n=>n.type==='submit'),status=nodes.find(n=>n.role==='status'),to=nodes.find(n=>n.tag==='select'),body=nodes.find(n=>n.tag==='textarea'),event={preventDefault(){}};
 assert.equal(host.children.length,1);assert.equal(form.hidden,true);assert.equal(submit.disabled,true);await form.onsubmit(event);assert.equal(sent,0);
 mode='locked';await win.SBCConnect360.refresh();assert.equal(submit.disabled,true);
 mode='empty';await win.SBCConnect360.refresh();assert.equal(submit.disabled,true);assert.match(status.textContent,/no eligible team members/i);assert.match(status.textContent,/handoffs/);
 mode='ready';await win.SBCConnect360.refresh();assert.equal(submit.disabled,true);to.value='lorna';body.value='Hello';form.oninput();assert.equal(submit.disabled,false);await form.onsubmit(event);assert.equal(sent,1);
 listeners.click({target:{closest:()=>true}});assert.equal(form.hidden,true);assert.equal(body.value,'');assert.equal(submit.disabled,true);
});

test('AM training gate allows exactly three internal messaging operations without opening customer or owner routes',()=>{
 const G=require('../enterprise/sbc-am-academy-gates-v1.cjs'),R=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const user={id:'am',role:'account_manager',active:true};
 for(const [method,route] of [['GET','inbox'],['POST','send'],['POST','read']]){
  const p='/api/sbc/connect/v1/'+route;
  assert.equal(G.isTrainingSafeRoute(method,p),true,p);
  assert.equal(R.allowAccountManager(user,method,p),true,p);
  assert.equal(R.allowAccountManager({...user,active:false},method,p),false,p);
 }
 for(const [method,p] of [['GET','/api/v6606/crm/account-portfolios/mine'],['POST','/api/v6606/crm/account-portfolios/c1/call-start'],['POST','/api/sbc/sales/checkout-handoff'],['POST','/api/owner/connect-v1/migrate'],['GET','/api/sbc/connect/v1/send'],['POST','/api/sbc/connect/v1/admin'],['GET','/api/sbc/connect/v1/%69nbox']])assert.equal(G.isTrainingSafeRoute(method,p),false,p);
});
test('trainee inbox exposes internal team directory but never customer workflow alerts',async()=>{
 const {runWithTenantContext}=require('../enterprise/tenant-context.cjs');
 const users=[{id:'am',tenantId:1,role:'account_manager'},{id:'owner',tenantId:1,role:'owner'},{id:'lorna',tenantId:1,role:'lead_researcher'},{id:'foreign',tenantId:2,role:'owner'}];
 const queries=[],handlers=new Map();
 const app={get:(p,...h)=>handlers.set(p,h.at(-1)),post:(p,...h)=>handlers.set(p,h.at(-1))};
 const db={users,tasks:[{id:'customer-task',tenantId:1,assignedTo:'am',dueAt:'2020-01-01'}]};
 const pool={query:async(sql)=>{queries.push(sql);if(!sql.includes('sbc_connect_messages_v1'))throw Error('unexpected customer query');return sql.includes('COUNT(*)')?[[{total:0}]]:[[]];}};
 require('../routes/sbc-connect-v1.cjs').register(app,{auth:()=>{},getContext:()=>({db,mysqlPool:pool,connectWriterReady:()=>true}),tenantForRead:()=>1});
 const r={code:200,status(n){this.code=n;return this},json(v){this.body=v;return this},setHeader(){}};
 await runWithTenantContext({tenantId:1,actorId:'am',role:'account_manager'},()=>handlers.get('/api/sbc/connect/v1/inbox')({user:users[0]},r));
 assert.equal(r.code,200);assert.equal(r.body.ok,true);assert.equal(r.body.readOnly,false);assert.deepEqual(r.body.people.map(p=>p.id),['owner','lorna']);
 assert.deepEqual(r.body.alerts,[]);assert.equal(r.body.sources.customerWorkflows,'training_required');assert.equal(queries.length,3);
});
test('six website value reasons include complete discovery guidance and mirrored EN/ES/Filipino copy',()=>{
 for(const dir of ['public','browser_public']){
  const h=fs.readFileSync(dir+'/sbc-account-manager-v1.html','utf8'),js=fs.readFileSync(dir+'/sbc-account-manager-v1.js','utf8');
  const section=h.slice(h.indexOf('id="view-website-value"'),h.indexOf('id="view-academy"'));
  assert.equal((section.match(/data-sbc-website-reason="/g)||[]).length,6);
  assert.match(section,/6 reasons any business may benefit/);
  for(const key of ['find','trust','contact','showcase','control','grow']){
   for(const suffix of ['Title','Text','Example','Question']){
    assert(section.includes('data-t="'+key+suffix+'"'),key+suffix);
    assert(js.includes(key+suffix+':'),key+suffix+' Spanish');
   }
  }
  assert.match(section,/under owner review/);assert.match(section,/do not quote it as active/);
 }
});


test('activated messaging with missing message table returns actionable safe storage code, never SQL details',async()=>{
 const map=new Map(),users=[{id:'owner',tenantId:1,role:'owner',active:true}];let queries=0,fail='ER_NO_SUCH_TABLE';
 const ctx={db:{users},mysqlPool:{query:async()=>{queries++;throw Object.assign(Error('private SQL details'),{code:fail});}},connectWriterReady:()=>true,connectActivation:{read:async()=>true}};
 require('../routes/sbc-connect-v1.cjs').register({get:(p,...h)=>map.set('GET '+p,h),post:(p,...h)=>map.set('POST '+p,h)},{auth:()=>{},getContext:()=>ctx,tenantForRead:()=>1,requireActivation:true});
 async function invoke(){const r={code:200,status(n){this.code=n;return this;},json(x){this.body=x;return this;},setHeader(){}};await require('../enterprise/tenant-context.cjs').runWithTenantContext({tenantId:1,actorId:'owner',role:'owner'},()=>map.get('GET /api/sbc/connect/v1/inbox').at(-1)({user:users[0]},r));return r;}
 let r=await invoke();assert.equal(r.code,503);assert.equal(r.body.error,'CONNECT_SCHEMA_REQUIRED');assert.equal(queries,1);assert.doesNotMatch(JSON.stringify(r.body),/private SQL/);
 fail='ER_BAD_FIELD_ERROR';r=await invoke();assert.equal(r.body.error,'CONNECT_SCHEMA_REQUIRED');
 fail='ECONNRESET';r=await invoke();assert.equal(r.body.error,'CONNECT_UNAVAILABLE');
});
test('Connect owner recovery permits missing-table repair only with verified writer and blocks incompatible schema',async()=>{
 const vm=require('node:vm');
 for(const root of ['public','browser_public']){
  const source=fs.readFileSync(root+'/sbc-connect-v1.js','utf8'),start=source.indexOf('async function migrationState()'),end=source.indexOf('migrateButton.onclick=',start);
  assert(start>=0&&end>start);
  const maintenance={},migrateButton={},migrationStatus={},dialog={open:true};let state;
  const sandbox={maintenance,migrateButton,migrationStatus,dialog,ownerLauncher:true,ownerAllowed:()=>true,signingOut:false,migrationApi:async()=>state};
  for(const [data,hidden,disabled,match] of [
   [{exists:false,schemaVerified:false,enabled:true,writerReady:true},false,false,/backup/i],
   [{exists:false,schemaVerified:false,enabled:true,writerReady:false},false,true,/writer/i],
   [{exists:true,schemaVerified:false,enabled:true,writerReady:true},true,true,/schema mismatch/i],
   [{exists:true,schemaVerified:true,enabled:true,writerReady:true},true,true,/activated/i],
   [{exists:true,schemaVerified:true,enabled:false,writerReady:true},false,false,/backup/i]
  ]){state=data;await vm.runInNewContext(source.slice(start,end)+';migrationState()',sandbox);assert.equal(migrateButton.hidden,hidden);assert.equal(migrateButton.disabled,disabled);assert.match(migrationStatus.textContent,match);}
  state={enabled:true};await vm.runInNewContext(source.slice(start,end)+';migrationState()',sandbox);assert.equal(migrateButton.hidden,true);assert.match(migrationStatus.textContent,/unavailable/i);
  assert.match(source,/CREATE CONNECT TABLE/);assert.match(source,/backupConfirmed:true/);
 }
});

test('all five workforce desks reference the same updated messaging release, preserving lazy owner loading',()=>{
 for(const root of ['public','browser_public']){
  const read=name=>fs.readFileSync(root+'/'+name,'utf8');
  for(const name of ['lead-research.html','sbc-account-manager-v1.html','hr-workstation.html','sbc-production-workstation.html']){
   const html=read(name);assert.match(html,/src="\/sbc-connect-v1\.js\?v=20261216-connect-workflow-alerts"/);
   assert.equal((html.match(/id="sbcConnectEntry"/g)||[]).length,1);
  }
  assert.match(read('index.html'),/src="\/sbc-workstation-loader-v1\.js\?v=20261215-portfolio-recovery"/);
  assert.match(read('sbc-workstation-loader-v1.js'),/'connect-360':Object\.freeze\(\['\/sbc-connect-v1\.js\?v=20261216-connect-workflow-alerts'\]\)/);
 }
});
test('every workforce role can use the internal directory without cross-tenant or inactive recipient exposure',()=>{
 const roles=['owner','lead_researcher','account_manager','fulfillment','hr_manager'];
 const users=roles.map((role,i)=>({id:'staff'+i,role,tenantId:1,active:true}));
 const team=P.directory([...users,{id:'foreign',tenantId:2,role:'owner',active:true},{id:'inactive',tenantId:1,role:'hr_manager',active:false}],1);
 assert.equal(team.length,5);
 for(const actor of team){
  const message={id:'a1234567-1234-4234-8234-123456789abc',priority:'normal',message:'Internal training fixture'};
  for(const peer of team.filter(x=>x.id!==actor.id))assert.equal(P.validate({...message,to:peer.id},actor,team).to,peer.id);
  for(const to of [actor.id,'foreign','inactive'])assert.throws(()=>P.validate({...message,to},actor,team),/RECIPIENT_UNAVAILABLE/);
 }
});


test('renewal and research alerts distinguish restricted and retired CRM accounts from ordinary work',async()=>{
 const {collect}=require('../enterprise/sbc-connect-revenue-alerts.cjs');
 const renewal={tenant_id:1,assigned_to:'am',due_date:'2026-12-04',status:'Upcoming',customer_id:'c1'};
 const handoff={tenant_id:1,status:'ASSIGNED',manager_id:'am',assigned_to:'am',ownership_manager:'am'};
 const pool={query:async(sql)=>{
  if(sql.includes('FROM sbc_renewals')){
   assert(sql.includes('c.status AS customer_status'));
   return [[{...renewal,id:'ordinary',customer_status:'Customer'},{...renewal,id:'restricted',customer_status:'Do Not Contact'},{...renewal,id:'retired',customer_status:'Archived'},{...renewal,id:'invalid',customer_status:'Customer',due_date:'2026-02-30'}]];
  }
  assert(sql.includes('c.status AS customer_status'));
  return [[{...handoff,id:'good',customer_status:'Lead'},{...handoff,id:'blocked',customer_status:'DNC'},{...handoff,id:'deleted',customer_status:'Deleted'}]];
 }};
 const am=await collect({pool,tenant:1,actor:{id:'am',role:'account_manager'},today:'2026-11-30'});
 assert.deepEqual(am.alerts.map(x=>x.ref),['ordinary','restricted','invalid','good']);
 assert.match(am.alerts.find(x=>x.ref==='restricted').label,/Internal review only/);
 assert.match(am.alerts.find(x=>x.ref==='invalid').label,/date requires verification/);
 const owner=await collect({pool,tenant:1,actor:{id:'owner',role:'owner'},today:'2026-11-30'});
 assert(owner.alerts.some(x=>x.ref==='retired'&&x.kind==='renewal_review'));
 assert(owner.alerts.some(x=>x.ref==='blocked'&&x.kind==='research_review'));
});


test('workforce alerts prioritize urgent handoffs and surface orphaned revenue work without leaking assignments',()=>{
 const staff=P.directory([{id:'boss',tenantId:1,role:'owner'},{id:'am',tenantId:1,role:'account_manager'},{id:'research',tenantId:1,role:'lead_researcher'},{id:'prod',tenantId:1,role:'fulfillment'},{id:'hr',tenantId:1,role:'hr_manager'},{id:'departed',tenantId:1,role:'account_manager',active:false}],1);
 const now=Date.parse('2026-12-11T15:00:00Z');
 const tasks=[...Array.from({length:105},(_,i)=>({id:'routine-'+i,tenantId:1,assignedTo:'am',status:'Open',dueAt:'2026-12-10'})),
 {id:'urgent-case',tenantId:1,assignedTo:'am',status:'Open',priority:'Urgent',caseHandoff:{department:'accounts'},dueAt:'2026-12-13'},
 {id:'research-case',tenantId:1,assignedTo:'research',status:'Open',priority:'High',caseHandoff:{department:'research'},dueAt:'2026-12-13'},
 {id:'prod-case',tenantId:1,assignedTo:'prod',status:'Open',priority:'High',caseHandoff:{department:'fulfillment'},dueAt:'2026-12-13'},
 {id:'hr-work',tenantId:1,assignedTo:'hr',status:'Open',dueAt:'2026-12-10'},
 {id:'owner-routing',tenantId:1,assignedTo:'boss',status:'Open',caseHandoff:{department:'research'},ownerRoutingReview:true,dueAt:'2026-12-13'},
 {id:'orphan',tenantId:1,assignedTo:'departed',status:'Open',journeyTaskKey:'checkout-handoff:q1'},
 {id:'recovered',tenantId:1,assignedTo:'am',status:'Open',journeyTaskKey:'handoff:o1',contactAuthorized:false,deliveryRecovery:true,dueAt:'2026-12-09'},
 {id:'closed',tenantId:1,assignedTo:'departed',status:'Completed',journeyTaskKey:'checkout-handoff:q2'},
 {id:'foreign',tenantId:2,assignedTo:'am',status:'Open',priority:'Urgent',caseHandoff:{department:'accounts'}}];
 const alerts=who=>P.taskAlerts(tasks,1,staff.find(p=>p.id===who),staff,now);
 const am=alerts('am');assert.equal(am[0].ref,'urgent-case');assert(am.slice(0,3).some(x=>x.ref==='recovered'&&x.kind==='postdelivery_overdue'));assert.equal(am.length,100);assert.equal(am.at(-1).kind,'more_work');assert(!am.some(x=>['orphan','foreign','hr-work','research-case'].includes(x.ref)));
 assert.equal(alerts('research')[0].ref,'research-case');assert.equal(alerts('prod')[0].ref,'prod-case');assert.equal(alerts('hr')[0].ref,'hr-work');
 const owner=alerts('boss');assert(owner.some(x=>x.ref==='orphan'&&x.kind==='assignment_review'));assert(owner.some(x=>x.ref==='owner-routing'&&x.kind==='handoff_routing_review'));assert(!owner.some(x=>['closed','foreign'].includes(x.ref)));
 assert(!JSON.stringify(owner).includes('departed'));
});

test('Connect schema inspection distinguishes compatible signed BIGINT display width from incompatible unsigned storage',async()=>{
 const {inspect}=require('../routes/sbc-connect-migration-v1.cjs');
 const cols=[['tenant_id','bigint(20)','NO'],['id','char(36)','NO'],['sender_id','varchar(80)','NO'],['recipient_id','varchar(80)','NO'],['message','text','NO'],['priority','varchar(12)','NO'],['created_at','datetime(3)','NO'],['read_at','datetime(3)','YES']];
 const indexes=[['PRIMARY',0,1,'tenant_id'],['PRIMARY',0,2,'sender_id'],['PRIMARY',0,3,'id'],['idx_connect_recipient',1,1,'tenant_id'],['idx_connect_recipient',1,2,'recipient_id'],['idx_connect_recipient',1,3,'created_at'],['idx_connect_unread',1,1,'tenant_id'],['idx_connect_unread',1,2,'recipient_id'],['idx_connect_unread',1,3,'read_at'],['idx_connect_unread',1,4,'priority'],['idx_connect_unread',1,5,'created_at']];
 const conn={query:async sql=>[sql.includes('information_schema.TABLES')?[{ENGINE:'InnoDB',TABLE_COLLATION:'utf8mb4_bin'}]:sql.includes('information_schema.COLUMNS')?cols.map(([COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE])=>({COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLLATION_NAME:/char|text/.test(COLUMN_TYPE)?'utf8mb4_bin':null})):indexes.map(([INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME])=>({INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME,SUB_PART:null}))]};
 assert.deepEqual(await inspect(conn),{exists:true,schemaVerified:true});
 cols[0][1]='bigint(20) unsigned';assert.deepEqual(await inspect(conn),{exists:true,schemaVerified:false});
 await assert.rejects(inspect({query:async()=>{throw Error('private database connection details')}}),/CONNECT_SCHEMA_INSPECTION_UNAVAILABLE/);
});

test('Connect exposes safe activation diagnostics without bypassing activation or writer protection',async()=>{
 const {runWithTenantContext}=require('../enterprise/tenant-context.cjs'),routes=new Map(),owner={id:'owner',tenantId:1,role:'owner'};
 const ctx={db:{users:[owner]},mysqlPool:{query:async()=>{throw Error('unexpected message query')},getConnection:async()=>{throw Error('private details')}},connectWriterReady:()=>true,connectActivation:{read:async()=>{throw Error('private vault details')}}};
 const app={get:(p,...h)=>routes.set('GET '+p,h.at(-1)),post:(p,...h)=>routes.set('POST '+p,h.at(-1))};
 require('../routes/sbc-connect-v1.cjs').register(app,{auth:()=>{},getContext:()=>ctx,tenantForRead:()=>1,requireActivation:true});
 const response=()=>({code:200,status(n){this.code=n;return this},json(x){this.body=x;return this},setHeader(){}});
 const r=response();await runWithTenantContext({tenantId:1,actorId:'owner',role:'owner'},()=>routes.get('GET /api/sbc/connect/v1/inbox')({user:owner},r));
 assert.equal(r.code,503);assert.equal(r.body.error,'CONNECT_VAULT_READ_UNAVAILABLE');assert.doesNotMatch(JSON.stringify(r.body),/private/);
});
test('messaging draft retry guard preserves request identity until confirmed',()=>{
 const s=fs.readFileSync('public/sbc-connect-v1.js','utf8');
 assert.match(s,/function pendingMessageRequest\(/);
 const a=s.indexOf('function pendingMessageRequest('),b=s.indexOf('\nfunction unavailable(',a);
 assert(a>=0&&b>a);
 const f=new Function(s.slice(a,b)+';return pendingMessageRequest')();
 const id=()=> 'a1234567-1234-4234-8234-123456789abc';
 const p=f(null,{to:'owner',priority:'normal',message:'Help'},id);
 assert.equal(f(p,{to:'owner',priority:'normal',message:'Help'},id).id,p.id);
 assert.throws(()=>f(p,{to:'owner',priority:'normal',message:'Changed'},id),/unconfirmed/i);
});

test('unreadable activation vault prevents owner migration without disguising the storage state',async()=>{
 const source=fs.readFileSync('public/sbc-connect-v1.js','utf8'),start=source.indexOf('async function migrationState()'),end=source.indexOf('migrateButton.onclick=',start);
 const maintenance={},migrateButton={},migrationStatus={};
 await new Function('maintenance','migrateButton','migrationStatus','dialog','ownerLauncher','ownerAllowed','signingOut','migrationApi',source.slice(start,end)+';return migrationState();')(maintenance,migrateButton,migrationStatus,{open:true},true,()=>true,false,async()=>({exists:true,schemaVerified:true,enabled:false,writerReady:true,activationReadable:false}));
 assert.equal(migrateButton.hidden,true);assert.equal(migrateButton.disabled,true);assert.match(migrationStatus.textContent,/vault unreadable/i);
});

test('EOS closeout suggestions are bounded, current-day, account-free and leave personal answers unsupplied',()=>{
 const E=require('../public/sbc-connect-v1.js');
 const w={day:'2026-12-15',workedToday:75,calledToday:70,conversationsReported:8,dueReview:1,restrictedDue:1,upcoming:2,qualifiedAccounts:4,proposalAccounts:2,customerName:'Private customer'};
 const answers=E.closeoutSuggestions(w,w.day);
 assert.deepEqual(Object.keys(answers),['0','2','8']);assert(Object.values(answers).every(a=>a.length<=120&&!a.includes(w.customerName)));
 assert.equal(E.closeoutSuggestions(w,'2026-12-16'),null);assert.equal(E.closeoutSuggestions({...w,workedToday:501},w.day),null);assert.equal(E.closeoutSuggestions({...w,workedToday:null},w.day),null);
});


test('confirmed absent vault recovery creates only the canonical missing table and refuses uncertain or existing storage',async()=>{
 const {inspectVaultPresence,recoverMissingVault}=require('../routes/sbc-connect-migration-v1.cjs');
 let present=false,uncertain=false,writes=0,gate=true;
 const conn={async query(sql){
  if(sql.startsWith('SELECT TABLE_NAME'))return [present?[{TABLE_NAME:'sbc_secret_vault'}]:[]];
  if(sql.startsWith('SELECT 1 FROM')){if(!present||uncertain)throw Object.assign(Error('storage unavailable'),{code:uncertain?'ER_TABLEACCESS_DENIED_ERROR':'ER_NO_SUCH_TABLE'});return [[]];}
  if(sql.startsWith('CREATE TABLE sbc_secret_vault (')){assert(!present);writes++;present=true;return [{}];}
  throw Error('Unexpected query');
 }};
 const ctx={connectActivation:{verifyKey:()=>true,read:async()=>false}},writer=async()=>{if(!gate)throw Error('PUBLISHED_WRITER_REQUIRED');};
 assert.equal(await inspectVaultPresence(conn),'MISSING');
 await assert.rejects(recoverMissingVault(conn,ctx,writer,2),/KEY_OR_OWNER_REQUIRED/);
 gate=false;await assert.rejects(recoverMissingVault(conn,ctx,writer,1),/WRITER_REQUIRED/);gate=true;
 uncertain=true;assert.equal(await inspectVaultPresence(conn),'UNKNOWN');await assert.rejects(recoverMissingVault(conn,ctx,writer,1),/ABSENCE_NOT_CONFIRMED/);uncertain=false;
 assert.equal(writes,0);await recoverMissingVault(conn,ctx,writer,1);assert.equal(writes,1);assert.equal(await inspectVaultPresence(conn),'PRESENT');
 await assert.rejects(recoverMissingVault(conn,ctx,writer,1),/ABSENCE_NOT_CONFIRMED/);assert.equal(writes,1);
});
test('resilience probes distinguish missing and unreadable storage from an empty table and preserve core evidence',async()=>{
 const source=fs.readFileSync('server.js','utf8'),start=source.indexOf('async function sbcRecoveryCount('),end=source.indexOf("app.get('/api/system/resilience-status'",start);
 assert(start>=0&&end>start);
 const count=new Function(source.slice(start,end)+';return sbcRecoveryCount')();
 const pool={async query(sql){if(sql==='vault')throw Object.assign(Error('missing'),{code:'ER_NO_SUCH_TABLE'});if(sql==='denied')throw Object.assign(Error('private'),{code:'ER_TABLEACCESS_DENIED_ERROR'});return [[{c:sql==='workspace'?1:0}]];}};
 assert.deepEqual(await count(pool,'vault'),{status:'MISSING',count:null});
 assert.deepEqual(await count(pool,'workspace'),{status:'PRESENT',count:1});
 assert.deepEqual(await count(pool,'denied'),{status:'UNAVAILABLE',count:null});
 assert.deepEqual(await count(pool,'empty'),{status:'PRESENT',count:0});
});
