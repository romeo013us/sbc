'use strict';
/* SBC Academy 360 training budget: FOUR shifts / TWENTY-FOUR clocked hours.
 * This limits additional ASSIGNED TRAINING and calls for owner review.
 * It NEVER computes wages, denies pay, edits the time clock, terminates
 * employment, fabricates clock entries, or authorizes customer outreach.
 */
const POLICY=Object.freeze({baseMinutes:1440,baseShifts:4,maxExtensionMinutes:240,maxExtensionShifts:1});
function entries(db,userId){
 return (Array.isArray(db?.settings?.v9?.timeEntries)?db.settings.v9.timeEntries:[])
 .filter(x=>String(x?.userId)===String(userId)&&x.mode==='training'&&
  Number.isFinite(Date.parse(x.clockIn||'')))
 .slice().sort((a,b)=>Date.parse(a.clockIn)-Date.parse(b.clockIn));
}
function activeEntry(db,userId){
 return entries(db,userId).find(e=>!e.clockOut)||null;
}
function start(state,db,userId,at=new Date().toISOString()){
 if(!state||!Array.isArray(state.amTrainingWindows))throw Error('ACADEMY_WINDOW_STATE_REQUIRED');
 const existing=state.amTrainingWindows.find(w=>String(w.userId)===String(userId));
 if(existing)return {window:existing,created:false};
 const live=activeEntry(db,userId);
 if(!live)throw Object.assign(Error('ACADEMY_CLOCK_IN_TRAINING_REQUIRED'),{status:409});
 const origin=new Date(live.clockIn).toISOString();
 const window={userId:String(userId),startedAt:origin,firstTimeEntryId:String(live.id||''),plannedMinutes:POLICY.baseMinutes,
  plannedShifts:POLICY.baseShifts,extensionMinutes:0,extensionShifts:0,ownerOverride:null,
  createdAt:at,status:'IN_PROGRESS'};
 state.amTrainingWindows.push(window);
 return {window,created:true};
}
function activeMilliseconds(e,first,end){
 const ranges=[...(Array.isArray(e.breaks)?e.breaks:[]),...(e.activeBreak?[{start:e.activeBreak.start,end:new Date(end).toISOString()}]:[])].map(b=>[Math.max(first,Date.parse(b.start)),Math.min(end,Date.parse(b.end))]).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>a).sort((a,b)=>a[0]-b[0]);
 let removed=0,last=first;for(const [a,b] of ranges){removed+=Math.max(0,b-Math.max(a,last));last=Math.max(last,b);}return Math.max(0,end-first-removed);
}
// Evidence-backed Academy history only. Never synthesize payroll clock entries.
function recordHistorical(state,db,userId,{ownerId,minutes,closedShifts,cutoff,reference,at=new Date().toISOString()}={}){
 const w=state?.amTrainingWindows?.find(x=>String(x.userId)===String(userId));
 if(!w)throw Object.assign(Error('ACADEMY_WINDOW_MISSING'),{status:404});
 if(!ownerId||!Number.isSafeInteger(minutes)||minutes<1||minutes>POLICY.baseMinutes||
 !Number.isSafeInteger(closedShifts)||closedShifts<0||closedShifts>POLICY.baseShifts||
 typeof cutoff!=='string'||!/(Z|[+-][0-9]{2}:[0-9]{2})$/.test(cutoff)||!Number.isFinite(Date.parse(cutoff))||typeof reference!=='string'||reference.trim().length<20||reference.length>500)throw Object.assign(Error('ACADEMY_HISTORY_INVALID'),{status:422});
 const normalized=new Date(cutoff).toISOString();
 const prior=w.historicalTraining;
 if(prior){if(prior.minutes===minutes&&prior.closedShifts===closedShifts&&prior.cutoff===normalized&&prior.reference===reference.trim())return prior;throw Object.assign(Error('ACADEMY_HISTORY_ALREADY_RECORDED'),{status:409});}
 if(Date.parse(normalized)>=Date.parse(w.startedAt)||entries(db,userId).some(e=>Date.parse(e.clockIn)<=Date.parse(normalized)))throw Object.assign(Error('ACADEMY_HISTORY_OVERLAP'),{status:409});
 w.historicalTraining={minutes,closedShifts,cutoff:normalized,reference:reference.trim(),ownerId:String(ownerId),recordedAt:at,payrollCredit:false,certificationCredit:false};return w.historicalTraining;
}
function asOf(state,db,userId,now=Date.now()){
 const w=state?.amTrainingWindows?.find(x=>String(x.userId)===String(userId));
 if(!w)return {status:'NOT_STARTED',active:false,trainingMinutes:0,shiftsUsed:0,minutesRemaining:POLICY.baseMinutes,
  shiftsRemaining:POLICY.baseShifts,approvedMinutes:POLICY.baseMinutes,approvedShifts:POLICY.baseShifts,extensionMinutes:0,extensionShifts:0,clockedIn:Boolean(activeEntry(db,userId)),ownerReviewRequired:false,policy:POLICY};
 const origin=Date.parse(w.startedAt),timestamp=now instanceof Date?now.getTime():Number(now);
 if(!Number.isFinite(origin)||!Number.isFinite(timestamp))throw Error('ACADEMY_TRAINING_CLOCK_INVALID');
 const relevant=entries(db,userId).filter(e=>Date.parse(e.clockIn)>=origin-1000);
 let totalMilliseconds=0,shifts=0,closedShifts=0;
 for(const e of relevant){
  const first=Date.parse(e.clockIn);if(!Number.isFinite(first))continue;
  const end=e.clockOut?Date.parse(e.clockOut):timestamp;
  if(!Number.isFinite(end)||end<first)continue;
  const clipped=Math.max(0,Math.min(end,timestamp)-first);
  if(clipped<=0)continue;
  shifts++;if(e.clockOut)closedShifts++;
  // The official time clock remains the payroll authority. Here the gross
  // time-clock elapsed is a conservative training budget, not wage arithmetic.
  totalMilliseconds+=activeMilliseconds(e,first,Math.min(end,timestamp));
 }
 const minutes=Math.ceil(totalMilliseconds/60000);
 const history=w.historicalTraining;
 const overlapReview=Boolean(history&&(Date.parse(history.cutoff)>=origin||entries(db,userId).some(e=>Date.parse(e.clockIn)<=Date.parse(history.cutoff))));
 const historicalTraining=history?{minutes:history.minutes,closedShifts:history.closedShifts,cutoff:history.cutoff,recordedAt:history.recordedAt,payrollCredit:false,certificationCredit:false,overlapReview}:null;
 const cap=POLICY.baseMinutes+Math.max(0,Number(w.extensionMinutes)||0);
 const maxShifts=POLICY.baseShifts+Math.max(0,Number(w.extensionShifts)||0);
 const budgetReached=totalMilliseconds>=cap*60000||closedShifts>=maxShifts;
 const open=relevant.find(e=>!e.clockOut),live=Boolean(open),onBreak=Boolean(open?.activeBreak);
 return {status:budgetReached?'OWNER_REVIEW_REQUIRED':'IN_PROGRESS',active:!budgetReached&&live&&!onBreak,onBreak,paidLunch:onBreak&&open.activeBreak.kind==='paid_lunch'&&open.activeBreak.paid===true,
  trainingMinutes:minutes,shiftsUsed:shifts,closedShifts,
  historicalTraining,reconciledTrainingMinutes:minutes+(history&&!overlapReview?history.minutes:0),reconciledClosedShifts:closedShifts+(history&&!overlapReview?history.closedShifts:0),
  minutesRemaining:Math.max(0,cap-minutes),shiftsRemaining:Math.max(0,maxShifts-closedShifts),
  approvedMinutes:cap,approvedShifts:maxShifts,extensionMinutes:Number(w.extensionMinutes)||0,extensionShifts:Number(w.extensionShifts)||0,
  clockedIn:live,ownerReviewRequired:budgetReached,
  ownerOverride:w.ownerOverride?{approvedAt:w.ownerOverride.approvedAt,reason:w.ownerOverride.reason}:null,
  policy:POLICY,startedAt:w.startedAt};
}
function permit(state,db,userId,now=Date.now()){
 const status=asOf(state,db,userId,now);
 if(status.status==='NOT_STARTED')throw Object.assign(Error('ACADEMY_TRAINING_NOT_STARTED'),{status:409});
 if(status.ownerReviewRequired)throw Object.assign(Error('ACADEMY_OWNER_REVIEW_REQUIRED'),{status:423});
 if(!status.clockedIn)throw Object.assign(Error('ACADEMY_CLOCK_IN_TRAINING_REQUIRED'),{status:409});
 if(status.onBreak)throw Object.assign(Error('ACADEMY_ACTIVE_BREAK'),{status:409});
 return status;
}
function extend(state,db,userId,{ownerId,reason,minutes=0,shifts=0,at}={}){
 if(!ownerId)throw Error('ACADEMY_OWNER_REQUIRED');
 const w=state?.amTrainingWindows?.find(x=>String(x.userId)===String(userId));
 if(!w)throw Object.assign(Error('ACADEMY_WINDOW_MISSING'),{status:404});
 if(!Number.isSafeInteger(minutes)||minutes<0||minutes>POLICY.maxExtensionMinutes||
 !Number.isSafeInteger(shifts)||shifts<0||shifts>POLICY.maxExtensionShifts||
 (minutes===0&&shifts===0))throw Object.assign(Error('ACADEMY_OVERRIDE_LIMIT_INVALID'),{status:422});
 if(String(reason||'').trim().length<20||String(reason).length>500)throw Object.assign(Error('ACADEMY_OVERRIDE_REASON_REQUIRED'),{status:422});
 if(w.ownerOverride)throw Object.assign(Error('ACADEMY_OVERRIDE_ALREADY_USED'),{status:409});
 w.extensionMinutes=minutes;w.extensionShifts=shifts;
 w.ownerOverride={ownerId:String(ownerId),reason:String(reason).trim(),approvedAt:at||new Date().toISOString()};
 return w;
}
module.exports=Object.freeze({POLICY,entries,activeEntry,start,asOf,permit,extend,recordHistorical});
