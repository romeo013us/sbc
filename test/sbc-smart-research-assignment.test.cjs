'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

function exercise(plan,assert){
 const rows=[{id:'a',tenant_id:1,business_name:'Alpha',phone:'',assigned_to:'jm',status:'Lead'},{id:'b',tenant_id:1,business_name:'Beta',phone:'',assigned_to:'',status:'Lead'},{id:'c',tenant_id:1,business_name:'Gamma',phone:'',assigned_to:'',status:'Lead'},{id:'d',tenant_id:1,business_name:'Delta',phone:'',assigned_to:'',status:'Do Not Call'},{id:'e',tenant_id:1,business_name:'Epsilon',phone:'',assigned_to:'',status:'Lead'},{id:'f',tenant_id:1,business_name:'Zeta',phone:'',assigned_to:'',status:'Lead'}];
 const customers=rows.map(r=>({id:r.id,tenantId:1,businessName:r.business_name,phone:r.phone,assignedTo:r.assigned_to,status:r.status}));
 customers[4].phone='+13055550123';customers[5].doNotCall=true;
 const tasks=[{id:'existing',tenantId:1,customerId:'c',phoneResearchHandoff:true,status:'Completed'}];
 const result=plan({tenant:1,rows,customers,tasks,persistedTasks:tasks});
 assert.equal(result.missing,6);assert.equal(result.covered,1);assert.equal(result.held,3);assert.equal(result.candidates.map(x=>x.id).join(','),'a,b');
 assert.equal(plan({tenant:1,rows,customers,tasks:[],persistedTasks:tasks}).held,4);
 assert.equal(plan({tenant:1,rows,customers:[...customers,{...customers[0]}],tasks,persistedTasks:tasks}).candidates.map(x=>x.id).join(','),'b');
 assert.throws(()=>plan({tenant:1,rows:[...rows,{...rows[0],tenant_id:2}],customers,tasks,persistedTasks:tasks}),/RESEARCH_BACKLOG_UNVERIFIED/);
}

test('owner backlog prioritizes assigned missing phones while preserving existing tasks and restrictions',()=>exercise(require('../enterprise/sbc-phone-research-handoffs.cjs').planOwnerBacklog,assert));
test('owner backlog route and UI wired',()=>{const s=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),u=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');assert.match(s,/app.post\('\/api\/owner\/phone-research-backlog\/assign',auth,ownerOnly/);assert.match(u,/openPhoneResearchBacklog/);assert.equal(u,fs.readFileSync(path.join(__dirname,'../browser_public/app.js'),'utf8'));});

test('manager-specific research backlog exposes only eligible selected-manager records',()=>{
 const plan=require('../enterprise/sbc-phone-research-handoffs.cjs').planOwnerBacklog;
 const rows=[{id:'a',tenant_id:1,business_name:'Alpha',phone:'',assigned_to:'jm',status:'Lead'},{id:'b',tenant_id:1,business_name:'Beta',phone:'',assigned_to:'other',status:'Lead'},{id:'c',tenant_id:1,business_name:'Gamma',phone:'',assigned_to:'jm',status:'Do Not Call'}];
 const customers=rows.map(r=>({id:r.id,tenantId:1,businessName:r.business_name,phone:r.phone,assignedTo:r.assigned_to,status:r.status}));
 const x=plan({tenant:1,rows,customers,tasks:[],persistedTasks:[],managerId:'jm'});
 assert.equal(x.missing,2);assert.equal(x.held,1);assert.deepEqual(x.candidates.map(x=>x.id),['a']);
 assert.throws(()=>plan({tenant:1,rows,customers,tasks:[],persistedTasks:[],managerId:[]}),/RESEARCH_BACKLOG_UNVERIFIED/);
 const s=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),u=fs.readFileSync(path.join(__dirname,'../public/sbc-account-portfolios-v1.js'),'utf8');
 assert.match(s,/sbcOwnerPhoneBacklog\(tenant,managerId\)/);
 assert.match(u,/sbcManagerResearchReview/);assert.match(u,/phone-research-backlog\/assign/);
});

test('owner phone backlog accepts matching invalid phone evidence but not source disagreement',()=>{
 const plan=require('../enterprise/sbc-phone-research-handoffs.cjs').planOwnerBacklog;
 const rows=[{id:'a',tenant_id:1,business_name:'Alpha',phone:'123',assigned_to:'jm',status:'Lead'},{id:'b',tenant_id:1,business_name:'Beta',phone:'123',assigned_to:'jm',status:'Lead'},{id:'c',tenant_id:1,business_name:'Gamma',phone:'123',assigned_to:'jm',status:'Lead'}];
 const customers=rows.map(r=>({id:r.id,tenantId:1,businessName:r.business_name,phone:r.phone,assignedTo:r.assigned_to,status:r.status}));
 customers[1].phone='+13055550123';customers[2].phone='456';
 const x=plan({tenant:1,rows,customers,tasks:[],persistedTasks:[],managerId:'jm'});
 assert.equal(x.missing,3);assert.equal(x.held,2);assert.deepEqual(x.candidates.map(x=>x.id),['a']);
});
