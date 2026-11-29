'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const smart=require('../public/sbc-smart-calling-v1.js');
const sales=require('../public/sbc-website-sales-script-v1.js');

const customer={id:'cust_test',businessName:'Coral Way Tires',contactName:'Alex',phone:'+13055550102'};
const evidence={customerId:'cust_test',stage:'READY_TO_CALL',verifiedResearch:true,googleBusinessVerified:true,
 websitePresence:'not_found',websiteId:'web1',websiteUrl:'/demo/coral-way',callAllowed:true};

test('SBC approved owner script keeps the direct John introduction, hook and Zoom close',()=>{
 const ready=smart.project(customer,evidence);
 assert.equal(ready.hasVerifiedDemo,true);
 assert.equal(ready.canOpenCall,true);
 const s=sales.build(ready.scriptOptions);
 assert.match(s,/Hey, how you doing\? My name is John, calling from SBC/);
 assert.match(s,/You still own Coral Way Tires, right\?/);
 assert.match(s,/WELL, THE THING IS, I BUILT YOU ONE!/);
 assert.match(s,/10 minutes today or tomorrow/);
 assert.match(s,/jump on a quick Zoom/);
 assert.match(s,/Which works better for you, today or tomorrow\?/);
 for(const partial of [null,{...evidence,websiteUrl:''},{...evidence,stage:'REVIEW_WEBSITE'},{...evidence,websiteId:null}]){
  const view=smart.project(customer,partial);
  assert.equal(view.hasVerifiedDemo,false);
  assert.doesNotMatch(sales.build(view.scriptOptions),/I BUILT YOU ONE!/);
 }
});
test('cannot claim a missing Google website from unverified CRM research',()=>{
 const unverified=smart.project(customer,{...evidence,verifiedResearch:false});
 assert.equal(unverified.scriptOptions.googleVerified,false);
 assert.equal(unverified.scriptOptions.websitePresence,'not_checked');
 const s=sales.build(unverified.scriptOptions);
 assert.doesNotMatch(s,/didn't see a website linked/i);
 assert.match(s,/do you (?:already )?have a website/i);
});
test('no dialing on suppressed, unready, or recovered accounts',()=>{
 assert.equal(smart.project({...customer,doNotCall:true},evidence).canOpenCall,false);
 assert.equal(smart.project(customer,{...evidence,callAllowed:false}).canOpenCall,false);
 assert.equal(smart.project(customer,evidence,{readOnly:true}).canOpenCall,false);
 assert.equal(smart.project(customer,evidence,{role:'lead_researcher'}).canOpenCall,false);
});
test('outcome submission requires detailed notes and a dated callback',()=>{
 const no=smart.outcomeData('NO_ANSWER','No answer at the business. Follow up next week.',null);
 assert.equal(no.outcome,'NO_ANSWER');
 assert.match(no.note,/No answer/);
 assert.equal(no.dueDate,undefined);
 const callback=smart.outcomeData('FOLLOW_UP_REQUESTED','Owner asked for a demo after the weekend.','2026-11-30');
 assert.equal(callback.dueDate,'2026-11-30');
 assert.throws(()=>smart.outcomeData('FOLLOW_UP_REQUESTED','Owner requested future callback.',null),/date/i);
 assert.throws(()=>smart.outcomeData('DO_NOT_CONTACT','no',null),/note/i);
 assert.throws(()=>smart.outcomeData('UNKNOWN','Some notes with adequate details',null),/outcome/i);
});
test('Account 360 and server-backed call scripts are wired on both web roots',()=>{
 for(const p of ['public','browser_public']){
  const root=path.join(__dirname,'..',p);
  const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const profile=fs.readFileSync(path.join(root,'sbc-lead-profile-v1.js'),'utf8');
  assert.match(index,/sbc-lead-profile-v1\.js/);
  assert.match(profile,/sbc-smart-calling-v1\.js/);
  assert.match(profile,/loadSmartCalling\(\)/);
  assert.equal(fs.readFileSync(path.join(root,'sbc-smart-calling-v1.js'),'utf8'),
   fs.readFileSync(path.join(__dirname,'../public/sbc-smart-calling-v1.js'),'utf8'));
 }
});

test('website demo appointment defaults are ten minutes and user-confirmed',()=>{
 const mod=require('../public/sbc-appointment-workflow-v1.js');
 const defaults=mod.websiteDemoDefaults();
 assert.equal(defaults.title,'10-minute SBC website preview');
 assert.equal(defaults.durationMinutes,10);
 assert.match(defaults.location,/Phone/);
 for(const p of ['public','browser_public']){
  const app=fs.readFileSync(path.join(__dirname,'..',p,'sbc-appointment-workflow-v1.js'),'utf8');
  assert.match(app,/sbcBookWebsiteDemo/);
 }
});
test('assigned account managers can see and record only their accounts in call desk',()=>{
 const {accessible,project}=require('../enterprise/sbc-website-call-desk.cjs');
 const actor={id:'am1',role:'account_manager',tenantId:1,active:true};
 const same={id:'c1',tenantId:1,assignedTo:'am1',businessName:'My Account'};
 assert.equal(accessible(same,actor,1),true);
 assert.equal(accessible({...same,assignedTo:'am2'},actor,1),false);
 assert.equal(accessible({...same,tenantId:2},actor,1),false);
 assert.equal(project({customers:[same],actor,tenantId:1}).rows.length,1);
});

test('owner and Account Managers can call and book first without a website preview',()=>{
 const noSite={...evidence,stage:'BUILD_WEBSITE',websiteId:null,websiteUrl:'',callAllowed:true};
 for(const role of ['owner','account_manager']){
  const view=smart.project(customer,noSite,{role});
  assert.equal(view.hasVerifiedDemo,false);
  assert.equal(view.canOpenCall,true);
  assert.equal(view.canSchedule,true);
  assert.doesNotMatch(sales.build(view.scriptOptions),/I BUILT YOU ONE!/);
 }
 for(const root of ['public','browser_public']){
  const ui=fs.readFileSync(path.join(__dirname,'..',root,'sbc-smart-calling-v1.js'),'utf8');
  assert.match(ui,/Call first and book the 10-minute Zoom if interested/);
  assert.match(ui,/prepare the private concept after booking and before the presentation/);
  assert.doesNotMatch(ui,/One account · verified website · human call/);
  assert.doesNotMatch(ui,/Qualify interest, then generate the concept and arrange the Zoom demo/);
 }
});

require('./sbc-account360-cleanup.test.cjs');

test('owner can open existing SBC phone for a research-pending business without marking research verified',()=>{
 const pending={customerId:customer.id,phone:customer.phone,stage:'RESEARCH_REQUIRED',callAllowed:false,verifiedResearch:false};
 const owner=smart.project(customer,pending,{role:'owner'});
 assert.equal(owner.canOpenCall,true);
 assert.equal(owner.hasVerifiedDemo,false);
 assert.equal(owner.scriptOptions.googleVerified,false);
 assert.equal(smart.project(customer,pending,{role:'account_manager'}).canOpenCall,false);
 for(const stage of ['SUPPRESSED','NUMBER_COOLDOWN','DECLINED','CONTACT_UNVERIFIED']){
  assert.equal(smart.project(customer,{...pending,stage},{role:'owner'}).canOpenCall,false);
 }
 for(const c of [{...customer,doNotCall:true},{...customer,optedOut:true},{...customer,status:'Bad Number'},{...customer,phone:'invalid'},{...customer,phone:'+13055550199'}]){
  assert.equal(smart.project(c,pending,{role:'owner'}).canOpenCall,false);
 }
 assert.equal(smart.project(customer,pending,{role:'owner',readOnly:true}).canOpenCall,false);
 assert.equal(smart.project(customer,null,{role:'owner'}).canOpenCall,false);
 assert.equal(smart.project(customer,{...pending,customerId:'foreign'},{role:'owner'}).canOpenCall,false);
});


test('booked presentation handoff is linked to the matching verified account and future appointment',()=>{
 const now=Date.parse('2026-11-29T12:00:00Z'),row={...evidence,stage:'APPOINTMENT_BOOKED',appointmentAt:'2026-11-30T15:00:00Z'};
 const p=smart.presentationPlan(customer,row,{role:'account_manager'},now);
 assert.equal(p.appointmentAt,row.appointmentAt);
 assert.match(p.confirmation,/November 30, 2026/);
 assert.match(p.confirmation,/10-minute/);
 assert.match(p.confirmation,/Coral Way Tires/);
 assert.match(p.confirmation,/Eastern/);
 assert.doesNotMatch(p.confirmation,/\/demo\/|https?:\/\/|guarantee|free website/i);
 assert.equal(p.previewReady,true);
 assert.match(p.recordingOutline,/do not promise/i);
 const unbuilt=smart.presentationPlan(customer,{...row,websiteId:null,websiteUrl:''},{role:'owner'},now);
 assert.equal(unbuilt.previewReady,false);
 assert.doesNotMatch(unbuilt.confirmation,/already built|ready to show/i);
 for(const r of [null,{...row,customerId:'other'},{...row,stage:'SUPPRESSED'},{...row,stage:'INTERESTED'},{...row,verifiedResearch:false},{...row,appointmentAt:'bad'},{...row,appointmentAt:'2026-11-28T10:00:00Z'}]){
  assert.equal(smart.presentationPlan(customer,r,{role:'owner'},now),null);
 }
 for(const settings of [{role:'caller'},{role:'lead_researcher'},{role:'owner',readOnly:true},{role:'owner',recoveryRequired:true}]){
  assert.equal(smart.presentationPlan(customer,row,settings,now),null);
 }
 assert.equal(smart.presentationPlan({...customer,doNotContact:true},row,{role:'owner'},now),null);
});
