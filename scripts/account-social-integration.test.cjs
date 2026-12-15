'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {registerAccountSocialIntegration}=require('../routes/sbc-account-social-integration-v1.cjs');
function app(){return {routes:[],get(path,...handlers){this.routes.push(['get',path,handlers])},put(path,...handlers){this.routes.push(['put',path,handlers])},post(path,...handlers){this.routes.push(['post',path,handlers])}}}
test('integration remains completely unmounted until explicit feature activation',()=>{
 const a=app();const v=registerAccountSocialIntegration(a,{auth:(req,res,next)=>next(),getContext:()=>({})});
 assert.equal(v,false);assert.equal(a.routes.length,0);
});
test('integration requires a session auth middleware and context, never a mocked public identity',()=>{
 assert.throws(()=>registerAccountSocialIntegration(app(),{enabled:true,getContext:()=>({})}),/AUTH_MIDDLEWARE_REQUIRED/);
 assert.throws(()=>registerAccountSocialIntegration(app(),{enabled:true,auth:()=>{}}),/RUNTIME_CONTEXT_PROVIDER_REQUIRED/);
});
test('integration creates owner-facing routes but cannot write without strict writer proof',async()=>{
 const a=app(),queries=[];const ctx={mysqlPool:{query:async(sql,args)=>(queries.push([sql,args]),[[]])}};
 const out=registerAccountSocialIntegration(a,{enabled:true,auth:(req,res,next)=>next(),getContext:()=>ctx,resolveSessionActor:()=>({id:'owner',role:'owner',tenantId:1}),requireTenant:()=>({tenantId:'1'})});
 assert.equal(out.routesEnabled,true);assert.equal(out.publishingEnabled,false);assert(a.routes.some(x=>x[1]==='/api/account-social/v1/portfolio'));
 const entry=a.routes.find(x=>x[1]==='/api/account-social/v1/accounts/:customerId/manager');
 let code=200,resp;const res={status(s){code=s;return this},json(x){resp=x;return this},setHeader(){}};
 await entry[2][1]({params:{customerId:'c1'},body:{managerId:'manager1'}},res);
 assert.equal(code,423);assert.equal(resp.error,'WRITER_NOT_READY');assert.equal(queries.length,0,'no SQL writes without writer proof');
});

test('optional integration registers independent Lorna handoff routes without extending legacy CRM permissions',()=>{
 const a=app();const ctx={mysqlPool:{query:async()=>[[]],getConnection:async()=>{throw Error('writer must remain disabled')}}};
 const out=registerAccountSocialIntegration(a,{enabled:true,auth:(req,res,next)=>next(),getContext:()=>ctx,resolveSessionActor:()=>({id:'lorna',role:'lead_researcher',tenantId:1}),requireTenant:()=>({tenantId:'1'})});
 assert.equal(out.routesEnabled,true);
 assert(a.routes.some(x=>x[1]==='/api/account-social/v1/research/handoffs'));
 assert(a.routes.some(x=>x[1]==='/api/account-social/v1/research/feedback'));
 assert.equal(out.publishingEnabled,false);
});

test('database projection recognizes real SBC auto verification and Sales Ready fields, never promotes unknown rows',()=>{
 const {projectCustomerEvidence}=require('../routes/sbc-account-social-integration-v1.cjs');
 const verified=projectCustomerEvidence({id:'c1',tenant_id:1,businessName:'Barber',assignedTo:'lorna',status:'Lead',lead_intelligence_json:JSON.stringify({autoVerificationStatus:'AUTO_VERIFIED',verificationStatus:'Sales Ready',researchSubmittedBy:'lorna'})});
 assert.equal(verified.leadAssistStatus,'AUTO_VERIFIED');
 assert.equal(verified.verificationStatus,'Sales Ready');
 assert.equal(verified.assignedTo,'lorna');
 const human=projectCustomerEvidence({id:'c2',tenant_id:1,businessName:'Store',status:'Lead',lead_intelligence_json:{autoVerificationStatus:'HUMAN_APPROVED',verificationStatus:'Sales Ready'}});
 assert.equal(human.leadAssistStatus,'HUMAN_APPROVED');
 assert.equal(human.verificationStatus,'Sales Ready');
 const failed=projectCustomerEvidence({id:'c3',tenant_id:1,lead_intelligence_json:'{INVALID'});
 assert.notEqual(failed.leadAssistStatus,'AUTO_VERIFIED');
 assert.notEqual(failed.verificationStatus,'Sales Ready');
});


