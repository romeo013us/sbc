'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {queueEvidence,replenishmentPlan}=require('../routes/account-portfolios-v1.cjs');
const ui=require('../public/sbc-call-command-v1.js');
const now=Date.parse('2026-12-14T20:00:00Z'),tenantId=1;
const row=(id,assigned_to='',extra={})=>({id,tenant_id:1,assigned_to,status:'Lead',phone:'2025550101',...extra});
const customer=(id,assignedTo='',extra={})=>({id,tenantId:1,assignedTo,status:'Lead',phone:'2025550101',verificationStatus:'Verified',preferredContactLanguage:'en',...extra});
const note=(outcome,createdAt='2026-12-14T18:00:00Z')=>JSON.stringify([{outcome,createdAt,source:'MANUAL_MANAGER_REPORTED'}]);
test('durable same-day interaction blocks Next Account after reload; due callbacks remain separate',()=>{
 assert.equal(queueEvidence(row('a','m',{account_notes_json:note('NO_ANSWER')}),customer('a','m'),[],tenantId,now).eligible,false);
 assert.equal(queueEvidence(row('a','m',{account_notes_json:note('NO_ANSWER','2026-12-13T18:00:00Z')}),customer('a','m'),[],tenantId,now).eligible,true);
 assert.equal(queueEvidence(row('a','m',{follow_up:'2026-12-15'}),customer('a','m'),[],tenantId,now).eligible,false);
 assert.equal(queueEvidence(row('a','m',{follow_up:'2026-12-14'}),customer('a','m'),[],tenantId,now).eligible,true);
 assert.equal(queueEvidence(row('a','m',{account_notes_json:'bad json'}),customer('a','m'),[],tenantId,now).eligible,false);
 assert.equal(queueEvidence(row('a','m'),customer('a','m'),[{customerId:'a',tenantId:1,status:'completed',outcome:'No answer',endedAt:'2026-12-14T18:00:00Z'}],tenantId,now).eligible,false);
});
test('queue honors server evidence and does not wrap back to handled accounts',()=>{
 const accounts=[{id:'a',phone:'2025550101',callQueueEligible:false},{id:'b',phone:'2025550102',callQueueEligible:true},{id:'c',phone:'2025550103',callQueueEligible:true}];
 assert.deepEqual(ui.reviewQueue(accounts,new Date(now)).map(a=>a.id),['b','c']);
 assert.equal(ui.nextAccountId(accounts,'c',new Date(now),['b']),'');
});
test('replenishment counts usable work, preserves ownership, excludes unverified and language holds',()=>{
 const rows=[row('done','m',{account_notes_json:note('NO_ANSWER')}),row('ready','m'),row('good'),row('unknown'),row('other','other'),row('customer','',{status:'Customer'}),row('dnc','',{status:'Do Not Call'})];
 const customers=[customer('done','m'),customer('ready','m'),customer('good'),customer('unknown','',{preferredContactLanguage:''}),customer('other','other'),customer('customer','',{status:'Customer'}),customer('dnc','',{status:'Do Not Call'})];
 const user={id:'m',tenantId:1,role:'account_manager',active:true};
 const p=replenishmentPlan({rows,customers,users:[user],callLogs:[],tenantId,managerId:'m',now,lowWater:2,target:3});
 assert.equal(p.usable,1);assert.deepEqual(p.accountIds,['good']);assert.equal(p.shortfall,1);
 const full=replenishmentPlan({rows,customers,users:[user],callLogs:[],tenantId,managerId:'m',now,lowWater:1,target:3});
 assert.deepEqual(full.accountIds,[]);
});

