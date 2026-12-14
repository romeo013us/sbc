'use strict';
// Use the existing V9 time entries. A break is paid only with both markers.
// Untagged historical shifts are eligible only for a unique worker identity.
const paidMeal=b=>b?.kind==='paid_lunch'&&b.paid===true;
const same=(a,b)=>String(a)===String(b);
function scope(entries,users,worker,tenantId){
 const tenant=Number(tenantId),id=worker?.id;
 if(!id||!Number.isSafeInteger(tenant)||tenant<=0||!Array.isArray(entries)||!Array.isArray(users))return null;
 const matches=users.filter(u=>u&&same(u.id,id));
 const correct=x=>(x.tenantId==null||Number(x.tenantId)===tenant)&&(x.tenant_id==null||Number(x.tenant_id)===tenant);
 if(!correct(worker)||matches.length!==1||!correct(matches[0])||Number(matches[0].tenantId??matches[0].tenant_id)!==tenant)return null;
 return entries.filter(e=>e&&same(e.userId,id)&&correct(e));
}
const time=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
function easternMinutes(ms){
 const [h,m]=time.format(ms).split(':').map(Number);return h*60+m;
}
function summarize(e,now=Date.now(),standard=false){
 const start=Date.parse(e?.clockIn),end=e?.clockOut?Date.parse(e.clockOut):now;
 const flags=new Set(),invalid=()=>({paidMinutes:null,workMinutes:null,mealMinutes:null,flags:['INVALID_SHIFT']});
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return invalid();
 if(end-start>86400000)return {...invalid(),flags:['SHIFT_OVER_24_HOURS']};
 if((e.breaks!=null&&!Array.isArray(e.breaks))||(e.clockOut&&e.activeBreak))return {...invalid(),flags:['INVALID_BREAK']};
 const breaks=Array.isArray(e.breaks)?e.breaks.slice():[];
 if(e.activeBreak&&!e.clockOut)breaks.push({...e.activeBreak,end:new Date(end).toISOString()});
 const ranges=[];
 for(const b of breaks){
  const a=Date.parse(b?.start),z=Date.parse(b?.end);
  if(!Number.isFinite(a)||!Number.isFinite(z)||z<a||a<start||z>end){flags.add('INVALID_BREAK');continue;}
  if(!b.kind)flags.add('UNTYPED_BREAK');
  ranges.push({a,z,paid:paidMeal(b)});
 }
 ranges.sort((a,b)=>a.a-b.a);
 let prev=start,unpaid=0,all=0,meals=0,paid=0;
 for(const r of ranges){
  if(r.a<prev)flags.add('OVERLAP');
  const ms=Math.max(0,r.z-Math.max(prev,r.a));
  prev=Math.max(prev,r.z);all+=ms;
  if(!r.paid){unpaid+=ms;continue;}
  meals++;paid+=ms;
  if(standard&&easternMinutes(r.a)>13*60)flags.add('LATE_START');
  if(standard&&r.z-r.a>30*60000)flags.add('OVER_30_MIN');
 }
 if(meals>1)flags.add('MULTIPLE_MEALS');
 if(standard&&e.clockOut&&!meals&&easternMinutes(start)<=10*60&&easternMinutes(end)>=16*60&&end-start>=360*60000)flags.add('MEAL_NOT_RECORDED');
 // Do not publish a numeric estimate for contradictory time records.
 if(flags.has('INVALID_BREAK')||flags.has('OVERLAP'))return {paidMinutes:null,workMinutes:null,mealMinutes:null,flags:[...flags]};
 return {paidMinutes:Math.round((end-start-unpaid)/60000),workMinutes:Math.round((end-start-all)/60000),mealMinutes:Math.round(paid/60000),flags:[...flags]};
}
// Serialize clock writes against the single live V9 snapshot. Copy only the
// edited shift so a failed save cannot mutate the prior snapshot by reference.
let tail=Promise.resolve();
function clock(deps){
 const pending=tail.then(()=>transition(deps));
 tail=pending.catch(()=>{});
 return pending;
}
async function transition({user,tenantId,users,body,read,save,writerReady,canCall,newId,now}){
 const reject=(status,error)=>({status,body:{error}});
 const action=body?.action;
 if(!writerReady())return reject(423,'An active published writer is required.');
 if(user.active===false)return reject(403,'Your employee account is inactive.');
 if(!['in','out','break_start','break_end','lunch_start','lunch_end'].includes(action))return reject(400,'Unknown clock action.');
 if(action.startsWith('lunch_')&&user.role!=='account_manager')return reject(403,'Paid lunch is restricted to Account Managers.');
 const v=read(),entries=v.timeEntries,own=scope(entries,users,user,tenantId);
 if(!own)return reject(403,'Worker or tenant identity is unavailable.');
 const active=own.filter(e=>!e.clockOut);
 if(active.length>1)return reject(409,'Multiple open shifts require owner review.');
 const previous=active[0];
 const at=now();
 let entry;
 if(action==='in'){
  if(previous)return reject(400,'You are already clocked in.');
  const mode=user.role==='owner'?'admin':user.role==='fulfillment'&&body.mode==='production'?'production':['training','calling','admin'].includes(body.mode)?body.mode:'training';
  if(user.role==='caller'&&mode==='calling'&&!canCall(user))return reject(403,'Live calling requires completed certification and owner approval.');
  entry={id:newId(),userId:user.id,userName:user.name,tenantId,mode,clockIn:at,clockOut:null,breaks:[],activeBreak:null,createdAt:at};
 }else{
  if(!previous)return reject(400,'Clock in first.');
  if(body.shiftId!=null&&!same(body.shiftId,previous.id))return reject(409,'Shift changed. Refresh the time clock.');
  if(!Number.isFinite(Date.parse(previous.clockIn))||Date.parse(previous.clockIn)>Date.parse(at))return reject(409,'Shift start requires review.');
  if(previous.breaks!=null&&!Array.isArray(previous.breaks))return reject(409,'Break history requires review.');
  entry={...previous,tenantId,breaks:[...(previous.breaks||[])]};
  const b=previous.activeBreak;
  if(action==='out'){
   if(b)return reject(409,'End your active break before clocking out so the break is recorded correctly.');
   entry.clockOut=at;
  }else if(action.endsWith('_start')){
   if(b)return reject(400,'Break already started.');
   if(action==='lunch_start'&&entry.breaks.some(paidMeal))return reject(409,'Paid lunch is already recorded for this shift.');
   entry.activeBreak=action==='lunch_start'?{start:at,kind:'paid_lunch',paid:true}:{start:at,kind:'unpaid_break',paid:false};
  }else{
   if(!b)return reject(400,'No active break is running.');
   if((action==='lunch_end')!==paidMeal(b))return reject(409,'Choose the matching break action.');
   if(!Number.isFinite(Date.parse(b.start))||Date.parse(b.start)<Date.parse(entry.clockIn)||Date.parse(b.start)>=Date.parse(at))return reject(409,'Break timestamps require review.');
   entry.breaks.push({...b,end:at});entry.activeBreak=null;
  }
 }
 const updated=previous?entries.map(e=>e===previous?entry:e):[entry,...entries];
 if(!writerReady())return reject(423,'The writer is unavailable. Refresh before retrying.');
 try{
  const result=await save({...v,timeEntries:updated});
  if(result?.skipped||result?.ok===false)throw Error('CLOCK_SAVE_SKIPPED');
 }catch{return reject(503,'Time clock save could not be confirmed. Refresh before retrying.');}
 return {status:200,body:entry};
}
// A six-hour clock interval is evidence for the owner to review. It does
// not establish sales access, outage coverage, attendance or collected money.
function reviewShifts(entries,from,through,clearance){
 const granted=Date.parse(clearance);
 if(!Array.isArray(entries)||!Number.isFinite(granted))return null;
 const day=require('./sbc-workforce-performance-v2.cjs').miamiDay;
 const dates=new Map();
 for(const e of entries){
  const start=Date.parse(e.clockIn),end=Date.parse(e.clockOut);
  if(!Number.isFinite(start))return null;
  const date=day(start);
  if(date<from||date>through)continue;
  const status=summarize(e,Date.now(),true);
  let reason='REVIEW_FULL_SHIFT';
  if(dates.has(date))reason='MULTIPLE_SHIFTS';
  else if(e.mode==='training')reason='TRAINING';
  else if(start<granted)reason='BEFORE_CLEARANCE';
  else if(!e.clockOut||status.paidMinutes===null||day(end)!==date||status.flags.length)reason='TIME_REVIEW';
  else if(e.mode!=='calling'||end-start<360*60000||status.paidMinutes<360)reason='MODE_OR_DURATION_REVIEW';
  dates.set(date,reason);
 }
 const counts={};
 for(const code of dates.values())counts[code]=(counts[code]||0)+1;
 return {from,through,counts,recordedDates:dates.size,reviewDates:[...dates].filter(([,v])=>v==='REVIEW_FULL_SHIFT').map(([d])=>d).sort(),ownerReviewRequired:true};
}
module.exports={paidMeal,scope,summarize,clock,reviewShifts};
