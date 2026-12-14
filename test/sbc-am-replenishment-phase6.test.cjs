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
