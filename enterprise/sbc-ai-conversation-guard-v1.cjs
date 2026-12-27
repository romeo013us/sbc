'use strict';
const VERSION='1.0.0';
const MAX_RESPONSE_CHARS=12000;
const MONEY=/(?:\$\s?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\b\d+(?:[.,]\d{2})?\s?(?:USD|dólares|dolares)\b)/gi;
const PROMISE_OR_URGENCY=/\b(guarantee(?:d|s)?|guaranteed results?|double your leads?|triple your sales?|100% results?|risk[- ]free|limited[- ]time offer|offer expires today|act now|last chance|solo por hoy|oferta termina hoy|resultados garantizados|garantizamos|duplicar(?:ás|as)? tus clientes|duplica tus ventas|sin riesgo)\b/i;
const UNSUPPORTED_PARTNERSHIP=/\b(official partner of|our exclusive partnership with|we are a certified partner of|socio oficial de|alianza exclusiva con|somos partners? certificados de)\b/i;
function normalizeMoney(value){return String(value||'').replace(/\s/g,'').replace(/,/g,'').replace(/USD|dólares|dolares/gi,'').replace(/,/g,'.').toLowerCase();}
function verifiedEvidenceText(evidence){
 return (Array.isArray(evidence)?evidence:[]).filter(item=>item&&item.verified===true&&typeof item.content==='string').map(item=>item.content).join('\n');
}
function safeFallback(language,reason){
 const text=language==='es'
  ?'Quiero asegurarme de darte información correcta. ¿Me confirmas qué necesitas y qué resultado buscas? Puedo verificar el alcance y el precio antes de recomendarte algo.'
  :'I want to make sure I give you accurate information. Could you clarify what you need and the result you want? I can verify the scope and price before recommending anything.';
 return Object.freeze({accepted:false,reason:reason||'response_requires_review',text,deliveryAuthorized:false});
}
function validateAssistantResponse(input={}){
 const text=typeof input.text==='string'?input.text.trim():'';
 if(!text||text.length>MAX_RESPONSE_CHARS||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)){
  return Object.freeze({accepted:false,reason:'invalid_response',text:'',deliveryAuthorized:false,evidenceIds:Object.freeze([])});
 }
 if(PROMISE_OR_URGENCY.test(text))return Object.freeze({accepted:false,reason:'prohibited_promise_or_urgency',text:'',deliveryAuthorized:false,evidenceIds:Object.freeze([])});
 if(UNSUPPORTED_PARTNERSHIP.test(text))return Object.freeze({accepted:false,reason:'unsupported_partnership_claim',text:'',deliveryAuthorized:false,evidenceIds:Object.freeze([])});
 const evidence=Array.isArray(input.evidence)?input.evidence.filter(item=>item&&item.verified===true&&typeof item.content==='string'):[];
 const evidenceText=verifiedEvidenceText(evidence);
 const prices=text.match(MONEY)||[];
 for(const price of prices){
  const normalized=normalizeMoney(price);
  const evidencePrices=(evidenceText.match(MONEY)||[]).map(normalizeMoney);
  if(!evidencePrices.includes(normalized))return Object.freeze({accepted:false,reason:'unsupported_price_claim',text:'',deliveryAuthorized:false,evidenceIds:Object.freeze([])});
 }
 return Object.freeze({accepted:true,reason:null,text,deliveryAuthorized:false,evidenceIds:Object.freeze(evidence.filter(item=>typeof item.id==='string'&&item.id).map(item=>item.id).slice(0,20))});
}
module.exports=Object.freeze({VERSION,MAX_RESPONSE_CHARS,validateAssistantResponse,safeFallback});
