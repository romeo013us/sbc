'use strict';
// Evidence from the existing V9 clock, not a second payroll ledger.
// Never infer zero liability from missing or conflicting records.
const {createHash}=require('node:crypto'),Shift=require('./sbc-shift-time.cjs');
const dateFmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
function day(ms){const p=Object.fromEntries(dateFmt.formatToParts(ms).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
function reconcile({entries,users,worker,tenantId,period,now=Date.now()}={}){
 const base={periodStart:period?.periodStart||null,periodEnd:period?.periodEnd||null,periodIndex:period?.periodIndex??null,source:'V9_CLOCK_RECORDS_OWNER_REVIEW_REQUIRED',trainingMinutes:null,otherPaidMinutes:null,totalPaidMinutes:null,shiftCount:0,evidenceHash:null,issues:[],shifts:[],paymentInitiated:false,complianceCertified:false,completePayroll:false};
 const unavailable=reason=>({...base,status:'EVIDENCE_UNAVAILABLE',issues:[{reason}]});
 const tenant=Number(tenantId);
 if(!Number.isFinite(now)||!validDate(period?.periodStart)||!validDate(period?.periodEnd)||period.periodStart>period.periodEnd||period.periodEnd>=day(now)||!Number.isInteger(period.periodIndex))return unavailable('INVALID_OR_OPEN_PERIOD');
 if(!Array.isArray(entries)||entries.length>100000||!Array.isArray(users)||worker?.role!=='account_manager')return unavailable('CLOCK_EVIDENCE_UNAVAILABLE');
 const scoped=Shift.scope(entries,users,worker,tenant);
 if(!scoped)return unavailable('WORKER_SCOPE_UNVERIFIED');
 const issues=[],shifts=[],valid=[],ids=new Set(),scopedSet=new Set(scoped);
 const issue=(reason,id)=>issues.push({reason,shiftId:id||null});
 // A same-worker conflicting explicit tenant tag is not silently discarded.
 for(const e of entries)if(e&&String(e.userId)===String(worker.id)&&!scopedSet.has(e))issue('CLOCK_TENANT_CONFLICT',String(e.id||''));
 for(const e of scoped){
  const id=String(e.id||''),start=Date.parse(e.clockIn),end=e.clockOut?Date.parse(e.clockOut):null;
  if(!Number.isFinite(start)){issue('INVALID_CLOCK_IN',id);continue;}
  if(day(start)>period.periodEnd)continue;
  if(end!==null&&Number.isFinite(end)&&end>start&&day(end-1)<period.periodStart)continue;
  if(end!==null&&Number.isFinite(end)&&end===start&&day(start)<period.periodStart)continue;
  if(!id||ids.has(id)){issue('DUPLICATE_OR_MISSING_SHIFT_ID',id);continue;}ids.add(id);
  if(!e.clockOut){issue('OPEN_SHIFT',id);continue;}
  if(!Number.isFinite(end)||end<=start||end>now){issue('INVALID_CLOCK_OUT',id);continue;}
  if(day(start)<period.periodStart||day(end-1)>period.periodEnd){issue('CROSS_PERIOD_SHIFT',id);continue;}
  if(!['training','calling','admin'].includes(e.mode)){issue('UNKNOWN_SHIFT_MODE',id);continue;}
  const s=Shift.summarize(e,now);
  if(s.paidMinutes===null||s.flags.length){for(const flag of s.flags.length?s.flags:['TIME_EVIDENCE_INVALID'])issue(flag,id);continue;}
  valid.push({id,start,end,mode:e.mode,paidMinutes:s.paidMinutes,mealMinutes:s.mealMinutes,breaks:(e.breaks||[]).map(b=>[b.start,b.end,b.kind,b.paid===true])});
  shifts.push({shiftId:id,clockIn:e.clockIn,clockOut:e.clockOut,mode:e.mode,paidMinutes:s.paidMinutes,paidMealMinutes:s.mealMinutes});
 }
 valid.sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));let previousEnd=-Infinity;
 for(const e of valid){if(e.start<previousEnd)issue('OVERLAPPING_SHIFT',e.id);previousEnd=Math.max(previousEnd,e.end);}
 if(!valid.length&&!issues.length)issue('NO_CLOCK_RECORDS');
 if(issues.length)return {...base,status:'REVIEW_REQUIRED',issues:issues.slice(0,100),issuesTruncated:issues.length>100,shiftCount:shifts.length,shifts:shifts.slice(0,200)};
 const trainingMinutes=valid.filter(e=>e.mode==='training').reduce((a,b)=>a+b.paidMinutes,0),otherPaidMinutes=valid.filter(e=>e.mode!=='training').reduce((a,b)=>a+b.paidMinutes,0);
 const evidenceHash=createHash('sha256').update(JSON.stringify([1,tenant,String(worker.id),period.periodIndex,period.periodStart,period.periodEnd,valid])).digest('hex');
 return {...base,status:'READY_FOR_OWNER_REVIEW',trainingMinutes,otherPaidMinutes,totalPaidMinutes:trainingMinutes+otherPaidMinutes,shiftCount:valid.length,evidenceHash,shifts:shifts.sort((a,b)=>a.clockIn.localeCompare(b.clockIn)).slice(0,200),shiftsTruncated:shifts.length>200};
}
function verifyImport(e,b){
 if(e?.status!=='READY_FOR_OWNER_REVIEW')throw Error('CLOCK_RECONCILIATION_REQUIRED');
 if(b?.clockEvidenceHash!==e.evidenceHash||b.trainingMinutes!==e.trainingMinutes||b.otherPaidMinutes!==e.otherPaidMinutes)throw Error('CLOCK_EVIDENCE_MISMATCH');
 return true;
}
module.exports={reconcile,verifyImport};