test('Call Queue Recovery accounts for every assigned record without granting contact authorization',()=>{
 const cases=[
  {id:'ready',phone:'2025550101',callQueueEligible:true,callQueueReason:'READY'},
  {id:'due',phone:'2025550102',callQueueEligible:true,callQueueReason:'FOLLOWUP_DUE'},
  {id:'language',phone:'2025550103',callQueueEligible:false,callQueueReason:'LANGUAGE_REVIEW'},
  {id:'research',phone:'2025550104',callQueueEligible:false,callQueueReason:'RESEARCH_UNVERIFIED'},
  {id:'missing',phone:'',callQueueEligible:false,callQueueReason:'PHONE_RESEARCH_REQUIRED'},
  {id:'later',phone:'2025550106',callQueueEligible:false,callQueueReason:'FUTURE_FOLLOWUP'},
  {id:'worked',phone:'2025550107',callQueueEligible:false,callQueueReason:'ALREADY_WORKED_TODAY'},
  {id:'blocked',phone:'2025550108',status:'Bad Number',callQueueEligible:true},
  {id:'spanish',phone:'2025550109',preferredContactLanguage:'es',callQueueEligible:false,callQueueReason:'SPANISH_HANDOFF'},
  {id:'unknown',phone:'2025550110',callQueueEligible:false},
  {id:'customer',status:'Customer',phone:'2025550111',callQueueEligible:false,callQueueReason:'CONTACT_RESTRICTED'},
 ];
 const report=ui.queueRecovery(cases,new Date(now));
 assert.equal(report.total,11);
 assert.equal(report.contactAuthorized,false);
 assert.equal(report.groups.ready.length,2);
 assert.equal(report.groups.language.length,1);
 assert.equal(report.groups.research.length,1);
 assert.equal(report.groups.phone.length,1);
 assert.equal(report.groups.scheduled.length,1);
 assert.equal(report.groups.worked.length,1);
 assert.equal(report.groups.restricted.length,1);
 assert.equal(report.groups.spanish.length,1);
 assert.equal(report.groups.review.length,2);
 assert.deepEqual(report.groups.ready.map(a=>a.id),ui.reviewQueue(cases,new Date(now)).map(a=>a.id));
 assert.equal(Object.values(report.groups).flat().length,report.total);
 assert.equal(ui.queueRecovery([{id:'x',phone:'2025550101',callQueueEligible:false,callQueueReason:'CRM_RECONCILIATION_REQUIRED'}]).groups.review.length,1);
});

test('recovery workstation exposes server reasons without replacing call readiness or hiding the assigned CRM',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 const route=read('routes/account-portfolios-v1.cjs'),manager=read('public/sbc-account-manager-v1.js');
 assert.match(route,/callQueueReason:queue\?/);
 assert.match(route,/callQueueEligible:queue&&!spanishAssigned\?queue\.eligible:undefined/);
 assert.match(manager,/Call Queue Recovery 360/);
 assert.match(manager,/Review eligibility is not permission to place a call/);
 assert.match(manager,/heldQueue\?'review-held-account':'open-account'/);
 assert.match(manager,/name==='review-held-account'[\s\S]{0,180}page\('accounts'\);openAccount\(id\)/);
 assert.equal(manager,read('browser_public/sbc-account-manager-v1.js'));
 assert.equal(read('public/sbc-call-command-v1.js'),read('browser_public/sbc-call-command-v1.js'));
});