test('independent read-only research queue is mounted without social publishing or write permissions; both ownership sources must agree',async()=>{
 const a=app(),queries=[];
 const records=[{id:'h1',tenant_id:1,customer_id:'c1',researcher_id:'lorna',manager_id:'am1',status:'ASSIGNED',summary:'Verified sample'}, {id:'h2',tenant_id:1,customer_id:'c2',researcher_id:'lorna',manager_id:'am1',status:'ASSIGNED',summary:'Do not disclose mismatched ownership'}, {id:'h3',tenant_id:1,customer_id:'c3',researcher_id:'lorna',manager_id:'am1',status:'ASSIGNED',summary:'Deleted sample'}];
 const ctx={db:{users:[{id:'am1',tenantId:1,role:'account_manager',active:true}]},mysqlPool:{query:async(sql,args)=>{
  queries.push([sql,args]);assert.match(sql,/^SELECT /);assert.equal(args[0],1);
  if(sql.includes('FROM sbc_lead_handoffs_v1'))return [records];
  if(sql.includes('FROM sbc_account_ownership_v1'))return [[{manager_id:'am1'}]];
  if(sql.includes('FROM sbc_customers'))return [[{id:args[1],tenant_id:1,assignedTo:args[1]==='c2'?'other':'am1',status:args[1]==='c3'?'Deleted':'Lead',lead_intelligence_json:'{}'}]];
  throw Error('Unexpected SQL');
 },getConnection:async()=>{throw Error('Read-only queue may not acquire a writer');}}};
 const out=registerAccountSocialIntegration(a,{enabled:true,researchQueueOnly:true,auth:()=>{},getContext:()=>ctx,resolveSessionActor:()=>({id:'am1',role:'account_manager',tenantId:1}),requireTenant:()=>({tenantId:1})});
 assert.equal(out.publishingEnabled,false);
 assert.deepEqual(a.routes.map(x=>x.slice(0,2)),[['get','/api/account-social/v1/research/queue'],['get','/api/account-social/v1/research/feedback'],['get','/api/account-social/v1/research/summary']]);
 let code=200,resp;const res={status(n){code=n;return this},json(x){resp=x;return this},setHeader(){}};
 await a.routes[0][2][1]({},res);
 assert.equal(code,200);assert.equal(resp.ok,true);assert.deepEqual(resp.data.map(x=>x.customerId),['c1']);
 assert(queries.length>0);
});
test('default CRM registration mounts exactly three read-only research routes while optional social remains dark',()=>{
 const a=app(),old=process.env.SBC_ACCOUNT_SOCIAL_V1;
 try{delete process.env.SBC_ACCOUNT_SOCIAL_V1;require('../routes/crm.js')(a,{auth:()=>{},getContext:()=>({})});
 const research=a.routes.filter(x=>x[1].startsWith('/api/account-social/v1/research'));
 assert.deepEqual(research.map(x=>x.slice(0,2)),[['get','/api/account-social/v1/research/queue'],['get','/api/account-social/v1/research/feedback'],['get','/api/account-social/v1/research/summary']]);
 assert(!a.routes.some(x=>x[1]==='/api/account-social/v1/portfolio'));
 }finally{if(old===undefined)delete process.env.SBC_ACCOUNT_SOCIAL_V1;else process.env.SBC_ACCOUNT_SOCIAL_V1=old;}
});

test('research read surfaces isolate researcher, manager and owner access even when social is disabled',async()=>{
 const a=app();let actor={id:'lorna',role:'lead_researcher',tenantId:1};const reads=[];
 const ctx={db:{users:[{id:'lorna',tenantId:1,role:'lead_researcher',active:true}]},mysqlPool:{query:async(sql,args)=>{reads.push([sql,args]);assert.match(sql,/^SELECT /);assert.equal(args[0],1);
 if(sql.includes('FROM sbc_research_feedback_v1')){assert.equal(args[1],'lorna');return [[{id:'f1',tenant_id:1,handoff_id:'h1',customer_id:'c1',researcher_id:'lorna',manager_id:'am1',issue:'BAD_NUMBER',reason:'Check source',status:'OPEN'}]];}
 if(sql.includes('FROM sbc_customers'))return [[{id:'c1',tenant_id:1,businessName:'Fictional business',status:'Lead',lead_intelligence_json:'{}'}]];
 if(sql.includes('FROM sbc_lead_handoffs_v1'))return [[]];
 throw Error('Unexpected SQL');},getConnection:async()=>{throw Error('Read-only mode must never acquire writer');}}};
 registerAccountSocialIntegration(a,{enabled:true,researchQueueOnly:true,auth:()=>{},getContext:()=>ctx,resolveSessionActor:()=>actor,requireTenant:()=>({tenantId:1})});
 async function get(path){let code=200,data;const res={status(n){code=n;return this},json(x){data=x;return this},setHeader(){}};await a.routes.find(x=>x[1].endsWith('/'+path))[2][1]({},res);return {code,data};}
 const feedback=await get('feedback');assert.equal(feedback.code,200);assert.equal(feedback.data.data[0].businessName,'Fictional business');
 const before=reads.length;assert.equal((await get('queue')).code,403);assert.equal((await get('summary')).code,403);assert.equal(reads.length,before);
 actor={id:'am1',role:'account_manager',tenantId:1};assert.equal((await get('feedback')).code,403);assert.equal((await get('summary')).code,403);assert.equal(reads.length,before);
 actor={id:'owner',role:'owner',tenantId:1};const summary=await get('summary');assert.equal(summary.code,200);assert.equal(summary.data.data.paidSalesVerified,false);assert.equal(summary.data.data.counts.ready,0);
 actor={id:'owner',role:'owner',tenantId:2};assert.equal((await get('summary')).code,403);
});


