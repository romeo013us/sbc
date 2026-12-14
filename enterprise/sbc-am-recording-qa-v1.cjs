'use strict';
// Consent evidence only. No recording API, media storage, or audio transport.
const VERSION='SBC_QA_DISCLOSURE_V1';
const DISCLOSURE='May SBC record this call for training and quality assurance? You may decline or withdraw permission at any time, and we can continue without recording.';
const fields=['rapport','discovery','listening','solution','pricing','nextStep'];
function scope(attempt,actor,tenantId){
 const t=Number(tenantId);
 if(!Number.isSafeInteger(t)||t<1||Number(attempt?.tenantId)!==t||Number(actor?.tenantId??actor?.tenant_id)!==t||!actor?.id||actor.active===false)throw Error('QA_SCOPE_DENIED');
}
function time(now){const d=new Date(now);if(!Number.isFinite(+d))throw Error('QA_TIME_INVALID');return d.toISOString();}
function transition({attempt,actor,tenantId,body,now}){
 scope(attempt,actor,tenantId);
 if(!['owner','account_manager'].includes(actor.role)||String(actor.id)!==String(attempt.actorId))throw Error('QA_ACTOR_DENIED');
 const at=time(now),answered=Date.parse(attempt.answeredAt||'');
 if(attempt.status!=='DIALING'||!Number.isFinite(answered)||answered>Date.parse(at)||!/^CA[a-f0-9]{32}$/i.test(attempt.childCallSid||''))throw Error('QA_ANSWERED_CALL_REQUIRED');
 const prev=attempt.recordingQa;
 const action=body?.action;
 if(!['consent','decline','withdraw'].includes(action))throw Error('QA_ACTION_INVALID');
 if(Object.keys(body).some(k=>!['action','allPartiesAgreed','disclosureVersion'].includes(k)))throw Error('QA_BODY_INVALID');
 if(prev&&['DECLINED','WITHDRAWN'].includes(prev.state)){
  if(action==='withdraw'&&prev.state==='WITHDRAWN'||action==='decline'&&prev.state==='DECLINED')return prev;
  throw Error('QA_CONSENT_TERMINAL');
 }
 if(action==='withdraw'&&prev?.state!=='CONSENT_REPORTED')throw Error('QA_CONSENT_REQUIRED');
 if(action==='consent'){
  if(body.allPartiesAgreed!==true||body.disclosureVersion!==VERSION)throw Error('QA_ALL_PARTIES_REQUIRED');
  if(prev?.state==='CONSENT_REPORTED')return prev;
 }
 if(action==='decline'&&prev?.state==='CONSENT_REPORTED')throw Error('QA_USE_WITHDRAW');
 return {state:action==='consent'?'CONSENT_REPORTED':action==='decline'?'DECLINED':'WITHDRAWN',disclosureVersion:VERSION,
  actorId:String(actor.id),updatedAt:at,consentReportedAt:action==='consent'?at:prev?.consentReportedAt||null,
  source:'AGENT_ATTESTATION_NOT_INDEPENDENT_PROOF',recordingStarted:false,audioAvailable:false};
}
function review({attempt,actor,tenantId,body,now}){
 scope(attempt,actor,tenantId);
 if(actor.role!=='owner'||attempt.status!=='COMPLETED')throw Error('QA_OWNER_COMPLETED_REQUIRED');
 if(body?.basis!=='DEBRIEF'||!body.scores||Object.keys(body.scores).length!==fields.length||fields.some(f=>![0,1,2].includes(body.scores[f])))throw Error('QA_REVIEW_INVALID');
 const note=typeof body.note==='string'?body.note.trim():'';
 if(note.length<1||note.length>1000||Object.keys(body).some(k=>!['basis','scores','note'].includes(k)))throw Error('QA_NOTE_INVALID');
 return {basis:'DEBRIEF',scores:Object.fromEntries(fields.map(f=>[f,body.scores[f]])),score:Math.round(fields.reduce((s,f)=>s+body.scores[f],0)*100/12),note,reviewerId:String(actor.id),reviewedAt:time(now),audioReviewed:false,automaticPersonnelAction:false};
}
module.exports={VERSION,DISCLOSURE,fields,transition,review};