test('refill requires durable assignment and audit readback before updating the cache',async()=>{
 const register=require('../routes/account-portfolios-v1.cjs');
 const {runWithTenantContext}=require('../enterprise/tenant-context.cjs');
 const priorRole=process.env.SBC_RUNTIME_ROLE,priorScope=process.env.SBC_AM_AUTO_REPLENISH_SCOPE;
 process.env.SBC_RUNTIME_ROLE='writer';process.env.SBC_AM_AUTO_REPLENISH_SCOPE='1:m';
 try{
  for(const mode of ['wrong-owner','wrong-tenant','missing-row','audit-no-write','writer-hold','ok']){
   const user={id:'m',tenantId:1,role:'account_manager',active:true};
   const db={users:[user],customers:[customer('fresh')],callLogs:[],settings:{automationEnabled:true}};
   let handler,committed=0,rolledBack=0,readback=0,assigned='',audit=0,held=false;
   const conn={
    async beginTransaction(){},
    async query(sql,params){
     if(sql.includes('ORDER BY id ASC LIMIT'))return [[row('fresh')]];
     if(sql.startsWith('UPDATE sbc_customers SET assigned_to=')){assigned=params[0];return [{affectedRows:1}];}
     if(sql.startsWith('INSERT INTO sbc_activities')){audit++;return [{affectedRows:mode==='audit-no-write'?0:1}];}
     if(sql.startsWith('SELECT id,assigned_to,tenant_id FROM sbc_customers')){
      readback++;assert.deepEqual(params,[1,'fresh']);if(mode==='writer-hold')held=true;
      return [mode==='missing-row'?[]:[{id:'fresh',assigned_to:mode==='wrong-owner'?'other':assigned,tenant_id:mode==='wrong-tenant'?2:1}]];
     }
     throw Error('unexpected SQL '+sql);
    },
    async commit(){committed++;},async rollback(){rolledBack++;assigned='';},release(){}
   };
   register({get(){},post(path,_auth,fn){if(path.endsWith('/replenish'))handler=fn;}},{auth(){},getContext:()=>({db,mysqlPool:{getConnection:async()=>conn},recoveryRequired:()=>held})});
   const res={code:200,setHeader(){},status(n){this.code=n;return this},json(v){this.body=v;return this}};
   await runWithTenantContext({tenantId:1,actorId:'m'},()=>handler({user,body:{}},res));
   assert.equal(audit,1,mode);
   assert.equal(res.code,mode==='ok'?200:503,mode);
   assert.equal(committed,mode==='ok'?1:0,mode);
   assert.equal(rolledBack,mode==='ok'?0:1,mode);
   assert.equal(db.customers[0].assignedTo,mode==='ok'?'m':'',mode);
   if(mode==='ok'){assert.equal(readback,1);assert.equal(res.body.data.durable,true);assert.equal(res.body.data.contactAuthorized,false);}
  }
 }finally{
  if(priorRole===undefined)delete process.env.SBC_RUNTIME_ROLE;else process.env.SBC_RUNTIME_ROLE=priorRole;
  if(priorScope===undefined)delete process.env.SBC_AM_AUTO_REPLENISH_SCOPE;else process.env.SBC_AM_AUTO_REPLENISH_SCOPE=priorScope;
 }
});


test('owner allocation preview and automatic refill agree on fresh sales-ready work across Miami midnight',()=>{
 const {planAllocation}=require('../routes/account-portfolios-v1.cjs');
 const at=Date.parse('2026-12-15T02:00:00Z'); // still December 14 in Miami
 const rows=[
  row('fresh'),row('worked','',{account_notes_json:note('NO_ANSWER','2026-12-14T22:00:00Z')}),
  row('future','',{follow_up:'2026-12-15'}),row('broken','',{account_notes_json:'{invalid'}),
  row('relationship','',{account_notes_json:note('CONNECTED','2026-12-12T18:00:00Z')}),
  row('wrong-number','',{account_notes_json:note('BAD_NUMBER','2026-12-12T18:00:00Z')}),
  row('due','',{follow_up:'2026-12-14'}),row('assigned','m',{follow_up:'2026-12-14'})
 ];
 const customers=rows.map(r=>customer(r.id,r.assigned_to));
 const users=[{id:'m',tenantId:1,role:'account_manager',active:true}];
 const args={rows,customers,users,callLogs:[],tenantId,now:at};
 const preview=planAllocation({...args,limit:100});
 const refill=replenishmentPlan({...args,managerId:'m',lowWater:2,target:10});
 assert.deepEqual(preview.managers[0].accountIds,['due','fresh']);
 assert.deepEqual(refill.accountIds,preview.managers[0].accountIds);
 assert.equal(preview.totalEligible,2);
 assert.equal(preview.managers[0].overdue,0,'today is not overdue in Miami');
 assert.equal(preview.holds.ALREADY_WORKED_TODAY,1);
 assert.equal(preview.holds.FUTURE_FOLLOWUP,1);
 assert.equal(preview.holds.INTERACTION_EVIDENCE_UNREADABLE,1);
 assert.equal(preview.holds.RELATIONSHIP_REVIEW,1);
 assert.equal(preview.holds.CONTACT_RESTRICTED,1);
 assert.equal(preview.coverage.held,5);
 assert.equal(preview.executionAllowed,false);
});
