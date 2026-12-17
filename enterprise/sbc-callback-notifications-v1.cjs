'use strict';
// Internal-only, current-commitment notices and durable background detection receipts.
// No contact attempt, provider API, payroll mutation or delivery assertion.
const {createHash}=require('node:crypto');
const F=require('./sbc-am-followup-v1.cjs'),C=require('./sbc-callback-coverage-v1.cjs'),Events=require('./sbc-automation-events.cjs');
const TYPE='callback_notification_360',DAY=86400000;
const LABELS=Object.freeze({
 COVERAGE_REQUIRED:'Arrange callback coverage before promising the appointment.',
 APPROVAL_PENDING:'Additional working time awaits owner approval.',
 APPROVED_SESSION:'Extra working time approved. Use the existing time clock.',
 DELEGATE_OFFER:'Callback offered. Accept or decline before the requested time.',
 DELEGATE_PENDING:'Delegation awaiting recipient acceptance.',
 CALLBACK_UPCOMING:'Callback requested within 30 minutes. Recheck call readiness.',
 CALLBACK_DUE:'Callback time reached. Review the agreed action.',
 CALLBACK_UNRESOLVED:'Callback remains unresolved after its requested time. Check actual outcome.',
 DATE_REVIEW:'Date-only follow-up requires review; exact time unconfirmed.'
});
const dayOffset=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
const active=(users,id,t)=>Array.isArray(users)&&users.filter(u=>String(u?.id)===String(id)).length===1&&users.some(u=>String(u.id)===String(id)&&Number(u.tenantId??u.tenant_id)===t&&u.role==='account_manager'&&u.active!==false);
function noticeKey(n){return 'cbn_'+createHash('sha256').update(JSON.stringify([1,n.tenantId,n.accountId,n.managerId,n.commitmentId,n.date,n.time,n.state,n.revision,n.delegationId,n.recipientRole,n.recipientId,n.kind])).digest('hex').slice(0,32);}
function plan({items,users,tenantId,now=Date.now()}){
 const t=Number(tenantId);if(!Number.isSafeInteger(t)||t<1||!Array.isArray(items)||items.length>5000||!Array.isArray(users)||!Number.isFinite(now))throw Error('CALLBACK_NOTIFICATION_EVIDENCE_UNAVAILABLE');
 const today=F.day(now),minDate=dayOffset(today,-30),maxDate=dayOffset(today,1),out=new Map();
 for(const a of items){
  const b=a?.callbackBrief,c=a?.callbackCoverage||{},w=c.work||{},date=a?.dueDate,managerId=String(a?.managerId||'');
  if(!a?.id||!active(users,managerId,t)||!c.commitmentId||!date||date<minDate||date>maxDate||b?.date!==date)continue;
  let ms=null;
  if(b.time){try{const canonical=F.customerCallbackTime(date,b.time,'America/New_York').scheduledAt;ms=Date.parse(canonical);if(b.scheduledAt&&b.scheduledAt!==canonical)continue;}catch{continue;}}
  const delta=ms===null?null:ms-now,state=c.workState||'NONE',delegate=active(users,w.delegateId,t)?String(w.delegateId):null;
  const revision=JSON.stringify(w.delegationId?[w.recordedAt||null]:[c.schedule?.effectiveDate||null,c.schedule?.revision||0,w.recordedAt||null]);
  function emit(kind,recipientRole,recipientId=null){
   if(recipientRole==='account_manager'&&!active(users,recipientId,t))return;
   const n={tenantId:t,accountId:String(a.id),managerId,commitmentId:c.commitmentId,date,time:b.time||'',state,revision,delegationId:w.delegationId||null,recipientRole,recipientId,kind};
   const id=noticeKey(n);out.set(id,{id,...n,businessName:String(a.businessName||a.id).slice(0,220),message:LABELS[kind],contactAuthorized:false,contactSent:false});
  }
  if(ms===null){if(date<=today){emit('DATE_REVIEW','account_manager',managerId);emit('DATE_REVIEW','owner');}continue;}
  if(delta>DAY)continue;
  if(delta< -15*60000){
   emit('CALLBACK_UNRESOLVED','owner');
   if(state==='DELEGATE_ACCEPTED'&&delegate)emit('CALLBACK_UNRESOLVED','account_manager',delegate);
   else if(state!=='OWNER_ACCEPTED')emit('CALLBACK_UNRESOLVED','account_manager',managerId);
   continue;
  }
  if(state==='DELEGATE_OFFERED'){
   if(delta>=0&&delegate)emit('DELEGATE_OFFER','account_manager',delegate);
   emit('DELEGATE_PENDING','owner');emit('DELEGATE_PENDING','account_manager',managerId);continue;
  }
  if(state==='REQUESTED'){emit('APPROVAL_PENDING','owner');emit('APPROVAL_PENDING','account_manager',managerId);continue;}
  if(state==='APPROVED'&&delta>0)emit('APPROVED_SESSION','account_manager',managerId);
  if(['COVERAGE_REQUIRED','OWNER_ASSISTANCE_REQUESTED','TIME_REVIEW_REQUIRED'].includes(c.status)&&!['APPROVED','SHIFT_LINKED','OWNER_ACCEPTED','DELEGATE_ACCEPTED'].includes(state)){
   emit('COVERAGE_REQUIRED','owner');emit('COVERAGE_REQUIRED','account_manager',managerId);continue;
  }
  if(delta<=30*60000){
   const kind=delta>0?'CALLBACK_UPCOMING':'CALLBACK_DUE';
   if(state==='OWNER_ACCEPTED')emit(kind,'owner');
   else if(state==='DELEGATE_ACCEPTED'){if(delegate)emit(kind,'account_manager',delegate);else emit('COVERAGE_REQUIRED','owner');}
   else emit(kind,'account_manager',managerId);
  }
 }
 const priority=n=>n.kind==='CALLBACK_UNRESOLVED'?0:['APPROVAL_PENDING','COVERAGE_REQUIRED','DELEGATE_PENDING','DELEGATE_OFFER'].includes(n.kind)?1:2;
 return [...out.values()].sort((a,b)=>priority(a)-priority(b)||(a.date+a.time).localeCompare(b.date+b.time)||a.id.localeCompare(b.id));
}
function actorView({view,actor,users,tenantId,now=Date.now()}){
 const delegated=[];
 // Delegate projection includes only the current authorized task, never a full account.
 if(actor.role==='account_manager')for(const d of view.delegatedCallbacks||[])delegated.push({id:d.id,businessName:d.businessName,managerId:d.managerId,dueDate:d.date,callbackBrief:{date:d.date,time:d.time,scheduledAt:d.scheduledAt},callbackCoverage:{commitmentId:d.commitmentId,workState:d.state,work:{delegateId:String(actor.id),delegationId:d.delegationId,recordedAt:d.recordedAt}}});
 const own=plan({items:view.items,users,tenantId,now}),extra=plan({items:delegated,users,tenantId,now});
 const result=[...new Map([...own,...extra].filter(n=>actor.role==='owner'?n.recipientRole==='owner':n.recipientRole==='account_manager'&&n.recipientId===String(actor.id)).map(n=>[n.id,n])).values()];
 return {source:'CURRENT_CRM_COMMITMENTS',asOf:new Date(now).toISOString(),total:result.length,items:result.slice(0,100).map(({id,accountId,businessName,date,time,kind,message})=>({id,accountId,businessName,date,time,kind,message})),truncated:result.length>100,contactSent:false};
}
// Only current, already-scoped projected IDs may receive historical readback.
async function receiptView(conn,view,tenantId){
 if(!Array.isArray(view?.items)||view.items.length>100)throw Error('CALLBACK_NOTICE_VIEW_INVALID');
 const ids=view.items.map(n=>n.id);
 if(ids.some(id=>typeof id!=='string'||!/^cbn_[a-f0-9]{32}$/.test(id))||new Set(ids).size!==ids.length)throw Error('CALLBACK_NOTICE_VIEW_INVALID');
 if(!ids.length)return {...view,receiptStatus:'AVAILABLE',items:[]};
 try{
  const [rows]=await conn.query("SELECT id,tenant_id,meta_json FROM sbc_activities WHERE tenant_id=? AND activity_type=? AND id IN ("+ids.map(()=>'?').join(',')+") LIMIT 101",[tenantId,TYPE,...ids]);
  if(!Array.isArray(rows)||rows.length>ids.length)throw Error('CALLBACK_NOTICE_READBACK_INVALID');
  const keys=new Set();
  for(const r of rows){
   const n=typeof r.meta_json==='string'?JSON.parse(r.meta_json):r.meta_json;
   if(Number(r.tenant_id)!==Number(tenantId)||Number(n?.tenantId)!==Number(tenantId)||!ids.includes(r.id)||keys.has(r.id)||n.id!==r.id||noticeKey(n)!==r.id||n.contactSent!==false)throw Error('CALLBACK_NOTICE_READBACK_INVALID');
   keys.add(r.id);
  }
  return {...view,receiptStatus:'AVAILABLE',items:view.items.map(n=>({...n,backgroundRecorded:keys.has(n.id)}))};
 }catch{return {...view,receiptStatus:'UNAVAILABLE',items:view.items.map(n=>({...n,backgroundRecorded:null}))};}
}
const rosterSql="SELECT id,tenant_id,meta_json FROM sbc_activities WHERE tenant_id=? AND activity_type=? ORDER BY id ASC LIMIT 2001";
const select="SELECT id,business_name,status,assigned_to,follow_up,tenant_id,account_notes_json FROM sbc_customers WHERE tenant_id=?";
function createSweep({clock=Date.now}={}){
 let lastScan=null;
 return async function sweep({pool,tenant,getDb,canWrite,pressure,limit=20}){
  const gate=()=>{if(!Number.isSafeInteger(tenant)||tenant<1||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};gate();
  const now=clock();if(lastScan!==null&&now>=lastScan&&now-lastScan<5*60000)return {created:0,eligible:0,held:0,remaining:0,externalCalls:0,skipped:true};
  if(pressure?.throttled===true)return {created:0,eligible:0,held:0,remaining:0,externalCalls:0,skipped:true};
  const today=F.day(now),from=dayOffset(today,-30),to=dayOffset(today,1);
  const [rows]=await pool.query(select+' AND follow_up>=? AND follow_up<=? ORDER BY id ASC LIMIT 5001',[tenant,from,to]);
  const [scheduleRows]=await pool.query(rosterSql,[tenant,'callback_roster_360']);
  const db=getDb(),rosters=C.rosterIndex(scheduleRows,tenant);
  const view=F.build({rows,customers:db?.customers,users:db?.users,tenantId:tenant,now,rosters});
  const planned=plan({items:view.items,users:db.users,tenantId:tenant,now});
  gate();
  const [existing]=await pool.query("SELECT id,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? AND created_at>=? ORDER BY id LIMIT 20001",[tenant,TYPE,from+' 00:00:00']);
  if(!Array.isArray(existing)||existing.length>20000||existing.some(x=>Number(x.tenant_id)!==tenant||typeof x.id!=='string'))throw Error('CALLBACK_NOTIFICATION_EVIDENCE_UNAVAILABLE');
  const seen=new Set(existing.map(x=>x.id)),pending=planned.filter(n=>!seen.has(n.id));
  let created=0,held=0;const batch=pending.slice(0,Math.max(1,Math.min(20,Number.isInteger(limit)?limit:20)));
  for(const candidate of batch){
   gate();
   try{
    const added=await Events.transaction(pool,canWrite,async tx=>{
     const [current]=await tx.query(select+' AND id=? LIMIT 1 FOR UPDATE',[tenant,candidate.accountId]);if(!Array.isArray(current)||current.length!==1)return false;
     const [freshSchedules]=await tx.query(rosterSql,[tenant,'callback_roster_360']);
     const fresh=getDb(),latest=F.build({rows:current,customers:fresh?.customers,users:fresh?.users,tenantId:tenant,now:clock(),rosters:C.rosterIndex(freshSchedules,tenant)});
     const n=plan({items:latest.items,users:fresh.users,tenantId:tenant,now:clock()}).find(n=>n.id===candidate.id);if(!n)return false;
     const [prior]=await tx.query('SELECT id,tenant_id,meta_json FROM sbc_activities WHERE tenant_id=? AND id=? AND activity_type=? LIMIT 1 FOR UPDATE',[tenant,n.id,TYPE]);
     if(prior.length){const p=typeof prior[0].meta_json==='string'?JSON.parse(prior[0].meta_json):prior[0].meta_json;if(prior.length!==1||Number(prior[0].tenant_id)!==tenant||p?.id!==n.id||noticeKey(p)!==n.id)throw Error('CALLBACK_NOTICE_CONFLICT');return false;}
     const {businessName,message,...meta}=n; // no prospect name, number or conversation in background activity payload
     const [saved]=await tx.query('INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id) VALUES (?,?,?,?,UTC_TIMESTAMP(),?)',[n.id,TYPE,'Internal callback review · '+n.kind,JSON.stringify(meta),tenant]);
     if(saved?.affectedRows!==1)throw Error('CALLBACK_NOTICE_NOT_DURABLE');
     const [confirmed]=await tx.query('SELECT id,tenant_id,meta_json FROM sbc_activities WHERE tenant_id=? AND id=? AND activity_type=? LIMIT 1 FOR UPDATE',[tenant,n.id,TYPE]);
     const persisted=confirmed?.length===1&&(typeof confirmed[0].meta_json==='string'?JSON.parse(confirmed[0].meta_json):confirmed[0].meta_json);
     if(!persisted||Number(confirmed[0].tenant_id)!==tenant||persisted.id!==n.id||noticeKey(persisted)!==n.id||persisted.contactSent!==false)throw Error('CALLBACK_NOTICE_NOT_DURABLE');
     return true;
    });
    if(added)created++;
   }catch(e){if(e?.message==='AUTONOMY_WRITER_CLOSED')throw e;held++;}
  }
  gate();lastScan=now;
  return {created,eligible:planned.length,held,remaining:Math.max(0,pending.length-batch.length)+held,externalCalls:0};
 };
}
module.exports={plan,actorView,receiptView,createSweep,noticeKey,TYPE};
