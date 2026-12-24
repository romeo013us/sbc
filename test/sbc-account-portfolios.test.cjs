'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),express=require('express');
const {runWithTenantContext}=require('../enterprise/tenant-context.cjs');
const register=require('../routes/account-portfolios-v1.cjs');
test('owner assigns batches, customer relationship persists, transfers are auditable, manager schedules follow-up',async()=>{
 const followUpDay=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
 const people=[
  {id:'m1',name:'Account A',role:'account_manager',active:true,tenantId:5},
  {id:'m2',name:'Account B',role:'account_manager',active:true,tenantId:5},
  {id:'inactive',role:'account_manager',active:false,tenantId:5},
  {id:'foreign',role:'account_manager',active:true,tenantId:9},
  {id:'legacy',role:'caller',active:true,tenantId:5}
 ];
 const base=[
  {id:'a',tenant_id:5,assigned_to:'',status:'Lead',phone:'2025550101',follow_up:null,created_at:'2026-10-01'},
  {id:'b',tenant_id:5,assigned_to:'',status:'Customer',phone:'2025550107',follow_up:null,created_at:'2026-10-02'},
  {id:'c',tenant_id:5,assigned_to:'m1',status:'Customer',follow_up:null,created_at:'2026-10-03',contact_name:'Approved Contact',email:'fixture@example.invalid',website:'https://example.invalid',industry:'Printing',notes:'Lorna checked the public listing; verify the recorded website.',website_status:'Website Present',source:'Lorna — Lead Research',lead_intelligence_json:JSON.stringify({bookingPlatform:'Square',sourceResearchNotes:'Existing online booking recorded.',researchBrief:{websitePresence:'found',googleBusinessPresence:'found',googleBusinessUrl:'https://www.google.com/maps?cid=123'}})},
  {id:'d',tenant_id:9,assigned_to:'',status:'Lead',follow_up:null,created_at:'2026-10-04'},
  {id:'e',tenant_id:5,assigned_to:'',status:'Do Not Call',follow_up:null,created_at:'2026-10-05'},
  {id:'f',tenant_id:5,assigned_to:'',status:'Lead',phone:'2025550102',follow_up:null,created_at:'2026-10-06'},
  {id:'missing-phone',tenant_id:5,assigned_to:'',status:'Lead',phone:'',follow_up:null,created_at:'2026-09-01'},
  {id:'invalid-phone',tenant_id:5,assigned_to:'',status:'Lead',phone:'123',follow_up:null,created_at:'2026-09-02'},
  {id:'legacy-account',tenant_id:5,assigned_to:'legacy',status:'Customer',follow_up:null,created_at:'2026-10-07'}
 ];
 base.push(
  {id:'unverified-phone',tenant_id:5,assigned_to:'',status:'Lead',phone:'2025550103',created_at:'2026-09-03'},
  {id:'conflicting-phone',tenant_id:5,assigned_to:'',status:'Lead',phone:'2025550104',created_at:'2026-09-04'},
  {id:'cache-missing-phone',tenant_id:5,assigned_to:'',status:'Lead',phone:'2025550105',created_at:'2026-09-05'},
  {id:'spanish-phone',tenant_id:5,assigned_to:'',status:'Lead',phone:'2025550106',created_at:'2026-09-06'},
  {id:'qa-name-stale-cache',tenant_id:5,assigned_to:'',status:'Lead',phone:'2025550110',business_name:'SBC SYSTEM TEST — portfolio fixture',source:'Ordinary import',created_at:'2026-09-07'},
  {id:'qa-source-stale-cache',tenant_id:5,assigned_to:'',status:'Lead',phone:'2025550111',business_name:'Ordinary business',source:'SBC V6.6 Full-Cycle Test',created_at:'2026-09-08'}
 );
 const cachedCustomers=[];
 let rows=structuredClone(base),events=[],writes=0,recovery=false,badAudit=false;
 const pool={async getConnection(){
  let working=structuredClone(rows),added=[],opened=false;
  return {
   async beginTransaction(){opened=true;},
   async query(sql,params){
    if(/^SELECT id,assigned_to,status,phone,follow_up,tenant_id(?:,account_notes_json)?(?:,business_name,source)? FROM sbc_customers/.test(sql))return [working.filter(c=>c.tenant_id===params[0]).slice(0,params[1]),[]];
    if(sql.startsWith('SELECT COALESCE(assigned_to')) {
     const groups=new Map();
     for(const row of working.filter(c=>c.tenant_id===params[0])){
      const key=String(row.assigned_to||'')+':'+String(row.status||'');
      if(!groups.has(key))groups.set(key,{manager_id:row.assigned_to||'',status:row.status,account_count:0,overdue_count:0});
      const x=groups.get(key);x.account_count++;if(row.follow_up&&String(row.follow_up).slice(0,10)<'2026-11-13')x.overdue_count++;
     }
     return [[...groups.values()],[]];
    }
    if(sql.startsWith('SELECT id,tenant_id,meta_json FROM sbc_activities')&&params[1]==='callback_roster_360')return [events.filter(e=>e.source==='OWNER_SCHEDULE'&&(params.length===2||e.managerId===params[2])).map(e=>({tenant_id:params[0],meta_json:JSON.stringify(e)})),[]];
    if(sql.startsWith('SELECT id,business_name,status,assigned_to,follow_up,tenant_id,account_notes_json FROM sbc_customers')&&sql.includes('assigned_to<>?'))return [working.filter(c=>c.tenant_id===params[0]&&c.assigned_to!==params[1]&&c.follow_up&&JSON.parse(c.account_notes_json||'[]').some(n=>n.callbackWork?.delegateId===params[2])).map(c=>({...c,business_name:c.business_name||c.id})),[]];
    if(sql.startsWith('SELECT id,business_name,status,assigned_to,follow_up,tenant_id,account_notes_json FROM sbc_customers')){
     return [working.filter(c=>c.tenant_id===params[0]&&(params.length===1||c.assigned_to===params[1])).map(c=>({...c,business_name:c.business_name||c.id})),[]];
    }
    if(/^SELECT id,business_name,phone,status,assigned_to,follow_up,tenant_id(?:,account_notes_json)? FROM sbc_customers/.test(sql)){
      return [[...working.filter(c=>c.tenant_id===params[0]&&c.assigned_to===params[1]&&String(c.status).toLowerCase()!=='deleted')
       .map(c=>({id:c.id,business_name:c.business_name||c.id,phone:c.phone||'',status:c.status,assigned_to:c.assigned_to,follow_up:c.follow_up,tenant_id:c.tenant_id,account_notes_json:c.account_notes_json}))],[]];
    }
    if(/^SELECT id,assigned_to,status,follow_up,tenant_id,phone(?:,account_notes_json)?(?:,business_name,source)? FROM sbc_customers/.test(sql)){
      return [working.filter(c=>c.tenant_id===params[0]&&!c.assigned_to&&(sql.includes("='customer'")?['customer']:['lead','prospect','contacted']).includes(String(c.status||'').trim().toLowerCase())).sort((a,b)=>a.created_at.localeCompare(b.created_at)).slice(0,params[1]),[]];
    }
    if(sql.startsWith('SELECT id,assigned_to,status,follow_up,tenant_id FROM sbc_customers')){
      if(sql.includes('id IN ('))return [[...working.filter(c=>c.tenant_id===params[0]&&params.slice(1).includes(c.id))],[]];
      if(sql.includes('AND id=?'))return [[...working.filter(c=>c.tenant_id===params[0]&&c.id===params[1])],[]];
      return [[...working.filter(c=>c.tenant_id===params[0]&&(!c.assigned_to)&&!['lost','do not call','do not contact','dnc','opt out','unsubscribe'].includes(String(c.status||'').toLowerCase())).sort((a,b)=>a.created_at.localeCompare(b.created_at)).slice(0,params[1])],[]];
    }
    if(sql.startsWith('SELECT id,assigned_to,status,follow_up,account_notes_json,tenant_id')&&sql.includes('FROM sbc_customers')){
      return [[...working.filter(c=>c.tenant_id===params[0]&&c.id===params[1])],[]];
     }
     if(sql.startsWith('UPDATE sbc_customers SET account_notes_json=?,status=?,follow_up=?')){
      const [json,status,due,at,tenant,id,assignee]=params;
      const row=working.find(c=>c.tenant_id===tenant&&c.id===id);
      if(!row||row.assigned_to!==assignee)return [{affectedRows:0},[]];
      row.account_notes_json=json;row.status=status;row.follow_up=due;row.updated_at=at;
      return [{affectedRows:1},[]];
     }
     if(sql.startsWith('UPDATE sbc_customers SET account_notes_json=')){
      const [json,stamp,tenant,id,assignee]=params;
      const row=working.find(x=>x.tenant_id===tenant&&x.id===id);
      if(!row||(assignee!=null&&row.assigned_to!==assignee))return [{affectedRows:0},[]];
      row.account_notes_json=json;row.updated_at=stamp;return [{affectedRows:1},[]];
     }
     if(sql.startsWith('UPDATE sbc_customers SET assigned_to=')){
      const [next,stamp,tenant,id,prior]=params;
      const row=working.find(x=>x.tenant_id===tenant&&x.id===id);
      if(!row||((prior==null&&!['',null].includes(row.assigned_to))||(prior!=null&&row.assigned_to!==prior)))return [{affectedRows:0},[]];
      row.assigned_to=next;row.updated_at=stamp;return [{affectedRows:1},[]];
    }
    if(sql.startsWith('UPDATE sbc_customers SET follow_up=')){
      const [date,stamp,tenant,id,assignee]=params;
      const row=working.find(x=>x.tenant_id===tenant&&x.id===id);
      if(!row||(assignee!=null&&row.assigned_to!==assignee))return [{affectedRows:0},[]];
      row.follow_up=date;row.updated_at=stamp;return [{affectedRows:1},[]];
    }
    if(sql.startsWith('INSERT INTO sbc_activities')){
      if(badAudit)throw Error('SIMULATED_AUDIT_FAILURE');
      added.push(JSON.parse(params[3]));return [{affectedRows:1},[]];
    }
    throw Error('Unexpected query: '+sql);
   },
   async commit(){rows=working;events.push(...added);writes++;opened=false;},
   async rollback(){opened=false;},
   release(){if(opened)throw Error('Leaked transaction');}
  };
 }};
 const app=express();app.use(express.json());
 app.use((req,res,next)=>{
  const key=req.get('x-test')||'owner';
  req.user=key==='owner'?{id:'owner',role:'owner',tenantId:5,username:'owner'}:key==='m1'?{...people[0],username:'m1'}:
    key==='m2'?{...people[1],username:'m2'}:key==='other'?{id:'other',role:'owner',tenantId:9,username:'other'}:
    key==='legacy'?{...people.find(p=>p.id==='legacy'),username:'legacy'}:key==='guest'?null:{id:'nobody',role:'viewer',tenantId:5};
  if(!req.user)return next();
  return runWithTenantContext({tenantId:req.user.tenantId,actorId:req.user.id},()=>next());
 });
 const auth=(req,res,next)=>req.user?next():res.status(401).json({ok:false});
 register(app,{auth,getContext:()=>({db:{users:people,customers:cachedCustomers},mysqlPool:pool,recoveryRequired:()=>recovery})});
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
 const call=async(method,url,body,who='owner')=>{
  const r=await fetch('http://127.0.0.1:'+server.address().port+url,{method,headers:{'Content-Type':'application/json','x-test':who},body:body?JSON.stringify(body):undefined});
  return {status:r.status,data:await r.json()};
 };
 const pre='/api/v6606/crm/account-portfolios';
 try{
  assert.equal((await call('GET',pre+'/summary',null,'guest')).status,401);
  assert.equal((await call('POST',pre+'/callback-schedule',{managerId:'m1'},'m1')).status,403);
  assert.equal((await call('POST',pre+'/callback-schedule',{managerId:'foreign'})).status,403);
  assert.equal((await call('GET',pre+'/summary',null,'m1')).status,403);
  assert.equal((await call('GET',pre+'/allocation-preview',null,'guest')).status,401);
  assert.equal((await call('GET',pre+'/allocation-preview',null,'m1')).status,403);
  assert.equal((await call('GET',pre+'/allocation-preview?tenantId=9',null)).status,400);
  assert.equal((await call('GET',pre+'/allocation-preview?limit=101',null)).status,400);
  const allocation=await call('GET',pre+'/allocation-preview?limit=5',null);
  assert.equal(allocation.status,200);assert.equal(allocation.data.readOnly,true);assert.equal(allocation.data.plan.executionAllowed,false);assert.equal(allocation.data.plan.totalProposed,5);assert.equal(allocation.data.plan.totalEligible,8);assert.equal(allocation.data.plan.ownershipOnly,true);assert.equal(writes,0);
  assert.equal(allocation.data.plan.holds.CONTACT_RESTRICTED,3,'SQL QA identity overrides ordinary stale cache identity');
  assert.equal(allocation.data.plan.managers.flatMap(m=>m.accountIds).some(id=>id.startsWith('qa-')),false);
  const parity=await call('GET',pre+'/workstation-parity/m1',null);
  assert.equal(parity.status,200);assert.equal(parity.data.data.total,1);
  assert.equal(parity.data.data.accounts[0].status,'CACHE_UNAVAILABLE');
  assert.equal(parity.data.data.readOnly,true);assert.equal(parity.data.data.callingAuthorized,false);
  assert.equal((await call('GET',pre+'/workstation-parity/m1',null,'m1')).status,403);
  assert.equal((await call('GET',pre+'/workstation-parity/foreign',null)).status,403);
  assert.equal((await call('GET',pre+'/workstation-parity/m1',null,'guest')).status,401);
  const myFirst=await call('GET',pre+'/mine',null,'m1');
  assert.equal(myFirst.status,200);
  assert.deepEqual(myFirst.data.data.accounts.map(a=>a.id),[],'manager sees no lead without a usable phone number');
  assert.equal(myFirst.data.data.source,'AUTHORITATIVE_CRM_ASSIGNMENT');
  assert.equal(myFirst.data.data.accounts.length,0);
  assert.equal((await call('GET',pre+'/mine',null,'other')).status,403);
  const legacyRead=await call('GET',pre+'/mine',null,'legacy');
  assert.equal(legacyRead.status,200);
  assert.equal(legacyRead.data.data.legacyCallerReadOnly,true);
  assert.deepEqual(legacyRead.data.data.accounts.map(a=>a.id),['legacy-account']);

  assert.equal((await call('POST',pre+'/assign-batch',{managerId:'m1',amount:2},'m1')).status,403);
  assert.equal((await call('POST',pre+'/assign-batch',{managerId:'foreign',amount:2})).status,403);
  assert.equal((await call('POST',pre+'/assign-batch',{managerId:'inactive',amount:2})).status,400);
  assert.equal((await call('POST',pre+'/assign-batch',{managerId:'legacy',amount:2})).status,400,'no new assignments to Sales Caller');
  assert.equal((await call('GET',pre+'/legacy-account/history',null,'legacy')).status,200,'legacy caller relationship history remains readable');
  assert.equal((await call('POST',pre+'/assign-batch',{managerId:'m1',amount:999})).status,400);
  assert.equal((await call('POST',pre+'/assign-batch',{managerId:'m1',accountIds:['d']})).status,404);
  recovery=true;assert.equal((await call('POST',pre+'/assign-batch',{managerId:'m1',amount:2})).status,423);recovery=false;
  for(const id of ['a','f','unverified-phone','conflicting-phone','spanish-phone']){
   const record=base.find(x=>x.id===id);
   cachedCustomers.push({id,tenantId:5,assignedTo:'',status:'Lead',phone:id==='conflicting-phone'?'2025550199':record.phone,verificationStatus:id==='unverified-phone'?'Unverified':'Verified',preferredContactLanguage:id==='spanish-phone'?'es':'en'});
  }
  cachedCustomers.push({id:'qa-name-stale-cache',tenantId:5,assignedTo:'',status:'Lead',phone:'2025550110',businessName:'Ordinary cached business',source:'Ordinary cached import',preferredContactLanguage:'en'});
  cachedCustomers.push({id:'qa-source-stale-cache',tenantId:5,assignedTo:'',status:'Lead',phone:'2025550111',businessName:'Ordinary cached business',source:'Ordinary cached import',preferredContactLanguage:'en'});
  cachedCustomers.push({id:'b',tenantId:5,assignedTo:'',status:'Customer',phone:base.find(x=>x.id==='b').phone,preferredContactLanguage:''});
  assert.equal((await call('POST',pre+'/assign-batch',{managerId:'m1',amount:1,purpose:'all'})).status,400);
  const first=await call('POST',pre+'/assign-batch',{managerId:'m1',amount:1});
  assert.equal(first.status,200);
  assert.equal(first.data.assigned,1);
  assert.equal(first.data.purpose,'sales');
  assert.equal(rows.find(x=>x.id==='b').assigned_to,'','no existing customers in a sales batch');
  const relationships=await call('POST',pre+'/assign-batch',{managerId:'m1',amount:2,purpose:'relationships'});
  assert.equal(relationships.status,200);assert.equal(relationships.data.assigned,1);assert.equal(relationships.data.shortfall,1);
  assert.deepEqual(relationships.data.accountIds,['b']);
  assert(events.some(x=>x.customerId==='b'&&x.purpose==='relationships'));
  assert.equal(rows.find(x=>x.id==='a').assigned_to,'m1');
  assert.equal(rows.find(x=>x.id==='missing-phone').assigned_to,'','automatic allocation skips empty phone prospects');
  assert.equal(rows.find(x=>x.id==='invalid-phone').assigned_to,'','automatic allocation skips malformed phone prospects');
  assert.equal(rows.find(x=>x.id==='b').assigned_to,'m1','existing customers must retain assigned account manager');
  const assignedMine=await call('GET',pre+'/mine',null,'m1');
  assert.equal(assignedMine.status,200);
  assert.deepEqual(assignedMine.data.data.accounts.map(a=>a.id),['a','b'],'manager sees valid-phone leads even when language is blank');
  assert.equal(assignedMine.data.data.portfolioSummary.assignedRelationshipCount,3,'assigned relationship total remains distinct from callable worklist');
  assert.equal(assignedMine.data.data.portfolioSummary.englishReadyCount,2);
  assert.equal(assignedMine.data.data.portfolioSummary.phoneResearchCount,1);
  

  assert.equal(rows.find(x=>x.id==='e').assigned_to,'','DNC must never be assigned by auto batch');
  assert.equal(rows.find(x=>x.id==='d').assigned_to,'','no foreign-tenant records touched');
  const second=await call('POST',pre+'/assign-batch',{managerId:'m2',amount:2});
  assert.equal(second.status,200);assert.equal(second.data.assigned,1);assert.equal(second.data.shortfall,1);
  assert.equal(rows.find(x=>x.id==='f').assigned_to,'m2');
  const review=await call('POST',pre+'/assign-batch',{managerId:'m2',amount:25,purpose:'prospect_review'});
  assert.equal(review.status,200);assert.equal(review.data.assigned,6);assert.equal(review.data.shortfall,19);
  assert.deepEqual(review.data.accountIds,['cache-missing-phone','unverified-phone','spanish-phone','conflicting-phone','invalid-phone','missing-phone']);
  assert.equal(rows.find(x=>x.id==='qa-name-stale-cache').assigned_to,'','portfolio batch must honor durable SQL QA name marker despite stale cache');
  assert.equal(rows.find(x=>x.id==='qa-source-stale-cache').assigned_to,'','portfolio batch must honor durable SQL QA source marker despite stale cache');
  assert.equal(review.data.ownershipOnly,true);assert.equal(review.data.salesReady,0);assert.equal(review.data.reviewRequired,6);
  assert.equal(Object.values(review.data.reviewBreakdown).reduce((sum,count)=>sum+count,0),6);
  assert.equal(review.data.reviewBreakdown.PHONE_MISSING,1);
  assert.equal(review.data.reviewBreakdown.PHONE_INVALID,1);
  assert.equal(review.data.contactAuthorized,false);
  assert.equal(cachedCustomers.find(x=>x.id==='unverified-phone').verificationStatus,'Unverified');
  assert.equal(rows.find(x=>x.id==='conflicting-phone').assigned_to,'m2');
  assert.equal(rows.find(x=>x.id==='spanish-phone').assigned_to,'m2');
  assert(events.some(x=>x.customerId==='unverified-phone'&&x.purpose==='prospect_review'));
  // The review batch already assigned missing-phone above. Use a separate
  // newly discovered record to prove explicit owner assignment remains available.
  rows.push({id:'explicit-owner-only',tenant_id:5,assigned_to:'',status:'Lead',phone:'',follow_up:null,created_at:'2026-12-20'});
  const explicitResearch=await call('POST',pre+'/assign-batch',{managerId:'m2',accountIds:['explicit-owner-only']});
  assert.equal(explicitResearch.status,200);assert.equal(rows.find(x=>x.id==='explicit-owner-only').assigned_to,'m2','explicit owner assignment remains possible');
  assert.equal(rows.find(x=>x.id==='missing-phone').assigned_to,'m2','review batch already assigned missing-phone');
  assert.equal((await call('POST',pre+'/assign-batch',{managerId:'m2',accountIds:['a']})).status,409,'no silent account stealing');
  assert.equal((await call('POST',pre+'/c/transfer',{managerId:'m2',expectedManagerId:'bad',reason:'Owner reassignment after review'})).status,409);
  const tr=await call('POST',pre+'/c/transfer',{managerId:'m2',expectedManagerId:'m1',reason:'Customer requests a new dedicated account manager'});
  assert.equal(tr.status,200);
  assert.equal(rows.find(x=>x.id==='c').assigned_to,'m2');
  assert(events.some(x=>x.customerId==='c'&&x.fromManagerId==='m1'&&x.toManagerId==='m2'&&x.reason.includes('requests')));
  assert.equal((await call('POST',pre+'/c/follow-up',{dueDate:followUpDay,purpose:'Review annual services'},'m1')).status,403);
  assert.equal((await call('POST',pre+'/e/follow-up',{dueDate:followUpDay,purpose:'Ignore do not call'},'owner')).status,409);
  assert.equal((await call('POST',pre+'/c/follow-up',{dueDate:'not-date',purpose:'Talk'},'m2')).status,400);
  const fu=await call('POST',pre+'/c/follow-up',{dueDate:followUpDay,purpose:'Review managed hosting renewal and support needs'},'m2');
  assert.equal(fu.status,200);
  assert.equal(rows.find(x=>x.id==='c').follow_up,followUpDay);
  assert(events.some(x=>x.customerId==='c'&&String(x.purpose||'').includes('hosting')));

  // Phase 9: scope the queue and close a real CRM commitment only on explicit confirmation.
  assert.equal((await call('GET',pre+'/followup-queue',null,'guest')).status,401);
  assert.equal((await call('GET',pre+'/followup-queue',null,'legacy')).status,403);
  assert.equal((await call('GET',pre+'/followup-queue',null,'m2')).data.data.held.find(x=>x.id==='c').reason,'CRM_RECONCILIATION_REQUIRED');
  cachedCustomers.push({id:'c',tenantId:5,assignedTo:'m2',status:'Customer'});
  const fq=await call('GET',pre+'/followup-queue',null,'m2');
  assert.equal(fq.status,200);assert.equal(fq.data.data.items.find(x=>x.id==='c').dueDate,followUpDay);
  assert.equal((await call('GET',pre+'/followup-queue',null,'m1')).data.data.items.some(x=>x.id==='c'),false);
  const resolution={expectedDate:followUpDay,note:'Customer confirmed renewal discussion is resolved.'};
  assert.equal((await call('POST',pre+'/c/follow-up-complete',resolution,'m1')).status,403);
  assert.equal((await call('POST',pre+'/c/follow-up-complete',{...resolution,expectedDate:'2026-01-01'},'m2')).status,409);
  badAudit=true;
  assert.equal((await call('POST',pre+'/c/follow-up-complete',resolution,'m2')).status,503);
  badAudit=false;assert.equal(rows.find(x=>x.id==='c').follow_up,followUpDay);
  const closedFollowup=await call('POST',pre+'/c/follow-up-complete',resolution,'m2');
  assert.equal(closedFollowup.status,200);assert.equal(closedFollowup.data.durable,true);assert.equal(closedFollowup.data.contactSent,false);
  assert.equal(rows.find(x=>x.id==='c').follow_up,null);
  assert.equal(JSON.parse(rows.find(x=>x.id==='c').account_notes_json)[0].outcome,'FOLLOW_UP_COMPLETED');
  assert.equal((await call('POST',pre+'/c/follow-up-complete',resolution,'m2')).status,409);
  assert.equal((await call('GET',pre+'/followup-queue',null,'m2')).data.data.items.some(x=>x.id==='c'),false);
  // Restore fixture date and initial notes so the existing note and interaction assertions remain independent.
  const fixtureRow=rows.find(x=>x.id==='c');fixtureRow.follow_up=followUpDay;delete fixtureRow.account_notes_json;
  cachedCustomers.splice(cachedCustomers.findIndex(x=>x.id==='c'),1);

  assert.equal((await call('GET',pre+'/summary')).data.managers.some(x=>x.id==='m2'&&x.customers>=1),true);
  assert.equal((await call('GET',pre+'/summary')).data.managers.some(x=>x.id==='legacy'&&/Legacy/.test(x.name)),true);
  assert.equal((await call('POST',pre+'/c/note',{note:'Notes by the previous account manager'},'m1')).status,403);
  assert.equal((await call('POST',pre+'/c/note',{note:'Short'},'m2')).status,400);
  assert.equal((await call('POST',pre+'/d/note',{note:'Cross tenant business notes must be blocked'})).status,404);
  const savedNote=await call('POST',pre+'/c/note',{note:'Customer asked about new website design; escalate service options to the owner.'},'m2');
  assert.equal(savedNote.status,200);
  assert.equal(savedNote.data.durable,true);
  const notes=JSON.parse(rows.find(x=>x.id==='c').account_notes_json);
  assert.equal(notes.length,1);
  assert.equal(notes[0].authorId,'m2');
  assert.match(notes[0].note,/website design/);
  assert(events.some(x=>x.customerId==='c'&&x.noteId===notes[0].id));
  assert.equal((await call('GET',pre+'/c/history',null,'m1')).status,403,'previous manager loses access after transfer');
  assert.equal((await call('GET',pre+'/d/history',null,'owner')).status,404,'foreign tenant notes remain private');
  const visibleHistory=await call('GET',pre+'/c/history',null,'m2');
  assert.equal(visibleHistory.status,200);
  assert.equal(visibleHistory.data.assignedTo,'m2');
  assert.equal(visibleHistory.data.notes[0].note,notes[0].note);
  assert.equal(visibleHistory.data.research.source,'Lorna — Lead Research');
  assert.match(visibleHistory.data.research.notes,/Lorna checked/);
  assert.equal(visibleHistory.data.research.websiteAssessment,'recorded_website');
  assert.equal(visibleHistory.data.research.googleBusinessUrl,'https://www.google.com/maps?cid=123');
  assert.equal(visibleHistory.data.research.bookingPlatform,'Square');
  assert.equal(visibleHistory.data.research.googleBusinessPresence,'found');
  assert.equal(visibleHistory.data.research.sourceNotes,'Existing online booking recorded.');

  assert.equal((await call('GET',pre+'/legacy-account/history',null,'legacy')).data.research,undefined);
  assert.equal(visibleHistory.data.profile.contactName,'Approved Contact');assert.equal(visibleHistory.data.profile.email,'fixture@example.invalid');
  assert.equal((await call('GET',pre+'/legacy-account/history',null,'legacy')).data.profile,undefined);
  assert.equal((await call('GET',pre+'/c/history',null,'owner')).data.notes.length,1);

  const stageBody={requestId:'sbc-stage-'+'1'.repeat(32),expectedStatus:'Lead',stage:'Qualified',note:'Verified business needs a website and requested package details.'};
  assert.equal((await call('POST',pre+'/a/stage',stageBody,'m2')).status,403);
  assert.equal((await call('POST',pre+'/a/stage',{...stageBody,stage:'Customer'},'m1')).status,400);
  assert.equal((await call('POST',pre+'/c/stage',{...stageBody,expectedStatus:'Customer'},'m2')).status,409);
  const qualified=await call('POST',pre+'/a/stage',stageBody,'m1');
  assert.equal(qualified.status,200);assert.equal(qualified.data.durable,true);assert.equal(rows.find(x=>x.id==='a').status,'Qualified');
  assert.equal((await call('POST',pre+'/a/stage',stageBody,'m1')).data.duplicate,true);
  assert.equal((await call('POST',pre+'/a/stage',{...stageBody,requestId:'sbc-stage-'+'2'.repeat(32)},'m1')).status,409);
  assert.equal(rows.find(x=>x.id==='a').assigned_to,'m1');
  const history=JSON.stringify(rows),priorSaves=writes;
  badAudit=true;
  assert.equal((await call('POST',pre+'/c/note',{note:'Uncommitted note should be rolled back'},'m2')).status,503);
  badAudit=false;
  assert.equal(JSON.stringify(rows),history,'notes and source history must roll back on audit failures');
  assert.equal(writes,priorSaves);
  const before=JSON.stringify(rows),priorWrites=writes;
  badAudit=true;
  assert.equal((await call('POST',pre+'/a/transfer',{managerId:'m2',expectedManagerId:'m1',reason:'Staff transition after account review'})).status,503);
  badAudit=false;
  assert.equal(JSON.stringify(rows),before,'transaction rolls back when history cannot be written');
  assert.equal(writes,priorWrites);

  // V7: One form records a manager-reported manual interaction and optional CRM
  // reminder in a single database transaction; it never makes a call.
  const interaction='/c/interaction';
  const body={requestId:'sbc-action-'+'a'.repeat(32),outcome:'FOLLOW_UP_REQUESTED',
   note:'Owner asked us to check their website launch and hosting renewal.',
   dueDate:followUpDay,callbackBrief:{time:'17:30',contactRole:'employee',responsibility:'owner_help',product:'website',nextAction:'Ask for owner',businessCorrection:'Industry needs verification'}};
  assert.equal((await call('POST',pre+interaction,body,'guest')).status,401);
  assert.equal((await call('POST',pre+interaction,body,'legacy')).status,403);
  assert.equal((await call('POST',pre+interaction,body,'m1')).status,403,'prior manager has no access after transfer');
  assert.equal((await call('POST',pre+'/d/interaction',body,'m2')).status,404,'foreign tenant is not accessible');
  assert.equal((await call('POST',pre+interaction,{...body,outcome:'BOGUS'},'m2')).status,400);
  assert.equal((await call('POST',pre+interaction,{...body,note:'   '},'m2')).status,400);
  assert.equal((await call('POST',pre+interaction,{...body,dueDate:'yesterday'},'m2')).status,400);
  assert.equal((await call('POST',pre+interaction,{...body,dueDate:followUpDay,outcome:'NO_ANSWER'},'m2')).status,400);
  const done=await call('POST',pre+interaction,body,'m2');
  assert.equal(done.status,200);assert.equal(done.data.durable,true);
  assert.equal(done.data.outcome,'FOLLOW_UP_REQUESTED');assert.equal(done.data.contactSent,false);
  assert.equal(done.data.phoneCallPlaced,false);
  assert.equal(rows.find(c=>c.id==='c').follow_up,followUpDay);
  assert.equal(JSON.parse(rows.find(c=>c.id==='c').account_notes_json)[0].outcome,'FOLLOW_UP_REQUESTED');
  const note=JSON.parse(rows.find(c=>c.id==='c').account_notes_json)[0];
  assert.equal(note.callbackBrief.time,'17:30');assert.equal(note.callbackBrief.timeZone,'America/New_York');assert.equal(note.callbackBrief.responsibility,'owner_help');
  // The earlier Phase 9 fixture deliberately removed c from the reconciled cache.
  // A persisted callback must remain held until the CRM relationship is reconciled.
  const heldOwnerQueue=await call('GET',pre+'/followup-queue',null,'owner');
  assert.equal(heldOwnerQueue.status,200);
  assert.equal(heldOwnerQueue.data.data.items.some(x=>x.id==='c'),false);
  const heldCallback=heldOwnerQueue.data.data.held.find(x=>x.id==='c');
  assert.ok(heldCallback,'unreconciled callback is visible in the owner hold queue');
  assert.equal(heldCallback.reason,'CRM_RECONCILIATION_REQUIRED');
  assert.equal(heldCallback.callbackBrief.time,'17:30');
  cachedCustomers.push({id:'c',tenantId:5,assignedTo:'m2',status:'Customer',followUp:followUpDay,accountNotes:JSON.parse(rows.find(x=>x.id==='c').account_notes_json)});
  const ownerQueue=await call('GET',pre+'/followup-queue',null,'owner');
  assert.equal(ownerQueue.status,200);
  const ownerCallback=ownerQueue.data.data.items.find(x=>x.id==='c');
  assert.ok(ownerCallback,'reconciled callback appears in the owner active queue');
  assert.equal(ownerCallback.callbackBrief.time,'17:30');
  assert.equal(ownerCallback.managerId,'m2');
  assert.equal(ownerQueue.data.data.contactAuthorized,false);
  const managerQueue=await call('GET',pre+'/followup-queue',null,'m2');
  assert.equal(managerQueue.status,200);
  assert.equal(managerQueue.data.data.items.find(x=>x.id==='c').callbackBrief.time,'17:30');
  const previousManagerQueue=await call('GET',pre+'/followup-queue',null,'m1');
  assert.equal(previousManagerQueue.status,200);
  assert.equal([...previousManagerQueue.data.data.items,...previousManagerQueue.data.data.held].some(x=>x.id==='c'),false);
  assert.equal((await call('POST',pre+interaction,{...body,callbackBrief:{...body.callbackBrief,time:'17:00'}},'m2')).status,409);
  const savedWrites=writes;
  const repeated=await call('POST',pre+interaction,body,'m2');
  assert.equal(repeated.status,200);assert.equal(repeated.data.duplicate,true);
  assert.equal(writes,savedWrites);
  assert.equal((await call('POST',pre+interaction,{...body,note:'A different instruction for the same request id.'},'m2')).status,409);
  const shortOutcome=await call('POST',pre+interaction,{requestId:'sbc-action-'+'1'.repeat(32),outcome:'NO_ANSWER',note:'No answer'},'m2');
  assert.equal(shortOutcome.status,200);assert.equal(shortOutcome.data.durable,true);
  assert.equal(JSON.parse(rows.find(c=>c.id==='c').account_notes_json)[0].note,'No answer');
  const beforeOutcome=JSON.stringify(rows);badAudit=true;
  assert.equal((await call('POST',pre+interaction,
   {requestId:'sbc-action-'+'b'.repeat(32),outcome:'NO_ANSWER',note:'Tried verified permitted number and no answer.'},'m2')).status,503);
  badAudit=false;assert.equal(JSON.stringify(rows),beforeOutcome,'audit failure rolls back entire interaction');
  const wrong=await call('POST',pre+'/f/interaction',
   {requestId:'sbc-action-'+'c'.repeat(32),outcome:'BAD_NUMBER',
    note:'The dialed number was disconnected; needs Lorna to verify another number.'},'m2');
  assert.equal(wrong.status,200);assert.equal(wrong.data.status,'Bad Number');
  assert.equal(wrong.data.researchRequired,true);
  assert.equal(rows.find(c=>c.id==='f').status,'Bad Number');
  assert.equal(rows.find(c=>c.id==='f').follow_up,null);
  assert.equal((await call('POST',pre+'/f/interaction',
   {requestId:'sbc-action-'+'d'.repeat(32),outcome:'NO_ANSWER',note:'Should never call a bad number again without verification.'},'m2')).status,409);
  const optout={requestId:'sbc-action-'+'e'.repeat(32),outcome:'DO_NOT_CONTACT',
   note:'Customer expressly requested no further phone contact.'};
  const dnc=await call('POST',pre+interaction,optout,'m2');
  assert.equal(dnc.status,200);assert.equal(dnc.data.status,'Do Not Call');
  assert.equal(rows.find(c=>c.id==='c').follow_up,null);
  assert.equal((await call('POST',pre+interaction,optout,'m2')).data.duplicate,true,'retry cannot duplicate DNC');
  assert.equal((await call('POST',pre+interaction,
   {requestId:'sbc-action-'+'f'.repeat(32),outcome:'CONNECTED',note:'Should never call a suppressed customer again.'},'m2')).status,409);
  const schedule={managerId:'m2',effectiveDate:followUpDay,expectedRevision:0,days:[1,2,3,4,5,6],start:'12:00',end:'20:00',breakStart:'15:00',breakEnd:'15:30',confirm:'OWNER_CONFIRMED_CALLBACK_SCHEDULE'};
  const savedSchedule=await call('POST',pre+'/callback-schedule',schedule);assert.equal(savedSchedule.status,200,JSON.stringify(savedSchedule.data));assert.equal(savedSchedule.data.compensationChanged,false);
  assert.equal((await call('POST',pre+'/callback-schedule',schedule)).status,409);
  const revision=await call('POST',pre+'/callback-schedule',{...schedule,expectedRevision:1,end:'19:00'});assert.equal(revision.status,200);assert.equal(revision.data.schedule.revision,2);
  const mine=await call('GET',pre+'/followup-queue',null,'m2');assert.equal(mine.data.data.schedules.length,1);assert.equal(mine.data.data.schedules[0].future[0].end,'19:00');assert.equal(mine.data.data.schedules[0].current.source,'STANDARD_REFERENCE');
  const peer=await call('GET',pre+'/followup-queue',null,'m1');assert.equal(peer.data.data.schedules[0].future.length,0);
  recovery=true;assert.equal((await call('POST',pre+'/callback-schedule',{...schedule,expectedRevision:2})).status,423);recovery=false;
  let future=new Date(Date.now()+8*86400000);while([0,6].includes(future.getUTCDay()))future=new Date(+future+86400000);
  const delegatedDay=future.toISOString().slice(0,10),delegatedId='delegation-fixture',commitmentId='commit-delegation-fixture';
  rows.push({id:delegatedId,tenant_id:5,assigned_to:'m2',status:'Lead',phone:'3055550193',follow_up:delegatedDay,account_notes_json:JSON.stringify([{id:commitmentId,outcome:'FOLLOW_UP_REQUESTED',followUp:delegatedDay,callbackBrief:{date:delegatedDay,time:'12:00',responsibility:'owner_help',timeZone:'America/New_York'},note:'Requested assistance at noon.'}])});
  cachedCustomers.push({id:delegatedId,tenantId:5,assignedTo:'m2',status:'Lead',phone:'3055550193',followUp:delegatedDay});
  const path=pre+'/'+delegatedId+'/callback-coverage',offer={action:'offer_delegate',commitmentId,delegateId:'m1'};
  assert.equal((await call('POST',path,offer,'m2')).status,409);
  assert.equal((await call('POST',path,{...offer,delegateId:'foreign'})).status,409);
  const offered=await call('POST',path,offer);assert.equal(offered.status,200,JSON.stringify(offered.data));assert.equal(offered.data.work.state,'DELEGATE_OFFERED');
  const offeredQueue=await call('GET',pre+'/followup-queue',null,'m1');const task=offeredQueue.data.data.delegatedCallbacks.find(x=>x.id===delegatedId);
  assert.equal(task.state,'DELEGATE_OFFERED');assert.equal(task.contactAuthorized,false);assert.equal(task.phone,undefined);
  assert(!offeredQueue.data.data.items.some(x=>x.id===delegatedId));
  assert.notEqual((await call('POST',path,{action:'accept_delegate',commitmentId},'m2')).status,200);
  const accepted=await call('POST',path,{action:'accept_delegate',commitmentId},'m1');assert.equal(accepted.status,200,JSON.stringify(accepted.data));assert.equal(accepted.data.work.state,'DELEGATE_ACCEPTED');
  assert.equal(rows.find(x=>x.id===delegatedId).assigned_to,'m2');

   // Run the isolated 100-lead owner batch last so it cannot contaminate earlier prospect-review fixtures.
  const bulkRows=Array.from({length:100},(_,i)=>({id:'bulk-'+String(i+1).padStart(3,'0'),tenant_id:5,assigned_to:'',status:'Lead',phone:'305555'+String(1000+i).padStart(4,'0'),business_name:'Bulk Prospect '+i,source:'Lorna — Lead Research',account_notes_json:'[]',created_at:'2026-12-01'}));
  rows.push(...bulkRows);
  cachedCustomers.push(...bulkRows.map(r=>({id:r.id,tenantId:5,assignedTo:'',status:'Lead',phone:r.phone,businessName:r.business_name,source:r.source,preferredContactLanguage:''})));
  // These review-only records may already have portfolio owners from earlier
  // owner-first assignment in this same test. The 100-lead request must not
  // silently transfer or reassign them to m1.
  const preBulkOwners=new Map(rows.filter(r=>['unverified-phone','conflicting-phone','cache-missing-phone','spanish-phone'].includes(r.id)).map(r=>[r.id,r.assigned_to||'']));
  const bulk=await call('POST',pre+'/assign-batch',{managerId:'m1',amount:100,purpose:'portfolio'});
  assert.equal(bulk.status,200);
  assert.equal(bulk.data.assigned,100,'one owner action must durably assign all 100 requested leads');
  assert.equal(bulk.data.shortfall,0);
  assert.equal(new Set(bulk.data.accountIds).size,100);
  assert.equal(rows.filter(r=>r.id.startsWith('bulk-')&&r.assigned_to==='m1').length,100);
  for(const [id,ownerBefore] of preBulkOwners)assert.equal(rows.find(x=>x.id===id).assigned_to||'',ownerBefore,'100-lead batch must not transfer an existing owner: '+id);
  assert(!bulk.data.accountIds.some(id=>preBulkOwners.has(id)),'100-lead batch must not include already-owned review records');
  const acceptedQueue=await call('GET',pre+'/followup-queue',null,'m1');assert.equal(acceptedQueue.data.data.delegatedCallbacks.find(x=>x.id===delegatedId).state,'DELEGATE_ACCEPTED');
  assert.equal((await call('POST',path,{action:'revoke_delegate',commitmentId},'m1')).status,403);
  assert.equal((await call('POST',path,{action:'revoke_delegate',commitmentId})).status,200);
  assert(!(await call('GET',pre+'/followup-queue',null,'m1')).data.data.delegatedCallbacks.some(x=>x.id===delegatedId));
  assert.equal(rows.find(x=>x.id===delegatedId).assigned_to,'m2');
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('allocation planning balances projected CRM workload without taking ownership or inferring language',()=>{
 const {planAllocation}=register;
 const users=[{id:'m1',tenantId:5,role:'account_manager',active:true},{id:'m2',tenantId:5,role:'account_manager',active:true},{id:'legacy',tenantId:5,role:'caller'},{id:'foreign',tenantId:9,role:'account_manager'},{id:'inactive',tenantId:5,role:'account_manager',active:false}];
 const row=(id,patch={})=>({id,tenant_id:5,assigned_to:'',status:'Lead',phone:'+13055550123',follow_up:null,...patch});
 const rows=[row('old1',{assigned_to:'m1',status:'Customer'}),row('old2',{assigned_to:'m1',status:'Customer'}),row('a'),row('b'),row('c'),row('d'),row('spanish'),row('unknown'),row('suppressed'),row('bad'),row('stale'),row('not-ready'),row('existing',{status:'Customer'})];
 const cache=rows.map(r=>({id:r.id,tenantId:5,assignedTo:r.assigned_to,status:r.status,phone:r.phone,verificationStatus:'Verified',preferredContactLanguage:'en',leadIntelligence:{researchBrief:{websitePresence:'not_found',googleBusinessPresence:'found'}}}));
 const change=(id,patch)=>Object.assign(cache.find(x=>x.id===id),patch);
 change('spanish',{preferredContactLanguage:'es',salesQueueState:'spanish_callback'});
 change('unknown',{preferredContactLanguage:''});change('suppressed',{doNotContact:true});change('bad',{salesQueueState:'phone_hold'});change('stale',{assignedTo:'legacy'});change('not-ready',{verificationStatus:'Unverified'});
 const plan=planAllocation({rows,customers:cache,users,callLogs:[],tenantId:5,limit:4,now:Date.parse('2026-11-28T14:00:00Z')});
 assert.equal(plan.status,'review_required');assert.equal(plan.executionAllowed,false);assert.equal(plan.totalProposed,4);
 assert.deepEqual(plan.coverage,{total:13,excluded:0,active:13,assigned:2,unassigned:11,assignedPhoneMissing:0,assignedPhoneInvalid:0,assignedPhoneConflict:0,assignedCacheUnresolved:0,assignedPhoneAligned:2,held:7,eligible:4});
 const m1=plan.managers.find(m=>m.id==='m1'),m2=plan.managers.find(m=>m.id==='m2');
 assert.equal(m1.currentAccounts,2);assert.equal(m2.currentAccounts,0);
 assert.equal(m1.projectedAccounts,3);assert.equal(m2.projectedAccounts,3);
 assert.deepEqual(new Set(plan.managers.flatMap(m=>m.accountIds)),new Set(['a','b','c','d']));
 assert.equal(plan.holds.SPANISH_QUEUE,1);assert.equal(plan.holds.LANGUAGE_UNCONFIRMED,1);assert.equal(plan.holds.CONTACT_RESTRICTED,2);
 assert.equal(plan.holds.CRM_RECONCILIATION_REQUIRED,1);assert.equal(plan.holds.RESEARCH_UNVERIFIED,1);assert.equal(plan.holds.EXISTING_CUSTOMER_REVIEW,1);
 assert.equal(rows[2].assigned_to,'');assert.equal(cache[2].assignedTo,'');
 assert(!JSON.stringify(plan).includes('+13055550123'));
 assert(!plan.managers.some(m=>['legacy','foreign','inactive'].includes(m.id)));
 assert.match(plan.limitation,/capacity|availability/i);
 assert.throws(()=>planAllocation({rows:[...rows,row('foreign',{tenant_id:9})],customers:cache,users,callLogs:[],tenantId:5,limit:4}),/ALLOCATION_SCOPE/);
});

test('allocation panel is read-only, displays hold reasons and never submits the proposed IDs',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const ui=fs.readFileSync(path.join(__dirname,'../public/sbc-account-portfolios-v1.js'),'utf8');
 assert.match(ui,/Intelligent allocation preview/);assert.match(ui,/SPANISH_QUEUE/);assert.match(ui,/LANGUAGE_UNCONFIRMED/);
 assert.match(ui,/request\('\/allocation-preview\?limit='/);
 assert.equal(ui,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-portfolios-v1.js'),'utf8'));
});

test('owner portfolio selectors recognize active Account Managers before training, never legacy callers',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 const source=read('public/app.js');
 assert.equal(source,read('browser_public/app.js'));
 const start=source.indexOf('function crmPortfolioStaff('),end=source.indexOf('\nfunction crm(){',start);
 assert(start>=0&&end>start,'portfolio staff helper required');
 const model=vm.runInNewContext(source.slice(start,end)+'\ncrmPortfolioStaff', {Date});
 const data={users:[{id:'am1',role:'account_manager',active:true,name:'New hire'},{id:'am2',role:'account_manager',active:false},{id:'legacy',role:'caller',active:true},{id:'expired',role:'account_manager',expiresAt:'2000-01-01'},{id:'research',role:'lead_researcher'}],customers:[{id:'old',assignedTo:'legacy'}],settings:{v9:{onboarding:{am1:{status:'Incomplete'}}}}};
 const staff=model(data);
 assert.deepEqual(Array.from(staff.assignable,u=>u.id),['am1']);
 assert.deepEqual(Array.from(staff.visible,u=>u.id),['am1','am2','legacy','expired']);
 assert.match(staff.status(data.users[0]),/Onboarding: Incomplete/);
 assert.match(staff.status(data.users[0]),/Academy clearance checked by server/);
 assert.match(staff.status(data.users[2]),/Historical/);
 assert.match(staff.status(data.users[3]),/Expired/);
 const crm=source.slice(end,source.indexOf('\nfunction ',end+15));
 assert.match(crm,/staff\.assignable\.map/);
 const markupStart=source.indexOf('function crmPortfolioMarkup('),markupEnd=source.indexOf('\nconst crmPipelinePages=',markupStart);
 assert(markupStart>=0&&markupEnd>markupStart,'separate portfolio markup helper required');
 const markup=vm.runInNewContext(source.slice(start,markupEnd)+'\ncrmPortfolioMarkup',{Date,esc:String});
 const rendered=markup(data);
 assert.match(crm,/crmPortfolioMarkup\(d\)/);
 assert.match(source.slice(markupStart,markupEnd),/staff\.visible\.map/);
 assert.match(rendered,/New hire/);
 assert.match(rendered,/Historical Sales Caller/);
 assert.match(rendered,/Inactive/);
 assert.doesNotMatch(rendered,/lead_researcher/);
 assert.doesNotMatch(crm,/No Sales Callers yet|role==='caller'/);
});


test('Supervisor 360 projects only tenant-scoped provider-identified call attempts and never claims audio access',async()=>{
 const {snapshot}=require('../enterprise/sbc-call-supervisor-v1.cjs');
 const sid='CA'+'a'.repeat(32),other='CA'+'b'.repeat(32);
 const make=(id,tenant,status,providerStatus,callSid)=>({id,tenant_id:tenant,meta_json:JSON.stringify({tenantId:tenant,actorId:'am1',customerId:'lead1',status,providerStatus,childCallSid:callSid,parentCallSid:other,startedAt:'2026-12-10T14:00:00Z'})});
 const rows=[make('a',5,'DIALING','in-progress',sid),make('b',9,'DIALING','in-progress',other),make('c',5,'COMPLETED','completed',other),make('d',5,'DIALING','ringing',''),make('e',5,'DIALING','in-progress',other)];
 const requested=[];
 const people=[{id:'am1',tenantId:5,role:'account_manager',active:true,name:'JM'}];
 const out=await snapshot({rows,tenant:5,people,providerReady:true,readStatus:async id=>{requested.push(id);if(id===other)throw Error('provider unavailable');return 'in-progress'}});
 assert.deepEqual(requested.sort(),[sid,other].sort());
 assert.equal(out.calls.length,3);
 assert.equal(out.calls.find(c=>c.attemptId==='a').state,'CONNECTED');
 assert.equal(out.calls.find(c=>c.attemptId==='d').state,'UNVERIFIED');
 assert.equal(out.calls.find(c=>c.attemptId==='e').state,'UNVERIFIED');
 assert.equal(out.coverageComplete,false);assert.equal(out.audioAvailable,false);
 assert(!JSON.stringify(out).includes(sid));assert(!JSON.stringify(out).includes(other));
 for(const unresolved of [[],[{...people[0],active:false}],[{...people[0],tenantId:9}]]){
  const missing=await snapshot({rows:[rows[0]],tenant:5,people:unresolved,providerReady:true,readStatus:()=>{throw Error('must not read unresolved actor')}});
  assert.equal(missing.calls.length,0);assert.equal(missing.coverageComplete,false);
 }
 const offline=await snapshot({rows,tenant:5,people,providerReady:false,readStatus:()=>{throw Error('must not read')}});
 assert.equal(offline.coverageComplete,false);assert(offline.calls.every(c=>c.state==='UNVERIFIED'));
 const empty=await snapshot({rows:[],tenant:5,people,providerReady:true,readStatus:()=>{throw Error('must not read')}});
 assert.equal(empty.calls.length,0);assert.equal(empty.audioAvailable,false);
});


test('Supervisor status endpoint rejects nonowners before SQL and isolates owner query',async()=>{
 const {register:mount}=require('../routes/sbc-call-command-live-v3.cjs');
 const handlers=new Map();const app={get:(p,...h)=>handlers.set('GET '+p,h.at(-1)),post:()=>{}};
 let queries=0;const pool={getConnection:async()=>({query:async(sql,args)=>{queries++;assert.match(sql,/WHERE tenant_id=\?/);assert.deepEqual(args,[5,'sbc_call_command_v3']);return [[]]},release(){}})};
 mount(app,{auth:()=>{},getContext:()=>({mysqlPool:pool,db:{users:[]}})});
 const handler=handlers.get('GET /api/v6606/crm/call-command/supervisor');
 assert.equal(typeof handler,'function');
 const res=()=>({code:200,body:null,headers:{},status(n){this.code=n;return this},json(o){this.body=o;return this},setHeader(k,v){this.headers[k]=v}});
 const blocked=res();await handler({user:{role:'account_manager',active:true,tenantId:5}},blocked);assert.equal(blocked.code,403);assert.equal(queries,0);
 const owner=res();await runWithTenantContext({tenantId:5},()=>handler({user:{role:'owner',active:true,tenantId:5}},owner));
 assert.equal(owner.code,200);assert.equal(owner.body.audioAvailable,false);assert.equal(owner.body.supervisionMode,'STATUS_ONLY');assert.equal(owner.headers['Cache-Control'],'no-store');assert.equal(queries,1);
});

test('owner workstation parity panel uses read-only comparison and preserves mirrored assets',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const ui=fs.readFileSync(path.join(__dirname,'../public/sbc-account-portfolios-v1.js'),'utf8');
 assert.equal(ui,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-portfolios-v1.js'),'utf8'));
 assert.match(ui,/Workstation Integrity 360/);
 assert.match(ui,/request\('\/workstation-parity\/'\+encodeURIComponent\(uid\)\)/);
 assert.match(ui,/p\.callingAuthorized!==false/);
 assert.match(ui,/SQL_PHONE_MISSING/);
});

test('25 blank assigned numbers and mismatched unassigned records stay visible as holds',()=>{
 const row=(i,assigned_to,phone)=>({tenant_id:5,id:'c'+i,assigned_to,status:'Lead',phone});
 const rows=Array.from({length:25},(_,i)=>row(i,'m1','')).concat([row(25,'',''),row(26,'','123'),row(27,'','2025550111')]);
 const customers=rows.map(r=>({tenantId:5,id:r.id,assignedTo:r.assigned_to,phone:'',primaryPhone:r.phone,preferredContactLanguage:'en',status:'Lead',verificationStatus:'Verified'}));
 const plan=register.planAllocation({tenantId:5,rows,customers,callLogs:[],users:[{id:'m1',role:'account_manager',tenantId:5}]});
 assert.equal(plan.coverage.assignedPhoneMissing,25);assert.equal(plan.coverage.unassigned,3);
 assert.deepEqual(plan.holds,{PHONE_MISSING:1,PHONE_INVALID:1,PHONE_CONFLICT:1});
 assert.equal(plan.totalProposed,0);assert.equal(plan.executionAllowed,false);
});

test('language hold exposes bounded owner evidence review without guessing or granting contact',()=>{
 const {planAllocation}=register;
 const rows=[{id:'unknown',tenant_id:1,assigned_to:'',status:'Lead',phone:'+13055550123'},{id:'spanish',tenant_id:1,assigned_to:'',status:'Lead',phone:'+13055550124'},{id:'blocked',tenant_id:1,assigned_to:'',status:'Lead',phone:'+13055550125'}];
 const customers=rows.map((r,i)=>({id:r.id,tenantId:1,assignedTo:'',businessName:'Synthetic '+i,status:'Lead',phone:r.phone,verificationStatus:'Verified',preferredContactLanguage:i===1?'es':'',doNotCall:i===2}));
 const input={rows,customers,users:[],callLogs:[],tenantId:1,limit:25};
 const plan=planAllocation(input);
 assert.equal(plan.holds.LANGUAGE_UNCONFIRMED,1);
 assert.equal(plan.languageReview.total,1);
 assert.deepEqual(plan.languageReview.items.map(x=>x.id),['unknown']);
 assert.match(plan.languageReview.items[0].revision,/^[a-f0-9]{64}$/);
 assert.equal(plan.languageReview.callingAuthorized,false);
 assert.equal(plan.languageReview.items[0].language,'unknown');
 assert.equal(customers[0].preferredContactLanguage,'');
 const previous=plan.languageReview.items[0].revision;
 customers[0].businessName='Changed identity';
 assert.notEqual(planAllocation(input).languageReview.items[0].revision,previous);
 const ui=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/sbc-account-portfolios-v1.js'),'utf8');
 assert.match(ui,/Review language evidence/);assert.match(ui,/language-review\/confirm/);
});

test('owner language confirmation rechecks evidence, preserves contact restrictions and requires durable readback',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const start=source.indexOf('// SBC_OWNER_LANGUAGE_EVIDENCE_V1'),end=source.indexOf('// National research approvals',start);
 assert(start>=0&&end>start);
 const row={id:'c1',tenant_id:1,assigned_to:'',status:'Lead',phone:'+13055550123'};
 const customer={id:'c1',tenantId:1,assignedTo:'',businessName:'Synthetic company',status:'Lead',phone:row.phone,preferredContactLanguage:'',verificationStatus:'Verified'};
 const owner={id:'owner',role:'owner',tenantId:1};let handler,saved=0,writer=true,skip=false;
 const db={customers:[customer],callLogs:[]};
 const ctx={app:{post(_path,_auth,_owner,fn){handler=fn}},auth(){},ownerOnly(){},sbcTaskSerialize:fn=>fn(),sbcPhoneReviewOwner:req=>req.user.role==='owner'?1:null,sbcTaskWriterReady:()=>writer,sbcTaskError:(res,status,error)=>res.status(status).json({ok:false,error}),sbcTaskUnique:(list,id)=>list.find(x=>x.id===id),sbcTaskTenant:x=>x.tenantId,db,now:()=> '2026-12-14T12:00:00Z',URL,require:p=>{assert.equal(p,'./routes/account-portfolios-v1.cjs');return register;},saveData:async()=>{saved++;return skip?{skipped:true}:{ok:true}},mysqlPool:{query:async sql=>sql.includes('sbc_workspace')?[[{routing:[{id:'c1',tenantId:1,fields:{...customer}}]}]]:[[row]]}};
 vm.runInNewContext(source.slice(start,end),ctx);
 const revision=()=>register.planAllocation({rows:[row],customers:[customer],users:[],callLogs:[],tenantId:1}).languageReview.items[0].revision;
 const body={approved:true,items:[{id:'c1',revision:revision(),kind:'DIRECT_CONFIRMATION',note:'Business explicitly confirmed English communication today.',url:''}]};
 async function call(b,user=owner){const res={code:200,status(n){this.code=n;return this},json(v){this.body=v;return this},setHeader(){}};await handler({user,body:b},res);return res;}
 assert.equal((await call(body,{role:'account_manager'})).code,403);
 writer=false;assert.equal((await call(body)).code,423);writer=true;
 assert.equal((await call({...body,items:[{...body.items[0],revision:'0'.repeat(64)}]})).code,409);
 assert.equal((await call({...body,items:[{...body.items[0],note:'English name'}]})).code,400);
 assert.equal(saved,0);assert.equal(customer.preferredContactLanguage,'');
 const receipt=await call(body);assert.equal(receipt.code,200);assert.equal(receipt.body.callingAuthorized,false);assert.equal(receipt.body.assignmentsChanged,false);assert.equal(customer.preferredContactLanguage,'en');assert.equal(customer.assignedTo,'');assert.equal(customer.salesLanguageReviewPending,undefined);
 assert.equal((await call(body)).code,409,'stale confirmation cannot be replayed');
 customer.preferredContactLanguage='';skip=true;body.items[0].revision=revision();
 assert.equal((await call(body)).code,503);assert.equal(customer.salesLanguageReviewPending,true);
 assert.equal(register.planAllocation({rows:[row],customers:[customer],users:[],callLogs:[],tenantId:1}).totalEligible,0);
});

test('phone setup failure remains visible after automatic readiness refresh',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const ui=fs.readFileSync(path.join(__dirname,'../public/sbc-account-portfolios-v1.js'),'utf8');
 const start=ui.indexOf(" const serviceButton=document.getElementById('sbcCallSystemCheck')"),end=ui.indexOf(" const historyButton=",start);
 assert(start>=0&&end>start);
 const nodes={};let lastRefresh,attempt=0;
 for(const id of ['sbcCallSystemCheck','sbcCallSystemResults','sbcCallProviderSetup','sbcCallProviderResult']){
  nodes[id]={isConnected:true,disabled:false,textContent:'',innerHTML:'',addEventListener(_event,fn){this.listener=fn},click(){lastRefresh=this.listener();return lastRefresh;}};
 }
 const webhook='https://example.invalid/api/v6606/crm/call-command/twiml';
 const ctx={document:{getElementById:id=>nodes[id]},window:{state:{me:{id:'owner'}},confirm:()=>true},owner:()=>true,URL,esc:String,
 request:async()=>({data:{status:'BLOCKED',readOnly:true,callingAuthorized:false,liveProviderVerified:false,holds:['PROVIDER_SETUP_REQUIRED'],missingSettings:['SBC_CALL_COMMAND_TWIML_APP_SID'],activationState:'PROVIDER_SETUP_REQUIRED',databaseReady:true,loggingReady:true,sdkReady:true,webhookUrl:webhook}}),
 fetch:async()=>({ok:false,json:async()=>({code:++attempt===1?'PROVIDER_APP_REQUEST_FAILED':'PROVIDER_VAULT_WRITE_UNCONFIRMED'})})};
 vm.runInNewContext(ui.slice(start,end),ctx);
 await nodes.sbcCallSystemCheck.click();
 await nodes.sbcCallProviderSetup.listener();await lastRefresh;
 assert.match(nodes.sbcCallProviderResult.textContent,/PROVIDER_APP_REQUEST_FAILED/);
 assert.equal(nodes.sbcCallProviderSetup.disabled,false);
 await nodes.sbcCallSystemCheck.click();
 assert.match(nodes.sbcCallProviderResult.textContent,/PROVIDER_APP_REQUEST_FAILED/);
 await nodes.sbcCallProviderSetup.listener();await lastRefresh;
 assert.match(nodes.sbcCallProviderResult.textContent,/PROVIDER_VAULT_WRITE_UNCONFIRMED/);
 assert.doesNotMatch(nodes.sbcCallProviderResult.textContent,/PROVIDER_APP_REQUEST_FAILED/);
 assert.equal(ui,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-portfolios-v1.js'),'utf8'));
});

test('daily call coaching renders verified outcomes and distinguishes unknown duration from zero',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const ui=fs.readFileSync(path.join(__dirname,'../public/sbc-account-portfolios-v1.js'),'utf8');
 const start=ui.indexOf('function dailyCoachingPanel('),end=ui.indexOf('\nfunction bindDailyCoaching(',start);
 assert.ok(start>=0&&end>start);
 const render=new Function('esc',ui.slice(start,end)+';return dailyCoachingPanel;')(v=>String(v??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])));
 const base={ok:true,date:'2026-12-14',timeZone:'UTC',source:'SIGNED_TWILIO_AND_MYSQL'};
 const row={actorId:'m1',attempts:5,connected:2,completed:4,busy:1,noAnswer:1,failed:0,canceled:0,pending:1,knownDurationSeconds:120,durationKnownCount:2};
 const html=render({...base,managers:[row]},base.date,[{id:'m1',name:'Manager <Test>'}]);
 assert.match(html,/Manager &lt;Test&gt;/);
 assert.match(html,/40%/);
 assert.match(html,/60 s/);
 assert.match(html,/2 of 5/);
 assert.match(html,/No audio recording/);
 assert.match(render({...base,managers:[{...row,knownDurationSeconds:0,durationKnownCount:0}]},base.date,[]),/Unknown/);
 assert.match(render({...base,managers:[]},base.date,[]),/No qualifying call attempts/);
 assert.throws(()=>render({...base,date:'2026-12-13',managers:[row]},base.date,[]));
 assert.throws(()=>render({...base,managers:[{...row,connected:6}]},base.date,[]));
 assert.throws(()=>render({...base,managers:[row,row]},base.date,[]));
 assert.throws(()=>render({...base,managers:[{...row,attempts:-1}]},base.date,[]));
 assert.match(ui,/\/api\/v6606\/crm\/call-command\/owner\/daily-review/);
 assert.match(ui,/id="sbcDailyCoachingRun"/);
 assert.equal(ui,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-portfolios-v1.js'),'utf8'));
});

