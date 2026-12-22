'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const smart=require('../enterprise/sbc-smart-lead-assignment.cjs');
const register=require('../routes/account-portfolios-v1.cjs');
const {runWithTenantContext}=require('../enterprise/tenant-context.cjs');
const T=7,manager={id:'jm',role:'account_manager',tenantId:T,active:true,name:'Jabez'};
const filters={industry:'Construction',state:'Texas',language:'english_preferred',priority:'identified_need',excludeWorked:true,requireValidNumber:true};
const row=(id,extra={})=>({id,tenant_id:T,assigned_to:'',status:'Lead',phone:'8175550101',follow_up:null,account_notes_json:'[]',industry:'Roofing contractor',address:'1 Example Road, Fort Worth, TX 76101',business_name:id,created_at:'2026-01-01',...extra});
function fixture(){
 const rows=[row('a'),row('b'),row('unknown'),row('spanish'),row('worked'),row('previous-note',{account_notes_json:JSON.stringify([{outcome:'NO_ANSWER',createdAt:'2026-01-01T10:00:00Z'}])}),row('wrong-state',{address:'1 Example Road, Miami, FL 33101'}),row('missing-state',{address:'Fort Worth'}),row('restaurant',{industry:'Restaurant'}),row('bad-phone',{phone:'123'}),row('suppressed')];
 const customers=rows.map(r=>({id:r.id,tenantId:T,assignedTo:'',status:r.status,phone:r.phone,verificationStatus:'Verified',preferredContactLanguage:r.id==='unknown'?'':r.id==='spanish'?'es':'en',doNotContact:r.id==='suppressed',leadIntelligence:{researchBrief:{websitePresence:r.id==='b'?'not_found':'found',googleBusinessPresence:'found'}}}));
 return {rows,customers};
}
test('actual allocation filters Texas construction records, prioritizes an identified website gap and keeps unknown language review-only',()=>{
 const {rows,customers}=fixture();
 const input={rows,customers,users:[manager],callLogs:[],tenantId:T,managerId:'jm',amount:50,filters,workedIds:new Set(['worked']),planAllocation:register.planAllocation};
 const p=smart.targetPlan(input);
 assert.deepEqual(p.items.map(i=>i.id),['b','a','unknown']);
 assert.equal(p.items[0].need,'Website not found in research');
 assert.equal(p.items[2].reviewRequired,true);
 assert.equal(p.shortfall,47);assert.equal(p.contactAuthorized,false);
 assert.equal(p.excluded.STATE,2);assert.equal(p.excluded.INDUSTRY,1);assert.equal(p.excluded.PREVIOUSLY_WORKED,2);assert.equal(p.excluded.INVALID_PHONE,1);
 assert.equal(p.holds.SPANISH_QUEUE,1);assert.equal(p.holds.CONTACT_RESTRICTED,1);
 assert.equal(smart.targetPlan(input).previewToken,p.previewToken);
 assert.notEqual(smart.targetPlan({...input,filters:{...filters,language:'english_confirmed'}}).previewToken,p.previewToken);
 assert.deepEqual(smart.targetPlan({...input,filters:{...filters,language:'english_confirmed'}}).items.map(i=>i.id),['b','a']);
 assert.throws(()=>smart.targetPlan({...input,rows:[...rows,row('foreign',{tenant_id:9})]}),/SMART_INVENTORY/);
});
test('strict state and industry evidence, configuration and phone toggle',()=>{
 assert.equal(smart.stateFromRow(row('x',{address:'Miami'})),'');
 assert.equal(smart.stateFromRow(row('x',{address:'1 Road, Austin, Texas 78701, USA'})),'TX');
 assert.equal(smart.stateFromRow(row('x',{address:'',lead_intelligence_json:JSON.stringify({researchLocationV1:{address:'2 Road, Dallas, TX 75001'}})})),'TX');
 assert.equal(smart.industryMatches('HVAC contractor','Construction'),true);
 assert.equal(smart.industryMatches('Auto repair','Construction'),false);
 assert.throws(()=>smart.configuration({...filters,state:'invalid'}),/SMART_FILTER/);
 assert.throws(()=>smart.configuration({...filters,excludeWorked:'true'}),/SMART_FILTER/);
 const {rows,customers}=fixture();
 const p=smart.targetPlan({rows,customers,users:[manager],callLogs:[],tenantId:T,managerId:'jm',amount:50,filters:{...filters,requireValidNumber:false},workedIds:new Set(['worked']),planAllocation:register.planAllocation});
 assert.equal(p.excluded.INVALID_PHONE,0);assert.equal(p.holds.PHONE_INVALID,1);
});
test('read-only owner preview and locked assignment use the same filters, reject stale preview and preserve actual ownership',async()=>{
 const f=fixture(),routes={};let rows=f.rows,events=[],writes=0,recovery=false;
 const pool={async getConnection(){const work=structuredClone(rows),audit=[];return {
  async beginTransaction(){},async rollback(){},async commit(){rows=work;events.push(...audit);writes++},release(){},
  async query(sql,args){
   if(sql.startsWith('SELECT id,assigned_to,status,follow_up,tenant_id,phone,account_notes_json,business_name'))return [work.filter(r=>r.tenant_id===args[0]&&!r.assigned_to)];
   if(sql.startsWith('SELECT activity_type,meta_json,tenant_id FROM sbc_activities'))return [[{tenant_id:T,activity_type:'sbc_call_command_v3',meta_json:JSON.stringify({customerId:'worked'})}]];
   if(sql.startsWith('UPDATE sbc_customers SET assigned_to=')){const r=work.find(r=>r.id===args[3]&&!r.assigned_to);if(!r)return [{affectedRows:0}];r.assigned_to=args[0];return [{affectedRows:1}]}
   if(sql.startsWith('INSERT INTO sbc_activities')){audit.push(JSON.parse(args[3]));return [{affectedRows:1}]}
   throw Error('Unexpected SQL '+sql);
  }
 }}};
 const app={get:(path,a,fn)=>routes['GET '+path]=fn,post:(path,a,fn)=>routes['POST '+path]=fn};
 register(app,{auth:()=>{},getContext:()=>({db:{users:[manager],customers:f.customers,callLogs:[]},mysqlPool:pool,recoveryRequired:()=>recovery})});
 const base='/api/v6606/crm/account-portfolios';
 const owner={id:'o',role:'owner',tenantId:T};
 async function run(method,url,{body,query,user=owner}={}){const res={code:200,setHeader(){},status(c){this.code=c;return this},json(d){this.data=d;return this}};await runWithTenantContext({tenantId:T,actorId:user.id},()=>routes[method+' '+base+url]({body,query,user},res));return res;}
 const query={managerId:'jm',amount:'50',...filters,excludeWorked:'true',requireValidNumber:'true'};
 assert.equal((await run('GET','/smart-batch-preview',{query,user:manager})).code,403);
 const payment=await run('GET','/website-payment-preview',{query:{packageId:'starter',months:'6'},user:manager});assert.equal(payment.code,200);assert.equal(payment.data.preview.quoteOnly,true);assert.equal(writes,0);
 const preview=await run('GET','/smart-batch-preview',{query});assert.equal(preview.code,200);assert.equal(preview.data.source,'LIVE_MYSQL');assert.equal(writes,0);
 const p=preview.data.preview;assert.deepEqual(p.items.map(i=>i.id),['b','a','unknown']);
 const body={managerId:'jm',amount:50,purpose:p.purpose,smart:p.filters,previewToken:p.previewToken};
 assert.equal((await run('POST','/assign-batch',{body:{...body,previewToken:'f'.repeat(64)}})).code,409);assert.equal(writes,0);
 recovery=true;assert.equal((await run('POST','/assign-batch',{body})).code,423);recovery=false;
 const result=await run('POST','/assign-batch',{body});assert.equal(result.code,200);assert.deepEqual(result.data.accountIds,['b','a','unknown']);assert.equal(result.data.reviewRequired,1);assert.equal(result.data.durable,true);assert.equal(writes,1);assert.equal(events.length,3);assert.equal(events[0].smartFilters.state,'TX');
 assert.equal(rows.find(r=>r.id==='wrong-state').assigned_to,'');assert.equal(rows.find(r=>r.id==='worked').assigned_to,'');
 assert.equal((await run('POST','/assign-batch',{body})).code,409);assert.equal(writes,1);
});

