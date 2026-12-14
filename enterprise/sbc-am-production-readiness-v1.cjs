'use strict';
const Shift=require('./sbc-shift-time.cjs');
const Voice=require('./sbc-call-command-voice-preflight-v2.cjs');
const tenantOf=u=>Number(u?.tenantId??u?.tenant_id);
const iso=v=>Date.parse(v||'');
function assess({tenantId,now=Date.now(),staff,accounts,calls,shifts,academy,writerReady,automationEnabled,refillScope,phone,followupStatus}){
 const t=Number(tenantId);
 if(!Number.isSafeInteger(t)||t<1||!Number.isFinite(now)||![staff,accounts,calls,shifts,refillScope].every(Array.isArray)||accounts.length>5000||calls.length>5000)throw Error('READINESS_COVERAGE_UNVERIFIED');
 const people=new Map(),seen=new Set(),callIds=new Set();
 for(const u of staff){if(tenantOf(u)!==t||u.role!=='account_manager'||u.active===false)continue;const id=String(u.id||'');if(!id||people.has(id))throw Error('READINESS_STAFF_AMBIGUOUS');people.set(id,u);}
 const rows=new Map([...people.keys()].map(id=>[id,[]]));
 let unassigned=0,otherOwner=0;
 for(const r of accounts){const id=String(r?.id||'');if(!id||seen.has(id)||Number(r.tenant_id)!==t)throw Error('READINESS_CRM_SCOPE');seen.add(id);const m=String(r.assigned_to||'');if(!m)unassigned++;else if(rows.has(m))rows.get(m).push(r);else otherOwner++;}
 const grouped=new Map([...people.keys()].map(id=>[id,[]]));
 for(const c of calls){if(!c?.id||callIds.has(c.id)||Number(c.tenantId)!==t)throw Error('READINESS_CALL_SCOPE');callIds.add(c.id);if(grouped.has(String(c.actorId)))grouped.get(String(c.actorId)).push(c);}
 const managers=[];
 for(const [id,u] of people){
  const assigned=rows.get(id),owned=Shift.scope(shifts,staff,u,t),recent=grouped.get(id);
  const connected=recent.filter(c=>c.status==='COMPLETED'&&c.providerStatus==='completed'&&/^CA[a-f0-9]{32}$/i.test(c.childCallSid||'')&&Number.isFinite(iso(c.answeredAt))&&iso(c.answeredAt)<=iso(c.endedAt)&&iso(c.endedAt)<=now&&iso(c.endedAt)>=now-7*86400000).length;
  const verifiedShift=(owned||[]).some(s=>Number.isFinite(iso(s.clockOut))&&iso(s.clockOut)<=now&&iso(s.clockOut)>=now-7*86400000&&Shift.summarize(s,now,true).flags.length===0&&Shift.summarize(s,now,true).paidMinutes>0);
  managers.push({managerId:id,name:String(u.name||u.username||id),academy:academy?.[id]===true?'PASS':academy?.[id]===false?'BLOCKED':'UNVERIFIED',assigned:assigned.length,phonesRecorded:assigned.filter(r=>Voice.phone(r.phone)).length,calling:connected?'EVIDENCE_FOUND':'UNVERIFIED',recentConnected:connected,timekeeping:verifiedShift?'EVIDENCE_FOUND':'UNVERIFIED',refill:writerReady===true&&automationEnabled===true&&refillScope.includes(t+':'+id)?'CONFIGURED':'BLOCKED'});
 }
 const checks=[
  {id:'writer',status:writerReady===true?'PASS':'BLOCKED',detail:'Current database writer and recovery gate.'},
  {id:'automation',status:automationEnabled===true?'CONFIGURED':'BLOCKED',detail:'Master automation switch; no cycle execution inferred.'},
  {id:'phone',status:phone?.status==='CONFIGURATION_READY'&&phone.databaseReady===true&&phone.loggingReady===true&&phone.sdkReady===true?'CONFIGURED':phone?'BLOCKED':'UNVERIFIED',detail:'Configuration only; live provider connectivity is not certified.'},
  {id:'followups',status:followupStatus==='AVAILABLE'?'EVIDENCE_FOUND':'UNVERIFIED',detail:'Read-side commitment projection only; no automatic outreach or scheduled worker.'},
  {id:'recording',status:'BLOCKED',detail:'Consent and human debrief only. Audio recording and playback remain disabled.'},
  {id:'revenue',status:'UNVERIFIED',detail:'Reconciled collected-sales credits and Square payment verification not tested by this audit.'},
  {id:'release',status:'UNVERIFIED',detail:'Browser acceptance, deployed identity and full release verification require independent evidence.'}
 ];
 return {schema:'SBC_AM_PRODUCTION_READINESS_V1',observedAt:new Date(now).toISOString(),status:checks.some(c=>c.status==='BLOCKED')||managers.some(m=>m.academy==='BLOCKED'||m.refill==='BLOCKED')?'BLOCKED':'REVIEW_REQUIRED',managers,checks,accounts:{total:accounts.length,unassigned,otherOwner},score:null,productionReady:false,recordingEnabled:false,callingAuthorized:false,writes:0,readOnly:true,aiCostCents:0};
}
module.exports={assess};
