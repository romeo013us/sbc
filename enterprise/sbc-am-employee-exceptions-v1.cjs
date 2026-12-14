'use strict';
// An advisory read model. No attendance verdict, scoring, pay changes or outreach.
const {day,bounds}=require('./sbc-am-daily-report-v1.cjs');
const count=n=>Number.isSafeInteger(n)&&n>=0;
function review({report,current,now=Date.now()}={}){
 if(report?.readOnly!==true||!Array.isArray(report.managers)||report.managers.length>100||!Number.isFinite(now))throw Error('EMPLOYEE_REPORT_UNVERIFIED');
 bounds(report.date);const today=day(now);if(report.date>today)throw Error('FUTURE_EMPLOYEE_REPORT');
 const ids=new Set();
 for(const m of report.managers){if(typeof m?.id!=='string'||!m.id||ids.has(m.id))throw Error('EMPLOYEE_IDENTITY_UNVERIFIED');ids.add(m.id);}
 const live=report.date===today&&current?.date===today;
 const index=(rows)=>{if(!Array.isArray(rows)||rows.length>100)return null;const out=new Map();for(const x of rows){if(!ids.has(x?.managerId)||out.has(x.managerId))return null;out.set(x.managerId,x);}return out;};
 const f=live?index(current.followups):null,i=live?index(current.inventory):null;
 const managers=report.managers.map(m=>{
  const exceptions=[],add=(code,category,detail)=>exceptions.push({code,category,detail});
  const s=m.shift?.status;
  if(s==='NO_SHIFT_RECORD')add('SHIFT_RECORD_MISSING','TIMEKEEPING','No shift record found. Confirm schedule, approved leave and technical issues; not an absence verdict.');
  else if(s==='OPEN_REVIEW'&&report.date!==today)add('OPEN_HISTORICAL_SHIFT','TIMEKEEPING','Prior-day shift remains open. Confirm actual hours.');
  else if(!['CLOSED_REVIEW','OPEN_REVIEW'].includes(s)||m.shift?.flags?.length)add('SHIFT_EVIDENCE_REVIEW','TIMEKEEPING','Time or paid-lunch evidence requires human review.');
  if(count(m.calls?.failed)&&m.calls.failed>0)add('PROVIDER_FAILURES','SYSTEM','Provider failures recorded: '+m.calls.failed+'. Review phone infrastructure before coaching.');
  if(count(m.calls?.pending)&&m.calls.pending>0&&report.date!==today)add('PENDING_CALL_EVIDENCE','SYSTEM','Prior-day attempts have unresolved provider evidence.');
  const p=f?.get(m.id),q=i?.get(m.id);
  const pipeline=!!p&&['overdue','dueToday','held','quoteStageUnscheduled'].every(k=>count(p[k]));
  const inventory=!!q&&['usable','lowWater','shortfall'].every(k=>count(q[k]))&&q.lowWater>0;
  if(pipeline){if(p.overdue)add('OVERDUE_FOLLOWUPS','CUSTOMER','Overdue commitments: '+p.overdue+'. Review and prioritize eligible callbacks.');if(p.held)add('FOLLOWUP_HOLDS','SYSTEM','Held commitments require reconciliation or contact review: '+p.held+'.');if(p.quoteStageUnscheduled)add('QUOTE_FOLLOWUP_REVIEW','CUSTOMER','Quote-stage accounts without a scheduled commitment: '+p.quoteStageUnscheduled+'.');}
  if(inventory){if(q.usable<q.lowWater)add('LEAD_INVENTORY_LOW','SUPPLY','Usable leads: '+q.usable+'. Review replenishment.');if(q.shortfall)add('RESEARCH_SHORTFALL','SUPPLY','Replenishment shortfall: '+q.shortfall+'. Review research capacity.');}
  return {managerId:m.id,exceptions,pipelineStatus:pipeline?'CURRENT':report.date!==today?'NOT_HISTORICAL_EVIDENCE':'UNVERIFIED',inventoryStatus:inventory?'CURRENT':report.date!==today?'NOT_HISTORICAL_EVIDENCE':'UNVERIFIED',salesStatus:'UNVERIFIED',attendanceDetermined:false,performanceScore:null};
 });
 return {schema:'SBC_AM_EMPLOYEE_EXCEPTIONS_V1',date:report.date,managers,exceptionCount:managers.reduce((a,m)=>a+m.exceptions.length,0),readOnly:true,personnelActionAuthorized:false,payrollAuthorized:false,aiCostCents:0};
}
module.exports={review};