test('Social Studio requires independent authorization and matching current CRM ownership on every manager read and submission',async()=>{
 const a=app();let actor={id:'old',role:'account_manager',tenantId:1},crmOwner='old',socialOwner='old',customerStatus='Lead',rowTenant=1,writes=0,providerCalls=0;
 const grant=()=>({tenant_id:1,customer_id:'c1',manager_id:socialOwner,assigned_by:'owner',updated_at:'2026-12-14T12:00:00Z'});
 const ctx={db:{users:['old','new'].map(id=>({id,tenantId:1,role:'account_manager',active:true}))},mysqlPool:{query:async(sql,args)=>{
  if(sql.includes('FROM sbc_customers')){assert.equal(args[0],1);return [[{id:'c1',tenant_id:rowTenant,assignedTo:crmOwner,status:customerStatus,businessName:'Synthetic business',lead_intelligence_json:'{}'}]];}
  if(sql.includes('FROM sbc_account_ownership_v1'))return [socialOwner?[grant()]:[]];
  if(sql.includes('FROM sbc_account_interactions_v1'))return [[]];
  if(sql.includes('FROM sbc_social_channels_v1'))return [[{id:'ch1',tenant_id:1,customer_id:'c1',platform:'facebook',status:'VERIFIED',provider_account_id:'test-page',secret_ref:'vault:fixture'}]];
  if(sql.includes('FROM sbc_social_posts_v1'))return [[{id:'p1',tenant_id:1,customer_id:'c1',channel_id:'ch1',platform:'facebook',body:'Private draft',status:'DRAFT',attempts:0}]];
  if(sql.startsWith('INSERT INTO sbc_account_ownership_v1')){writes++;socialOwner=args[2];return [{affectedRows:1}];}
  if(sql.startsWith('INSERT INTO sbc_account_social_audit_v1')){writes++;return [{affectedRows:1}];}
  if(sql.startsWith('UPDATE')||sql.startsWith('INSERT')){writes++;throw Error('Unexpected write');}
  throw Error('Unexpected SQL '+sql);
 }}};
 registerAccountSocialIntegration(a,{enabled:true,auth:()=>{},getContext:()=>ctx,resolveSessionActor:()=>actor,requireTenant:()=>({tenantId:1}),isWriterReady:()=>true,fetchImpl:async()=>{providerCalls++;throw Error('Provider must not be contacted');}});
 async function call(method,path,params={},body={}){const entry=a.routes.find(x=>x[0]===method&&x[1]==='/api/account-social/v1'+path);let code=200,resp;const res={status(n){code=n;return this},json(x){resp=x;return this},setHeader(){}};await entry[2][1]({params,body},res);return {code,resp};}
 const channels=()=>call('get','/accounts/:customerId/channels',{customerId:'c1'});
 const posts=()=>call('get','/accounts/:customerId/posts',{customerId:'c1'});
 const portfolio=()=>call('get','/portfolio');
 assert.equal((await channels()).code,200);assert.equal((await portfolio()).resp.data.accounts.length,1);
 crmOwner='new';
 assert.equal((await channels()).code,403);assert.equal((await posts()).code,403);
 assert.equal((await call('get','/posts/:postId',{postId:'p1'})).code,403);
 assert.equal((await call('post','/posts/:postId/submit',{postId:'p1'})).code,403);
 assert.equal((await portfolio()).resp.data.accounts.length,0);
 assert.equal(writes,0);
 actor={id:'new',role:'account_manager',tenantId:1};
 assert.equal((await channels()).code,403,'CRM transfer alone grants no social permission');
 actor={id:'owner',role:'owner',tenantId:1};
 assert.equal((await posts()).code,200,'owner retains review access');
 assert.equal((await call('put','/accounts/:customerId/manager',{customerId:'c1'},{managerId:'old'})).code,400);
 assert.equal(writes,0);
 assert.equal((await call('put','/accounts/:customerId/manager',{customerId:'c1'},{managerId:'new'})).code,200);
 assert.equal(writes,2);
 actor={id:'new',role:'account_manager',tenantId:1};
 assert.equal((await channels()).code,200);
 for(const status of ['Deleted','Archived','Duplicate']){customerStatus=status;assert.equal((await channels()).code,403);assert.equal((await portfolio()).resp.data.accounts.length,0);}
 customerStatus='Lead';rowTenant=2;assert.equal((await channels()).code,403);assert.equal((await portfolio()).resp.data.accounts.length,0);
 assert.equal(providerCalls,0);
});