require('./sbc-am-visible-shift-clock.test.cjs');

require('./sbc-owner-portfolio-entry.test.cjs');

require('./sbc-am-replenishment-phase6.test.cjs');

require('./sbc-am-daily-report-phase7.test.cjs');

require('./sbc-am-recording-qa-phase8.test.cjs');
require('./sbc-am-followup-phase9.test.cjs');
require('./sbc-am-production-readiness-phase10.test.cjs');

test('owner allocation plans exactly 25 qualified unowned leads without using held or assigned records',()=>{
 const rows=Array.from({length:30},(_,i)=>({id:'batch'+String(i).padStart(2,'0'),tenant_id:5,assigned_to:i===29?'m1':'',status:'Lead',phone:'+1202555'+String(1000+i),follow_up:null}));
 const customers=rows.map((r,i)=>({id:r.id,tenantId:5,assignedTo:r.assigned_to,status:'Lead',phone:r.phone,preferredContactLanguage:i===27?'es':i===28?'':'en',verificationStatus:'Verified',doNotContact:i===26}));
 const plan=register.planAllocation({rows,customers,users:[{id:'m1',role:'account_manager',tenantId:5}],callLogs:[],tenantId:5,limit:25,now:Date.parse('2026-12-15T15:00:00Z')});
 assert.equal(plan.totalProposed,25);
 assert.equal(plan.managers[0].accountIds.length,25);
 assert.equal(new Set(plan.managers[0].accountIds).size,25);
 for(const n of [26,27,28,29])assert(!plan.managers[0].accountIds.includes('batch'+n));
});

