'use strict';
// Advisory coverage for the current standard AM schedule; not call or payroll authority.
const DEFAULT_ROSTER=Object.freeze({effectiveDate:null,revision:0,days:Object.freeze([1,2,3,4,5]),start:'10:00',end:'16:00',breakStart:'13:00',breakEnd:'13:30',source:'STANDARD_REFERENCE'});
const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const clockTime=t=>typeof t==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
function validateRoster(v){
 if(!v||!validDay(v.effectiveDate)||!Number.isSafeInteger(v.revision)||v.revision<1||!Array.isArray(v.days)||!v.days.length||v.days.length>7||v.days.some(d=>!Number.isInteger(d)||d<0||d>6)||new Set(v.days).size!==v.days.length||!clockTime(v.start)||!clockTime(v.end)||minute(v.start)>=minute(v.end))throw Error('CALLBACK_ROSTER_INVALID');
 const bs=v.breakStart||'',be=v.breakEnd||'';
 if((bs||be)&&(!clockTime(bs)||!clockTime(be)||minute(bs)<minute(v.start)||minute(be)>minute(v.end)||minute(bs)>=minute(be)))throw Error('CALLBACK_ROSTER_INVALID');
 return {effectiveDate:v.effectiveDate,revision:v.revision,days:[...v.days].sort((a,b)=>a-b),start:v.start,end:v.end,breakStart:bs,breakEnd:be,source:'OWNER_SCHEDULE'};
}
function rosterIndex(rows,tenantId){
 if(!Array.isArray(rows)||rows.length>2000)throw Error('CALLBACK_ROSTER_EVIDENCE_UNAVAILABLE');
 const index=new Map(),seen=new Set();
 for(const r of rows){
  if(Number(r.tenant_id)!==Number(tenantId))throw Error('CALLBACK_ROSTER_SCOPE_INVALID');
  const m=typeof r.meta_json==='string'?JSON.parse(r.meta_json):r.meta_json;
  if(!m||typeof m.managerId!=='string'||!m.managerId)throw Error('CALLBACK_ROSTER_EVIDENCE_UNAVAILABLE');
  const value=validateRoster(m),key=JSON.stringify([m.managerId,value.effectiveDate,value.revision]);
  if(seen.has(key))throw Error('CALLBACK_ROSTER_REVISION_CONFLICT');seen.add(key);
  if(!index.has(m.managerId))index.set(m.managerId,[]);
  index.get(m.managerId).push(value);
 }
 for(const a of index.values())a.sort((x,y)=>y.effectiveDate.localeCompare(x.effectiveDate)||y.revision-x.revision);
 return index;
}
function rosterFor(index,managerId,date){
 return index?.get(String(managerId))?.find(x=>validDay(date)&&x.effectiveDate<=date)||DEFAULT_ROSTER;
}
function outsideRoster(date,time,roster=DEFAULT_ROSTER){
 const day=new Date(date+'T00:00:00Z').getUTCDay(),v=minute(time);
 return !roster.days.includes(day)||v<minute(roster.start)||v>=minute(roster.end);
}
function rosterChange(body,history,today){
 if(!body||Object.keys(body).some(k=>!['managerId','effectiveDate','expectedRevision','days','start','end','breakStart','breakEnd','confirm'].includes(k))||body.confirm!=='OWNER_CONFIRMED_CALLBACK_SCHEDULE'||!validDay(today)||!validDay(body.effectiveDate)||body.effectiveDate<=today||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)throw Error('CALLBACK_ROSTER_FUTURE_DATE_REQUIRED');
 const prior=(history||[]).find(x=>x.effectiveDate===body.effectiveDate);
 if((prior?.revision||0)!==body.expectedRevision)throw Error('CALLBACK_ROSTER_REVISION_CONFLICT');
 return validateRoster({...body,revision:body.expectedRevision+1});
}

