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
  timer=null,startedAt=0,requestId='',readiness=null,attemptEpoch=0,readinessEpoch=0;
 const $=id=>W?.document?.getElementById(id);
 const escapeHtml=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function note(s,error=false){const n=$('sbcCcV3Status');if(n){n.textContent=String(s);n.dataset.error=String(Boolean(error));}}
 function clearTimer(){if(timer){clearInterval(timer);timer=null;}}
 function controls(){
  const allowed=readiness?.liveCallAvailable===true;
  for(const [id,disabled] of [['sbcCcV3Call',busy||audioCheckBusy||!allowed],['sbcCcV3End',!busy],
   ['sbcCcV3Mute',!call],['sbcCcV3History',busy],['sbcCcV3ProviderSetup',busy||providerSetupBusy],['sbcCcV3AudioCheck',busy||audioCheckBusy]]){
   const el=$(id);if(el)el.disabled=disabled;
  }
  const active=$('sbcCcV3Active');if(active)active.hidden=!busy;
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
  BILINGUAL_ACCOUNT_MANAGER_APPROVAL_REQUIRED:'This Spanish callback needs an owner-approved bilingual Account Manager.',
  SPANISH_CALLBACK_NOT_DUE:'This Spanish callback is scheduled for a later time.',
  CONTACT_SUPPRESSED:'This account is suppressed and must not be called.',
  OWNER_REVOCATION_ACTIVE:'The owner revoked permission. Do not call or reauthorize this account.',
  CALL_AUTHORIZATION_REQUIRED:'Document contact calling verification.',
  CALL_AUTHORIZATION_EXPIRED:'Contact calling verification has expired.',
  OUTSIDE_CALLING_HOURS:'Wait until the approved local calling window.',
  PHONE_INVALID:'Add and verify a valid business phone number.',
  USE_EXISTING_CONTACT:'Use the existing assigned contact for this number.',
  DNC_PHONE_SUPPRESSED:'This number is on the do-not-call list.',
  DNC_PHONE_CHECK_INCOMPLETE:'Calling is on hold until contact records can be checked.',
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
  if(payload.liveCallAvailable===true)return 'Ready for an approved manual call. Press Call Now when you are ready.';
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
  if(other.length)parts.push('Other holds: '+other.map(readableReason).map(sentence).join(' '));
  return 'Calling is unavailable: '+(parts.join(' ')||'Owner verification required.');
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
 function render({account,role,lang,manual=false}){
  const es=lang==='es';
  const name=escapeHtml(account.businessName||account.business_name||account.name||'Selected business');
  const phone=escapeHtml(account.phone||'Phone pending verification');
  return '<section class="sbc-cc-v3" aria-label="SBC verified live calling">'+
   '<div class="sbc-cc-v3-focus"><span>FOCUS MODE</span><strong>'+name+'</strong><small>'+phone+'</small></div>'+
   '<div class="sbc-cc-v3-head"><div><p class="sbc-cc-v3-kicker">SBC CALL COMMAND / VERIFIED MANUAL DIALER</p>'+
   '<h4>'+(es?'Consola de llamada':'Call Console')+'</h4>'+
   '<p>'+(es?'Una cuenta, una conversación y un próximo paso claro.':'One conversation, one clear next step.')+'</p></div>'+
   '<span class="sbc-cc-v3-pill" id="sbcCcV3Pill">CHECKING</span></div>'+
   '<div class="sbc-cc-v3-stage" aria-label="Call workflow"><span class="active">1 · Verify</span><span>2 · Connect</span><span>3 · Listen</span><span>4 · Save outcome</span></div>'+
   '<div class="sbc-cc-v3-control"><button type="button" id="sbcCcV3Call" disabled class="sbc-cc-v3-start">☎ '+(es?'Llamar ahora':'Call Now')+' <kbd>Alt+C</kbd></button>'+
   '<button type="button" id="sbcCcV3Mute" disabled>Mute microphone <kbd>Alt+M</kbd></button>'+
   '<button type="button" id="sbcCcV3End" disabled class="sbc-cc-v3-end">■ '+(es?'Finalizar':'End Call')+' <kbd>Alt+E</kbd></button>'+
   '<span id="sbcCcV3Timer" aria-label="Call duration" aria-live="off">00:00</span></div>'+
   '<div class="sbc-cc-v3-control"><button type="button" id="sbcCcV3AudioCheck">Test microphone & headset setup</button><span id="sbcCcV3AudioStatus" role="status" aria-live="polite">No call is placed by this check.</span></div>'+
   '<div id="sbcCcV3Digits"><p>Dialpad · tones enabled during a connected call</p><div class="sbc-cc-v3-keys">'+
    ['1','2','3','4','5','6','7','8','9','*','0','#'].map(n=>'<button type="button" data-sbc-v3-digit="'+n+'" disabled aria-label="Send '+n+' tone">'+n+'</button>').join('')+
   '</div></div>'+
   '<div class="sbc-cc-v3-guidance"><span aria-hidden="true">✓</span><p id="sbcCcV3Status" role="status" aria-live="polite">Checking the authenticated CRM record…</p></div>'+
   '<p class="sbc-cc-v3-disclaimer">No automated dialing or recording. Twilio charges apply only if a permitted call is placed. Follow applicable calling, DNC and recording rules.</p>'+
   '<div id="sbcCcV3Active" hidden><span class="sbc-cc-v3-live-dot"></span><div><strong>Live call in progress</strong><p>Stay on this account. Listen first, take factual notes, then save one clear outcome below.</p></div></div>'+
   (role==='owner'?'<details class="sbc-cc-v3-owner" id="sbcCcV3ProviderPanel" hidden><summary>Owner: phone service setup</summary><p>Configure the dedicated Call Command V3 TwiML application using the existing Twilio credentials. The identifier is stored in the encrypted vault; no extra GoDaddy secret or test call is required.</p><p>Configured webhook: <code id="sbcCcV3ProviderWebhook">Checking…</code></p><button type="button" id="sbcCcV3ProviderSetup">Configure phone service</button><p id="sbcCcV3ProviderResult" role="status" aria-live="polite"></p></details>':'')+
   ((role==='owner'||(role==='account_manager'&&!manual))?'<details class="sbc-cc-v3-owner"'+(role==='account_manager'?' open':'')+'><summary>'+(role==='owner'?'Owner: verify or revoke calling permission':'Verify this assigned contact — no owner approval required')+'</summary>'+
    '<p>Only record verification after independently checking the phone, applicable Do Not Call rules and lawful outreach basis. This is a seven-day, phone-specific documented attestation—not automated legal verification.</p>'+
    '<form id="sbcCcV3OwnerForm"><label>Prospect time zone<input name="prospectTimeZone" placeholder="e.g. America/New_York" required></label>'+
    '<label>Verification evidence and source<textarea name="evidence" minlength="24" maxlength="1200" required placeholder="Document when and where DNC screening, phone verification and lawful basis were checked."></textarea></label>'+
    '<label class="sbc-cc-v3-checkbox"><input type="checkbox" name="phoneVerified" required> I verified this phone number.</label>'+
    '<label class="sbc-cc-v3-checkbox"><input type="checkbox" name="dncChecked" required> I checked the applicable Do Not Call restrictions.</label>'+
    '<label class="sbc-cc-v3-checkbox"><input type="checkbox" name="callingAuthorized" required> This contact is authorized for the intended manual call.</label>'+
    '<label class="sbc-cc-v3-checkbox"><input type="checkbox" name="basis" required> The lawful outreach basis is documented.</label>'+
    '<label class="sbc-cc-v3-checkbox"><input type="checkbox" name="policyReviewed" required> I reviewed applicable calling requirements.</label>'+
    '<div class="sbc-cc-v3-control"><button type="submit" id="sbcCcV3Verify">Save verification</button>'+
    (role==='owner'?'<button type="button" id="sbcCcV3Revoke" class="sbc-cc-v3-end">Revoke permission</button>':'')+'</div></form></details>':'')+
   '<details class="sbc-cc-v3-history"><summary>Provider-verified call history</summary>'+
    '<button type="button" id="sbcCcV3History">Refresh call history</button><div id="sbcCcV3HistoryRows">No provider history loaded.</div></details>'+
   '</section>';
 }
 async function api(url,init={}){
  const res=await W.fetch(url,{credentials:'same-origin',cache:'no-store',
   headers:{Accept:'application/json',...(init.body?{'Content-Type':'application/json'}:{})},...init});
  const data=await res.json().catch(()=>({}));
  if(!res.ok||data.ok!==true)throw Error(String(data.code||data.error||'SERVER_NOT_CONFIRMED'));
  return data;
 }
 function callApi(action,body={}){
  if(current?.manual)return api('/api/v6606/crm/call-command/manual/'+action,{method:'POST',body:JSON.stringify({...body,phone:current.account.phone})});
  const endpoint={readiness:'call-readiness',history:'call-history',start:'call-start',authorization:current?.role==='account_manager'?'call-verification':'call-authorization',revoke:'call-revoke'}[action];
  return api('/api/v6606/crm/account-portfolios/'+encodeURIComponent(current.account.id)+'/'+endpoint,['readiness','history'].includes(action)?{}:{method:'POST',body:JSON.stringify(body)});
 }
 async function refresh(){
  if(!current)return;
  const id=String(current.account.id),epoch=++readinessEpoch;
  const valid=()=>epoch===readinessEpoch&&current&&String(current.account.id)===id;
  readiness=null;controls();
  const pill=$('sbcCcV3Pill');if(pill)pill.textContent='CHECKING';
  try{
   const d=await callApi('readiness');
   if(!valid())return;
   readiness=d;note(statusText(d,current.role),!d.liveCallAvailable);
   const setupPanel=$('sbcCcV3ProviderPanel');if(setupPanel){setupPanel.hidden=!(d.missingSettings||[]).includes('SBC_CALL_COMMAND_TWIML_APP_SID');if(!setupPanel.hidden)setupPanel.open=true;const webhook=$('sbcCcV3ProviderWebhook');if(webhook)webhook.textContent=d.webhookUrl||'Public URL not configured';}
   if(pill){pill.textContent=d.liveCallAvailable?'READY':'REVIEW REQUIRED';pill.dataset.ready=String(Boolean(d.liveCallAvailable));}
   controls();
  }catch(e){if(valid()){note('Cannot verify call readiness: '+e.message,true);if(pill)pill.textContent='BLOCKED';controls();}}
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
    div.textContent=[item.startedAt,item.status,item.providerStatus,item.callSid?'Provider ID: '+item.callSid:'Pending provider confirmation'].filter(Boolean).join(' · ');
    target.appendChild(div);
   }
  }catch(e){if(current&&String(current.account.id)===id)target.textContent='Call history unverified: '+e.message}
 }
 function cleanupCall(){
  ++attemptEpoch;clearTimer();const oldCall=call,oldDevice=device;
  call=null;device=null;busy=false;connecting=false;muted=false;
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
  busy=true;connecting=true;controls();note('Checking microphone before preparing the call…');
  try{
   try{await checkMicrophone(W.navigator?.mediaDevices);}catch(e){
    if(valid()){cleanupCall();const message=String(e?.message||e);const audio=$('sbcCcV3AudioStatus');if(audio)audio.textContent=message;note(message,true);}
    return;
   }
   if(!valid())return;
   note('Preparing a one-use, server-authorized call…');
   if(!requestId)requestId=W.crypto.randomUUID().replace(/-/g,'');
   const d=await callApi('start',{requestId});
   if(!valid())return;
   note('Connecting to Twilio. Allow microphone access when prompted.');
   const attemptDevice=device=new W.Twilio.Device(d.token,{logLevel:'warn'});
   const active=await attemptDevice.connect({params:{AttemptId:d.attemptId}});
   if(!valid()){try{active?.disconnect?.()}catch{}return;}
   call=active;connecting=false;startedAt=Date.now();muted=false;
   controls();note('Connecting to the requested business…');
   timer=setInterval(()=>{const el=$('sbcCcV3Timer');if(!el)return;
    const s=Math.floor((Date.now()-startedAt)/1000);
    el.textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
   },1000);
   call.on?.('accept',()=>{if(!valid()||call!==active)return;connecting=false;controls();note('Connected. Listen first, confirm the need, and agree on one next step. Save the outcome below when finished.');});
   call.on?.('disconnect',()=>{if(!valid()||call!==active)return;readiness=null;cleanupCall();requestId='';note('Call ended locally. Refreshing call eligibility and provider history.');refresh().catch(()=>{});history().catch(()=>{})});
   call.on?.('error',e=>{if(!valid()||call!==active)return;readiness=null;cleanupCall();requestId='';note('Twilio call error: '+String(e?.message||'Unknown error'),true);refresh().catch(()=>{});history().catch(()=>{})});
  }catch(e){if(!valid())return;readiness=null;cleanupCall();requestId='';note('Call was not established: '+String(e?.message||e)+'. The server may hold this attempt briefly to prevent duplicate calling.',true);refresh().catch(()=>{})}
 }
 function end(){if(!busy)return;note('Ending the call…');readiness=null;cleanupCall();requestId='';refresh().catch(()=>{});history().catch(()=>{})}
 function mute(){if(!call)return;muted=!muted;try{call.mute(muted);controls();note(muted?'Microphone muted.':'Microphone active.')}catch{muted=!muted;note('Mute not available.',true)}}
 async function saveVerification(event){
  event.preventDefault();
  if(!current||busy||!(current.role==='owner'||(current.role==='account_manager'&&!current.manual)))return;
  const f=event.currentTarget;
  if(!f.reportValidity())return;
  const id=String(current.account.id),button=$('sbcCcV3Verify');
  button.disabled=true;note('Saving contact verification in MySQL…');
  try{
   const receipt=await callApi('authorization',{expectedPhone:String(current.account.phone||''),prospectTimeZone:String(f.elements.prospectTimeZone.value),evidence:String(f.elements.evidence.value).trim(),phoneVerified:true,dncChecked:true,callingAuthorized:true,consentOrLegalBasisVerified:true,policyReviewed:true});
   if(receipt.durable!==true)throw Error('CALL_AUTHORIZATION_NOT_DURABLE');
   if(!current||String(current.account.id)!==id||!f.isConnected)return;
   f.reset();note('Contact verification saved. Refreshing server-side calling eligibility…');
   await refresh();
  }catch(e){note('Authorization was not saved: '+e.message,true)}
  finally{button.disabled=false}
 }
 async function revoke(){
  if(!current||current.role!=='owner'||busy)return;
  if(!W.confirm('Revoke account calling authorization immediately?'))return;
  const id=String(current.account.id);
  try{await callApi('revoke');readiness=null;note('Permission revoked and recorded.');await refresh()}
  catch(e){note('Revocation not confirmed: '+e.message,true);readiness=null;controls()}
 }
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
   if(result)result.textContent='Configuration saved. Live calling still requires contact verification and a controlled test.';
   await refresh();
   if(current)note(statusText(readiness,current.role),!readiness?.liveCallAvailable);
  }catch(e){if(result)result.textContent='Phone service setup not confirmed: '+e.message;}
  finally{providerSetupBusy=false;controls();}
 }
 function onClick(e){
  const el=e.target.closest('button');if(!el||!host?.contains(el))return;
  if(el.id==='sbcCcV3AudioCheck')return void runAudioCheck();
  if(el.id==='sbcCcV3ProviderSetup')return void setupProvider();
  if(el.id==='sbcCcV3Call')return void start();
  if(el.id==='sbcCcV3End')return void end();
  if(el.id==='sbcCcV3Mute')return void mute();
  if(el.id==='sbcCcV3History')return void history();
  if(el.id==='sbcCcV3Revoke')return void revoke();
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
 function open({account,role,lang='en',manual=false}={}){
  if(!account||!['owner','account_manager'].includes(role)||typeof window==='undefined')return;
  if(busy)return;
  close();W=window;current={account,role,lang,manual};
  const target=$(manual?'sbcAmIndependentPhoneHost':'sbcCallCommandV1');if(!target)return;
  host=$('sbcCallCommandLiveV3');
  if(!host){host=W.document.createElement('div');host.id='sbcCallCommandLiveV3';target.appendChild(host);
   host.addEventListener('click',onClick);
   W.document.addEventListener('keydown',onShortcut);
  }
  host.innerHTML=render(current);
  host.querySelector('#sbcCcV3OwnerForm')?.addEventListener('submit',saveVerification);
  controls();refresh().catch(()=>{});
 }
 function close(){++readinessEpoch;if(busy){readiness=null;cleanupCall();}W?.document?.removeEventListener('keydown',onShortcut);current=null;readiness=null;requestId='';if(host)host.remove();host=null}
 const isBusy=()=>busy;
 function openManual({phone,role,lang='en'}={}){if(!/^\+[1-9]\d{7,14}$/.test(String(phone||'')))return;open({account:{id:'manual:'+phone,phone,businessName:'Manual call'},role,lang,manual:true});}
 return Object.freeze({open,openManual,close,isBusy,render,statusText,readableReason,checkMicrophone});
});