test('owner prospect review allocation can assign 25 existing records without fabricating verified language or research',()=>{
 const rows=Array.from({length:29},(_,i)=>({id:'review'+String(i).padStart(2,'0'),tenant_id:5,assigned_to:i===28?'m1':'',status:'Lead',phone:'+1202555'+String(1000+i),follow_up:null}));
 const customers=rows.map((r,i)=>({id:r.id,tenantId:5,assignedTo:r.assigned_to,status:'Lead',phone:r.phone,preferredContactLanguage:i===26?'es':'',verificationStatus:'Unverified',doNotContact:i===27}));
 const args={rows,customers,users:[{id:'m1',role:'account_manager',tenantId:5}],callLogs:[],tenantId:5,limit:25,now:Date.parse('2026-12-15T15:00:00Z')};
 assert.equal(register.planAllocation(args).totalProposed,0);
 const p=register.planAllocation({...args,purpose:'prospect_review'});
 assert.equal(p.totalProposed,25);assert.equal(p.totalEligible,26);
 assert(p.managers[0].accountIds.every(id=>!['review26','review27','review28'].includes(id)));
 assert(customers.every(c=>c.verificationStatus==='Unverified'));
 assert.equal(p.executionAllowed,false);
 assert.equal(register.queueEvidence(rows[0],customers[0],[],5,args.now).eligible,false);
});

