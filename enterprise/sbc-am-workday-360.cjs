'use strict';
// Account-level coaching evidence, not a call count, sales ledger or personnel score.
const ISSUES=Object.freeze({BAD_NUMBER:'Bad or wrong phone',MISSING_CONTACT:'Missing contact',INCORRECT_BUSINESS:'Incorrect business or industry',SOURCE_CONFLICT:'Conflicting public information',LANGUAGE_REVIEW:'Language evidence needed',CLOSED_BUSINESS:'Possibly closed business'});
function researchInput(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['customerId','issue','note'].includes(k))||typeof b.customerId!=='string'||! /^[A-Za-z0-9_.:-]{1,80}$/.test(b.customerId)||!Object.hasOwn(ISSUES,b.issue)||typeof b.note!=='string')throw Error('RESEARCH_REQUEST_INVALID');
 const note=b.note.trim();if(note.length<12||note.length>1000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(note))throw Error('RESEARCH_REQUEST_INVALID');
 return {customerId:b.customerId,issue:b.issue,note};
}
function project(accounts,day){
 if(!Array.isArray(accounts)||accounts.length>500||!/^\d{4}-\d{2}-\d{2}$/.test(day)||new Set(accounts.map(a=>String(a.id))).size!==accounts.length)throw Error('WORKDAY_SCOPE_INVALID');
 const p={day,assigned:accounts.length,ready:0,held:0,research:0,spanish:0,restricted:0,workedToday:0,calledToday:0,conversationsReported:0,historyComplete:true,attempts:null,quotes:null,collectedCents:null,contactAuthorized:false,reasons:{}};
 for(const a of accounts){
  const reason=a.callQueueReason||'UNKNOWN';
  if(a.doNotContact||reason==='CONTACT_RESTRICTED'){p.restricted++;p.held++;}
  else if(a.callQueueEligible===true&&['READY','FOLLOWUP_DUE'].includes(reason))p.ready++;
  else{p.held++;if(['LANGUAGE_REVIEW','PHONE_RESEARCH_REQUIRED','RESEARCH_UNVERIFIED'].includes(reason))p.research++;if(reason==='SPANISH_HANDOFF')p.spanish++;}
  p.reasons[reason]=(p.reasons[reason]||0)+1;
  const e=a.activity;if(e?.complete!==true)p.historyComplete=false;
  if(e?.last?.day===day&&e.last.byAssignedManager===true){p.workedToday++;if(e.last.source==='manager'&&e.last.outcome==='Spoke with business')p.conversationsReported++;}
  if(e?.lastCall?.day===day&&e.lastCall.byAssignedManager===true)p.calledToday++;
 }
 return p;
}
module.exports={ISSUES,researchInput,project};
