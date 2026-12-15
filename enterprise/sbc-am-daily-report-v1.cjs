'use strict';
// Evidence-only daily rollup. No payroll, outreach, paid AI or revenue inference.
const Shift=require('./sbc-shift-time.cjs');
const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
function day(v){
 const d=new Date(v);if(v==null||!Number.isFinite(d.getTime()))throw Error('INVALID_REPORT_TIMESTAMP');
 const p=Object.fromEntries(fmt.formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;
}
function bounds(date){
 const d=new Date(date+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)throw Error('INVALID_REPORT_DATE');
 // UTC query envelope covers every possible Miami business day including DST.
 return {start:date+' 00:00:00',end:new Date(+d+2*86400000).toISOString().slice(0,10)+' 00:00:00'};
}
const blank=()=>({attempts:0,connected:0,completed:0,pending:0,failed:0,noAnswer:0,busy:0,canceled:0});
const manual=()=>({total:0,followUps:0,badNumbers:0,doNotContact:0,byOutcome:{}});
function unique(rows,idOf){const seen=new Set();for(const x of rows){const id=String(idOf(x)||'');if(!id||seen.has(id))throw Error('DUPLICATE_OR_MISSING_REPORT_ID');seen.add(id);}}
function build({date,tenantId,users,calls,outcomes,shifts,now=Date.now()}){
 bounds(date);const tenant=Number(tenantId);
 if(!Number.isSafeInteger(tenant)||tenant<1||!Array.isArray(users)||!Array.isArray(calls)||!Array.isArray(outcomes)||!Array.isArray(shifts)||!Number.isFinite(now)||date>day(now))throw Error('INVALID_REPORT_EVIDENCE');
 const people=users.filter(u=>u?.role==='account_manager'&&u.active!==false&&Number(u.tenantId??u.tenant_id)===tenant);
 unique(people,u=>u.id);unique(calls,c=>c.id);unique(outcomes,o=>o.recordId);
 const map=new Map(people.map(u=>[String(u.id),{id:String(u.id),name:String(u.name||u.username||u.id),calls:blank(),manual:manual(),shift:null,collectedCents:null}]));
 let historicalCallEvents=0,historicalManualEvents=0;
 const evidenceHolds={futureCalls:0,futureManualOutcomes:0};
 const contradictsTenant=x=>(x.tenantId!=null&&Number(x.tenantId)!==tenant)||(x.tenant_id!=null&&Number(x.tenant_id)!==tenant);
 for(const c of calls){
  if(Number(c.tenantId)!==tenant||contradictsTenant(c)||!c.actorId)throw Error('INVALID_CALL_TENANT');
  if(day(c.createdAt)!==date||!['DIALING','COMPLETED'].includes(c.status))continue;
  if(+new Date(c.createdAt)>now){evidenceHolds.futureCalls++;continue;}
  const m=map.get(String(c.actorId));if(!m){historicalCallEvents++;continue;}
  const v=m.calls;v.attempts++;if(c.connected===true)v.connected++;
  if(c.status==='COMPLETED')v.completed++;else v.pending++;
  const key={provider_failed:'failed',no_answer:'noAnswer',busy:'busy',canceled:'canceled'}[c.outcome];if(key&&c.status==='COMPLETED')v[key]++;
 }
 for(const o of outcomes){
  if(contradictsTenant(o)||o.manualEntry!==true||o.contactSent!==false||o.phoneCallPlaced!==false||!o.actorId||!o.customerId||!['CONNECTED','NO_ANSWER','FOLLOW_UP_REQUESTED','BAD_NUMBER','DO_NOT_CONTACT','BUSY','LEFT_VOICEMAIL','NOT_INTERESTED','OTHER'].includes(o.outcome))throw Error('INVALID_MANUAL_EVIDENCE');
  if(day(o.createdAt)!==date)continue;
  if(+new Date(o.createdAt)>now){evidenceHolds.futureManualOutcomes++;continue;}
  const m=map.get(String(o.actorId));if(!m){historicalManualEvents++;continue;}
  const v=m.manual;v.total++;v.byOutcome[o.outcome]=(v.byOutcome[o.outcome]||0)+1;
  if(o.outcome==='FOLLOW_UP_REQUESTED')v.followUps++;if(o.outcome==='BAD_NUMBER')v.badNumbers++;if(o.outcome==='DO_NOT_CONTACT')v.doNotContact++;
 }
 for(const u of people){
  const m=map.get(String(u.id)),owned=Shift.scope(shifts,users,u,tenant);
  const unknown=status=>({status,paidMinutes:null,workMinutes:null,mealMinutes:null,flags:[]});
  if(!owned){m.shift=unknown('IDENTITY_REVIEW');continue;}
  let records;try{records=owned.filter(s=>{const a=day(s.clockIn),b=s.clockOut?day(s.clockOut):day(now);return a<=date&&b>=date;});unique(records,s=>s.id);}catch{m.shift=unknown('TIME_EVIDENCE_REVIEW');continue;}
  if(!records.length){m.shift=unknown('NO_SHIFT_RECORD');continue;}
  if(records.some(s=>!s.clockOut)){m.shift=unknown('OPEN_REVIEW');continue;}
  if(records.length!==1||records.some(s=>day(s.clockIn)!==date||day(s.clockOut)!==date||Date.parse(s.clockOut)>now)){m.shift=unknown('MULTIPLE_OR_CROSS_DAY_REVIEW');continue;}
  const totals=Shift.summarize(records[0],now,true);
  m.shift={...totals,status:totals.paidMinutes===null||totals.flags.length?'TIME_EVIDENCE_REVIEW':'CLOSED_REVIEW'};
 }
 return {ok:true,date,timeZone:'America/New_York',asOf:new Date(now).toISOString(),source:'MYSQL_SIGNED_CALLS_AND_MANUAL_ACTIVITY_V9_SHIFTS',managers:[...map.values()],historicalCallEvents,historicalManualEvents,evidenceHolds,salesStatus:'RECONCILED_CREDITS_NOT_INCLUDED',payrollAuthorized:false,readOnly:true,aiCostCents:0};
}
module.exports={build,day,bounds};