test('account activity is independent of call readiness, uses Miami dates, and does not invent calls',()=>{
 const {portfolioActivity}=register;
 const now=Date.parse('2026-12-16T02:00:00Z'),tenant=5;
 const row={id:'a',tenant_id:tenant,assigned_to:'m1',status:'Lead',account_notes_json:JSON.stringify([{source:'MANUAL_MANAGER_REPORTED',outcome:'NO_ANSWER',createdAt:'2026-12-15T19:00:00Z',authorId:'m1'}])};
 const p=portfolioActivity(row,[],[],true,now);
 assert.equal(p.last.outcome,'No answer');assert.equal(p.last.source,'manager');assert.equal(p.last.day,'2026-12-15');assert.equal(p.last.byAssignedManager,true);
 assert.equal(p.lastCall,null,'manual report is not a provider call');
 const event={tenant_id:5,meta_json:JSON.stringify({tenantId:5,customerId:'a',actorId:'m1',childCallSid:'CA'+'a'.repeat(32),providerStatus:'completed',endedAt:'2026-12-15T20:00:00Z'})};
 const call=portfolioActivity(row,[],[event],true,now);
 assert.equal(call.last.source,'provider');assert.equal(call.lastCall.outcome,'Call completed');
 const clean={...row,account_notes_json:'[]'};
 assert.equal(portfolioActivity(clean,[],[{...event,tenant_id:9}],true,now).last,null);
 assert.equal(portfolioActivity(clean,[],[],false,now).complete,false);
 assert.equal(portfolioActivity({...clean,account_notes_json:'not-json'},[],[],true,now).complete,false);
 assert.equal(portfolioActivity(clean,[],[{tenant_id:5,meta_json:JSON.stringify({tenantId:5,customerId:'a',status:'PREPARED',createdAt:'2026-12-15T20:00:00Z'})}],true,now).last,null);
 assert.equal(portfolioActivity(clean,[],[],true,now).complete,true);
});
test('worklist filters preserve history when readiness is held and distinguish missing evidence',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../public/sbc-account-manager-v1.js'),'utf8');
 const start=js.indexOf(' function accountActivityModel('),end=js.indexOf(' function renderAccountActivityFilters(',start);
 assert.ok(start>=0&&end>start);
 const model=vm.runInNewContext(js.slice(start,end)+'\naccountActivityModel',{});
 const day='2026-12-15',worked={id:'a',status:'Lead',callQueueReason:'LANGUAGE_REVIEW',activity:{complete:true,last:{day,outcome:'No answer',source:'manager'}}};
 const old={id:'b',activity:{complete:true,last:{day:'2026-12-14',outcome:'Call completed',source:'provider'}}};
 const fresh={id:'c',activity:{complete:true,last:null}};
 const unknown={id:'d'};
 const follow={id:'e',followUp:'2026-12-16',activity:{complete:true,last:null}};
 old.activity.lastCall={...old.activity.last,at:'2026-12-14T20:00:00Z'};
 const due={id:'f',followUp:day,activity:{complete:true,last:null}};
 const groups=model([worked,old,fresh,unknown,follow,due],day);
 assert.equal(groups.called.length,1,'manual outcome alone is not a confirmed call');
 assert.equal(groups.called[0].id,'b');
 assert.equal(groups.followups[0].id,'f','due callbacks come before future callbacks');
 assert.equal(groups.review.length,2,'history unavailable and language held are reviewable');
 assert.equal(groups.unknown.length,1,'unknown evidence never enters no-recorded-work');
 assert.equal(groups.today.length,1);assert.equal(groups.worked.length,2);assert.equal(groups.untouched.length,3);
 assert.ok(groups.review.includes(worked));assert.ok(groups.review.includes(unknown));assert.ok(groups.followups.includes(follow));
 assert.equal(groups.all.length,6);
 assert.equal(js,fs.readFileSync(path.join(__dirname,'../browser_public/sbc-account-manager-v1.js'),'utf8'));
});

