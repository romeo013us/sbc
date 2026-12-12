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
 // Reused provider identifiers cannot prevent a valid stop request.
 const key=digest([tenant,channel,c.id,...(intent==='OPT_OUT'?['stop',text]:[]),externalId?'event':'body',String(externalId||text)]);
 const blocked=isSuppressed(c,c)||c.smsOptOut===true||c.sbcSmsOptOut===true||c.emailOptOut===true;
 let action='REVIEW_QUEUE',task=null;
 if(intent==='OPT_OUT')action='SUPPRESS';
 else if(blocked)action='SUPPRESSED_REVIEW';
 else if(intent==='REJECTION')action='CLOSE';
 else{
  const [type,notes,priority]=routes[intent];
  const reps=(db.users||[]).filter(u=>u?.id&&u.id===c.assignedTo);
  if(reps.length===1&&(!scoped(reps[0],tenant)||reps[0].active===false||!['caller','account_manager'].includes(reps[0].role)||
   (reps[0].expiresAt&&!(Date.parse(reps[0].expiresAt)>Date.now()))))reps.length=0;
  const assignee=intent==='CALLBACK_REQUEST'&&reps.length===1?reps[0]:null;
  if(intent==='PURCHASE_INTENT'||intent==='NEGOTIATION')action='OWNER_APPROVAL';
  if(assignee)action='CALLBACK_QUEUE';
  task={id:'reply_'+key,tenantId:tenant,customerId:c.id,customerName:String(c.businessName||c.contactName||'').slice(0,180),
   type,title:type+' · '+String(c.businessName||c.contactName||c.id).slice(0,160),status:'Open',priority,notes,
   assignedTo:assignee?.id||'',assignedToName:assignee?.name||'Owner',contactAuthorized:false,createdBy:'revenue-supervisor'};
 }
 return {c,key,signature:digest([text]),classification,action,task};
}
// The signed SMS adapter returns empty XML, so an unlinked sender needs a
// visible owner hold. Do not infer an account, expose a message or grant consent.
function unmatchedSms({tenant,externalId,text,at}){
 const stop=classify(text).intent==='OPT_OUT';
 const key=digest([tenant,'sms','unmatched',externalId,stop]),signature=digest([text]);
 const ref=/^(SM|MM)[0-9a-f]{32}$/i.test(externalId)?' Twilio reference '+externalId+'.':'';
 const task={id:'reply_'+key,tenantId:tenant,customerId:'',assignedTo:'',assignedToName:'Owner',contactAuthorized:false,
   type:'Unmatched SMS',status:'Open',priority:stop?'High':'Normal',title:stop?'Review unmatched SMS opt-out':'Identify unmatched SMS sender',
   notes:'Check the signed inbound SMS in Twilio and verify a unique account before taking action. Do not contact the sender.'+ref,
   createdBy:'revenue-supervisor',inboundSignature:signature,createdAt:at,updatedAt:at,dueAt:at};
 return {task,key,signature,stop};
}
// Verify the receipt and the actual result in the same read of the committed
// workspace. Never treat the in-memory task or a successful HTTP call as proof.
async function verify(pool,{tenant,customerId,key,signature,action,task,receipt=true,smsId}){
 if(!pool||!Number.isSafeInteger(tenant)||tenant<1||!key||!signature||!action)return false;
 if(!customerId&&(customerId!==''||receipt||action!=='UNMATCHED'||task?.type!=='Unmatched SMS'))return false;
 const checks=[],params=[];
 function contains(path,record){
  checks.push("JSON_CONTAINS(w.payload,?,'$."+path+"')=1");
  params.push(JSON.stringify(record));
 }
 const fields=receipt?{sbcInboundKey:key,sbcInboundSignature:signature,sbcInboundAction:action}:{};
 if(action==='SUPPRESS'){
  Object.assign(fields,{salesSuppressed:true,doNotContact:true});
  checks.push("EXISTS (SELECT 1 FROM sbc_customers WHERE tenant_id=? AND BINARY id=? AND status='Do Not Contact')");
  params.push(tenant,customerId);
 }
 if(Object.keys(fields).length)contains('callRoutingStateV1.customers',{tenantId:tenant,id:String(customerId),fields});
 if(task){
  if(task.id!=='reply_'+key||task.inboundSignature!==signature||task.customerId!==customerId||
     !scoped(task,tenant)||task.createdBy!=='revenue-supervisor'||task.contactAuthorized!==false)return false;
  contains('tasks',{id:task.id,tenantId:tenant,customerId,inboundSignature:signature,contactAuthorized:false,
   createdBy:'revenue-supervisor',assignedTo:task.assignedTo,type:task.type});
 }
 if(smsId)contains('customerMessages',{id:smsId,tenantId:tenant,customerId,channel:'sms',direction:'inbound'});
 if(!checks.length)return false;
 const [rows]=await pool.query("SELECT ("+checks.join(' AND ')+") AS verified FROM sbc_workspace w WHERE w.id=1 LIMIT 2",params);
 return rows.length===1&&Number(rows[0].verified)===1;
}
function httpError(res,err){
 if(err?.message==='INBOUND_MESSAGE_REQUIRED')return res.status(400).json({ok:false,error:err.message});
 return res.status(503).json({ok:false,error:'INBOUND_PROCESSING_UNVERIFIED'});
}
module.exports={classify,plan,verify,httpError,unmatchedSms};
