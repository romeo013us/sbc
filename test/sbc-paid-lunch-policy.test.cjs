'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const HR=require('../enterprise/v66149-hr-workstation-policy.cjs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../server.js'),'utf8');
const start='2026-12-07T15:00:00.000Z',end='2026-12-07T21:00:00.000Z',meal={start:'2026-12-07T18:00:00.000Z',end:'2026-12-07T18:30:00.000Z',kind:'paid_lunch',paid:true};
function overview(breaks){return HR.overview({tenantId:1,users:[{id:'am',role:'account_manager',tenantId:1}],v9:{timeEntries:[{userId:'am',clockIn:start,clockOut:end,breaks}]}}).people[0];}
test('paid lunch preserves six paid hours and records five and a half work hours',()=>{const p=overview([meal]);assert.equal(p.completedTimeHours,6);assert.equal(p.completedWorkHours,5.5);});
test('untyped legacy break retains existing deduction',()=>{const p=overview([{start:meal.start,end:meal.end}]);assert.equal(p.completedTimeHours,5.5);assert.equal(p.completedWorkHours,5.5);});
test('untrusted paid flag alone does not convert a legacy break',()=>{assert.equal(overview([{start:meal.start,end:meal.end,paid:true}]).completedTimeHours,5.5);});
function setup(role='account_manager'){
 let handler,status=200,body,writable=true,rejectSave=false,at=meal.start;
 const user={id:'am',role,tenantId:1,active:true},v={timeEntries:[{id:'t',userId:'am',clockIn:start,clockOut:null,breaks:[],activeBreak:null}]};
 const route=source.slice(source.indexOf("app.post('/api/v9/time/clock',"),source.indexOf("app.get('/api/v9/time/status',"));
 vm.runInNewContext(route,{app:{post:(p,a,h)=>handler=h},auth(){},db:{users:[user]},v9data:()=>v,v9save:async next=>{if(rejectSave)throw Error('save');Object.assign(v,next);},v9CanLiveCall:()=>false,audit(){},now:()=>at,require:require('node:module').createRequire(require('node:path').resolve(__dirname,'../server.js')),sbcTaskWriterReady:()=>writable});
 return {get entry(){return v.timeEntries[0]},set writer(x){writable=x},set fail(x){rejectSave=x},async act(action,tenantId=1,shiftId='t'){
  at=action==='lunch_end'?meal.end:meal.start;status=200;
  await handler({tenantId,body:{action,shiftId},user},{setHeader(){},status(n){status=n;return this;},json(v){body=v;return this;}});
  return {status,body};
 }};
}
test('only AM can start paid lunch; duplicate starts rejected and type preserved on end',async()=>{const x=setup();assert.equal((await x.act('lunch_start')).status,200);assert.equal(x.entry.activeBreak.kind,'paid_lunch');assert.equal(x.entry.activeBreak.paid,true);assert.equal((await x.act('lunch_start')).status,400);assert.equal((await x.act('lunch_end')).status,200);assert.equal(x.entry.breaks[0].kind,'paid_lunch');assert.equal(x.entry.breaks[0].paid,true);assert.equal((await setup('lead_researcher').act('lunch_start')).status,403);});