test('AM recovery and coaching snapshot distinguishes actionable work from holds and missing evidence',()=>{
 const R=require('../enterprise/sbc-am-workday-360.cjs');
 const day='2026-12-15',accounts=[
 {id:'a',callQueueReason:'READY',callQueueEligible:true,activity:{complete:true,last:null}},
 {id:'b',callQueueReason:'LANGUAGE_REVIEW',activity:{complete:true,last:{day,source:'manager',outcome:'Spoke with business',byAssignedManager:true}}},
 {id:'c',callQueueReason:'SPANISH_HANDOFF',activity:{complete:true,last:{day,source:'provider',outcome:'Call completed',byAssignedManager:true},lastCall:{day,source:'provider',byAssignedManager:true}}},
 {id:'d',callQueueReason:'CONTACT_RESTRICTED',doNotContact:true,activity:{complete:true,last:null}},
 {id:'e',callQueueReason:'PHONE_RESEARCH_REQUIRED',activity:{complete:false,last:null}},
 {id:'f',callQueueReason:'ALREADY_WORKED_TODAY',activity:{complete:true,last:{day,source:'manager',outcome:'No answer',byAssignedManager:false}}}
 ];
 const p=R.project(accounts,day);
 assert.equal(p.ready,1);assert.equal(p.held,5);assert.equal(p.research,2);assert.equal(p.spanish,1);assert.equal(p.restricted,1);
 assert.equal(p.workedToday,2);assert.equal(p.calledToday,1);assert.equal(p.conversationsReported,1);
 assert.equal(p.historyComplete,false);assert.equal(p.contactAuthorized,false);
 assert.equal(p.attempts,null);assert.equal(p.quotes,null);assert.equal(p.collectedCents,null);
});
test('research handoff input requires explicit issue and evidence notes; rejects contact authorization and identity injection',()=>{
 const R=require('../enterprise/sbc-am-workday-360.cjs');
 const valid={customerId:'c1',issue:'BAD_NUMBER',note:'Number reached a different business.'};
 assert.deepEqual(R.researchInput(valid),valid);
 for(const b of [{...valid,contactAuthorized:true},{...valid,tenantId:2},{...valid,issue:'UNKNOWN'},{...valid,note:'bad'}])assert.throws(()=>R.researchInput(b));
});

