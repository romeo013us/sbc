'use strict';
// Existing CRM follow_up is the canonical commitment; no duplicated tasks or outbound actions.
const Routing=require('./sbc-call-routing-v1.cjs');
const CallbackCoverage=require('./sbc-callback-coverage-v1.cjs');
const Revenue=require('./sbc-revenue-reporting-truth-v66142.cjs');
const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const status=x=>String(x||'').trim().toLowerCase();
const restricted=/^(?:do not call|do not contact|dnc|opt.?out|unsubscribe|lost|deleted|archived|bad number|wrong number|not interested|not qualified|closed|duplicate)$/;
const quoteStage=/^(?:proposal|proposal sent|quote sent|quoted|negotiation|decision)$/;
function day(v){const d=new Date(v);if(v==null||!Number.isFinite(+d))throw Error('FOLLOWUP_DATE_INVALID');const p=Object.fromEntries(fmt.formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
function dueDate(v){
 if(v==null||v==='')return null;
 const s=v instanceof Date?v.toISOString().slice(0,10):String(v).slice(0,10),t=Date.parse(s+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==s)return null;
 return s;
}

const CALLBACK_ZONES=['America/New_York','America/Chicago','America/Denver','America/Los_Angeles','America/Phoenix','America/Anchorage','Pacific/Honolulu','America/Puerto_Rico'];
function callbackWall(ms,zone){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms).map(x=>[x.type,x.value]));
 return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};
}
function callbackInstant(date,time,zone){
 if(!CALLBACK_ZONES.includes(zone)||typeof date!=='string'||typeof time!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('CALLBACK_LOCAL_TIME_INVALID');
 const naive=Date.parse(date+'T'+time+':00Z');
 if(!Number.isFinite(naive)||new Date(naive).toISOString().slice(0,16)!==date+'T'+time)throw Error('CALLBACK_LOCAL_TIME_INVALID');
 const offsets=new Set(),matches=new Set();
 // Sample both sides of any US DST transition, then test the exact wall time.
 for(let delta=-36;delta<=36;delta+=6){
  const sample=naive+delta*3600000,wall=callbackWall(sample,zone);
  offsets.add(Date.parse(wall.date+'T'+wall.time+':00Z')-sample);
 }
 for(const offset of offsets){const instant=naive-offset,wall=callbackWall(instant,zone);if(wall.date===date&&wall.time===time)matches.add(instant);}
 if(matches.size!==1)throw Error(matches.size?'CALLBACK_LOCAL_TIME_AMBIGUOUS':'CALLBACK_LOCAL_TIME_NONEXISTENT');
 return [...matches][0];
}
function customerCallbackTime(date,time,zone){
 const instant=callbackInstant(date,time,zone),eastern=callbackWall(instant,'America/New_York');
 // The existing queue is keyed by Eastern wall time. Reject an ambiguous Eastern
 // time rather than silently select the wrong occurrence during fall-back.
 if(callbackInstant(eastern.date,eastern.time,'America/New_York')!==instant)throw Error('CALLBACK_EASTERN_TIME_AMBIGUOUS');
 return {...eastern,scheduledAt:new Date(instant).toISOString(),customerLocalDate:date,customerLocalTime:time,customerTimeZone:zone};
}

function callbackBrief(value,date){
 if(value==null)return null;
 if(typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['time','contactName','contactRole','responsibility','product','nextAction','businessCorrection','customerLocalDate','customerLocalTime','customerTimeZone'].includes(k))||!dueDate(date))throw Error('CALLBACK_BRIEF_INVALID');
 const field=(k,max)=>{const v=value[k]??'';if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))throw Error('CALLBACK_BRIEF_INVALID');return v.trim();};
 const time=field('time',5),contactName=field('contactName',160),contactRole=field('contactRole',24)||'unknown',responsibility=field('responsibility',24)||'manager',product=field('product',80),nextAction=field('nextAction',500),businessCorrection=field('businessCorrection',300);
 if(time&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)||!['unknown','owner','manager','employee','other'].includes(contactRole)||!['manager','owner_help'].includes(responsibility))throw Error('CALLBACK_BRIEF_INVALID');
 const result={date,time,timeZone:time?'America/New_York':null,contactName,contactRole,responsibility,product,nextAction,businessCorrection};
 if(['customerLocalDate','customerLocalTime','customerTimeZone'].some(k=>Object.hasOwn(value,k))){
  const local=customerCallbackTime(value.customerLocalDate,value.customerLocalTime,value.customerTimeZone);
  if(local.date!==date||local.time!==time)throw Error('CALLBACK_TIME_CONVERSION_MISMATCH');
  Object.assign(result,{customerLocalDate:local.customerLocalDate,customerLocalTime:local.customerLocalTime,customerTimeZone:local.customerTimeZone,scheduledAt:local.scheduledAt,customerTimeZoneSource:'MANAGER_REPORTED_CUSTOMER_CONFIRMATION'});
 }
 return result;
}
function lastCallbackBrief(row,due){
 if(!due)return null;
 let notes;try{notes=typeof row.account_notes_json==='string'?JSON.parse(row.account_notes_json):row.account_notes_json;}catch{return null;}
 if(!Array.isArray(notes))return null;
 const n=notes.find(n=>n&&(n.followUp||n.outcome==='FOLLOW_UP_COMPLETED'));
 if(!n||n.followUp!==due||!n.callbackBrief||n.callbackBrief.date!==due||n.outcome!=='FOLLOW_UP_REQUESTED')return null;
 const {time,contactName,contactRole,responsibility,product,nextAction,businessCorrection,customerLocalDate,customerLocalTime,customerTimeZone}=n.callbackBrief;
 try{return {...callbackBrief({time,contactName,contactRole,responsibility,product,nextAction,businessCorrection,...(customerTimeZone?{customerLocalDate,customerLocalTime,customerTimeZone}:{})},due),summary:String(n.note||'').slice(0,1000),recordedBy:String(n.authorName||n.authorId||'').slice(0,160),recordedAt:String(n.createdAt||'').slice(0,45)};}catch{return null;}
}

