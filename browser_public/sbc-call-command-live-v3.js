/* SBC Call Command V3 — human-initiated browser phone, no autonomous dialing.
 * Client-side UI is not a compliance authority. The server authenticates,
 * authorizes, locks and binds every outbound Twilio attempt.
 */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SBCCallCommandLiveV3=api;
})(typeof window!=='undefined'?window:{},function(){
 'use strict';
 let W=null,host=null,current=null,call=null,device=null,busy=false,connecting=false,muted=false,providerSetupBusy=false,audioCheckBusy=false,
  timer=null,startedAt=0,requestId='',prepared=null,readiness=null,attemptEpoch=0,readinessEpoch=0,qaBusy=false,qaState='';
 let ringVolume=20,ringContext=null,ringNodes=[];
 function clampRingVolume(value){
  if(value==null||String(value).trim()==='')return 20;
  const n=Number(value);return Number.isFinite(n)?Math.round(Math.max(0,Math.min(100,n))):20;
 }
 function readRingVolume(){
  try{return clampRingVolume(W.localStorage.getItem('sbc.call.localRingVolume.v1'))}catch{return ringVolume;}
 }
 function stopLocalRing(){
  for(const osc of ringNodes){try{osc.stop()}catch{}try{osc.disconnect()}catch{}}
  ringNodes=[];
 }
 function prepareRingAudio(){
  try{
   const Audio=W?.AudioContext||W?.webkitAudioContext;
   if(!Audio)return false;
   if(!ringContext||ringContext.state==='closed')ringContext=new Audio();
   if(ringContext.state==='suspended')ringContext.resume().catch(()=>{});
   return true;
  }catch{return false;}
 }
 function playLocalRing(){
  stopLocalRing();
  if(!ringVolume||!prepareRingAudio())return false;
  try{
   const ctx=ringContext,at=ctx.currentTime;
   // Short, softly ramped local alert; never connected to the microphone or remote media.
   for(const offset of [0,0.35]){
    const osc=ctx.createOscillator(),gain=ctx.createGain(),start=at+offset,end=start+0.20;
    osc.type='sine';osc.frequency.value=440;gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime((ringVolume/100)*0.12,start+0.025);
    gain.gain.setValueAtTime((ringVolume/100)*0.12,end-0.04);
    gain.gain.linearRampToValueAtTime(0,end);
    osc.connect(gain);gain.connect(ctx.destination);ringNodes.push(osc);
    osc.onended=()=>{ringNodes=ringNodes.filter(x=>x!==osc);try{osc.disconnect();gain.disconnect()}catch{}};
    osc.start(start);osc.stop(end);
   }return true;
  }catch{stopLocalRing();return false;}
 }
 const $=id=>W?.document?.getElementById(id);
 const escapeHtml=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function note(s,error=false){const n=$('sbcCcV3Status');if(n){n.textContent=String(s);n.dataset.error=String(Boolean(error));}}
 function clearTimer(){if(timer){clearInterval(timer);timer=null;}}
 function controls(){
  const allowed=readiness?.liveCallAvailable===true;
  for(const [id,disabled] of [['sbcCcV3Call',busy||audioCheckBusy||!allowed],['sbcCcV3End',!busy],
   ['sbcCcV3Spanish',busy],['sbcCcV3Mute',!call],['sbcCcV3History',busy],['sbcCcV3Recheck',busy||audioCheckBusy],['sbcCcV3ProviderSetup',busy||providerSetupBusy],['sbcCcV3AudioCheck',busy||audioCheckBusy],['sbcCcV3RingTest',busy],['sbcCcV3RingVolume',busy]]){
   const el=$(id);if(el)el.disabled=disabled;
  }
  const active=$('sbcCcV3Active');if(active)active.hidden=!busy;
  for(const [id,disabled] of [['sbcCcV3Consent',!call||!prepared||qaBusy||!!qaState],['sbcCcV3Decline',!call||!prepared||qaBusy||!!qaState],['sbcCcV3Withdraw',!call||!prepared||qaBusy||qaState!=='CONSENT_REPORTED']]){const e=$(id);if(e)e.disabled=disabled;}
  const mute=$('sbcCcV3Mute');if(mute)mute.textContent=muted?'Unmute microphone':'Mute microphone';
  const keypad=$('sbcCcV3Digits');if(keypad){keypad.hidden=false;keypad.querySelectorAll('[data-sbc-v3-digit]').forEach(button=>{button.disabled=!call;});}
  const clock=$('sbcCcV3Timer');if(clock&&!busy){clock.textContent='00:00'}
  const shell=host?.querySelector('.sbc-cc-v3');if(shell){shell.dataset.callState=call?'connected':connecting?'connecting':busy?'active':'idle'}
 }
 const reasonHelp=Object.freeze({
  CALL_COMMAND_PAUSED_BY_OWNER:'Calling is paused by the SBC owner.',
  CALL_COMMAND_NOT_CONFIGURED:'Twilio calling still needs provider setup.',
  CALL_COMMAND_INVALID_SETTING:'The calling configuration needs owner review.',
  CALL_COMMAND_MYSQL_REQUIRED:'The customer record system is temporarily unavailable.',
  CALL_COMMAND_RECOVERY_LOCKED:'Calling is paused while SBC verifies database recovery.',
  ACCOUNT_MANAGER_NOT_ACTIVE:'Your Account Manager access is not active.',
  ACADEMY_CERTIFICATION_REQUIRED:'Complete Academy 360 certification before calling.',
  ACCOUNT_ROUTING_CONTEXT_UNAVAILABLE:'Refresh this account before calling.',
  CRM_PHONE_CHANGED:'This phone number changed. Reopen the account to use the current number.',
  CRM_PHONE_LOOKUP_UNAVAILABLE:'Could not load matching CRM numbers. Retry the check.',
  OPT_OUT_LOOKUP_UNAVAILABLE:'Could not read the opt-out list. Retry the check.',
  CHANNEL_LOOKUP_UNAVAILABLE:'Could not check phone restrictions. Retry the check.',
  CALL_SCHEMA_UNAVAILABLE:'The phone database could not confirm which records are installed.',
  CALL_HISTORY_UNAVAILABLE:'Could not load recent calls. Retry the check.',
  OUTBOUND_SETTINGS_UNAVAILABLE:'Could not read the outbound call settings. Retry the check.',
  ANOTHER_CALL_SESSION_ACTIVE:'A previous call is still active or connecting. End it before starting another.',
  CALL_PREPARE_FAILED:'The phone service could not prepare the call. Retry the check.',
  MANUAL_PERMISSION_UNAVAILABLE:'The saved number restrictions could not be read.',
  SPANISH_HANDOFF_REQUIRED:'Route this account to the Spanish Call Station. Calling remains restricted to an approved assigned bilingual manager.',
  SPANISH_CALLBACK_NOT_DUE:'This Spanish callback is scheduled for a later time.',
  CONTACT_SUPPRESSED:'This account is suppressed and must not be called.',
  OWNER_REVOCATION_ACTIVE:'The owner revoked permission. Do not call or reauthorize this account.',
  CALL_AUTHORIZATION_REQUIRED:'Document contact calling verification.',
  CALL_AUTHORIZATION_EXPIRED:'Contact calling verification has expired.',
  OUTSIDE_CALL_WINDOW:'Outside local business calling hours. Try again during the calling window.',
  PHONE_INVALID:'Enter a valid business phone number.',
  USE_EXISTING_CONTACT:'Use the existing assigned contact for this number.',
  DNC_PHONE_SUPPRESSED:'This number is on the do-not-call list.',
  DNC_PHONE_CHECK_INCOMPLETE:'The contact lookup did not finish. Retry the check.',
  OUTBOUND_PAUSED:'An owner has paused outbound sales calls.',
  PHONE_24H_LIMIT:'This number has reached two calls in the last 24 hours. Wait for the next available window.',
  CALL_COMMAND_NOT_ENABLED:'Calling is not enabled for this mode.',
  PHONE_NOT_VERIFIED:'Phone verification required.',
  OUTREACH_AUTHORIZATION_REQUIRED:'Document the lawful calling permission.',
  VOICE_PROVIDER_NOT_READY:'Phone service needs setup.',
  ACCOUNT_NOT_ASSIGNED:'This account must be assigned to you first.'
 });
 function readableReason(value){const key=String(value||'').trim();return reasonHelp[key]||key.toLowerCase().replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());}
 function statusText(payload,role){
  if(!payload?.ok)return 'Calling readiness could not be verified.';
  if(payload.liveCallAvailable===true)return 'Ready. Press Call Now to dial.';
  const reasons=[...new Set(Array.isArray(payload.reasons)?payload.reasons:[])],parts=[];
  const system=new Set(['VOICE_PROVIDER_NOT_READY','CALL_COMMAND_NOT_ENABLED','CALL_LOG_NOT_READY','CALL_COMMAND_RECOVERY_LOCKED']);
  const contact=new Set(['PHONE_INVALID','PHONE_NOT_VERIFIED','DNC_SCREENING_REQUIRED','OUTREACH_AUTHORIZATION_REQUIRED','CALLING_BASIS_UNVERIFIED','PROSPECT_TIME_ZONE_UNVERIFIED','CALL_AUTHORIZATION_REQUIRED','CALL_AUTHORIZATION_EXPIRED']);
  const sentence=s=>String(s).replace(/[.]+$/,'')+'.';
  if(reasons.some(x=>system.has(x))){
   const state=payload.activationState;
   const missing=Array.isArray(payload.missingSettings)?payload.missingSettings.filter(x=>typeof x==='string'&&/^[A-Z][A-Z0-9_]{1,79}$/.test(x)):[];
   const setup=state==='PAUSED_BY_OWNER'?'Calling paused by owner':state==='INVALID_SETTING'?'Calling activation setting is invalid':state==='PROVIDER_SETUP_REQUIRED'||reasons.includes('VOICE_PROVIDER_NOT_READY')?'Phone service needs setup':state==='CONFIGURED'&&reasons.includes('CALL_COMMAND_NOT_ENABLED')?'This calling mode is disabled':'System readiness requires owner review';
   const detail=role==='owner'&&missing.length?' (missing or invalid: '+missing.join(', ')+')':'';
   parts.push('Owner action: '+sentence(setup+detail));
   for(const key of ['CALL_LOG_NOT_READY','CALL_COMMAND_RECOVERY_LOCKED'])if(reasons.includes(key))parts.push(sentence(readableReason(key)));
  }
  const review=reasons.filter(x=>contact.has(x));
  if(review.length)parts.push('Contact review: '+review.map(readableReason).map(sentence).join(' '));
  const other=reasons.filter(x=>!system.has(x)&&!contact.has(x));
  if(other.length)parts.push(other.map(readableReason).map(sentence).join(' '));
  return 'Calling is unavailable: '+(parts.join(' ')||'Refresh call readiness.');
 }
 async function checkMicrophone(mediaDevices){
  if(typeof mediaDevices?.getUserMedia!=='function')throw Error('Microphone access unavailable; use a supported browser on HTTPS.');
  let stream;
  try{
   stream=await mediaDevices.getUserMedia({audio:true,video:false});
   if(!stream?.getAudioTracks?.().some(track=>track.readyState==='live'&&track.enabled!==false))throw Error('No active microphone detected.');
   return true;
  }catch(e){
   if(e?.name==='NotAllowedError'||e?.name==='PermissionDeniedError')throw Error('Microphone permission denied. Allow microphone access in browser settings.');
   if(e?.name==='NotFoundError')throw Error('No microphone found. Connect your headset and retry.');
   if(e?.name==='NotReadableError')throw Error('Microphone unavailable. Close other applications using the headset and retry.');
   throw e;
  }finally{for(const track of stream?.getTracks?.()||[]){try{track.stop()}catch{}}}
 }
 async function runAudioCheck(){
  if(!current||busy||audioCheckBusy)return;
  const target=$('sbcCcV3AudioStatus');
  audioCheckBusy=true;controls();if(target)target.textContent='Checking microphone access…';
  try{
   if(!W.isSecureContext||!W.Twilio?.Device||!W.crypto?.randomUUID)throw Error('Secure HTTPS and Twilio Voice SDK required.');
   await checkMicrophone(W.navigator?.mediaDevices);
   if(target)target.textContent='Microphone access and SDK ready. Check headset output during a controlled two-way call.';
  }catch(e){if(target)target.textContent=String(e?.message||e);}
  finally{audioCheckBusy=false;controls();}
 }
 function render({account,role,lang,manual=false,delegated=false}){
  const es=lang==='es';
  const name=escapeHtml(account.businessName||account.business_name||account.name||'Selected business');
  const phone=escapeHtml(account.phone||(delegated?'Server-selected callback number':'Phone pending verification'));
  return '<section class="sbc-cc-v3" aria-label="SBC live calling">'+
   '<div class="sbc-cc-v3-focus"><span>FOCUS MODE</span><strong>'+name+'</strong><small>'+phone+'</small></div>'+
   '<div class="sbc-cc-v3-head"><div><p class="sbc-cc-v3-kicker">SBC CALL COMMAND / '+(manual?'MANUAL DIALER':delegated?'DELEGATED CALLBACK':'ASSIGNED ACCOUNT CALLING')+'</p>'+
   '<h4>'+(es?'Consola de llamada':'Call Console')+'</h4>'+
   '<p>'+(es?'Una cuenta, una conversación y un próximo paso claro.':'One conversation, one clear next step.')+'</p></div>'+
   '<span class="sbc-cc-v3-pill" id="sbcCcV3Pill">CHECKING</span></div>'+
   '<div class="sbc-cc-v3-stage" aria-label="Call workflow"><span class="active">1 · Call</span><span>2 · Connect</span><span>3 · Listen</span><span>4 · Save outcome</span></div>'+
   '<div class="sbc-cc-v3-control"><button type="button" id="sbcCcV3Call" disabled class="sbc-cc-v3-start">☎ '+(es?'Llamar ahora':'Call Now')+' <kbd>Alt+C</kbd></button>'+
   '<button type="button" id="sbcCcV3Mute" disabled>Mute microphone <kbd>Alt+M</kbd></button>'+
   '<button type="button" id="sbcCcV3End" disabled class="sbc-cc-v3-end">■ '+(es?'Finalizar':'End Call')+' <kbd>Alt+E</kbd></button>'+
   '<span id="sbcCcV3Timer" aria-label="Call duration" aria-live="off">00:00</span></div>'+
   '<div class="sbc-cc-v3-control"><button type="button" id="sbcCcV3AudioCheck">Test microphone & headset setup</button><span id="sbcCcV3AudioStatus" role="status" aria-live="polite">No call is placed by this check.</span></div>'+
   '<div class="sbc-cc-v3-control"><label for="sbcCcV3RingVolume">Local outgoing ringtone volume <output id="sbcCcV3RingValue">'+ringVolume+'%</output></label><input id="sbcCcV3RingVolume" type="range" min="0" max="100" step="5" value="'+ringVolume+'"><button type="button" id="sbcCcV3RingTest">Test ringtone</button><span id="sbcCcV3RingStatus" role="status" aria-live="polite">Separate local alert. Carrier ringback may still use conversation audio.</span></div>'+
   '<div id="sbcCcV3Digits"><p>Dialpad · tones enabled during a connected call</p><div class="sbc-cc-v3-keys">'+
    ['1','2','3','4','5','6','7','8','9','*','0','#'].map(n=>'<button type="button" data-sbc-v3-digit="'+n+'" disabled aria-label="Send '+n+' tone">'+n+'</button>').join('')+
   '</div></div>'+
   '<div class="sbc-cc-v3-guidance"><span aria-hidden="true">✓</span><p id="sbcCcV3Status" role="status" aria-live="polite">Checking phone service and contact restrictions…</p><button type="button" id="sbcCcV3Recheck" hidden>Retry check</button></div>'+
   '<p class="sbc-cc-v3-disclaimer">No automated dialing or recording. Twilio charges apply only if a permitted call is placed. Follow applicable calling, DNC and recording rules.</p>'+
   '<div id="sbcCcV3Active" hidden><span class="sbc-cc-v3-live-dot"></span><div><strong>Live call in progress</strong><p>Stay on this account. Listen first, take factual notes, then save one clear outcome below.</p></div></div>'+
   '<details><summary>Recording consent &amp; QA · recording disabled</summary><p>No audio is captured in this release. If documenting consent for this call, ask every participant: May SBC record this call for training and quality assurance? You may decline or withdraw permission at any time, and we can continue without recording.</p><button type="button" id="sbcCcV3Consent" disabled>All parties agreed</button><button type="button" id="sbcCcV3Decline" disabled>Declined / not granted</button><button type="button" id="sbcCcV3Withdraw" disabled>Withdraw consent</button><p id="sbcCcV3QaStatus" role="status">No consent evidence saved. Recording disabled.</p></details>'+
   (role==='owner'?'<details class="sbc-cc-v3-owner" id="sbcCcV3ProviderPanel" hidden><summary>Owner: phone service setup</summary><p>Configure the dedicated Call Command V3 TwiML application using the existing Twilio credentials. The identifier is stored in the encrypted vault; no extra GoDaddy secret or test call is required.</p><p>Configured webhook: <code id="sbcCcV3ProviderWebhook">Checking…</code></p><button type="button" id="sbcCcV3ProviderSetup">Configure phone service</button><p id="sbcCcV3ProviderResult" role="status" aria-live="polite"></p></details>':'')+
   (!manual&&!delegated&&role==='account_manager'?'<div class="sbc-cc-v3-control"><button type="button" id="sbcCcV3Spanish">Spanish speaker — route to Spanish Call Station</button></div>':'')+
   '<details class="sbc-cc-v3-history"><summary>Provider-verified call history</summary>'+
    '<button type="button" id="sbcCcV3History">Refresh call history</button><div id="sbcCcV3HistoryRows">No provider history loaded.</div></details>'+
   '</section>';
 }
 async function api(url,init={}){
  const res=await W.fetch(url,{credentials:'same-origin',cache:'no-store',
   headers:{Accept:'application/json',...(init.body?{'Content-Type':'application/json'}:{})},...init});
  const data=await res.json().catch(()=>({}));
  if(!res.ok||data.ok!==true){
   const message=Array.isArray(data.reasons)&&data.reasons.length?data.reasons.map(readableReason).join(' '):readableReason(data.code||data.error||'SERVER_NOT_CONFIRMED');
   throw Error(message);
  }
  return data;
 }
 function callApi(action,body={}){
  if(current?.manual)return api('/api/v6606/crm/call-command/manual/'+action,{method:'POST',body:JSON.stringify({...body,phone:current.account.phone})});
  const endpoint={readiness:'call-readiness',history:'call-history',start:'call-start',authorization:current?.role==='account_manager'?'call-verification':'call-authorization',revoke:'call-revoke'}[action];
  return api('/api/v6606/crm/account-portfolios/'+encodeURIComponent(current.account.id)+'/'+endpoint,['readiness','history'].includes(action)?{}:{method:'POST',body:JSON.stringify(body)});
 }
 async function refresh(previousError=''){
  if(!current||busy)return;
  const id=String(current.account.id),epoch=++readinessEpoch;
  const valid=()=>epoch===readinessEpoch&&current&&String(current.account.id)===id;
  readiness=null;controls();
  const retry=$('sbcCcV3Recheck');if(retry)retry.hidden=true;
  const pill=$('sbcCcV3Pill');if(pill){pill.textContent='CHECKING';pill.dataset.ready='false';}
  try{
   const d=await callApi('readiness');
   if(!valid())return;
   readiness=d;
   if(retry)retry.hidden=!!d.liveCallAvailable&&!previousError;
   note(previousError&&d.liveCallAvailable?previousError:statusText(d,current.role),!!previousError||!d.liveCallAvailable);
   const setupPanel=$('sbcCcV3ProviderPanel');if(setupPanel){setupPanel.hidden=!(d.missingSettings||[]).includes('SBC_CALL_COMMAND_TWIML_APP_SID');if(!setupPanel.hidden)setupPanel.open=true;const webhook=$('sbcCcV3ProviderWebhook');if(webhook)webhook.textContent=d.webhookUrl||'Public URL not configured';}
   if(pill){pill.textContent=d.liveCallAvailable?'READY':d.reasons?.includes('OUTSIDE_CALL_WINDOW')?'AFTER HOURS':'UNAVAILABLE';pill.dataset.ready=String(Boolean(d.liveCallAvailable));}
   controls();
  }catch(e){if(valid()){if(retry)retry.hidden=false;note('Cannot verify call readiness: '+e.message,true);if(pill)pill.textContent='BLOCKED';controls();}}
 }
 async function history(){
  if(!current)return;
  const id=String(current.account.id),target=$('sbcCcV3HistoryRows');
  if(!target)return;target.textContent='Loading authenticated provider events…';
  try{
   const d=await callApi('history');
   if(!current||String(current.account.id)!==id)return;
   target.replaceChildren();
   if(!d.history?.length){target.textContent='No verified Twilio call attempts for this account yet.';return}
   for(const item of d.history){
    const div=W.document.createElement('div');div.className='sbc-cc-v3-history-row';
    const outcomeLabels={connected_completed:'Connected · call ended (party unknown)',connected_in_progress:'Connected',no_answer:'No answer',busy:'Busy',provider_failed:'Provider reported failure',canceled:'Canceled',pending:'Pending provider confirmation',unknown:'Outcome unknown'};
    div.textContent=[item.startedAt,outcomeLabels[item.outcome]||item.providerStatus||item.status,
     item.answeredAt?'Answered: '+item.answeredAt:'',
     Number.isInteger(item.durationSeconds)?'Provider duration: '+item.durationSeconds+'s':'Duration unverified',
     Number.isInteger(item.sipResponseCode)?'SIP '+item.sipResponseCode:'',
     Number.isInteger(item.providerErrorCode)?'Provider error '+item.providerErrorCode:'',
     item.callSid?'Provider ID: '+item.callSid:'Pending provider confirmation'].filter(Boolean).join(' · ');
    target.appendChild(div);
   }
  }catch(e){if(current&&String(current.account.id)===id)target.textContent='Call history unverified: '+e.message}
 }
 function voiceErrorMessage(error){
   const code=String(error?.twilioError?.code??error?.code??'');
   const raw=String(error?.message||error?.twilioError?.message||'Check the connection and try again.').replace(/\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,'[redacted token]').slice(0,180);
   if(['31005','31009','53000'].includes(code))return 'Twilio '+code+': signaling connection lost. Check your network and retry manually; no automatic redial.';
   if(['31105','31204','31205'].includes(code))return 'Twilio '+code+': phone authentication failed. Retry to obtain a fresh access token.';
   return (/^\d{5}$/.test(code)?'Twilio '+code+': ':'')+raw;
  }
  function cancelPrepared(p){
  if(!p?.attemptId||!p.requestId)return;
  api('/api/v6606/crm/call-command/cancel-prepared',{method:'POST',keepalive:true,body:JSON.stringify(p)}).catch(()=>{});
 }
 function cleanupCall(){
  ++attemptEpoch;clearTimer();stopLocalRing();const oldCall=call,oldDevice=device;
  call=null;device=null;busy=false;connecting=false;muted=false;qaBusy=false;qaState='';
  const pending=prepared;prepared=null;cancelPrepared(pending);
  try{oldCall?.disconnect?.()}catch{}
  try{oldDevice?.destroy?.()}catch{}
  controls();
 }
 async function start(){
  if(!current||busy||audioCheckBusy||readiness?.liveCallAvailable!==true)return;
  if(!W.isSecureContext||!W.crypto?.randomUUID||!W.Twilio?.Device){
   return note('Secure HTTPS, browser microphone access and the Twilio Voice SDK are required.',true);
  }
  const id=String(current.account.id),epoch=++attemptEpoch;
  const valid=()=>busy&&epoch===attemptEpoch&&current&&String(current.account.id)===id;
  prepareRingAudio();busy=true;connecting=true;controls();note('Checking microphone before preparing the call…');
  try{
   try{await checkMicrophone(W.navigator?.mediaDevices);}catch(e){
    if(valid()){cleanupCall();const message=String(e?.message||e);const audio=$('sbcCcV3AudioStatus');if(audio)audio.textContent=message;note(message,true);}
    return;
   }
   if(!valid())return;
   note('Preparing your call…');
   if(!requestId)requestId=W.crypto.randomUUID().replace(/-/g,'');
   const sentId=requestId;
   const d=await callApi('start',{requestId:sentId,...(!current.manual&&current.account.phone?{expectedPhone:current.account.phone}:{})});
   const permit={attemptId:d.attemptId,requestId:sentId};
   if(!valid()){cancelPrepared(permit);return;}
   prepared=permit;
   note('Connecting to Twilio. Allow microphone access when prompted.');
   const attemptDevice=device=new W.Twilio.Device(d.token,{logLevel:'warn',enableImprovedSignalingErrorPrecision:true,maxCallSignalingTimeoutMs:30000});
   // Disable SDK's fixed-volume outgoing sound; replace with the local adjustable alert.
   // Carrier early media and connected voice remain untouched.
   attemptDevice.audio?.outgoing?.(false);
   playLocalRing();
   const failed=error=>{
    if(!valid()||device!==attemptDevice)return;
    readiness=null;cleanupCall();requestId='';
    refresh('Phone service error. '+voiceErrorMessage(error)).catch(()=>{});
   };
   attemptDevice.on?.('error',failed);
   const active=await attemptDevice.connect({params:{AttemptId:d.attemptId}});
   if(!valid()){try{active?.disconnect?.()}catch{}return;}
   call=active;connecting=false;startedAt=Date.now();muted=false;
   controls();note('Connecting to the requested business…');
   timer=setInterval(()=>{const el=$('sbcCcV3Timer');if(!el)return;
    const s=Math.floor((Date.now()-startedAt)/1000);
    el.textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
   },1000);
   call.on?.('accept',()=>{if(!valid()||call!==active)return;stopLocalRing();connecting=false;controls();note('Connected. Listen first, confirm the need, and agree on one next step. Save the outcome below when finished.');});
   const ended=()=>{if(!valid()||call!==active)return;readiness=null;cleanupCall();requestId='';refresh().catch(()=>{});history().catch(()=>{});};
   for(const event of ['disconnect','cancel','reject'])call.on?.(event,ended);
   call.on?.('reconnecting',()=>{if(valid()&&call===active)note('Connection interrupted. Restoring this call…');});
    call.on?.('reconnected',()=>{if(valid()&&call===active)note('Call connection restored.');});
    call.on?.('error',failed);
  }catch(e){
   if(!valid())return;
   readiness=null;cleanupCall();requestId='';
   refresh('Call did not connect. '+voiceErrorMessage(e)).catch(()=>{});
  }
 }
 function end(){if(!busy)return;note('Ending the call…');readiness=null;cleanupCall();requestId='';refresh().catch(()=>{});history().catch(()=>{})}
 function mute(){if(!call)return;muted=!muted;try{call.mute(muted);controls();note(muted?'Microphone muted.':'Microphone active.')}catch{muted=!muted;note('Mute not available.',true)}}
 async function setupProvider(){
  if(!current||current.role!=='owner'||busy||providerSetupBusy)return;
  const webhookUrl=String(readiness?.webhookUrl||'');
  if(!/^https:\/\//.test(webhookUrl)){note('Public Command Center URL must be configured first.',true);return;}
  if(!W.confirm('Configure the dedicated SBC Call Command V3 application for this exact published webhook?\n'+webhookUrl+'\nNo calls will be placed.'))return;
  providerSetupBusy=true;controls();
  const result=$('sbcCcV3ProviderResult');if(result)result.textContent='Verifying Twilio application and saving encrypted configuration…';
  try{
   const d=await api('/api/v6606/crm/call-command/provider-setup',{method:'POST',body:JSON.stringify({confirm:true,webhookUrl})});
   if(!d.durable||!d.configured)throw Error('PROVIDER_SETUP_UNCONFIRMED');
   if(result)result.textContent='Configuration saved. Use a controlled test call to confirm audio.';
   await refresh();
   if(current)note(statusText(readiness,current.role),!readiness?.liveCallAvailable);
  }catch(e){if(result)result.textContent='Phone service setup not confirmed: '+e.message;}
  finally{providerSetupBusy=false;controls();}
 }
 async function saveQa(action){
  if(!call||!prepared||qaBusy)return;
  if(action==='consent'&&!W.confirm('Confirm every participant affirmatively agreed after hearing the disclosure. This logs your attestation only; no recording will start.'))return;
  const p=prepared,epoch=attemptEpoch,target=$('sbcCcV3QaStatus');qaBusy=true;controls();
  try{
   const body=action==='consent'?{action,allPartiesAgreed:true,disclosureVersion:'SBC_QA_DISCLOSURE_V1'}:{action};
   const d=await api('/api/v6606/crm/call-command/qa/'+encodeURIComponent(p.attemptId)+'/consent',{method:'POST',body:JSON.stringify(body)});
   if(epoch!==attemptEpoch||prepared!==p)return;
   if(d.durable!==true||d.recordingEnabled!==false||d.audioAvailable!==false)throw Error('QA_SAVE_UNCONFIRMED');
   qaState=d.result.state;target.textContent=qaState.replace(/_/g,' ')+' · saved. No audio recorded.';
  }catch(e){if(epoch===attemptEpoch&&target)target.textContent='Consent not confirmed: '+e.message+'. Continue without recording.';}
  finally{if(epoch===attemptEpoch){qaBusy=false;controls();}}
 }
 function onClick(e){
  const el=e.target.closest('button');if(!el||!host?.contains(el))return;
  if(el.id==='sbcCcV3Recheck')return void refresh();
  if(el.id==='sbcCcV3AudioCheck')return void runAudioCheck();
  if(el.id==='sbcCcV3RingTest'&&!busy){const s=$('sbcCcV3RingStatus');const played=playLocalRing();if(s)s.textContent=ringVolume===0?'Local alert muted.':played?'Test alert played locally. No call placed.':'Local audio unavailable in this browser.';return;}
  if(el.id==='sbcCcV3ProviderSetup')return void setupProvider();
  if(el.id==='sbcCcV3Call')return void start();
  if(el.id==='sbcCcV3End')return void end();
  if(el.id==='sbcCcV3Consent')return void saveQa('consent');
  if(el.id==='sbcCcV3Decline')return void saveQa('decline');
  if(el.id==='sbcCcV3Withdraw')return void saveQa('withdraw');
  if(el.id==='sbcCcV3Mute')return void mute();
  if(el.id==='sbcCcV3History')return void history();
  if(el.id==='sbcCcV3Spanish'){
   if(!current||current.manual||current.role!=='account_manager'||busy)return;
   W.document.dispatchEvent(new W.CustomEvent('sbc:spanish-language-report',{detail:{accountId:String(current.account.id)}}));return;
  }
  const digit=el.dataset.sbcV3Digit;
  if(digit&&call){try{call.sendDigits(digit);note('Keypad tone sent.')}catch{note('Keypad tone unavailable.',true)}}
 }
 function onShortcut(e){
  if(!host||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  if(/^(INPUT|TEXTAREA|SELECT)$/.test(String(e.target?.tagName||'')))return;
  const key=String(e.key||'').toLowerCase();
  if(key==='c'&&!$('sbcCcV3Call')?.disabled){e.preventDefault();start();}
  if(key==='m'&&!$('sbcCcV3Mute')?.disabled){e.preventDefault();mute();}
  if(key==='e'&&!$('sbcCcV3End')?.disabled){e.preventDefault();end();}
 }
 function open({account,role,lang='en',manual=false,delegated=false}={}){
  if(!account||!['owner','account_manager'].includes(role)||typeof window==='undefined')return;
  if(busy)return;
  close();W=window;ringVolume=readRingVolume();current={account,role,lang,manual,delegated};
  const target=$(manual?'sbcAmIndependentPhoneHost':delegated?'sbcDelegatedCallbackPhoneHost':'sbcCallCommandV1');if(!target)return;
  host=$('sbcCallCommandLiveV3');
  if(!host){host=W.document.createElement('div');host.id='sbcCallCommandLiveV3';target.appendChild(host);
   host.addEventListener('click',onClick);
   W.document.addEventListener('keydown',onShortcut);
  }
  host.innerHTML=render(current);
  $('sbcCcV3RingVolume')?.addEventListener('input',e=>{if(busy)return;ringVolume=clampRingVolume(e.target.value);const v=$('sbcCcV3RingValue');if(v)v.textContent=ringVolume+'%';try{W.localStorage.setItem('sbc.call.localRingVolume.v1',String(ringVolume))}catch{}});
  controls();refresh().catch(()=>{});
 }
 function close(){stopLocalRing();if(ringContext){try{ringContext.close().catch(()=>{})}catch{}ringContext=null;}++readinessEpoch;if(busy){readiness=null;cleanupCall();}W?.document?.removeEventListener('keydown',onShortcut);current=null;readiness=null;requestId='';if(host)host.remove();host=null}
 const isBusy=()=>busy;
 function openManual({phone,role,lang='en'}={}){if(!/^\+[1-9]\d{7,14}$/.test(String(phone||'')))return;open({account:{id:'manual:'+phone,phone,businessName:'Manual call'},role,lang,manual:true});}
 return Object.freeze({open,openManual,close,isBusy,render,statusText,readableReason,checkMicrophone,voiceErrorMessage});
});