test('native AM research handoff persists once, uses existing researcher task lane and rejects cross-account requests',async()=>{
 const routes={},app={get:(path,auth,fn)=>routes['GET '+path]=fn,post:(path,auth,fn)=>routes['POST '+path]=fn};
 const manager={id:'m1',tenantId:1,role:'account_manager',active:true},researcher={id:'r1',tenantId:1,role:'lead_researcher',active:true};
 const db={users:[manager,researcher],customers:[{id:'c1',tenantId:1,assignedTo:'m1',status:'Lead',businessName:'Synthetic test'}],tasks:[]};
 let durable=[],writes=0,saveMode='ok',readFail=false;
 const pool={query:async(sql,params)=>sql.includes('sbc_workspace')?(readFail?Promise.reject(Error('readback unavailable')):[[{tasks:JSON.stringify(durable)}]]):[params[0]===1&&params[1]==='m1'&&(params.length===2||params[2]==='c1')?[{id:'c1',tenant_id:1,assigned_to:'m1',status:'Lead',business_name:'Synthetic test',phone:''}]:[]]};
 require('../routes/sbc-am-research-handoffs.cjs').register(app,{auth:()=>{},getDb:()=>db,tenantForRead:r=>r.user.tenantId,ownership:t=>t?.tenantId,unique:(rows,id)=>rows.filter(r=>r.id===id).length===1?rows.find(r=>r.id===id):null,writerReady:()=>true,readReady:()=>true,serialize:f=>f(),save:async()=>{writes++;if(saveMode==='reject')return {ok:false};if(saveMode==='unknown'){readFail=true;throw Error('unknown save outcome');}durable=JSON.parse(JSON.stringify(db.tasks));return {ok:true};},getPool:()=>pool});
 const invoke=async(method,body,user=manager)=>{const r={statusCode:200,setHeader(){},status(s){this.statusCode=s;return this;},json(b){this.body=b;return this;}};await routes[method+' /api/workforce/am-research-handoffs']({user,body},r);return r;};
 const body={customerId:'c1',issue:'MISSING_CONTACT',note:'Business number is missing; verify listing.'};
 const first=await invoke('POST',body);assert.equal(first.statusCode,201);assert.equal(first.body.data.durable,true);assert.equal(durable[0].assignedTo,'r1');assert.equal(durable[0].phoneResearchHandoff,true);assert.equal(durable[0].contactAuthorized,false);
 const retry=await invoke('POST',body);assert.equal(retry.body.data.duplicate,true);assert.equal(writes,1);
 const get=await invoke('GET');assert.equal(get.body.data.total,1);assert.equal(get.body.data.items[0].customerId,'c1');
 const denied=await invoke('POST',{...body,customerId:'foreign'});assert.equal(denied.statusCode,409);assert.equal(writes,1);
 assert.equal((await invoke('GET',null,researcher)).statusCode,403);
 const second={...body,issue:'INCORRECT_BUSINESS',note:'Listing appears to show the wrong business type.'};
 saveMode='reject';const rejected=await invoke('POST',second);assert.equal(rejected.statusCode,503);assert.equal(db.tasks.length,1,'known absent durable task must not remain in memory');
 saveMode='ok';const repaired=await invoke('POST',second);assert.equal(repaired.statusCode,201);assert.equal(durable.length,2);
 const third={...body,issue:'SOURCE_CONFLICT',note:'Two business listings contain conflicting details.'};
 saveMode='unknown';const unknown=await invoke('POST',third);assert.equal(unknown.statusCode,503);assert.equal(db.tasks.length,3,'unreadable commit state must stay fenced');readFail=false;saveMode='ok';
 const retryUnknown=await invoke('POST',third);assert.equal(retryUnknown.statusCode,409);assert.equal(durable.length,2,'unknown outcome must not create a duplicate');
});

