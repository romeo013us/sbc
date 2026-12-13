'use strict';
const {phone}=require('./sbc-call-command-voice-preflight-v2.cjs');
const {safeUrl}=require('./sbc-public-probe-safe.cjs');
function required(t){return t?.phoneResearchHandoff===true;}
function validate(input,stamp){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['outcome','phone','sourceUrl','checkedDate','notes'].includes(k)))throw Error('Enter the research result before completing this assignment.');
 const {outcome}=input;if(!['FOUND','NOT_FOUND','CONFLICT'].includes(outcome))throw Error('Select a research outcome.');
 const raw=typeof input.phone==='string'?input.phone.trim():'';
 const normalized=raw?phone(raw):'';
 if(outcome==='FOUND'&&!normalized)throw Error('Enter a valid public business phone number.');
 if(outcome!=='FOUND'&&raw)throw Error('Leave the phone field empty for unresolved or conflicting results; explain in notes.');
 const url=typeof input.sourceUrl==='string'&&input.sourceUrl.length<=1000?safeUrl(input.sourceUrl.trim()):null;
 if(!url||url.hash||url.username||url.password)throw Error('Enter the actual public HTTP(S) research source URL.');
 const day=input.checkedDate,at=new Date(stamp);
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||!Number.isFinite(+at))throw Error('Enter a valid date checked.');
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(at).map(p=>[p.type,p.value]));
 if(day>parts.year+'-'+parts.month+'-'+parts.day)throw Error('Research date cannot be in the future.');
 const notes=typeof input.notes==='string'?input.notes.trim():'';
 if(!notes||notes.length>1000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(notes))throw Error('Enter a brief explanation of the business/location match or research exception (1–1000 characters).');
 return {outcome,phone:normalized,sourceUrl:url.href,checkedDate:day,notes,ownerReviewRequired:true,contactAuthorized:false};
}
module.exports={required,validate};