test('failed persistence, foreign tenants, stale shifts and preview never change live clock state',async()=>{
 const x=setup();x.writer=false;
 assert.equal((await x.act('lunch_start')).status,423);x.writer=true;
 assert.equal((await x.act('lunch_start',9)).status,403);
 assert.equal((await x.act('lunch_start',1,'other')).status,409);
 x.fail=true;assert.equal((await x.act('lunch_start')).status,503);
 assert.equal(x.entry.activeBreak,null);x.fail=false;
 await x.act('lunch_start');await x.act('lunch_end');
 assert.equal((await x.act('lunch_start')).status,409);
 assert.equal(x.entry.breaks.length,1);assert.equal(x.entry.tenantId,1);
});
test('paid meal exceptions reflect actual Eastern timestamps across DST and preserve duration',()=>{
 const {summarize,scope}=require('../enterprise/sbc-shift-time.cjs');
 const shift={clockIn:'2026-07-01T14:00:00Z',clockOut:'2026-07-01T20:00:00Z',breaks:[]};
 assert.deepEqual(summarize(shift,0,true).flags,['MEAL_NOT_RECORDED']);
 shift.breaks=[{...meal,start:'2026-07-01T17:04:00Z',end:'2026-07-01T17:40:00Z'}];
 assert.deepEqual(summarize(shift,0,true),{paidMinutes:360,workMinutes:324,mealMinutes:36,flags:['LATE_START','OVER_30_MIN']});
 assert.deepEqual(summarize({clockIn:start,clockOut:end,breaks:[meal]},0,true).flags,[]);
 assert.equal(overview([{start:meal.start,end:meal.end}]).mealReview.UNTYPED_BREAK,1);
 const user={tenantId:1,id:'am'};
 assert.equal(scope([{userId:'am',tenantId:2}],[user],user,1).length,0);
 assert.equal(scope([{userId:'am'}],[user,{...user,tenantId:2}],user,1),null);
});

test('owner and trial read models isolate worker time, keep lunch paid and withhold unsupported selling days',()=>{
 const {visible}=require('../enterprise/v66149-hr-owner-workstation.cjs');
 const {reviewShifts}=require('../enterprise/sbc-shift-time.cjs');
 const user={tenantId:1,id:'m',role:'account_manager'},shift={userId:user.id,mode:'calling',clockIn:start,clockOut:end,breaks:[meal]};
 const result=visible({users:[user],tenantId:1,v9:{timeEntries:[shift,{...shift,tenantId:2}]}});
 assert.equal(result.people[0].closedHours,6);assert.equal(result.people[0].closedWorkHours,5.5);
 const report=(items,at=start)=>reviewShifts(items,'2026-12-01','2026-12-10',at);
 assert.deepEqual(report([shift]).reviewDates,['2026-12-07']);
 assert.equal(report([shift],null),null);
 assert.equal(report([shift],end).counts.BEFORE_CLEARANCE,1);
 assert.equal(report([{...shift,mode:'training'}]).counts.TRAINING,1);
 assert.equal(report([shift,shift]).counts.MULTIPLE_SHIFTS,1);
 assert.equal(report([{...shift,clockOut:null}]).counts.TIME_REVIEW,1);
});

test('overlong shifts require review in both attendance reports and the owner UI distinguishes zero from unknown',()=>{
 const owner=require('../enterprise/v66149-hr-owner-workstation.cjs');
 const user={tenantId:1,id:'am',role:'account_manager'},data={tenantId:1,users:[user],v9:{timeEntries:[{userId:user.id,clockIn:'2026-12-01T15:00:00Z',clockOut:end}]}};
 const person=HR.overview(data).people[0],report=owner.visible(data);
 assert.equal(person.completedTimeHours,null);assert.equal(person.completedWorkHours,null);
 assert.equal(person.mealReview.SHIFT_OVER_24_HOURS,1);assert.equal(report.people[0].closedHours,null);
 const {JSDOM}=require('jsdom'),{window}=new JSDOM(fs.readFileSync(require.resolve('../public/hr-department.html'),'utf8'));
 const ui=fs.readFileSync(require.resolve('../public/hr-department.js'),'utf8').split('let hrSalesSequence=0;')[0];
 const document=window.document;
 const render=d=>vm.runInNewContext(ui+'paint(report);})();',{document,report:d});
 const row=()=>[...document.querySelectorAll('#attendanceRows tr:first-child td')].map(td=>td.textContent);
 render(report);assert.equal(row()[1],'Review required');assert.match(row()[3],/shift over 24 hours/);
 render({...report,people:[{closedHours:0,openClockEntries:0}]});assert.equal(row()[1],'0');assert.equal(row()[3],'No open clock flagged');
 render({...report,totals:{openTimeEntries:null},people:[{closedHours:null,openClockEntries:null}]});
 assert.equal(row()[2],'Review required');assert.match(row()[3],/unavailable/);assert.equal(document.getElementById('clockCount').textContent,'Review required');
 window.close();
});