function coverage(brief,roster=DEFAULT_ROSTER){
 const result=status=>({status,timeZone:'America/New_York',extraWorkApproved:false,ownerAccepted:false,contactAuthorized:false,standardScheduleOnly:roster.source==='STANDARD_REFERENCE',schedule:roster});
 const date=brief?.date,time=brief?.time;
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||(brief.timeZone&&brief.timeZone!=='America/New_York'))return result('TIME_REVIEW_REQUIRED');
 const d=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)return result('TIME_REVIEW_REQUIRED');
 if(brief.responsibility==='owner_help')return result('OWNER_ASSISTANCE_REQUESTED');
 if(brief.responsibility!==undefined&&brief.responsibility!=='manager')return result('TIME_REVIEW_REQUIRED');
 const minutes=minute(time),inBreak=roster.breakStart&&minutes>=minute(roster.breakStart)&&minutes<minute(roster.breakEnd);
 return result(!outsideRoster(date,time,roster)&&!inBreak?'STANDARD_SHIFT':'COVERAGE_REQUIRED');
}
function attribution({managerId,actorId}={}){
 if(typeof managerId!=='string'||!managerId.trim()||typeof actorId!=='string'||!actorId.trim())throw Error('CALLBACK_ATTRIBUTION_UNVERIFIED');
 return {assignedManagerId:managerId,callbackCompletedBy:actorId,completedByAssignedManager:managerId===actorId,saleClosed:false,commissionAwarded:false};
}
// Store authorization in the existing durable account notes, tied to one immutable
// callback commitment and assigned manager. A reschedule or transfer invalidates it.
const Shift=require('./sbc-shift-time.cjs');
function notesOf(row){
 const n=typeof row.account_notes_json==='string'?JSON.parse(row.account_notes_json):row.account_notes_json||[];
 if(!Array.isArray(n)||n.some(x=>!x||typeof x!=='object'))throw Error('CALLBACK_NOTES_UNREADABLE');
 return n;
}
function commitment(row,date){
 const n=notesOf(row).find(n=>n.followUp||n.outcome==='FOLLOW_UP_COMPLETED');
 return n&&typeof n.id==='string'&&n.id&&n.outcome==='FOLLOW_UP_REQUESTED'&&n.followUp===date&&n.callbackBrief?.date===date?n:null;
}
function local(ms){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms);
 const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));return {date:v.year+'-'+v.month+'-'+v.day,time:v.hour+':'+v.minute,minute:Number(v.hour)*60+Number(v.minute)};
}
function outside(date,time,roster=DEFAULT_ROSTER){return outsideRoster(date,time,roster);}
function current(row,date,brief,roster=DEFAULT_ROSTER){
 const base=coverage(brief,roster),managerId=String(row.assigned_to||'');let c;try{c=commitment(row,date);}catch{return {...base,commitmentId:null,requestAvailable:false,workState:'EVIDENCE_UNREADABLE'};}
 if(!c)return {...base,commitmentId:null,requestAvailable:false};
 const event=notesOf(row).find(n=>n.source==='CALLBACK_COVERAGE_360'&&n.callbackWork?.commitmentId===c.id&&n.callbackWork?.managerId===managerId)?.callbackWork;
 const state=event?.state||'NONE';
 return {...base,commitmentId:c.id,requestAvailable:base.status==='COVERAGE_REQUIRED'&&outside(date,brief.time,roster)&&['NONE','DECLINED','DELEGATE_DECLINED','DELEGATE_REVOKED'].includes(state),workState:state,extraWorkApproved:state==='APPROVED'||state==='SHIFT_LINKED',ownerAccepted:state==='OWNER_ACCEPTED',shiftId:event?.shiftId||null,work:event||null};
}
// An owner offer is not permission. Only the named active recipient can accept.
const activeManager=(users,id,tid)=>Array.isArray(users)&&users.filter(u=>String(u?.id)===String(id)).length===1&&users.find(u=>String(u?.id)===String(id)&&Number(u.tenantId??u.tenant_id)===Number(tid)&&u.role==='account_manager'&&u.active!==false);
function delegation(row,actor,tenantId,users,now=Date.now()){
 if(!row||Number(row.tenant_id)!==Number(tenantId)||actor?.role!=='account_manager'||actor.active===false||Number(actor.tenantId??actor.tenant_id)!==Number(tenantId))return null;
 const date=row.follow_up instanceof Date?row.follow_up.toISOString().slice(0,10):String(row.follow_up||'').slice(0,10);
 if(!validDay(date))return null;
 let note;try{note=commitment(row,date)}catch{return null;}
 if(!note||!clockTime(note.callbackBrief?.time))return null;
 const v=current(row,date,note.callbackBrief),work=v.work,owner=String(row.assigned_to||''),id=String(actor.id||'');
 if(!work||!['DELEGATE_OFFERED','DELEGATE_ACCEPTED'].includes(work.state)||work.delegateId!==id||work.managerId!==owner||typeof work.delegationId!=='string'||!work.delegationId||!work.actorId||(work.state==='DELEGATE_ACCEPTED'&&work.actorId!==id)||work.date!==date||work.time!==note.callbackBrief.time||id===owner||!activeManager(users,owner,tenantId)||!activeManager(users,id,tenantId))return null;
 const when=local(now),delta=when.minute-minute(work.time);
 const expired=when.date>date||(when.date===date&&delta>90);
 return {...work,expired,withinCallWindow:work.state==='DELEGATE_ACCEPTED'&&!expired&&when.date===date&&delta>=-30&&delta<=90,contactAuthorized:false};
}
function transition({row,date,brief,actor,tenantId,body,users,timeEntries,now=Date.now(),roster=DEFAULT_ROSTER,rosters}){
 const tid=Number(tenantId),managerId=String(row?.assigned_to||''),actorId=String(actor?.id||'');
 if(!row||Number(row.tenant_id)!==tid||!actorId||Number(actor.tenantId??actor.tenant_id)!==tid||actor.active===false||!['owner','account_manager'].includes(actor.role)||(actor.role==='account_manager'&&actorId!==managerId&&!delegation(row,actor,tid,users,now)))throw Error('CALLBACK_SCOPE_DENIED');
 if(!body||Object.keys(body).some(k=>!['action','commitmentId','shiftId','delegateId'].includes(k)))throw Error('CALLBACK_INPUT_INVALID');
 const c=current(row,date,brief,roster),action=body.action;
 if(actor.role==='account_manager'&&actorId!==managerId&&!['accept_delegate','decline_delegate'].includes(action))throw Error('CALLBACK_SCOPE_DENIED');
 if(!c.commitmentId||body.commitmentId!==c.commitmentId)throw Error('CALLBACK_COMMITMENT_CHANGED');
 const previous=c.workState,at=local(now),future=date+'T'+brief.time>at.date+'T'+at.time;
 let state,shiftId=null,delegateId=null,delegationId=null;
 if(action==='offer_delegate'&&actor.role==='owner'&&future&&['COVERAGE_REQUIRED','OWNER_ASSISTANCE_REQUESTED'].includes(c.status)&&['NONE','REQUESTED','DECLINED','DELEGATE_DECLINED','DELEGATE_REVOKED'].includes(previous)){
  delegateId=String(body.delegateId||'');
  if(delegateId===managerId||!activeManager(users,delegateId,tid)||!activeManager(users,managerId,tid))throw Error('CALLBACK_DELEGATE_INVALID');
  if(coverage({...brief,responsibility:'manager'},rosterFor(rosters,delegateId,date)).status!=='STANDARD_SHIFT')throw Error('CALLBACK_DELEGATE_OUTSIDE_SCHEDULE');
  delegationId=require('node:crypto').randomUUID();state='DELEGATE_OFFERED';
 }else if(['accept_delegate','decline_delegate'].includes(action)&&actor.role==='account_manager'&&actorId!==managerId&&previous==='DELEGATE_OFFERED'){
  const d=delegation(row,actor,tid,users,now);
  if(!d||d.expired||!future)throw Error('CALLBACK_DELEGATE_EXPIRED');
  if(action==='accept_delegate'&&coverage({...brief,responsibility:'manager'},rosterFor(rosters,actorId,date)).status!=='STANDARD_SHIFT')throw Error('CALLBACK_DELEGATE_OUTSIDE_SCHEDULE');
  delegateId=d.delegateId;delegationId=d.delegationId;state=action==='accept_delegate'?'DELEGATE_ACCEPTED':'DELEGATE_DECLINED';
 }else if(action==='revoke_delegate'&&actor.role==='owner'&&['DELEGATE_OFFERED','DELEGATE_ACCEPTED'].includes(previous)){
  delegateId=c.work.delegateId;delegationId=c.work.delegationId;state='DELEGATE_REVOKED';
 }else if(action==='request'&&actor.role==='account_manager'&&actorId===managerId&&c.requestAvailable&&future)state='REQUESTED';
 else if(action==='approve'&&actor.role==='owner'&&previous==='REQUESTED'&&future&&c.status==='COVERAGE_REQUIRED'&&outside(date,brief.time,roster))state='APPROVED';
 else if(action==='decline'&&actor.role==='owner'&&['REQUESTED','APPROVED'].includes(previous))state='DECLINED';
 else if(action==='accept_owner'&&actor.role==='owner'&&['COVERAGE_REQUIRED','OWNER_ASSISTANCE_REQUESTED'].includes(c.status)&&!['SHIFT_LINKED','OWNER_ACCEPTED','DELEGATE_OFFERED','DELEGATE_ACCEPTED'].includes(previous)&&future)state='OWNER_ACCEPTED';
 else if(action==='link_shift'&&actor.role==='account_manager'&&actorId===managerId&&previous==='APPROVED'){
  const worker=users.find(u=>String(u.id)===managerId&&Number(u.tenantId??u.tenant_id)===tid);
  const entries=Shift.scope(timeEntries,users,worker,tid);
  const open=entries?.filter(e=>!e.clockOut);
  if(open?.length!==1||String(open[0].id)!==body.shiftId||open[0].mode!=='calling'||open[0].activeBreak)throw Error('CALLBACK_SHIFT_UNVERIFIED');
  const start=Date.parse(open[0].clockIn);if(!Number.isFinite(start)||start>now)throw Error('CALLBACK_SHIFT_UNVERIFIED');
  const when=local(start),[h,m]=brief.time.split(':').map(Number);
  if(when.date!==date||!outside(when.date,when.time,roster)||Math.abs(when.minute-h*60-m)>120)throw Error('CALLBACK_SHIFT_OUTSIDE_WINDOW');
  state='SHIFT_LINKED';shiftId=String(open[0].id);
 }else throw Error('CALLBACK_ACTION_NOT_ALLOWED');
 return {commitmentId:c.commitmentId,managerId,actorId,state,date,time:brief.time,timeZone:'America/New_York',shiftId,...(delegateId?{delegateId,delegationId}:{}),recordedAt:new Date(now).toISOString(),contactAuthorized:false,paymentInitiated:false,commissionAwarded:false};
}
// Review unique linked actual time-clock sessions, including completed callbacks.
// This is evidence for the existing signed payroll workflow, not additional pay.
function workReview({rows,users,timeEntries,tenantId}){
 const tid=Number(tenantId),result=new Map();
 for(const row of rows){
  if(Number(row.tenant_id)!==tid)continue;
  let notes;try{notes=notesOf(row);}catch{continue;}
  for(const n of notes){
   const w=n.source==='CALLBACK_COVERAGE_360'&&n.callbackWork;
   if(!w||w.state!=='SHIFT_LINKED'||!w.shiftId||!w.managerId)continue;
   const key=w.managerId+'|'+w.shiftId;
   if(!result.has(key)){
    const worker=users.find(u=>String(u.id)===w.managerId&&Number(u.tenantId??u.tenant_id)===tid);
    const entries=Shift.scope(timeEntries,users,worker,tid),matches=entries?.filter(e=>String(e.id)===w.shiftId),e=matches?.length===1?matches[0]:null;
    const summary=e?.clockOut?Shift.summarize(e):null;
    result.set(key,{managerId:w.managerId,shiftId:w.shiftId,clockIn:e?.clockIn||null,clockOut:e?.clockOut||null,paidMinutes:summary?.paidMinutes??null,flags:summary?.flags||[],status:!e?'TIME_EVIDENCE_UNAVAILABLE':!e.clockOut?'OPEN_SHIFT':summary?.paidMinutes==null||summary.flags.length?'TIME_REVIEW_REQUIRED':'OWNER_PAYROLL_REVIEW',accounts:[],paymentInitiated:false});
   }
   const item=result.get(key);if(!item.accounts.includes(String(row.id)))item.accounts.push(String(row.id));
  }
 }
 return [...result.values()];
}
// Identify unlinked after-hours clock records independently of callback notes.
 // Never suppress actual worked time because approval or linkage is missing.
