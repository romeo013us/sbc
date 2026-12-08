'use strict';
// Owner-attested recovery navigation, not reconstructed assessment evidence.
const KEYS=Object.freeze(['day3-barber','day3-auto','day3-restaurant']);
const fail=(code,status=422)=>{throw Object.assign(Error(code),{status});};
function get(s,tenant,userId){return (Array.isArray(s.amRecoveryCheckpoints)?s.amRecoveryCheckpoints:[]).find(r=>r.tenantId===tenant&&r.userId===String(userId))||null;}
function assign(s,{tenant,userId,ownerId,key,reference,reportedMinutes=null,at=new Date().toISOString()}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!userId||!ownerId)fail('RECOVERY_IDENTITY_INVALID',403);
 if(!KEYS.includes(key))fail('RECOVERY_CHECKPOINT_INVALID');
 if(typeof reference!=='string'||reference.trim().length<20||reference.length>500)fail('RECOVERY_EVIDENCE_REQUIRED');
 if(reportedMinutes!==null&&(!Number.isSafeInteger(reportedMinutes)||reportedMinutes<0||reportedMinutes>1440))fail('RECOVERY_MINUTES_INVALID');
 const existing=get(s,tenant,userId);
 if(existing){if(existing.key===key&&existing.reference===reference.trim()&&existing.reportedMinutes===reportedMinutes)return existing;fail('RECOVERY_ALREADY_ASSIGNED',409);}
 const row={tenantId:tenant,userId:String(userId),ownerId:String(ownerId),key,reference:reference.trim(),reportedMinutes,assignedAt:at,result:null,sessions:[]};
 s.amRecoveryCheckpoints=[...(s.amRecoveryCheckpoints||[]),row];return row;
}
function publicRecord(r){return r?{key:r.key,reportedMinutes:r.reportedMinutes,assignedAt:r.assignedAt,result:r.result,certificationCredit:false,payrollCredit:false}:null;}
function practice(s,ctx,input,simulator,personas){
 const row=get(s,ctx.tenant,ctx.user.id);
 if(ctx.user.role!=='account_manager'||!row||row.key!==input.key)fail('RECOVERY_PRACTICE_DENIED',403);
 if(row.result?.passed)fail('RECOVERY_PRACTICE_COMPLETE',409);
 const isolated={...ctx,s:{amGuidedKimSessions:row.sessions||[]}};
 const persona=personas[row.key];if(!persona)fail('RECOVERY_PERSONA_INVALID');
 let simulation;
 if(input.action==='start')simulation=simulator.resumeOrStart(isolated,persona);
 else if(input.action==='restart')simulation=simulator.start(isolated,persona);
 else if(input.action==='act')simulation=simulator.act(isolated,input.sessionId,input);
 else fail('RECOVERY_ACTION_INVALID');
 if(simulation.personaId!==persona)fail('RECOVERY_PERSONA_INVALID');
 row.sessions=isolated.s.amGuidedKimSessions;
 if(simulation.result)row.result={score:simulation.result.score,passed:simulation.result.passed===true,details:[],at:new Date().toISOString(),certificationCredit:false};
 return {simulation,result:simulation.result?row.result:null,recovery:publicRecord(row)};
}
module.exports={KEYS,get,assign,publicRecord,practice};
