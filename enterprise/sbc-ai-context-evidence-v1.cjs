'use strict';
const crypto=require('node:crypto');
const validId=v=>typeof v==='string'&&v.trim().length>0&&v.length<=200;
function canonical(value){
 if(value===null||typeof value==='string'||typeof value==='boolean')return JSON.stringify(value);
 if(typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype)throw Error('CONTEXT_EVIDENCE_VALUE_INVALID');
 const keys=Object.keys(value).sort();
 return '{'+keys.map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
}
function createContextEvidenceAuthority({secret,now=()=>Date.now(),maxAgeMs=86400000}={}){
 if(typeof secret!=='string'||secret.length<32)throw Error('CONTEXT_EVIDENCE_SECRET_REQUIRED');
 if(typeof now!=='function'||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<1000||maxAgeMs>604800000)throw Error('CONTEXT_EVIDENCE_CLOCK_INVALID');
 const sign=payload=>crypto.createHmac('sha256',secret).update(canonical(payload)).digest('hex');
 function issue({tenantId,subjectId,sourceRef,sourceType,value}={}){
  if(!Number.isSafeInteger(tenantId)||tenantId<1||!validId(subjectId)||!validId(sourceRef)||!validId(sourceType)||value===undefined)
   throw Error('CONTEXT_EVIDENCE_SCOPE_REQUIRED');
  const payload={schema:'SBC_AI_CONTEXT_EVIDENCE_V1',tenantId,subjectId,sourceRef,sourceType,issuedAt:new Date(now()).toISOString(),value};
  const serialized=canonical(payload);if(Buffer.byteLength(serialized)>32768)throw Error('CONTEXT_EVIDENCE_TOO_LARGE');
  return Object.freeze({payload,signature:sign(payload)});
 }
 function verify(envelope,expected={}){
  const p=envelope?.payload;
  if(!p||p.schema!=='SBC_AI_CONTEXT_EVIDENCE_V1'||typeof envelope.signature!=='string')return {valid:false,reason:'EVIDENCE_SHAPE_INVALID'};
  let expectedSignature;try{expectedSignature=sign(p);canonical(p);}catch{return {valid:false,reason:'EVIDENCE_PAYLOAD_INVALID'};}
  const a=Buffer.from(envelope.signature,'hex'),b=Buffer.from(expectedSignature,'hex');
  if(a.length!==b.length||!a.length||!crypto.timingSafeEqual(a,b))return {valid:false,reason:'EVIDENCE_SIGNATURE_INVALID'};
  const issued=Date.parse(p.issuedAt),age=now()-issued;
  if(!Number.isFinite(issued)||age<0||age>maxAgeMs)return {valid:false,reason:'EVIDENCE_EXPIRED'};
  if(!Number.isSafeInteger(p.tenantId)||p.tenantId<1||!validId(p.subjectId)||!validId(p.sourceRef)||!validId(p.sourceType)||p.value===undefined)
   return {valid:false,reason:'EVIDENCE_CLAIMS_INVALID'};
  if(expected.tenantId===undefined||expected.subjectId===undefined)return {valid:false,reason:'EXPECTED_CONTEXT_SCOPE_REQUIRED'};
  if(p.tenantId!==expected.tenantId||p.subjectId!==expected.subjectId||
    expected.sourceRef!==undefined&&p.sourceRef!==expected.sourceRef||
    expected.sourceType!==undefined&&p.sourceType!==expected.sourceType)
   return {valid:false,reason:'EVIDENCE_SCOPE_MISMATCH'};
  return {valid:true,reason:'SIGNED_CONTEXT_EVIDENCE_VALID',value:p.value,sourceRef:p.sourceRef,sourceType:p.sourceType};
 }
 return Object.freeze({issue,verify});
}
module.exports={createContextEvidenceAuthority};
