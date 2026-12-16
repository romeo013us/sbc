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
// Count distinct provider-confirmed child legs, not browser clicks or manual outcomes.
// Only assigned accounts and the authenticated actor are included; this is a lower bound.
function providerAttempts(events,{tenant,actorId,accountIds,day,now=Date.now(),complete=false}){
 const ids=new Set(accountIds),legs=new Set(),format=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
 let coverageComplete=complete===true;
 for(const e of events||[]){
  if(Number(e?.tenant_id)!==tenant)continue;
  let m;try{m=typeof e.meta_json==='string'?JSON.parse(e.meta_json):e.meta_json;}catch{coverageComplete=false;continue;}
  if(Number(m?.tenantId)!==tenant||String(m.actorId)!==actorId||!ids.has(String(m.customerId)))continue;
  if(!/^CA[a-f0-9]{32}$/i.test(String(m.childCallSid||''))||!['initiated','ringing','in-progress','completed','no-answer','busy','failed','canceled'].includes(m.providerStatus))continue;
  const at=Date.parse(m.startedAt||m.initiatedAt||'');
  if(!Number.isFinite(at)||at>now){coverageComplete=false;continue;}
  const parts=format.formatToParts(new Date(at)),d=['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
  if(d===day)legs.add(m.childCallSid.toLowerCase());
 }
 return {recordedLegs:legs.size,coverageComplete,totalAttempts:null};
}
function pipelineLane(a){
 const s=String(a.status||'').trim().toLowerCase();
 if(a.doNotContact||a.doNotCall||a.salesSuppressed||/^(?:do not call|do not contact|dnc|opt.?out|unsubscribe|lost|deleted|bad number|wrong number|not interested|not qualified|closed|duplicate)$/.test(s))return 'restricted';
 if(s==='customer')return 'customer';
 if(/^(?:proposal|proposal sent|quote sent|quoted|negotiation|decision|won|paid)$/.test(s))return 'proposal';
 if(/^(?:qualified|interested|appointment set|appointment scheduled)$/.test(s))return 'qualified';
 if(/^(?:contacted|follow up)$/.test(s))return 'discovery';
 if(/^(?:lead|prospect|new|new lead)$/.test(s)){
  if(a.activity?.last?.source==='manager'&&['Spoke with business','Follow-up requested'].includes(a.activity.last.outcome))return 'discovery';
  if(a.activity?.last)return 'attempted';
  return a.activity?.complete===true?'new':'review';
 }return 'review';
}
module.exports={ISSUES,researchInput,project,providerAttempts,pipelineLane};
