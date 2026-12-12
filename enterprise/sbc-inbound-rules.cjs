'use strict';
const {createHash}=require('node:crypto');
const {scoped}=require('./sbc-native-briefing.cjs');
const {isSuppressed}=require('./sbc-call-command-live-v3.cjs');
const {isQaCustomer}=require('./sbc-revenue-reporting-truth-v66142.cjs');
const clean=v=>String(v??'').trim().toLowerCase();
const emailOf=v=>{
 const s=clean(v),address=/^[^<>]*<([^<>]+)>$/.exec(s)?.[1]||s;
 return /^[^\s@<>]+@[^\s@<>]+[.][^\s@<>]+$/.test(address)?address:'';
};
const phoneOf=v=>{
 const s=clean(v);
 if(!/^\+?[0-9() .-]+$/.test(s))return '';
 const d=s.replace(/\D/g,'');
 return d.length===10&&!s.startsWith('+')?'1'+d:/^[1-9]\d{7,14}$/.test(d)?d:'';
};
const digest=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
function classify(message){
 const answer=(intent,reason)=>({intent,reason,confidence:null,packageId:null,mode:'local_rules',externalCalls:0});
 const full=clean(message).normalize('NFKC').replace(/[\u2018\u2019]/g,"'");
 // Evaluate the authored portion, not our own quoted unsubscribe footer.
 const t=full.split(/(?:^|\n)\s*(?:>|on [^\n]{1,300} wrote:|----+\s*original message)/i,1)[0].replace(/\s+/g,' ').trim();
 if(/\b(unsubscribe|stopall|opt[ -]?out|remove me|take me off|do not (?:contact|text|call|email|message)|don't (?:contact|text|call|email|message)|no more (?:texts?|emails?|calls?|messages?)|no me (?:llamen?|escriban?|contacten?)|dejen? de (?:llamarme|escribirme)|baja)\b/.test(t)||
   /\bstop\b/.test(t)||/^(?:end|cancel|quit|revoke|optout|parar|salir)[.!\s]*$/.test(t))return answer('OPT_OUT','stop request');
 if(!t)return answer('UNCLEAR','no new reply');
 if(/\b(no thanks|no thank you|not interested|no me interesa|no gracias)\b/.test(t))return answer('REJECTION','declined');
 if(/\b(discount|negotiate|cheaper|payment plan|counteroffer|descuento|rebaja|plan de pagos)\b/.test(t))return answer('NEGOTIATION','terms need owner review');
 if(/\b(price|pricing|costs?|how much|quote|precio|cu[aá]nto cuesta|cotizaci[oó]n)\b/.test(t))return answer('PRICING_QUESTION','pricing question');
 if(/\b(not|never|cannot|can't|don't|won't|already paid|no quiero|ya pagu[eé])\b/.test(t))return answer('UNCLEAR','verify context');
 if(/\b(call me|call back|callback|can we talk|ll[aá]mame|pueden llamarme)\b/.test(t))return answer('CALLBACK_REQUEST','callback review');
 if(/\b(ready to (?:buy|start|pay|proceed)|i want to (?:buy|purchase|pay)|sign me up|send (?:me )?(?:the |a )?(?:payment |checkout )?link|quiero (?:comprar|pagar|empezar))\b/.test(t))return answer('PURCHASE_INTENT','confirm scope before checkout');
 return t.includes('?')?answer('GENERAL_QUESTION','question'):answer('UNCLEAR','review reply');
}
const routes=Object.freeze({
 PURCHASE_INTENT:['Purchase review','Confirm the requested service and current terms before preparing checkout.','High'],
 NEGOTIATION:['Owner Approval','Review the requested change in price or terms.','High'],
 CALLBACK_REQUEST:['Sales Callback','Review the callback request, account ownership and current permissions.','High'],
 PRICING_QUESTION:['Inbound Sales Review','Verify scope and current pricing before replying.','Normal'],
 GENERAL_QUESTION:['Inbound Sales Review','Check the customer question and prepare a response.','Normal'],
 UNCLEAR:['Inbound Sales Review','Review the original message before deciding the next step.','Normal']
});
function plan({db,tenant,leadId,email,phone,channel,externalId,text}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!['sms','email'].includes(channel)||!Array.isArray(db?.customers))throw Error('INBOUND_SCOPE_REQUIRED');
 const get=channel==='sms'?phoneOf:emailOf,source=get(channel==='sms'?phone:email);
 const matches=source?db.customers.filter(c=>scoped(c,tenant)&&get(channel==='sms'?c.phone:c.email)===source):[];
 if(matches.length!==1||!matches[0].id||(leadId&&String(leadId)!==String(matches[0].id)))return null;
 const c=matches[0];
 if(db.customers.filter(x=>scoped(x,tenant)&&x.id===c.id).length!==1||isQaCustomer(c)||c.test||c.isTestRecord||c._recoveryProjection)return null;
 const classification=classify(text),intent=classification.intent;
 const key=digest([tenant,channel,c.id,externalId?'event':'body',String(externalId||text)]);
 const blocked=isSuppressed(c,c)||c.smsOptOut===true||c.sbcSmsOptOut===true||c.emailOptOut===true;
 let action='REVIEW_QUEUE',task=null;
 if(intent==='OPT_OUT')action='SUPPRESS';
 else if(blocked)action='SUPPRESSED_REVIEW';
 else if(intent==='REJECTION')action='CLOSE';
 else{
  const [type,notes,priority]=routes[intent];
  const reps=(db.users||[]).filter(u=>scoped(u,tenant)&&u.active!==false&&u.id&&u.id===c.assignedTo&&['caller','account_manager'].includes(u.role));
  const assignee=intent==='CALLBACK_REQUEST'&&reps.length===1?reps[0]:null;
  if(intent==='PURCHASE_INTENT'||intent==='NEGOTIATION')action='OWNER_APPROVAL';
  if(assignee)action='CALLBACK_QUEUE';
  task={id:'reply_'+key,tenantId:tenant,customerId:c.id,customerName:String(c.businessName||c.contactName||'').slice(0,180),
   type,title:type+' · '+String(c.businessName||c.contactName||c.id).slice(0,160),status:'Open',priority,notes,
   assignedTo:assignee?.id||'',assignedToName:assignee?.name||'Owner',contactAuthorized:false,createdBy:'revenue-supervisor'};
 }
 return {c,key,signature:digest([text]),classification,action,task};
}
module.exports={classify,plan};