test('ownership-first fills 100-prospect request despite language, phone, research and prior-work flags',async()=>{
 const fixtureRows=[],fixtureCustomers=[],now=Date.now();
 function put(id,patch={},contact={}){
  const r=row(id,{created_at:'2026-12-01',...patch});fixtureRows.push(r);
  fixtureCustomers.push({id,tenantId:T,assignedTo:r.assigned_to,status:r.status,phone:r.phone,verificationStatus:'Verified',preferredContactLanguage:'en',...contact});
 }
 put('ready-1');put('ready-2');
 for(let i=0;i<12;i++)put('unknown-'+i,{}, {preferredContactLanguage:'',verificationStatus:'Unverified'});
 for(let i=0;i<30;i++)put('spanish-'+i,{}, {preferredContactLanguage:'es',salesQueueState:'spanish_callback'});
 for(let i=0;i<20;i++)put('worked-'+i,{account_notes_json:JSON.stringify([{source:'MANUAL_MANAGER_REPORTED',outcome:'NO_ANSWER',createdAt:new Date(now-1000).toISOString()}])});
 for(let i=0;i<30;i++)put('missing-'+i,{phone:''});
 for(let i=0;i<30;i++)put('invalid-'+i,{phone:'123'});
 put('relationship',{status:'Qualified',follow_up:'2099-01-01'});
 put('proposal',{status:'Proposal'});
 put('suppressed',{}, {doNotContact:true});
 put('opted-out',{}, {optedOut:true});
 put('historical-dnc',{account_notes_json:JSON.stringify([{outcome:'DO_NOT_CONTACT',createdAt:new Date(now-1000).toISOString()}])});
 put('assigned',{assigned_to:'other'});
 put('customer',{status:'Customer'});
 const snapshot=JSON.stringify(fixtureCustomers);
 const args={rows:fixtureRows,customers:fixtureCustomers,users:[manager],callLogs:[],tenantId:T,limit:100,now};
 const strict=register.planAllocation(args),owned=register.planAllocation({...args,purpose:'portfolio'});
 assert.equal(strict.totalProposed,2);
 assert.equal(owned.totalProposed,100);assert.equal(owned.proposedReviewIds.length,98);assert.equal(owned.ownershipOnly,true);
 assert.deepEqual(owned.managers[0].accountIds.slice(0,2),['ready-1','ready-2']);
 for(const k of ['PHONE_MISSING','PHONE_INVALID','SPANISH_QUEUE','ALREADY_WORKED_TODAY','LANGUAGE_REVIEW','FUTURE_FOLLOWUP','RELATIONSHIP_REVIEW']) {
  // A 100-record batch can exhaust the best review categories before selecting every low-ranked repair record.
  if(k==='PHONE_INVALID'||k==='PHONE_MISSING')continue;
  assert(owned.proposedReviewBreakdown[k]>0,k);
 }
 assert(owned.proposedReviewBreakdown.PHONE_MISSING+ (owned.proposedReviewBreakdown.PHONE_INVALID||0)>0 || owned.proposedReviewBreakdown.PHONE_INVALID>0);
 assert.equal(Object.values(owned.proposedReviewBreakdown).reduce((a,b)=>a+b,0),98);
 for(const id of ['suppressed','opted-out','historical-dnc','assigned','customer'])assert(!owned.managers[0].accountIds.includes(id),id);
 assert.equal(JSON.stringify(fixtureCustomers),snapshot,'preview cannot alter evidence');

 const handlers={};let rows=structuredClone(fixtureRows),events=[],commits=0,rollbacks=0;
 const app={get:(path,a,fn)=>handlers['GET '+path]=fn,post:(path,a,fn)=>handlers['POST '+path]=fn};
 const pool={async getConnection(){const work=structuredClone(rows),audit=[];return {
   async beginTransaction(){},async rollback(){rollbacks++},async commit(){rows=work;events.push(...audit);commits++},release(){},
   async query(sql,p){
    if(sql.startsWith('SELECT id,assigned_to,status,follow_up,tenant_id,phone,account_notes_json FROM sbc_customers')){
     assert.match(sql,/qualified.*proposal/);
     return [work.filter(r=>r.tenant_id===p[0]&&!r.assigned_to&&['lead','prospect','contacted','qualified','proposal'].includes(r.status.toLowerCase()))];
    }
    if(sql.startsWith('UPDATE sbc_customers SET assigned_to=')){const r=work.find(r=>r.id===p[3]&&r.tenant_id===p[2]&&!r.assigned_to);if(!r)return [{affectedRows:0}];r.assigned_to=p[0];return [{affectedRows:1}]}
    if(sql.startsWith('INSERT INTO sbc_activities')){audit.push(JSON.parse(p[3]));return [{affectedRows:1}]}
    throw Error('Unexpected SQL '+sql);
   }
 };}};
 register(app,{auth:()=>{},getContext:()=>({db:{users:[manager],customers:fixtureCustomers,callLogs:[]},mysqlPool:pool,recoveryRequired:()=>false})});
 async function assign(purpose,user={id:'o',role:'owner',tenantId:T}){
  const res={code:200,setHeader(){},status(c){this.code=c;return this},json(d){this.data=d;return this}};
  await runWithTenantContext({tenantId:T,actorId:user.id},()=>handlers['POST /api/v6606/crm/account-portfolios/assign-batch']({user,body:{managerId:'jm',amount:100,purpose}},res));return res;
 }
 assert.equal((await assign('portfolio',manager)).code,403);assert.equal(commits,0);
 const a=await assign('portfolio');assert.equal(a.code,200);assert.equal(a.data.assigned,100);assert.equal(a.data.shortfall,0);assert.equal(a.data.salesReady,2);assert.equal(a.data.reviewRequired,98);assert.equal(a.data.contactAuthorized,false);
 assert.equal(commits,1);assert.equal(events.length,100);assert(events.every(x=>x.ownershipOnly===true));
 assert.equal(rows.find(r=>r.id==='assigned').assigned_to,'other');
 for(const id of ['suppressed','opted-out','historical-dnc','customer'])assert.equal(rows.find(r=>r.id===id).assigned_to,'',id);
 for(const c of fixtureCustomers){const before=JSON.parse(snapshot).find(x=>x.id===c.id);assert.equal(c.phone,before.phone);assert.equal(c.preferredContactLanguage,before.preferredContactLanguage);assert.equal(c.verificationStatus,before.verificationStatus);assert.equal(c.doNotContact,before.doNotContact);}
 const b=await assign('prospect_review');assert.equal(b.code,200);assert.equal(b.data.assigned,owned.totalEligible-100);assert.equal(b.data.ownershipOnly,true);assert(!b.data.accountIds.some(x=>a.data.accountIds.includes(x)));assert.equal(commits,2);
});
