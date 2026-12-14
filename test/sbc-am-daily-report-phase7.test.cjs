'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {build,day}=require('../enterprise/sbc-am-daily-report-v1.cjs');
const now=Date.parse('2026-12-15T02:00:00Z'),date='2026-12-14',tenantId=5;
const users=[{id:'m',name:'JM',role:'account_manager',tenantId:5,active:true},{id:'other',role:'account_manager',tenantId:7}];
const call={id:'c1',tenantId:5,actorId:'m',createdAt:'2026-12-15T01:00:00Z',status:'COMPLETED',connected:true,outcome:'connected'};
const outcome={recordId:'n1',actorId:'m',customerId:'lead1',manualEntry:true,contactSent:false,phoneCallPlaced:false,createdAt:'2026-12-14T20:00:00Z',outcome:'FOLLOW_UP_REQUESTED'};
test('Miami day, separate signed calls and manual outcomes, no fictitious sales',()=>{
 const r=build({date,tenantId,users,calls:[call],outcomes:[outcome],shifts:[],now});
 assert.equal(day(call.createdAt),date);assert.equal(r.managers.length,1);const m=r.managers[0];
 assert.equal(m.calls.attempts,1);assert.equal(m.calls.connected,1);assert.equal(m.manual.total,1);assert.equal(m.manual.followUps,1);assert.equal(m.collectedCents,null);assert.equal(m.shift.paidMinutes,null);
});
test('reject duplicate or cross-tenant evidence and flag open shifts',()=>{
 assert.throws(()=>build({date,tenantId,users,calls:[call,call],outcomes:[],shifts:[],now}));
 assert.throws(()=>build({date,tenantId,users,calls:[{...call,tenantId:7}],outcomes:[],shifts:[],now}));
 const r=build({date,tenantId,users,calls:[],outcomes:[],shifts:[{id:'s',tenantId:5,userId:'m',clockIn:'2026-12-14T15:00:00Z',clockOut:null,breaks:[]}],now});
 assert.equal(r.managers[0].shift.status,'OPEN_REVIEW');assert.equal(r.managers[0].shift.paidMinutes,null);
});
test('closed shift counts paid lunch but never authorizes payroll',()=>{
 const r=build({date,tenantId,users,calls:[],outcomes:[],shifts:[{id:'s',tenantId:5,userId:'m',clockIn:'2026-12-14T15:00:00Z',clockOut:'2026-12-14T21:00:00Z',breaks:[{kind:'paid_lunch',paid:true,start:'2026-12-14T18:00:00Z',end:'2026-12-14T18:30:00Z'}]}],now});
 assert.equal(r.managers[0].shift.paidMinutes,360);assert.equal(r.managers[0].shift.workMinutes,330);assert.equal(r.payrollAuthorized,false);
});
