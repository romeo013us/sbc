'use strict';

/**
 * SBC V55.2 — Revenue Autopilot Supervisor
 * Manager + mechanic layer over the existing revenue engine.
 * No secrets are accepted from request bodies. Protected actions stay owner-gated.
 */
const crypto = require('crypto');

const RETRYABLE_HTTP = new Set([408,409,425,429,500,502,503,504]);
const inboundRules=require('./sbc-inbound-rules.cjs');
const {isSuppressed}=require('./sbc-call-command-live-v3.cjs');
const {scoped}=require('./sbc-native-briefing.cjs');
function clean(v,max=4000){ return String(v ?? '').replace(/\u0000/g,'').trim().slice(0,max); }
function timingEqual(a,b){
  try { const aa=Buffer.from(String(a||''),'utf8'), bb=Buffer.from(String(b||''),'utf8'); return aa.length===bb.length&&aa.length>0&&crypto.timingSafeEqual(aa,bb); } catch { return false; }
}
function verifySecret(provided,expected){ return Boolean(expected && timingEqual(provided,expected)); }

function createSupervisor({db, getDb=()=>db, verifyInbound, saveData, addActivity, audit, sendEmail, sendSms, createSquarePaymentLinkForOrder, catalog, id, now, logger=console, tenant, serialize, canWrite=()=>false, routinesAllowed=()=>false}={}){
  if(!db) throw new Error('Supervisor requires db.');
  const state = db.revenueSupervisor = db.revenueSupervisor || {version:'55.4.0',events:[],inbound:[],failures:[],provider:{},lastCycleAt:'',lastCycleResult:null};
  state.version='55.4.0'; state.events = Array.isArray(state.events)?state.events:[];
  state.inbound = Array.isArray(state.inbound)?state.inbound:[];
  state.failures = Array.isArray(state.failures)?state.failures:[];
  state.provider = state.provider && typeof state.provider==='object'?state.provider:{};

  function event(type,message,meta={}){
    const row={id:id('sup'),type,message,meta,createdAt:now()};
    state.events.unshift(row); state.events=state.events.slice(0,300);
    try{ addActivity?.('supervisor',message,{...meta,supervisor:true,type}); }catch{}
    return row;
  }
  function failure(provider,error,meta={}){
    const p=String(provider||'unknown'); const s=state.provider[p]||{failures:0,state:'CLOSED',openedUntil:0,lastError:''};
    s.failures=Number(s.failures||0)+1; s.lastError=clean(error,1000); s.lastFailureAt=now();
    const threshold=Math.max(2,Number(process.env.SBC_SUPERVISOR_CIRCUIT_THRESHOLD||3));
    const cooldown=Math.max(30000,Number(process.env.SBC_SUPERVISOR_CIRCUIT_COOLDOWN_MS||120000));
    if(s.failures>=threshold){s.state='OPEN';s.openedUntil=Date.now()+cooldown;}
    state.provider[p]=s;
    state.failures.unshift({id:id('fault'),provider:p,error:clean(error,1000),meta,createdAt:now(),state:s.state});
    state.failures=state.failures.slice(0,200);
    event('provider_fault',`${p} provider fault: ${clean(error,240)}`,{provider:p,state:s.state,failures:s.failures,...meta});
    return s;
  }
  function success(provider){ const p=String(provider||'unknown'); state.provider[p]={...(state.provider[p]||{}),failures:0,state:'CLOSED',openedUntil:0,lastSuccessAt:now()}; }
  function circuit(provider){ const s=state.provider[String(provider)]||{failures:0,state:'CLOSED',openedUntil:0}; if(s.state==='OPEN'&&Date.now()>=Number(s.openedUntil||0)){s.state='HALF_OPEN';s.halfOpenProbe=false;} return {...s,open:s.state==='OPEN'}; }

  async function withRetry(provider, fn, {attempts=3}={}){
    const cap=circuit(provider); if(cap.state==='OPEN') throw Object.assign(new Error(`${provider} circuit is open.`),{code:'CIRCUIT_OPEN',retryAfterMs:Math.max(0,cap.openedUntil-Date.now())});
    if(cap.state==='HALF_OPEN' && cap.halfOpenProbe) throw Object.assign(new Error(`${provider} half-open probe is busy.`),{code:'CIRCUIT_PROBE_BUSY'});
    if(cap.state==='HALF_OPEN'){state.provider[provider]={...(state.provider[provider]||{}),halfOpenProbe:true};}
    let last;
    for(let n=1;n<=attempts;n++){
      try{ const out=await fn(); success(provider); return out; }
      catch(e){ last=e; const status=Number(e.httpStatus||e.status||0); const retryable=!status||RETRYABLE_HTTP.has(status); if(!retryable||n===attempts) break; await new Promise(r=>setTimeout(r,Math.min(8000,250*Math.pow(2,n-1)+Math.floor(Math.random()*200)))); }
    }
    failure(provider,last?.message||last,{status:Number(last?.status||last?.httpStatus||0)});
    throw last;
  }

  async function classify(message){return inboundRules.classify(message);}

  // SBC_V6529_OPEN_READINESS: checkout requires explicit tenant provenance.
  async function createCheckoutForCustomer(c,packageId){
    if(!c||!Number.isInteger(Number(c.tenantId))||Number(c.tenantId)<=0)throw new Error('LEAD_TENANT_ASSOCIATION_REQUIRED: review this CRM record before preparing checkout.');
    const packages=Array.isArray(catalog?.packages)?catalog.packages:[];
    const chosen=packages.find(p=>p.id===packageId) || packages.find(p=>p.id===c?.sbcRevenueOfferPackageId) || packages.find(p=>p.id==='starter');
    if(!chosen) throw new Error('No approved SBC package is available for automated checkout.');
    // SBC_V6640_PAYMENT_EVIDENCE_AND_SQUARE_PREFLIGHT: reject a known-open Square circuit BEFORE changing order state.
    const sq=circuit('square');
    if(sq.state==='OPEN')throw Object.assign(new Error('square circuit is open.'),{code:'CIRCUIT_OPEN',retryAfterMs:Math.max(0,Number(sq.openedUntil||0)-Date.now())});
    if(sq.state==='HALF_OPEN'&&sq.halfOpenProbe)throw Object.assign(new Error('square half-open probe is busy.'),{code:'CIRCUIT_PROBE_BUSY'});
    let order=(db.orders||[]).find(o=>String(o.customerId)===String(c.id)&&['Pending','Quote','Checkout'].includes(String(o.status||''))&&String(o.paymentStatus||'').toLowerCase()!=='paid');
    if(!order){
      order={id:id('order'),tenantId:Number(c.tenantId),customerId:c.id,customerName:c.businessName||c.contactName||'',product:chosen.name,quantity:1,status:'Pending',cost:0,price:Number(chosen.price||0),paymentStatus:'Pending',fulfillmentStatus:'Awaiting Customer Payment',notes:'',salesRepId:c.assignedTo||'',createdAt:now(),updatedAt:now()};
      db.orders.unshift(order);
    } else { if(Number(order.tenantId)!==Number(c.tenantId))throw new Error('CHECKOUT_TENANT_MISMATCH: existing order does not match the lead tenant.'); order.product=chosen.name;order.price=Number(chosen.price||0);order.updatedAt=now(); }
    if(typeof createSquarePaymentLinkForOrder!=='function') throw new Error('Square checkout service unavailable.');
    const link=await withRetry('square',()=>createSquarePaymentLinkForOrder(order,{tenantId:Number(c.tenantId),user:{id:'revenue-supervisor',role:'system',tenantId:Number(c.tenantId)}}),{attempts:2});
    c.sbcRevenueOfferPackageId=chosen.id;c.sbcRevenueCheckoutOrderId=order.id;c.sbcRevenueCheckoutUrl=link.url||'';c.pipelineStage='Checkout';c.updatedAt=now();
    return {order,package:chosen,url:link.url};
  }

  function smsEligible(c){ return Boolean(c && (c.smsOptIn===true || c.smsConsent===true || c.twilioOptIn===true || String(c.messagingConsent||'').toLowerCase()==='granted')); }
  function demoUrlFor(c){ return String(c?.sbcRevenueDemoUrl||c?.demoUrl||c?.websiteDemoUrl||'').trim(); }
  async function sendCheckout(c, checkout, context='purchase-intent'){
    if(!checkout?.url) return {sent:false,reason:'missing_checkout_url'};
    const demo=demoUrlFor(c);
    const lines=[`Hi ${c.contactName||'there'},`,`
Absolutely — here is your secure SBC checkout link:`,checkout.url, demo?`
You can also preview your personalized SBC demo here:
${demo}`:'',`
Once payment is completed, SBC will move your order into fulfillment automatically.`,`
— Successful By Choice
Because Why Not?`].filter(Boolean).join('\n');
    if(c.email){ await withRetry('email',()=>sendEmail(c,'Your SBC checkout link',lines),{attempts:2}); return {sent:true,channel:'email'}; }
    if(c.phone && smsEligible(c)){ await withRetry('twilio',()=>sendSms(c,`SBC checkout: ${checkout.url}${demo?` | Demo: ${demo}`:''}`),{attempts:2}); return {sent:true,channel:'sms'}; }
    return {sent:false,reason:'no_eligible_delivery_channel'};
  }

  async function handleInbound({leadId,message,email,phone,channel='email',externalId='',storeSms=false}={}){
    const text=clean(message,10000);
    if(!text)throw Error('INBOUND_MESSAGE_REQUIRED');
    if(typeof serialize!=='function'||typeof verifyInbound!=='function')throw Error('INBOUND_WRITER_REQUIRED');
    return serialize(async()=>{
      // MySQL replaces the startup workspace. Bind inside the serialized turn.
      const db=getDb();
      const gate=()=>{if(!db||getDb()!==db||canWrite()!==true)throw Error('INBOUND_WRITER_REQUIRED');};
      gate();
      const plan=inboundRules.plan({tenant,db,leadId,email,phone,channel,externalId,text});
      if(!plan&&channel==='sms'&&storeSms&&externalId){
        const {task,key,signature,stop}=inboundRules.unmatchedSms({tenant,externalId,text,at:now()});
        if(!stop&&routinesAllowed()!==true)throw Error('INBOUND_ROUTINES_PAUSED');
        if(!Array.isArray(db.tasks))throw Error('INBOUND_TASKS_UNAVAILABLE');
        const matches=db.tasks.filter(t=>t?.id===task.id);
        if(matches.length>1||matches.length===1&&(!scoped(matches[0],tenant)||matches[0].customerId!==''||
           matches[0].inboundSignature!==signature||matches[0].createdBy!==task.createdBy||matches[0].contactAuthorized!==false))
            throw Error('INBOUND_TASK_CONFLICT');
        gate();
        if(!matches.length)db.tasks.unshift(task);
        try{
          const verify=()=>verifyInbound({tenant,customerId:'',key,signature,action:'UNMATCHED',task:matches[0]||task,receipt:false});
          if(!matches.length||await verify()!==true){
            gate();
            const saved=await saveData();
            gate();
            if(saved?.skipped===true||saved?.ok===false||saved?.persisted===false||await verify()!==true)throw Error();
          }
          gate();
        }catch{throw Error('INBOUND_SAVE_UNVERIFIED');}
        return {ok:true,status:'UNMATCHED',action:'OWNER_REVIEW',duplicate:matches.length===1};
      }
      if(!plan)return {ok:false,status:'UNMATCHED',action:'OWNER_REVIEW'};
      const {c,key,signature,classification,action,task}=plan;
      const conflict=()=>({ok:false,status:'EVENT_CONFLICT',action:'OWNER_REVIEW'});
      if(!Array.isArray(db.tasks))throw Error('INBOUND_TASKS_UNAVAILABLE');
      const existing=state.inbound.find(x=>x.key===key);
      const same=c.sbcInboundKey===key;
      const priorRows=db.tasks.filter(t=>t?.id==='reply_'+key),prior=priorRows[0];
      if(priorRows.length>1||existing&&existing.signature!==signature||same&&c.sbcInboundSignature!==signature||
         prior&&(!scoped(prior,tenant)||prior.customerId!==c.id||prior.createdBy!=='revenue-supervisor'||
         prior.contactAuthorized!==false||prior.inboundSignature!==signature))return conflict();
      const verify=async evidence=>{
       try{gate();if(await verifyInbound({tenant,customerId:c.id,key,signature,...evidence})!==true)throw Error();gate();}
       catch{throw Error('INBOUND_SAVE_UNVERIFIED');}
      };
      const suppressed=c.doNotContact===true&&c.salesSuppressed===true&&c.status==='Do Not Contact';
      if((same||prior)&&existing?.persisted!==false&&(action!=='SUPPRESS'||suppressed)){
        const previous=same?c.sbcInboundAction:existing?.action||'REVIEW_QUEUE';
        if(['OWNER_APPROVAL','CALLBACK_QUEUE','REVIEW_QUEUE'].includes(previous)&&!prior)throw Error('INBOUND_SAVE_UNVERIFIED');
        await verify({action:previous,task:prior,receipt:same});
        return {ok:true,duplicate:true,action:previous};
      }
      if(action!=='SUPPRESS'&&routinesAllowed()!==true)throw Error('INBOUND_ROUTINES_PAUSED');
      if(storeSms&&channel==='sms'&&!Array.isArray(db.customerMessages))throw Error('INBOUND_INBOX_UNAVAILABLE');
      const at=now(),intent=classification.intent;
      const rec=existing||{id:id('inbound'),tenantId:tenant,key,signature,externalId:String(externalId||'').slice(0,250),
        customerId:c.id,channel,message:text,intent,action,mode:'local_rules',receivedAt:at,status:'PROCESSED'};
      if(!existing){state.inbound.unshift(rec);state.inbound=state.inbound.slice(0,500);}
      rec.persisted=false;
      let savedTask=prior,smsId;
      if(action==='SUPPRESS'){
        c.status='Do Not Contact';c.salesSuppressed=true;c.doNotContact=true;
        c.salesSuppressionReason='Inbound opt-out';c.updatedAt=at;
        if(channel==='sms'){c.smsOptOut=true;c.sbcSmsOptOut=true;c.smsOptIn=false;}
      }else if(action==='CLOSE'){
        if(['new','lead','prospect','qualified','contacted'].includes(String(c.status||'').toLowerCase())){
          c.pipelineStage='Closed - Not Interested';c.updatedAt=at;
        }
      }else if(task&&!prior){
        if(action==='OWNER_APPROVAL'){c.sbcOwnerApprovalRequired=true;c.sbcOwnerApprovalReason=task.notes;c.updatedAt=at;}
        savedTask={...task,inboundSignature:signature,createdAt:at,updatedAt:at,dueAt:at};
        db.tasks.unshift(savedTask);
      }
      if(storeSms&&channel==='sms'){
        smsId='sms_'+key;
        if(!db.customerMessages.some(x=>x?.id===smsId)){
          db.customerMessages.unshift({id:smsId,tenantId:tenant,customerId:c.id,providerMessageSid:rec.externalId,
           direction:'inbound',channel:'sms',senderType:'customer',body:text,createdAt:at,receivedAt:at,status:'received'});
        }
      }
      Object.assign(c,{sbcInboundAt:at,sbcInboundKey:key,sbcInboundSignature:signature,sbcInboundAction:action});
      // Retry uncertain saves using the same task/message IDs. An acknowledged
      // write requires the routing receipt and the relevant business record.
      try{
        gate();
        const saved=await saveData();
        if(saved?.ok===false||saved?.persisted===false||saved?.skipped===true)throw Error('INBOUND_SAVE_UNVERIFIED');
        await verify({action,task:savedTask,smsId});
        rec.persisted=true;
      }catch{throw Error('INBOUND_SAVE_UNVERIFIED');}
      try{audit?.({id:'system',name:'Revenue Supervisor',role:'system'},'inbound_revenue_routing',
       'Inbound reply routed by local rules',{tenantId:tenant,intent,action});}catch{}
      return {ok:true,record:{id:rec.id,intent:rec.intent,action},classification,customerId:c.id};
    });
  }

  async function providerHealth(){
    const checks=[];
    checks.push({provider:'openai',configured:Boolean(process.env.OPENAI_API_KEY)});
    checks.push({provider:'square',configured:Boolean(process.env.SQUARE_ACCESS_TOKEN&&process.env.SQUARE_LOCATION_ID),webhookConfigured:Boolean(process.env.SQUARE_WEBHOOK_SIGNATURE_KEY)});
    checks.push({provider:'twilio',configured:Boolean(process.env.TWILIO_ACCOUNT_SID&&process.env.TWILIO_PHONE_NUMBER&&(process.env.TWILIO_AUTH_TOKEN||(process.env.TWILIO_API_KEY_SID&&process.env.TWILIO_API_KEY_SECRET)))});
    checks.push({provider:'smtp',configured:Boolean(process.env.SBC_SMTP_HOST&&process.env.SBC_SMTP_USER&&process.env.SBC_SMTP_PASS)});
    return checks.map(x=>({...x,circuit:circuit(x.provider)}));
  }

  function orderParsedSafe(o){ try { return o?.parsed && typeof o.parsed==='object' ? o.parsed : (o?.metadata && typeof o.metadata==='object'?o.metadata:{}); } catch { return {}; } }
  function updateOrderParsedSafe(o,patch){ o.metadata={...(o.metadata||{}),...patch}; o.updatedAt=now(); }

  async function maintenance(){
    const nowMs=Date.now(); let changed=0;
    state.events=state.events.filter(x=>nowMs-new Date(x.createdAt||0).getTime()<30*86400000); state.inbound=state.inbound.slice(0,500); state.failures=state.failures.filter(x=>nowMs-new Date(x.createdAt||0).getTime()<30*86400000);
    for(const [p,s] of Object.entries(state.provider||{})){if(s.state==='OPEN'&&nowMs>=Number(s.openedUntil||0)){s.state='HALF_OPEN';s.halfOpenProbe=false;changed++;}}
    // Requeue only explicitly recoverable supervisor tasks; never auto-complete or delete owner work.
    for(const t of (db.tasks||[])){
      if(t.status==='Open'&&['Revenue Recovery','Checkout Recovery'].includes(t.type)&&t.dueAt&&new Date(t.dueAt)<new Date(nowMs-6*3600000)){t.dueAt=new Date().toISOString();t.updatedAt=now();changed++;}
    }
    // Safe payment recovery notices: never retry a charge or mutate payment state locally.
    for(const o of (db.orders||[])){
      if(String(o.paymentStatus||'').toLowerCase()!=='failed' || !o.paymentUrl) continue;
      const c=(db.customers||[]).find(x=>String(x.id)===String(o.customerId)&&scoped(x,tenant));
      if(!c||!scoped(o,tenant)||isSuppressed(c,c)||c.smsOptOut||c.sbcSmsOptOut||c.emailOptOut||!canWrite()||!routinesAllowed())continue;
      const parsed=orderParsedSafe(o), last=parsed.dunningLastAt?(Number(parsed.dunningLastAt)||Date.parse(parsed.dunningLastAt)):0, attempts=Number(parsed.dunningAttempts||0);
      if(!Number.isFinite(last)||!Number.isSafeInteger(attempts)||attempts<0||attempts>=3 || (last && nowMs-last<24*3600000)) continue;
      try{
        const msg=`Your SBC payment could not be completed. If you still want to continue, you can securely retry here: ${o.paymentUrl}`;
        if(c.email) await withRetry('email',()=>sendEmail(c,'SBC payment needs attention',`Hi ${c.contactName||'there'},\n\n${msg}\n\nSuccessful By Choice`),{attempts:2});
        else if(c.phone && smsEligible(c)) await withRetry('twilio',()=>sendSms(c,msg),{attempts:2});
        else continue;
        updateOrderParsedSafe(o,{dunningLastAt:now(),dunningAttempts:attempts+1}); changed=true;
        event('payment_recovery','Sent safe payment-recovery notice.',{orderId:o.id,attempt:attempts+1});
      }catch(e){ failure(c.email?'email':'twilio',e.message,{orderId:o.id,dunning:true}); }
    }
    state.lastMaintenanceAt=now(); if(changed) await saveData(); return {ok:true,changed};
  }

  async function cycle(reason='scheduled'){
    const started=Date.now();
    try{
      const health=await providerHealth();
      const maintenanceResult=await maintenance();
      state.lastCycleAt=now();state.lastCycleResult={ok:true,reason,durationMs:Date.now()-started,health,maintenance:maintenanceResult};
      return state.lastCycleResult;
    }catch(e){state.lastCycleAt=now();state.lastCycleResult={ok:false,reason,error:clean(e.message,1000),durationMs:Date.now()-started};event('supervisor_fault','Supervisor cycle degraded',{error:e.message,reason});try{await saveData()}catch{}return state.lastCycleResult;}
  }

  function summary(){
    return {version:'55.4.0',lastCycleAt:state.lastCycleAt,lastCycleResult:state.lastCycleResult,provider:state.provider,inboundPending:(state.inbound||[]).filter(x=>['REVIEW_QUEUE','OWNER_APPROVAL','CHECKOUT_PENDING'].includes(x.action)).length,recentFailures:state.failures.slice(0,20),recentEvents:state.events.slice(0,20)};
  }
  return {handleInbound,classify,createCheckoutForCustomer,sendCheckout,smsEligible,cycle,maintenance,providerHealth,summary,withRetry,circuit};
}

module.exports={createSupervisor,verifySecret};