function unlinkedWorkReview({linked,users,timeEntries,tenantId,now=Date.now(),rosters}){
 const tid=Number(tenantId),days=30,from=now-days*86400000;
 if(!Array.isArray(linked)||!Array.isArray(users)||!Array.isArray(timeEntries)||!Number.isFinite(now)||!Number.isSafeInteger(tid)||tid<1)return {status:'TIME_EVIDENCE_UNAVAILABLE',days,items:[],complete:false};
 const keys=new Set(linked.map(x=>JSON.stringify([x.managerId,x.shiftId]))),items=[],issues=[];
 for(const worker of users.filter(u=>u?.role==='account_manager'&&Number(u.tenantId??u.tenant_id)===tid)){
  const entries=Shift.scope(timeEntries,users,worker,tid);
  if(!entries){issues.push({managerId:String(worker.id),reason:'WORKER_SCOPE_UNVERIFIED'});continue;}
  const ids=new Set();
  for(const e of entries){
   const id=String(e.id||''),start=Date.parse(e.clockIn);
   if(!id||ids.has(id)){issues.push({managerId:String(worker.id),reason:'SHIFT_ID_INVALID_OR_DUPLICATE'});continue;}ids.add(id);
   if(!Number.isFinite(start)||start>now){issues.push({managerId:String(worker.id),reason:'SHIFT_START_UNVERIFIED'});continue;}
   if(start<from||keys.has(JSON.stringify([String(worker.id),id])))continue;
   const when=local(start);if(!outside(when.date,when.time,rosterFor(rosters,worker.id,when.date)))continue;
   const summary=e.clockOut?Shift.summarize(e,now):null;
   const end=Date.parse(e.clockOut||'');
   const overlaps=entries.some(o=>o!==e&&Number.isFinite(Date.parse(o.clockIn))&&Math.max(start,Date.parse(o.clockIn))<Math.min(e.clockOut?end:now,o.clockOut?Date.parse(o.clockOut):now));
   const flags=[...(summary?.flags||[]),...(e.clockOut&&end>now?['FUTURE_CLOCK_OUT']:[]),...(overlaps?['OVERLAPPING_SHIFT']:[])];
   items.push({managerId:String(worker.id),shiftId:id,clockIn:e.clockIn,clockOut:e.clockOut||null,mode:e.mode||null,paidMinutes:flags.length?null:summary?.paidMinutes??null,flags,status:flags.length?'TIME_REVIEW_REQUIRED':!e.clockOut?'OPEN_SHIFT':'UNLINKED_TIME_REVIEW',paymentInitiated:false});
  }
 }
 items.sort((a,b)=>Date.parse(b.clockIn)-Date.parse(a.clockIn));
 return {status:issues.length?'PARTIAL_TIME_EVIDENCE':'REVIEW_REQUIRED',days,items:items.slice(0,200),issues:issues.slice(0,100),complete:false,truncated:items.length>200||issues.length>100,paymentInitiated:false};
}
// Actual sales closer is a separate owner-attested fact, not a commission decision.
function saleClosure(input){
 const type=input?.actualCloser,evidence=typeof input?.closureEvidence==='string'?input.closureEvidence.trim():'';
 if(!['MANAGER_CLOSED','OWNER_CLOSED','JOINT_CLOSED'].includes(type)||evidence.length<12||evidence.length>500)throw Error('SALE_CLOSER_EVIDENCE_REQUIRED');
 return {actualCloser:type,closureEvidence:evidence,commissionAwarded:false,ownerAttested:true};
}
// Existing legacy credits are not rewritten; an explicit closer attestation, once
// present, cannot be bypassed by calling the credit API directly.
function creditClosure(attestation,{managerId,confirmation,termsEvidence}={}){
 if(!attestation)return {status:'LEGACY_NO_CLOSER_ATTESTATION'};
 if(attestation.managerId!==managerId||!['MANAGER_CLOSED','OWNER_CLOSED','JOINT_CLOSED'].includes(attestation.actualCloser))throw Error('SALE_CLOSER_RECONCILIATION_REQUIRED');
 if(attestation.actualCloser!=='MANAGER_CLOSED'){
  const evidence=typeof termsEvidence==='string'?termsEvidence.trim():'';
  if(confirmation!=='SIGNED_TERMS_SUPPORT_MANAGER_CREDIT'||evidence.length<12||evidence.length>500)throw Error('SIGNED_TERMS_CLOSER_REVIEW_REQUIRED');
  return {status:'OWNER_ATTESTED_SIGNED_TERMS_REVIEW',actualCloser:attestation.actualCloser,termsEvidence:evidence};
 }
 return {status:'MANAGER_CLOSER_ATTESTED',actualCloser:attestation.actualCloser};
}
module.exports=Object.freeze({coverage,attribution,current,transition,workReview,unlinkedWorkReview,saleClosure,creditClosure,DEFAULT_ROSTER,rosterIndex,rosterFor,rosterChange,validateRoster,delegation});
