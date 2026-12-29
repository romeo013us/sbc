// SBC_V6520_STRICT_TENANT_HARDENING
'use strict';

function __sbcRequireTenantId(value){const n=Number(value);if(!Number.isSafeInteger(n)||n<=0)throw Object.assign(new Error('TENANT_CONTEXT_REQUIRED'),{code:'TENANT_CONTEXT_REQUIRED',status:403});return n;}
const express = require('express');
const crypto = require('crypto');
const { RevenueCloser, objectionStrategy, chooseOffer } = require('../enterprise/sbc-revenue-closer-v5611');
const {callWindowGate,isolateObjection} = require('../enterprise/sbc-elite-hardening-v56121');
const dialPolicy = require('../enterprise/sbc-voice-dial-policy.cjs');
const voicePolicy = require('../enterprise/sbc-call-command-live-v3.cjs');
const {createSessionRegistry} = require('../enterprise/sbc-ai-voice-session-registry-v1.cjs');

function registerV5611Closer(app,{auth,ownerOnly,getContext={}}={}){
  const ctx=()=>getContext?getContext():{};
  const closer=new RevenueCloser(ctx());
  const ensure=()=>closer.ensureTables();
  const customerFor=(id)=> (ctx().db?.customers||[]).find(x=>String(x.id)===String(id));
  const publicOrigin=()=>String(process.env.SBC_PUBLIC_URL||process.env.SBC_GODADDY_PUBLIC_URL||'').replace(/\/$/,'');
  const twilioCreds=()=>({sid:String(process.env.SBC_TWILIO_ACCOUNT_SID||process.env.TWILIO_ACCOUNT_SID||''),token:String(process.env.SBC_TWILIO_AUTH_TOKEN||process.env.TWILIO_AUTH_TOKEN||''),from:String(process.env.SBC_TWILIO_FROM||process.env.TWILIO_PHONE_NUMBER||'')});
  const verifyTwilio=(req)=>{const token=twilioCreds().token,signature=String(req.get('X-Twilio-Signature')||'');if(!token||!signature)return false;const base=publicOrigin();if(!base)return false;const url=base+req.originalUrl;const params=req.body||{};const data=url+Object.keys(params).sort().map(k=>`${k}${params[k]}`).join('');const expected=crypto.createHmac('sha1',token).update(data).digest('base64');const expectedBytes=Buffer.from(expected),providedBytes=Buffer.from(signature);return expectedBytes.length===providedBytes.length&&crypto.timingSafeEqual(expectedBytes,providedBytes);};
  const tickets=new Map();
  const ticket=(leadId,tenantId)=>{const raw=`${leadId}:${Date.now()}:${crypto.randomBytes(16).toString('hex')}`;const sig=crypto.createHmac('sha256',String(process.env.SBC_WEBHOOK_SECRET||process.env.SBC_ADMIN_PASSWORD||'sbc-v5611-runtime')).update(raw).digest('hex');const t=Buffer.from(`${raw}.${sig}`).toString('base64url');tickets.set(t,{leadId:String(leadId),tenantId:Number(__sbcRequireTenantId(tenantId)),expiresAt:Date.now()+15*60*1000});return t;};
  const consume=(t)=>{const x=tickets.get(String(t||''));if(!x||x.expiresAt<Date.now()){tickets.delete(String(t||''));return null;}tickets.delete(String(t));return x;};
  global.__SBC_REVENUE_CLOSER_TICKET_CONSUMER=consume;

  app.get('/api/v5611/closer/status',auth,ownerOnly,async(req,res)=>{try{await ensure();const m=await closer.metrics(global.__SBC_REQUIRE_TENANT(req));res.json({ok:true,version:'56.11.0',capabilities:['prospect-intelligence','consultative-discovery','dynamic-offers','objection-intelligence','persistent-memory','human-handoff','omnichannel-state','revenue-attribution','conversation-scorecards','ai-sales-experiments'],voice:{twilio:Boolean(twilioCreds().sid&&twilioCreds().token&&twilioCreds().from),openai:Boolean(process.env.OPENAI_API_KEY),publicUrl:Boolean(publicOrigin()),model:String(process.env.SBC_AI_VOICE_MODEL||'gpt-realtime-2.1')},metrics:m,policy:{outboundCallPolicy:String(process.env.SBC_AI_OUTBOUND_POLICY||'strict')}});}catch(e){res.status(500).json({ok:false,error:e.message})}});

  app.get('/api/v5611/closer/metrics',auth,async(req,res)=>{try{await ensure();res.json({ok:true,version:'56.11.0',metrics:await closer.metrics(global.__SBC_REQUIRE_TENANT(req))})}catch(e){res.status(500).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/profile/:leadId',auth,async(req,res)=>{try{const c=customerFor(req.params.leadId);if(!c)return res.status(404).json({ok:false,error:'Lead not found.'});await ensure();res.json({ok:true,profile:await closer.profile(c,global.__SBC_REQUIRE_TENANT(req))})}catch(e){res.status(400).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/strategy',auth,async(req,res)=>{try{const c=customerFor(req.body?.leadId);if(!c)return res.status(404).json({ok:false,error:'Lead not found.'});await ensure();const profile=await closer.profile(c,global.__SBC_REQUIRE_TENANT(req));const objection=String(req.body?.currentObjection||'');const response={ok:true,version:'56.11.0',profile,recommendedOffer:chooseOffer(profile),counterStrategy:objection?objectionStrategy(objection):null,action:profile.intentScore>=90?'TRIGGER_HUMAN_HANDOFF':'CONTINUE_CONVERSATION'};
    if(process.env.OPENAI_API_KEY && req.body?.aiAssist===true){const prompt=`You are the SBC Revenue Closer. Use this verified prospect profile only: ${JSON.stringify(profile)}. Current objection: ${JSON.stringify(objection)}. Return concise JSON with discoveryQuestion, painHypothesis, recommendedOfferSku, reason, nextBestAction. Do not invent facts, discounts, guarantees, or compliance status.`;const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:String(process.env.SBC_KIM_SALES_MODEL||process.env.SBC_KIM_MASTER_MODEL||'gpt-5.6-terra'),input:prompt,max_output_tokens:700})});const j=await r.json();if(r.ok)response.ai=String(j.output_text||'').slice(0,4000);}
    res.json(response);}catch(e){res.status(502).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/eligibility/:leadId',auth,async(req,res)=>{try{const c=customerFor(req.params.leadId);if(!c)return res.status(404).json({ok:false,error:'Lead not found.'});res.json({ok:true,eligibility:closer.eligibility(c,{policy:req.body?.policy})})}catch(e){res.status(400).json({ok:false,error:e.message})}});

  const dispatchCall=async(leadId,tenantId=1)=>{
    const c=customerFor(leadId);if(!c)throw Object.assign(new Error('Lead not found.'),{statusCode:404});
    const tenant=Number(__sbcRequireTenantId(tenantId));
    if(Number(__sbcRequireTenantId(c.tenantId))!==tenant)throw Object.assign(new Error('Lead tenant mismatch.'),{statusCode:403});
    await ensure();
    const normalizedPhone=voicePolicy.phone(c.phone);
    const pool=closer.pool;
    const sessionRegistry=createSessionRegistry({pool});
    if(!pool||typeof pool.getConnection!=='function')throw Object.assign(new Error('AI voice authorization database is unavailable.'),{statusCode:503});
    const creds=twilioCreds();const base=publicOrigin();
    if(!creds.sid||!creds.token||!creds.from||!base||!process.env.OPENAI_API_KEY)throw Object.assign(new Error('AI caller infrastructure is not fully configured.'),{statusCode:503,missing:{twilio:!(creds.sid&&creds.token&&creds.from),publicUrl:!base,openai:!process.env.OPENAI_API_KEY}});
    const profile=await closer.profile(c,tenant);const callId=crypto.randomUUID();
    const sessionId=callId;
    const idempotencyKey=`ai-voice:${tenant}:${callId}`;
    const result=await dialPolicy.withLock(pool,async conn=>{
      await dialPolicy.check(conn,tenant,normalizedPhone,{lock:true,customerId:c.id,requireAiVoiceConsent:true});
      const eligibility=closer.eligibility(c,{policy:'strict',voiceConsentVerified:true});
      const regionalWindow=callWindowGate(c);
      if(!regionalWindow.allowed)eligibility.allowed=false,eligibility.reasons=[...(eligibility.reasons||[]),'OUTSIDE_REGIONAL_CALL_WINDOW'],eligibility.regionalWindow=regionalWindow;
      if(!eligibility.allowed)throw Object.assign(new Error('Outbound AI call blocked by the SBC contact-eligibility gate.'),{statusCode:409,eligibility});
      const t=ticket(c.id,tenant);
      const wsUrl=base.replace(/^http:/,'ws:').replace(/^https:/,'wss:')+`/ws/ai-sales-media?ticket=${encodeURIComponent(t)}`;
      const twiml=`<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${wsUrl}"><Parameter name="callSessionId" value="${callId}"/><Parameter name="leadId" value="${String(c.id).replace(/[^A-Za-z0-9_-]/g,'').slice(0,80)}"/></Stream></Connect><Hangup/></Response>`;
      const authHeader=Buffer.from(`${creds.sid}:${creds.token}`).toString('base64');const statusCallback=base+'/api/v5611/closer/twilio/status?sessionId='+encodeURIComponent(sessionId)+'&tenantId='+encodeURIComponent(String(tenant));const params=new URLSearchParams({To:eligibility.phone,From:creds.from,Twiml:twiml,StatusCallback:statusCallback,StatusCallbackEvent:'initiated ringing answered completed'});
      await sessionRegistry.createPending({id:sessionId,tenantId:tenant,contactId:c.id,phone:normalizedPhone,idempotencyKey});
      let response,j;
      try{
        response=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(creds.sid)}/Calls.json`,{method:'POST',headers:{Authorization:`Basic ${authHeader}`,'Content-Type':'application/x-www-form-urlencoded'},body:params,signal:AbortSignal.timeout(20000)});
        j=await response.json().catch(()=>({}));
        if(!response.ok)throw Object.assign(new Error(j?.message||'Twilio could not create the outbound call.'),{statusCode:502});
      }catch(error){
        const definitiveRejection=Boolean(response && response.status>=400 && response.status<500 && ![408,409].includes(response.status));
        if(definitiveRejection){
          await sessionRegistry.markFailed({id:sessionId,tenantId:tenant,error:error.message}).catch(registryError=>{
            throw Object.assign(new Error('TWILIO_ORIGINATION_FAILED_AND_SESSION_FINALIZATION_FAILED'),{statusCode:503,cause:registryError});
          });
          throw error;
        }else{
          // Twilio may have accepted the request before the connection failed.
          // Persist an explicit review state; never retry automatically or mark absent.
          const marked=await sessionRegistry.markOriginationUnknown({id:sessionId,tenantId:tenant,error:error.message}).catch(registryError=>{
            throw Object.assign(new Error('TWILIO_ORIGINATION_UNKNOWN_AND_RECONCILIATION_STATE_FAILED'),{statusCode:503,cause:registryError});
          });
          if(marked.alreadyReconciled&&marked.twilioCallSid){
            // A signed callback may have bound the Call SID before this timed-out
            // create-call request unwound. Continue with that durable provider identity.
            j={...(j||{}),sid:marked.twilioCallSid};
          }else{
            if(!marked.updated)throw Object.assign(new Error('TWILIO_ORIGINATION_UNKNOWN_SESSION_STATE_CONFLICT'),{statusCode:503,cause:error});
            throw Object.assign(new Error('TWILIO_ORIGINATION_OUTCOME_UNKNOWN_SESSION_REQUIRES_RECONCILIATION'),{statusCode:503,cause:error});
          }
        }
      }
      let providerSid=String(j.sid||'');
      if(!/^CA[0-9a-f]{32}$/i.test(providerSid)){
        const marked=await sessionRegistry.markOriginationUnknown({id:sessionId,tenantId:tenant,error:'Twilio returned success without a valid Call SID'}).catch(()=>({updated:false}));
        if(marked.alreadyReconciled&&marked.twilioCallSid){
          providerSid=marked.twilioCallSid;
          j={...(j||{}),sid:providerSid};
        }else{
          throw Object.assign(new Error(marked.updated?'TWILIO_ORIGINATION_RESPONSE_MISSING_CALL_SID_REQUIRES_RECONCILIATION':'TWILIO_ORIGINATION_RESPONSE_MISSING_CALL_SID_STATE_CONFLICT'),{statusCode:503});
        }
      }
      const attached=await sessionRegistry.attachTwilioSid({id:sessionId,tenantId:tenant,twilioCallSid:providerSid});
      if(!attached.attached){
        const terminate=new URLSearchParams({Status:'completed'});
        await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(creds.sid)}/Calls/${encodeURIComponent(String(j.sid||''))}.json`,{method:'POST',headers:{Authorization:`Basic ${authHeader}`,'Content-Type':'application/x-www-form-urlencoded'},body:terminate,signal:AbortSignal.timeout(10000)}).catch(()=>{});
        throw Object.assign(new Error('AI_VOICE_SESSION_SID_ATTACH_FAILED_CALL_TERMINATION_REQUESTED'),{statusCode:503});
      }
      if(attached.cancellationRequested){
        const terminate=new URLSearchParams({Status:'completed'});
        const ended=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(creds.sid)}/Calls/${encodeURIComponent(String(j.sid||''))}.json`,{method:'POST',headers:{Authorization:`Basic ${authHeader}`,'Content-Type':'application/x-www-form-urlencoded'},body:terminate,signal:AbortSignal.timeout(10000)}).catch(()=>null);
        if(ended?.ok){const providerResult=await ended.json().catch(()=>null);const terminalStatus=String(providerResult?.status||'').toUpperCase();if(['COMPLETED','CANCELED','CANCELLED','FAILED','BUSY','NO-ANSWER'].includes(terminalStatus))await sessionRegistry.markProviderTerminated({tenantId:tenant,twilioCallSid:String(j.sid||''),providerStatus:terminalStatus});}
      }
      return {eligibility,j,t,sessionCancellationRequested:attached.cancellationRequested,sessionStatus:attached.status};
    },dialPolicy.lockName(tenant,normalizedPhone));
    const {eligibility,j}=result;
    const session={id:callId,leadId:String(c.id),tenantId:tenant,twilioCallSid:String(j.sid||''),status:String(result.sessionStatus||'QUEUED'),eligibility,offerSku:profile.recommendedOffer?.sku||'',createdAt:new Date().toISOString()};
    ctx().db.aiCallSessions=Array.isArray(ctx().db.aiCallSessions)?ctx().db.aiCallSessions:[];ctx().db.aiCallSessions.unshift(session);ctx().db.aiCallSessions=ctx().db.aiCallSessions.slice(0,2000);if(ctx().saveData)await ctx().saveData();
    await closer.recordEvent({leadId:c.id,tenantId:tenant,eventType:'CALL_ATTEMPT',channel:'PHONE',outcome:session.status,metadata:{callSessionId:callId,twilioCallSid:j.sid||'',offerSku:profile.recommendedOffer?.sku||'',eliteCloser:true}});
    return {callSessionId:callId,twilioCallSid:j.sid,eligibility,profile,aiDisclosure:true};
  };
  global.__SBC_ELITE_CLOSER_DISPATCH_CALL=dispatchCall;
  const AI_DISCLOSURE_TEXT='Hi, this is Kim, an AI sales assistant calling for Successful By Choice.';

  app.post('/api/v5611/closer/call/:leadId',auth,ownerOnly,async(req,res)=>{
    try{const out=await dispatchCall(req.params.leadId,global.__SBC_REQUIRE_TENANT(req));res.status(202).json({ok:true,version:'56.11.0',...out});}
    catch(e){res.status(e.statusCode||502).json({ok:false,error:e.message,eligibility:e.eligibility,missing:e.missing});}
  });

  app.post('/api/v5611/closer/sms/inbound',async(req,res)=>{
    res.type('text/xml');
    let verified=false;
    try{verified=verifyTwilio(req);}catch{}
    if(!verified)return res.status(403).send('<Response></Response>');
    return require('./v56131-twilio-inbox').receiveVerified(req,res,ctx().REVENUE_SUPERVISOR);
  });

  app.post('/api/v5611/closer/twilio/status',async(req,res)=>{
    try {
      if(!verifyTwilio(req))return res.status(403).type('text/xml').send('<Response></Response>');
      const sid=String(req.body?.CallSid||''),status=String(req.body?.CallStatus||'').toLowerCase();
      const sessionId=String(req.query?.sessionId||''),tenantId=Number(req.query?.tenantId);
      if(!sid||!sessionId||!Number.isSafeInteger(tenantId)||tenantId<=0)return res.status(400).type('text/xml').send('<Response></Response>');
      const pool=closer.pool;
      if(!pool||typeof pool.getConnection!=='function')return res.status(503).type('text/xml').send('<Response></Response>');
      const sessionRegistry=createSessionRegistry({pool});
      const reconciled=await sessionRegistry.reconcileProviderStatus({id:sessionId,tenantId,twilioCallSid:sid,status});
      if(reconciled.alreadyFinal)return res.type('text/xml').send('<Response></Response>');
      if(!reconciled.updated)return res.status(404).type('text/xml').send('<Response></Response>');
      const sessions=Array.isArray(ctx().db?.aiCallSessions)?ctx().db.aiCallSessions:[];
      const session=sessions.find(x=>String(x.id)===sessionId&&String(x.twilioCallSid)===sid&&Number(x.tenantId)===tenantId);
      if(session) {
        session.status=status.toUpperCase();
        const terminal=['completed','busy','failed','no-answer','canceled','cancelled'].includes(status);
        session.endedAt=terminal?(session.endedAt||new Date().toISOString()):session.endedAt||null;
        if(status==='answered'||status==='in-progress')session.startedAt=session.startedAt||new Date().toISOString();
        const c=customerFor(session.leadId),hard=global.__SBC_ELITE_HARDENING;
        if(hard) {
          hard.publish({leadId:session.leadId,tenantId:session.tenantId,state:(status==='answered'||status==='in-progress')?'CONNECTED':(terminal?'ENDED':'RINGING'),stage:'ATTENTION',channel:'PHONE',meta:{callSid:sid,callStatus:status}});
          if((status==='no-answer'||status==='busy')&&c) {
            try {const hs=await hard.queueHandshake(c,status.toUpperCase(),{callSid:sid});if(hs?.queued){session.handshakeId=hs.id;session.handshakeChannel=hs.channel;}}catch(e){}
          }
        }
        await closer.recordEvent({leadId:session.leadId,tenantId,eventType:(status==='answered'||status==='in-progress')?'CALL_CONNECTED':'CALL_STATUS',channel:'PHONE',outcome:status.toUpperCase(),metadata:{callSid:sid}});
        if(ctx().saveData)await ctx().saveData();
      }
      return res.type('text/xml').send('<Response></Response>');
    } catch(e) {
      return res.type('text/xml').status(500).send('<Response></Response>');
    }
  });

  app.post('/api/v5611/closer/call-outcome',auth,async(req,res)=>{try{const c=customerFor(req.body?.leadId);if(!c)return res.status(404).json({ok:false,error:'Lead not found.'});await ensure();const status=String(req.body?.status||'').toUpperCase();await closer.recordEvent({leadId:c.id,tenantId:global.__SBC_REQUIRE_TENANT(req),eventType:status==='COMPLETED'?'CALL_CONNECTED':'CALL_OUTCOME',channel:'PHONE',outcome:status,metadata:{callSid:req.body?.callSid||''}});const hard=global.__SBC_ELITE_HARDENING;const smsAllowed=bool(c.smsOptIn)||bool(c.smsConsent)||bool(c.consentToSms);let sms=null;if(hard&&(status==='NO_ANSWER'||status==='BUSY')){try{await hard.queueHandshake(c,status,{callSid:req.body?.callSid||''});}catch{}}if((status==='NO_ANSWER'||status==='BUSY')&&smsAllowed&&ctx().sendSms){sms=await ctx().sendSms(c,`Hi, this is Kim with SBC. I just tried to reach you about ${c.businessName||'your business'}. If text is easier, reply here and I can continue from where the call left off.`);await closer.recordEvent({leadId:c.id,tenantId:global.__SBC_REQUIRE_TENANT(req),eventType:'SMS_FOLLOWUP_SENT',channel:'SMS',outcome:'SENT',metadata:{callSid:req.body?.callSid||'',sid:sms?.sid||''}});}res.json({ok:true,status,sms,smsSuppressed:(status==='NO_ANSWER'||status==='BUSY')&&!smsAllowed});}catch(e){res.status(400).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/conversation',auth,async(req,res)=>{try{await ensure();const row=await closer.recordConversation({leadId:req.body?.leadId,tenantId:global.__SBC_REQUIRE_TENANT(req),channel:req.body?.channel||'PHONE',durationSeconds:req.body?.durationSeconds,transcript:req.body?.transcript,objections:req.body?.objections,closeOutcome:req.body?.closeOutcome,callScore:req.body?.callScore,intentScore:req.body?.intentScore,offerSku:req.body?.offerSku});await closer.recordEvent({leadId:req.body?.leadId,tenantId:global.__SBC_REQUIRE_TENANT(req),eventType:'CONVERSATION',channel:req.body?.channel||'PHONE',outcome:req.body?.closeOutcome||'PENDING_FOLLOW_UP',metadata:{callScore:req.body?.callScore||0,intentScore:req.body?.intentScore||0}});res.status(201).json({ok:true,row})}catch(e){res.status(400).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/outreach',auth,async(req,res)=>{try{const c=customerFor(req.body?.leadId);if(!c)return res.status(404).json({ok:false,error:'Lead not found.'});const key=process.env.OPENAI_API_KEY;if(!key)return res.status(503).json({ok:false,error:'OpenAI is not configured.'});const profile=await closer.profile(c,global.__SBC_REQUIRE_TENANT(req));const channel=['EMAIL','SMS'].includes(String(req.body?.channel||'').toUpperCase())?String(req.body.channel).toUpperCase():'EMAIL';const prompt=`Write a high-conversion but truthful SBC ${channel} outreach message for this verified prospect. Do not invent facts. Do not use hype. Lead: ${JSON.stringify({businessName:c.businessName,contactName:c.contactName,industry:c.industry,website:c.website,websiteStatus:c.websiteStatus,leadTemperature:c.leadTemperature,notes:c.notes})}. Profile: ${JSON.stringify(profile)}. Offer: ${JSON.stringify(profile.recommendedOffer)}. Return JSON with subject,body,nextBestQuestion. The body must be concise, specific to the prospect, and focused on one business problem.`;const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({model:String(process.env.SBC_KIM_SALES_MODEL||process.env.SBC_KIM_MASTER_MODEL||'gpt-5.6-terra'),input:prompt,max_output_tokens:700})});const j=await r.json();if(!r.ok)return res.status(502).json({ok:false,error:j?.error?.message||'AI outreach generation failed.'});res.json({ok:true,channel,content:String(j.output_text||'').slice(0,5000),profile,recommendedOffer:profile.recommendedOffer});}catch(e){res.status(502).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/email/:leadId',auth,ownerOnly,async(req,res)=>{try{const c=customerFor(req.params.leadId);if(!c)return res.status(404).json({ok:false,error:'Lead not found.'});if(c.doNotContact===true)return res.status(409).json({ok:false,error:'Contact is suppressed.'});if(!c.email)return res.status(409).json({ok:false,error:'Lead has no email address.'});if(typeof ctx().sendEmail!=='function')return res.status(503).json({ok:false,error:'Email transport binding unavailable.'});const subject=String(req.body?.subject||'').slice(0,180);const body=String(req.body?.body||'').slice(0,12000);if(!subject||!body)return res.status(400).json({ok:false,error:'Subject and body are required.'});const sent=await ctx().sendEmail(c,subject,body);await closer.recordEvent({leadId:c.id,tenantId:global.__SBC_REQUIRE_TENANT(req),eventType:'EMAIL_SENT',channel:'EMAIL',outcome:'SENT',metadata:{messageId:sent.messageId||''}});res.json({ok:true,...sent});}catch(e){res.status(400).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/offer',auth,async(req,res)=>{try{const c=customerFor(req.body?.leadId);if(!c)return res.status(404).json({ok:false,error:'Lead not found.'});const profile=await closer.profile(c,global.__SBC_REQUIRE_TENANT(req));const offer=chooseOffer({...profile,detectedPainPoints:{...(profile.detectedPainPoints||{}),...(req.body?.painPoints||{})},intentScore:Number(req.body?.intentScore??profile.intentScore)});await closer.recordEvent({leadId:c.id,tenantId:global.__SBC_REQUIRE_TENANT(req),eventType:'OFFER_EXTENDED',channel:req.body?.channel||'PHONE',outcome:'OFFERED',metadata:{sku:offer.sku,price:offer.price,name:offer.name}});res.json({ok:true,offer})}catch(e){res.status(400).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/sale',auth,ownerOnly,async(req,res)=>{try{await ensure();const amount=Number(req.body?.amount||0);if(amount<0)return res.status(400).json({ok:false,error:'Invalid sale amount.'});await closer.recordEvent({leadId:req.body?.leadId,tenantId:global.__SBC_REQUIRE_TENANT(req),eventType:'SALE_WON',channel:req.body?.channel||'PHONE',outcome:'WON',amount,metadata:{orderId:req.body?.orderId||'',sku:req.body?.sku||''}});res.json({ok:true,recorded:true,amount})}catch(e){res.status(400).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/score-conversation',auth,async(req,res)=>{try{const transcript=String(req.body?.transcript||'').slice(0,30000);if(!transcript)return res.status(400).json({ok:false,error:'Transcript is required.'});const key=process.env.OPENAI_API_KEY;if(!key)return res.status(503).json({ok:false,error:'OpenAI is not configured.'});const prompt=`Score this sales conversation for SBC. Return JSON only with callScore 0-100, intentScore 0-100, objections array, outcome, missedOpportunity, nextBestAction, recommendedOfferSku. Do not invent facts. Transcript:
${transcript}`;const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({model:String(process.env.SBC_KIM_SALES_MODEL||process.env.SBC_KIM_MASTER_MODEL||'gpt-5.6-terra'),input:prompt,max_output_tokens:900})});const j=await r.json();if(!r.ok)return res.status(502).json({ok:false,error:j?.error?.message||'Conversation scoring failed.'});res.json({ok:true,score:String(j.output_text||'').slice(0,7000)});}catch(e){res.status(502).json({ok:false,error:e.message})}});

  app.post('/api/v5611/closer/experiments',auth,ownerOnly,async(req,res)=>{try{await ensure();const row=await closer.createExperiment({tenantId:global.__SBC_REQUIRE_TENANT(req),name:req.body?.name,channel:req.body?.channel,variants:req.body?.variants});res.status(201).json({ok:true,row})}catch(e){res.status(400).json({ok:false,error:e.message})}});
  app.post('/api/v5611/closer/experiments/:id/outcome',auth,async(req,res)=>{try{await ensure();const report=await closer.experimentOutcome(req.params.id,req.body?.variant,req.body?.outcome);res.json({ok:true,report})}catch(e){res.status(400).json({ok:false,error:e.message})}});
  app.get('/api/v5611/closer/experiments/:id',auth,async(req,res)=>{try{await ensure();res.json({ok:true,report:await closer.experimentReport(req.params.id)})}catch(e){res.status(500).json({ok:false,error:e.message})}});

  app.get('/api/v5611/closer/scorecard/:leadId',auth,async(req,res)=>{try{await ensure();const c=customerFor(req.params.leadId);const metrics=await closer.metrics(global.__SBC_REQUIRE_TENANT(req));let conversations=[];if(closer.pool){const [rows]=await closer.pool.query('SELECT * FROM sbc_conversation_state_logs WHERE tenant_id=? AND lead_id=? ORDER BY created_at DESC LIMIT 20',[global.__SBC_REQUIRE_TENANT(req),req.params.leadId]);conversations=rows;}res.json({ok:true,lead:c?{id:c.id,businessName:c.businessName,leadTemperature:c.leadTemperature,verificationStatus:c.verificationStatus}:null,metrics,conversations})}catch(e){res.status(500).json({ok:false,error:e.message})}});
}

module.exports=registerV5611Closer;
