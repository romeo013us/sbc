'use strict';
const assert=require('node:assert/strict');
const {SBCUnattendedNotifications}=require('../enterprise/sbc-unattended-notifications-v6504.cjs');
(async()=>{
 const now=new Date('2026-11-09T13:00:00.000Z');
 const owner=new SBCUnattendedNotifications({
  env:{SBC_RUNTIME_ROLE:'test'},getPool:()=>null,
  getDb:()=>({users:[{id:'owner',tenantId:1,role:'owner',active:true}],appointments:[
   {id:'a1',tenantId:1,customerName:'SBC Example Repair',title:'Website demonstration',startAt:'2026-11-09T15:00:00.000Z',status:'Scheduled'},
   {id:'a2',tenantId:1,customerName:'Cancelled Business',startAt:'2026-11-09T12:00:00.000Z',status:'Cancelled'}
  ],tasks:[
   {id:'t1',tenantId:1,customerName:'SBC Example Restaurant',title:'Review email reply',type:'SBC Inbound Reply Review',dueAt:'2026-11-09T14:00:00.000Z',status:'Open'},
   {id:'t2',tenantId:1,customerName:'Old task',title:'Closed follow-up',type:'Follow Up',dueAt:'2026-11-09T13:00:00.000Z',status:'Completed'}
  ]}),
  getRecoveryRequired:()=>false,clock:()=>now,rootDir:'/nonexistent/sbc-test-state',logger:{warn(){}}
 });
 const report=await owner._metrics();
 assert.equal(report.salesPriorities.dueOrUpcoming,2,'live appointment and email reply task prioritized');
 assert.equal(report.salesPriorities.preview[0].business,'SBC Example Restaurant');
 assert.equal(report.salesPriorities.preview[1].business,'SBC Example Repair');
 const brief=owner._briefText(report);
 assert.match(brief,/SALES PRIORITIES NEXT 48 HOURS/);
 assert.match(brief,/SBC Example Repair/);
 assert.match(brief,/SBC Example Restaurant/);
 assert.doesNotMatch(brief,/Cancelled Business/);
 assert.doesNotMatch(brief,/Old task/);
 assert.match(brief,/LOCAL READ MODEL/);
 const alerts=new SBCUnattendedNotifications({
  env:{SBC_RUNTIME_ROLE:'writer',SBC_OWNER_SALES_ALERTS_ENABLED:'true'},
  getPool:()=>null,getRecoveryRequired:()=>false,clock:()=>now,
  getDb:()=>({users:[{id:'owner',tenantId:1,role:'owner',active:true}],customers:[{id:'lead1',tenantId:1,businessName:'Example Barber Shop'},{id:'lead2',tenantId:2,businessName:'Other Tenant'}],
   callReports:[{id:'report-1',tenantId:1,customerId:'lead1',appointmentRequested:true,
    notes:'Customer asked for next-day consultation',createdAt:'2026-11-09T12:00:00.000Z'},{id:'report-2',tenantId:2,customerId:'lead2',appointmentRequested:true,createdAt:'2026-11-09T12:00:00.000Z'},{id:'report-3',tenantId:1,customerId:'lead2',appointmentRequested:true,createdAt:'2026-11-09T12:00:00.000Z'}]}),
  rootDir:'/nonexistent/sbc-test-state',logger:{warn(){}}
 });
 alerts._saveState=()=>{};
 let sent=0;
 alerts.sendEmail=async(subject,text)=>{sent++;assert.match(subject,/appointment request/);assert.match(text,/Example Barber Shop/);return {ok:true}};
 let result=await alerts.notifyPendingSalesAppointments();
 assert.equal(result.accepted,1);
 result=await alerts.notifyPendingSalesAppointments();
 assert.equal(result.accepted,0,'one call report alerts the owner once');
 assert.equal(sent,1,'no repeat alerts on second tick');
 alerts.env.SBC_OWNER_SALES_ALERTS_ENABLED='false';
 result=await alerts.notifyPendingSalesAppointments();
 assert.equal(result.skipped,true,'feature-gated by default');
 console.log('PASS SBC owner daily briefing: due-first appointment and reply tasks, cancelled/closed excluded, local-read caveat');
})().catch(e=>{console.error(e);process.exitCode=1});