test('provider workday attempts deduplicate call legs and exclude unrelated or unverified records',()=>{
 const R=require('../enterprise/sbc-am-workday-360.cjs'),day='2026-12-15',now=Date.parse('2026-12-16T04:00:00Z'),sid='CA'+'a'.repeat(32);
 const m={tenantId:1,actorId:'m1',customerId:'c1',childCallSid:sid,providerStatus:'completed',startedAt:'2026-12-15T18:00:00Z'};
 const event=(meta,tenant_id=1)=>({tenant_id,meta_json:JSON.stringify(meta)});
 const events=[event(m),event({...m,providerStatus:'ringing'}),event({...m,childCallSid:'CA'+'b'.repeat(32),actorId:'m2'}),event({...m,childCallSid:'CA'+'c'.repeat(32)},2),event({...m,childCallSid:'CA'+'d'.repeat(32),customerId:'foreign'}),event({...m,childCallSid:'invalid'})];
 const result=R.providerAttempts(events,{tenant:1,actorId:'m1',accountIds:['c1'],day,now,complete:false});
 assert.equal(result.recordedLegs,1);assert.equal(result.coverageComplete,false);assert.equal(result.totalAttempts,null);
});
test('pipeline separates attempted and contacted evidence without inventing a CRM stage',()=>{
 const R=require('../enterprise/sbc-am-workday-360.cjs');
 const rows=[{id:'a',status:'Lead',activity:{complete:true,last:null}},{id:'b',status:'Lead',activity:{complete:true,last:{outcome:'No answer'}}},{id:'c',status:'Lead',activity:{complete:true,last:{outcome:'Spoke with business',source:'manager'}}},{id:'d',status:'Qualified'},{id:'e',status:'Quoted'},{id:'f',status:'Lead',doNotContact:true},{id:'g',status:'Lead'}];
 assert.deepEqual(rows.map(R.pipelineLane),['new','attempted','discovery','qualified','proposal','restricted','review']);
});