const assigned=r=>String(r?.assigned_to||'');
const tenantOf=c=>Number(c?.tenantId??c?.tenant_id);
function hold(r,c,tenant,now){
 if(!c||tenantOf(c)!==tenant||String(c.id)!==String(r.id)||String(c.assignedTo??c.assigned_to??'')!==assigned(r)||status(c.status)!==status(r.status))return 'CRM_RECONCILIATION_REQUIRED';
 if(restricted.test(status(r.status))||Routing.hasDnc(c)||c.doNotContact===true||c.doNotCall===true||c.salesSuppressed===true||c.optedOut===true||c.test===true||c.isTestRecord===true||Revenue.isQaCustomer(c))return 'CONTACT_RESTRICTED';
 if(Date.parse(c.websiteSalesBadNumberUntil||'')>now)return 'PHONE_RESEARCH_REQUIRED';
 if(c.preferredContactLanguage==='es'||['spanish_callback','callback_assigned'].includes(String(c.salesQueueState||'')))return 'LANGUAGE_WORKFLOW_REVIEW';
 return '';
}
function build({rows,customers,users,tenantId,managerId=null,now=Date.now(),rosters}){
 const tenant=Number(tenantId),today=day(now);
 if(!Number.isSafeInteger(tenant)||tenant<1||!Array.isArray(rows)||rows.length>5000||!Array.isArray(customers)||!Array.isArray(users))throw Error('FOLLOWUP_COVERAGE_UNCONFIRMED');
 const staff=new Map(),cache=new Map(),seen=new Set();
 for(const u of users){if(tenantOf(u)!==tenant||u?.role!=='account_manager'||u.active===false)continue;const id=String(u.id||'');if(!id||staff.has(id))throw Error('FOLLOWUP_STAFF_AMBIGUOUS');staff.set(id,u);}
 if(managerId!==null&&!staff.has(String(managerId)))throw Error('FOLLOWUP_MANAGER_DENIED');
 for(const c of customers){if(tenantOf(c)!==tenant)continue;const id=String(c.id);cache.set(id,cache.has(id)?null:c);}
 const empty=()=>({overdue:0,dueToday:0,upcoming:0,held:0,quoteStageUnscheduled:0});
 const counts=empty(),byManager=new Map([...staff].filter(([id])=>managerId===null||id===String(managerId)).map(([id,u])=>[id,{managerId:id,name:String(u.name||u.username||id),...empty()}]));
 const items=[],held=[],unscheduledQuotes=[];let outsideActivePortfolio=0;
 for(const r of rows){
  const id=String(r?.id||'');
  if(!id||seen.has(id)||Number(r.tenant_id)!==tenant||(managerId!==null&&assigned(r)!==String(managerId)))throw Error('FOLLOWUP_SCOPE_UNCONFIRMED');seen.add(id);
  const manager=byManager.get(assigned(r)),due=dueDate(r.follow_up),quote=quoteStage.test(status(r.status));
  if(!manager){if(r.follow_up||quote)outsideActivePortfolio++;continue;}
  if(!r.follow_up&&!quote)continue;
  const base={id,businessName:String(r.business_name||id).slice(0,220),managerId:assigned(r),dueDate:due,stage:String(r.status||'').slice(0,60),quoteStage:quote,callbackBrief:lastCallbackBrief(r,due)};
  base.callbackCoverage=CallbackCoverage.current(r,due,base.callbackBrief,CallbackCoverage.rosterFor(rosters,assigned(r),due||today));
  const reason=hold(r,cache.get(id),tenant,now)||(r.follow_up&&!due?'INVALID_FOLLOWUP_DATE':'');
  const inc=k=>{counts[k]++;manager[k]++;};
  if(reason){inc('held');held.push({...base,reason});continue;}
  if(!due){inc('quoteStageUnscheduled');unscheduledQuotes.push(base);continue;}
  const key=due<today?'overdue':due===today?'dueToday':'upcoming';inc(key);items.push({...base,priority:key,ownerReview:key==='overdue'});
 }
 items.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||(a.callbackBrief?.time||'99:99').localeCompare(b.callbackBrief?.time||'99:99')||a.id.localeCompare(b.id));
 return {schema:'SBC_AM_FOLLOWUP_V1',today,timeZone:'America/New_York',counts,managers:[...byManager.values()],items,held,unscheduledQuotes,outsideActivePortfolio,schedules:[...byManager.values()].map(m=>({managerId:m.managerId,current:CallbackCoverage.rosterFor(rosters,m.managerId,today),future:(rosters?.get(m.managerId)||[]).filter(s=>s.effectiveDate>today).filter((s,i,a)=>i===a.findIndex(x=>x.effectiveDate===s.effectiveDate)).slice(0,50)})),readOnly:true,contactAuthorized:false,contactSent:false,aiCostCents:0};
}
function completion({row,customer,actor,tenantId,body,now=Date.now(),users}){
 const tenant=Number(tenantId);
 if(!row||Number(row.tenant_id)!==tenant||!actor?.id||!['owner','account_manager'].includes(actor.role)||actor.active===false||(actor.role==='account_manager'&&assigned(row)!==String(actor.id)&&CallbackCoverage.delegation(row,actor,tenant,users,now)?.state!=='DELEGATE_ACCEPTED'))throw Error('FOLLOWUP_SCOPE_DENIED');
 if(!body||Object.keys(body).some(k=>!['expectedDate','note','expectedCommitmentId'].includes(k)))throw Error('FOLLOWUP_INPUT_INVALID');
 const due=dueDate(row.follow_up);
 if(!due||body.expectedDate!==due)throw Error('FOLLOWUP_DATE_CHANGED');
 const note=typeof body.note==='string'?body.note.trim():'';
 if(!note||note.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note))throw Error('FOLLOWUP_NOTE_REQUIRED');
 if(hold(row,customer,tenant,now))throw Error('FOLLOWUP_INTERNAL_REVIEW_REQUIRED');
 const callbackCoverage=CallbackCoverage.current(row,due,lastCallbackBrief(row,due));
 if(body.expectedCommitmentId!=null&&body.expectedCommitmentId!==callbackCoverage.commitmentId)throw Error('CALLBACK_COMMITMENT_CHANGED');
 if(callbackCoverage.ownerAccepted&&actor.role!=='owner')throw Error('OWNER_CALLBACK_ACCEPTED');
 if(['DELEGATE_OFFERED','DELEGATE_ACCEPTED'].includes(callbackCoverage.workState)&&actor.role!=='owner'&&String(actor.id)!==callbackCoverage.work?.delegateId)throw Error('CALLBACK_DELEGATED');
 if(actor.role==='account_manager'&&assigned(row)!==String(actor.id)&&(body.expectedCommitmentId!==callbackCoverage.commitmentId||callbackCoverage.workState!=='DELEGATE_ACCEPTED'||CallbackCoverage.delegation(row,actor,tenant,users,now)?.state!=='DELEGATE_ACCEPTED'))throw Error('CALLBACK_COMMITMENT_CHANGED');
 return {previousDate:due,note,actorId:String(actor.id),managerId:assigned(row),completedAt:new Date(now).toISOString(),contactSent:false,phoneCallPlaced:false,...CallbackCoverage.attribution({managerId:assigned(row),actorId:String(actor.id)}),callbackWork:callbackCoverage.work||null};
}
// Minimal delegated-task projection, not a second CRM portfolio.
function delegatedTasks({rows,customers,users,tenantId,actor,now=Date.now(),rosters}){
 if(!Array.isArray(rows)||rows.length>500||!Array.isArray(customers)||!Array.isArray(users))throw Error('DELEGATION_EVIDENCE_UNAVAILABLE');
 const cache=new Map();for(const c of customers)if(tenantOf(c)===Number(tenantId)){const id=String(c.id);cache.set(id,cache.has(id)?null:c);}
 const seen=new Set(),tasks=[];
 for(const r of rows){
  const id=String(r.id||'');if(!id||seen.has(id)||Number(r.tenant_id)!==Number(tenantId))throw Error('DELEGATION_SCOPE_UNCONFIRMED');seen.add(id);
  const work=CallbackCoverage.delegation(r,actor,tenantId,users,now);if(!work||hold(r,cache.get(id),Number(tenantId),now))continue;
  const brief=lastCallbackBrief(r,work.date);if(!brief)continue;
  tasks.push({id,businessName:String(r.business_name||id).slice(0,220),managerId:work.managerId,date:work.date,time:work.time,commitmentId:work.commitmentId,state:work.state,delegationId:work.delegationId,recordedAt:work.recordedAt,schedule:CallbackCoverage.rosterFor(rosters,work.managerId,work.date),expired:work.expired,withinCallWindow:work.withinCallWindow,product:brief.product,nextAction:brief.nextAction,contactAuthorized:false});
 }
 return tasks.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
}
module.exports={build,completion,day,dueDate,callbackBrief,lastCallbackBrief,customerCallbackTime,delegatedTasks};
