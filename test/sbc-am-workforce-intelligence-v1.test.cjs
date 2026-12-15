'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {review}=require('../enterprise/sbc-am-workforce-intelligence-v1.cjs');
const now=Date.parse('2026-12-14T23:00:00Z'),date='2026-12-14';
const users=[{id:'m',tenantId:1,role:'account_manager',name:'Manager'},{id:'r',tenantId:1,role:'lead_researcher',name:'Researcher'}];
const report={readOnly:true,date,managers:[{id:'m',calls:{attempts:10,connected:3,failed:2,pending:1},manual:{total:8},shift:{status:'CLOSED_REVIEW',workMinutes:300,flags:[]}}]};
const event={id:'e',tenant_id:1,user_id:'r',created_at:'2026-12-14T15:00:00Z',meta_json:JSON.stringify({customerId:'c',researcherId:'r',researchComplete:true})};
const base={tenantId:1,now,report,users,research:{events:[event],customers:[{id:'c',tenant_id:1,status:'Lead'}]}};
test('provider calls and manual logs remain separate; no performance score or employment action',()=>{const v=review(base);assert.equal(v.managers[0].providerAttempts,10);assert.equal(v.managers[0].manualRecords,8);assert.equal(v.managers[0].connectionRatePct,30);assert.equal(v.managers[0].salesCents,null);assert.equal(v.personnelActionAuthorized,false);});
test('counts distinct recorded research submissions, not sales-ready qualification',()=>{const v=review(base);assert.equal(v.researchers[0].completeSubmissions,1);assert.equal(v.researchers[0].target,16);assert.equal(v.researchers[0].salesReadyCount,null);});
test('duplicate customer claims do not inflate productivity',()=>{const v=review({...base,research:{...base.research,events:[event,{...event,id:'e2'}]}});assert.equal(v.researchers[0].completeSubmissions,1);});
test('missing research source stays unknown',()=>{const v=review({...base,research:null});assert.equal(v.researchers[0].completeSubmissions,null);});
test('prior-day submission is not recounted; conflicting actors held',()=>{const v=review({...base,research:{...base.research,events:[event,{...event,id:'e2',created_at:'2026-12-13T15:00:00Z'}]}});assert.equal(v.researchers[0].completeSubmissions,0);const q=review({...base,research:{...base.research,events:[event,{...event,id:'e2',user_id:'other'}]}});assert.equal(q.researchers[0].completeSubmissions,0);});
test('tenant mismatch and malformed coverage are unavailable',()=>{const v=review({...base,research:{...base.research,events:[{...event,tenant_id:2}]}});assert.equal(v.researchers[0].completeSubmissions,null);});
test('open shifts and zero attempts never manufacture productivity rate',()=>{const v=review({...base,report:{...report,managers:[{...report.managers[0],calls:{attempts:0,connected:0,failed:0,pending:0},shift:{status:'OPEN_REVIEW',workMinutes:120,flags:[]}}]}});assert.equal(v.managers[0].connectionRatePct,null);assert.equal(v.managers[0].workMinutes,null);});

test('unattributed legacy events do not turn into zero production for another tenant',()=>{
 const ctx={...base,tenantId:2,users:users.map(u=>({...u,tenantId:2}))};
 const c={id:'c',tenant_id:2,submitted_by:'r',created_at:event.created_at,status:'Lead'};
 const e={...event,tenant_id:2};
 for(const events of [[],[{...e,meta_json:{customerId:'different',researcherId:'r',researchComplete:true}}]]){
  const v=review({...ctx,research:{customers:[c],events}});
  assert.equal(v.researchEvidence,'UNAVAILABLE');assert.equal(v.researchers[0].savedSubmissions,null);
 }
 const verified=review({...ctx,research:{customers:[c],events:[e]}});
 assert.equal(verified.researchers[0].completeSubmissions,1);
});
test('owner reporting excludes the same synthetic CRM evidence as the research workbench',()=>{
 for(const values of [{business_name:'SBC SYSTEM TEST - DO NOT SERVICE'},{email:'someone@example.invalid'},{source:'SBC full-cycle test'},{notes:'Do not service'},{sbcTest:true},{testPayment:{realCharge:false}}]){
  const v=review({...base,research:{events:[event],customers:[{...base.research.customers[0],...values}]}});
  assert.equal(v.researchers[0].savedSubmissions,0);assert.equal(v.researchers[0].completeSubmissions,0);
 }
});
test('the durable audit insert binds the intake tenant even if the user object lacks it',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8'),start=source.indexOf('function audit(user,eventType,'),end=source.indexOf('\n}',start);
 assert.ok(start>=0&&end>start);
 const queries=[],ctx={db:{},id:()=> 'record',now:()=>event.created_at,sqlDateTime:t=>t,TENANT_DEFAULT_ID:1,sbcShutdownStarted:false,
  mysqlPool:{query:async(sql,args)=>{queries.push({sql,args})}}};
 vm.runInNewContext(source.slice(start,end+2),ctx);
 ctx.audit({id:'r'},'workforce_lead_created','intake',{},7);
 assert.match(queries[0].sql,/sbc_audit_log\(id,tenant_id,user_id,/);
 assert.equal(queries[0].args[1],7);assert.equal(ctx.db.auditLog[0].tenantId,7);
 assert.match(source,/audit\(req.user,'workforce_lead_created',.*\},tenantId\)/);
});