test('workflow alerts remain role and current assignment scoped without message activation permission',()=>{
 const P=require('../enterprise/sbc-connect-policy-v1.cjs');
 const people=[{id:'m1',role:'account_manager'},{id:'m2',role:'account_manager'},{id:'r1',role:'lead_researcher'},{id:'o1',role:'owner'}];
 const task={id:'task1',tenantId:1,customerId:'c1',assignedTo:'r1',status:'Completed',contactAuthorized:false,amResearchV1:{schema:1,managerId:'m1',contactAuthorized:false}};
 assert(P.allowed('GET','/api/sbc/connect/v1/workflow-alerts'));assert(!P.allowed('POST','/api/sbc/connect/v1/workflow-alerts'));
 assert.equal(P.taskAlerts([task],1,people[0],people,Date.now(),new Set(['c1']))[0].kind,'research_review');
 assert.equal(P.taskAlerts([task],1,people[0],people,Date.now(),new Set()).length,0);
 assert.equal(P.taskAlerts([task],1,people[1],people,Date.now(),new Set(['c1'])).length,0);
 assert.equal(P.taskAlerts([task],2,people[0],people,Date.now(),new Set(['c1'])).length,0);
 assert.equal(P.taskAlerts([{...task,status:'Open'}],1,people[2],people)[0].kind,'research_assignment');
});

test('workday closeout distinguishes internal review from outreach and unavailable sources',()=>{
 const R=require('../enterprise/sbc-am-workday-360.cjs');
 const accounts=[{id:'a',status:'Lead',followUp:'2026-12-15',callQueueEligible:true,callQueueReason:'READY',activity:{complete:true,last:null}},{id:'b',status:'Lead',followUp:'2026-12-15',doNotContact:true,callQueueReason:'CONTACT_RESTRICTED',activity:{complete:true,last:null}},{id:'c',status:'Lead',followUp:'2026-12-16',callQueueReason:'LANGUAGE_REVIEW',activity:{complete:false,last:null}}];
 const p=R.closeout(accounts,'2026-12-15');
 assert.equal(p.dueReview,1);assert.equal(p.restrictedDue,1);assert.equal(p.upcoming,1);assert.equal(p.historyComplete,false);
 assert.equal(p.collectedCents,null);assert.equal(p.contactAuthorized,false);
 const audit=R.integrationAudit({portfolio:'verified',history:false,research:'ready',social:'unavailable',refill:'not_checked',messaging:'unknown'});
 assert.equal(audit.status,'REVIEW_REQUIRED');assert.equal(audit.certified,false);assert.equal(audit.checks.social,'UNAVAILABLE');assert.equal(audit.checks.history,'PARTIAL');
});
test('social review preparation validates content without granting social access',()=>{
 const R=require('../enterprise/sbc-am-workday-360.cjs');
 const input={platform:'facebook',caption:'Visit our business to learn about our services.',mediaUrl:'',ctaUrl:'https://example.com/'};
 assert.match(R.socialReviewNote(input),/Internal social content review/);
 assert.throws(()=>R.socialReviewNote({...input,platform:'instagram'}));
 assert.throws(()=>R.socialReviewNote({...input,ctaUrl:'javascript:alert(1)'}));
 assert.throws(()=>R.socialReviewNote({...input,publish:true}));
});

test('social content review alerts are internal and owner scoped',()=>{
 const P=require('../enterprise/sbc-connect-policy-v1.cjs');
 const people=[{id:'owner',role:'owner'},{id:'m1',role:'account_manager'}];
 const task={id:'social-review1',tenantId:1,status:'Open',accountHandoffV1:{kind:'social_review',contactAuthorized:false}};
 assert.equal(P.taskAlerts([task],1,people[0],people)[0].kind,'social_content_review');
 assert.equal(P.taskAlerts([task],1,people[1],people).length,0);
 assert.equal(P.taskAlerts([task],2,people[0],people).length,0);
 assert.equal(P.taskAlerts([{...task,status:'Completed'}],1,people[0],people).length,0);
});

// Batch lifecycle regression tests are part of the existing portfolio gate.
require('./sbc-am-batch-lifecycle.test.cjs');
