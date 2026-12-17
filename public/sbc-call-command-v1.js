(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SBCCallCommand=api;
})(typeof window!=='undefined'?window:{},function(){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const cleanPhone=value=>{
  let s=String(value??'').trim().replace(/[\s().-]/g,'');
  if(/^\d{10}$/.test(s))s='+1'+s;
  else if(/^1\d{10}$/.test(s))s='+'+s;
  return /^\+[1-9]\d{7,14}$/.test(s)?s:'';
 };
 const isSuppressed=a=>Boolean(a?.doNotContact===true||a?.doNotCall===true||a?.salesSuppressed===true||a?.isSuppressed===true||
  /^(?:do not call|do not contact|dnc|opt[ -]?out|unsubscribe|bad number|wrong number|deleted|lost)$/i.test(String(a?.status||'').trim()));
 const validTimeZone=tz=>{
  if(typeof tz!=='string'||tz.length>65)return false;
  try{new Intl.DateTimeFormat('en-US',{timeZone:tz}).format(new Date());return true}catch{return false}
 };
 function localHour(now,timeZone){
  try{return Number(new Intl.DateTimeFormat('en-US',{timeZone,hour:'2-digit',hourCycle:'h23'}).format(now))}
  catch{return -1}
 }
 function callEligibility(account,now=new Date()){
  if(!account||isSuppressed(account))return {allowed:false,reason:'Contact is suppressed. Do not call.'};
  if(account.outcomeDraftPending===true)return {allowed:false,reason:'Unsaved outcome. Resolve the deferred note before calling again.'};
  const phone=cleanPhone(account.phone);
  if(!phone)return {allowed:false,reason:'A valid phone number is required.'};
  return {allowed:true,phone,reason:'Open Call Console for live server readiness. This panel does not initiate a call.'};
 }
 function reviewQueue(accounts,now=new Date()){
  if(!Array.isArray(accounts))return [];
  const seen=new Set();
  return accounts.filter(a=>{
   const id=String(a?.id||'');
   if(!id||seen.has(id)||isSuppressed(a)||!cleanPhone(a.phone)||a.callQueueEligible===false||a.outcomeDraftPending===true)return false;
   if((a.preferredContactLanguage==='es'||['spanish_callback','callback_assigned'].includes(a.salesQueueState))&&a.spanishCallbackCallable!==true)return false;
   seen.add(id);return true;
  }).sort((a,b)=>{
   const due=x=>{const s=String(x?.followUp||'').slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)?Date.parse(s+'T00:00:00Z'):Infinity};
   const da=due(a),db=due(b);
   if(da!==db)return da-db;
   return String(a.businessName||'').localeCompare(String(b.businessName||''))||String(a.id).localeCompare(String(b.id));
  });
 }
 // Classifies only already assigned CRM records. No contact permission or provider action.
 function queueRecovery(accounts,now=new Date()){
  const rows=Array.isArray(accounts)?accounts:[],ready=reviewQueue(rows,now);
  const readySet=new Set(ready);
  const groups={ready,scheduled:[],worked:[],spanish:[],phone:[],language:[],research:[],restricted:[],review:[]};
  for(const a of rows){
   if(readySet.has(a))continue;
   const reason=a?.callQueueReason;
   let group='review';
   if(isSuppressed(a))group='restricted';
   else if(reason==='CRM_RECONCILIATION_REQUIRED'||reason==='INTERACTION_EVIDENCE_UNREADABLE')group='review';
   else if(!cleanPhone(a?.phone)||reason==='PHONE_RESEARCH_REQUIRED')group='phone';
   else if(reason==='SPANISH_HANDOFF'||(a?.preferredContactLanguage==='es'||['spanish_callback','callback_assigned'].includes(a?.salesQueueState))&&a?.spanishCallbackCallable!==true)group='spanish';
   else if(reason==='LANGUAGE_REVIEW')group='language';
   else if(reason==='RESEARCH_UNVERIFIED')group='research';
   else if(reason==='FUTURE_FOLLOWUP')group='scheduled';
   else if(reason==='ALREADY_WORKED_TODAY')group='worked';
   groups[group].push(a);
  }
  return {total:rows.length,groups,contactAuthorized:false};
 }
 function nextAccountId(accounts,currentId,now=new Date(),handled=[]){
  const rows=reviewQueue(accounts,now),done=new Set(Array.from(handled,x=>String(x)));
  const idx=rows.findIndex(x=>String(x.id)===String(currentId));
  for(let step=1;step<=rows.length;step++){
   const row=rows[(idx+step+rows.length)%rows.length];
   if(row&&String(row.id)!==String(currentId)&&!done.has(String(row.id)))return String(row.id);
  }
  return '';
 }
 // Portfolio navigation is not call authorization. Use authenticated assigned records
 // in My Accounts order, independent of the narrower replenishment/review queue.
 function assignedNavigationQueue(accounts){
  if(!Array.isArray(accounts))return [];
  const seen=new Set();
  return accounts.filter(a=>{
   const id=String(a?.id||'');
   if(!id||seen.has(id)||isSuppressed(a)||!cleanPhone(a.phone)||a.outcomeDraftPending===true)return false;
   if(['CONTACT_RESTRICTED','SPANISH_HANDOFF','FUTURE_FOLLOWUP','ALREADY_WORKED_TODAY','PHONE_RESEARCH_REQUIRED'].includes(a.callQueueReason))return false;
   if((a.preferredContactLanguage==='es'||['spanish_callback','callback_assigned'].includes(a.salesQueueState))&&a.spanishCallbackCallable!==true)return false;
   seen.add(id);return true;
  });
 }
 function nextAssignedAccountId(accounts,currentId,now=new Date(),handled=[]){
  if(!Array.isArray(accounts))return '';
  const eligible=new Set(assignedNavigationQueue(accounts).map(a=>String(a.id))),done=new Set(Array.from(handled,String));
  const id=String(currentId),index=accounts.findIndex(a=>String(a?.id)===id);
  for(let step=1;step<=accounts.length;step++){
   const candidate=String(accounts[(index+step+accounts.length)%accounts.length]?.id||'');
   if(candidate!==id&&eligible.has(candidate)&&!done.has(candidate))return candidate;
  }
  return '';
 }
 // A confirmed outcome is not a draft. Saving again must never require re-entry.
 function outcomeNavigation(form,saved,action){
  if(!form)return 'unavailable';
  if(form.dataset?.saving==='yes')return 'saving';
  const dirty=['outcome','note','dueDate'].some(k=>String(form.elements?.[k]?.value||'').trim());
  if(action==='next')return dirty?'draft':'advance';
  return saved&&!dirty?'advance':'validate';
 }
 // Session-memory drafts only: never persist customer notes in browser storage.
 function createOutcomeDraftStore(){
  const drafts=new Map(),fields=['outcome','note','dueDate','callbackTime','callbackZone','callbackContact','callbackRole','callbackResponsibility','callbackProduct','callbackNextAction','callbackCorrection'];
  return Object.freeze({
   capture(id,form,pending){
    id=String(id||'');if(!id||!form||form.dataset?.saving==='yes')return false;
    const values=Object.fromEntries(fields.map(k=>[k,String(form.elements?.[k]?.value||'')]));
    if(!fields.some(k=>values[k].trim())){drafts.delete(id);return true;}
    drafts.set(id,{values,pending:pending&&String(pending.id)===id?{...pending}:null});return true;
   },
   restore(id,form){const d=drafts.get(String(id));if(!d||!form)return null;for(const k of fields)if(form.elements?.[k])form.elements[k].value=d.values[k];return d.pending?{...d.pending}:null;},
   has:id=>drafts.has(String(id)),count:()=>drafts.size,remove:id=>drafts.delete(String(id)),
   retain(ids){const allowed=new Set(Array.from(ids,String));for(const id of drafts.keys())if(!allowed.has(id))drafts.delete(id);},
   clear:()=>drafts.clear()
  });
 }
 function createSaveCoordinator(){
  let armed='';
  return {
   arm(id){armed=String(id||'')},
   confirm(id){if(!armed||String(id)!==armed)return false;armed='';return true},
   clear(){armed=''},
   isArmed(){return Boolean(armed)}
  };
 }
 const words={
  en:{eyebrow:'SBC / CALL COMMAND',title:'Your next conversation, prepared',lead:'One account. One workflow. No unnecessary tabs.',
   ready:'Open Call Console to call',review:'Account review required',phone:'CRM phone',status:'Account stage',follow:'Next follow-up',manager:'Account owner',
   opener:'Conversation starter',script:'Hi, is this the person who handles the website or online presence for',scriptEnd:'? I’m calling from Successful By Choice. Would you have a minute for a quick question about your business website?',
   copy:'Copy opener',copyPhone:'Copy CRM phone',outcome:'Go to call outcome',save:'Save outcome & next account',next:'Next account',reviewNote:'Use Call Now in the Call Console. Recorded opt-outs and system holds remain in effect.',
   device:'Manual device calling requires verified server preflight',queue:'Assigned accounts available to open',nextUp:'Next assigned account',none:'No more unworked assigned accounts to open',manual:'A manual call is not automatically tracked. Save the real outcome below.',
   pending:'Save a factual outcome below; no call will be placed by this panel.'},
  es:{eyebrow:'SBC / CENTRO DE LLAMADAS',title:'Su próxima conversación, preparada',lead:'Una cuenta. Un flujo. Sin pestañas innecesarias.',
   ready:'Verificación para llamada manual aprobada',review:'Falta verificar el permiso',phone:'Teléfono en CRM',status:'Estado de cuenta',follow:'Próximo seguimiento',manager:'Responsable',
   opener:'Inicio de conversación',script:'Hola, ¿hablo con la persona que se encarga de la página web o la presencia digital de',scriptEnd:'? Le llamo de Successful By Choice. ¿Tiene un minuto para una pregunta sobre la página web de su negocio?',
   copy:'Copiar guion',copyPhone:'Copiar teléfono del CRM',outcome:'Ir al resultado',save:'Guardar resultado y siguiente cuenta',next:'Siguiente cuenta',reviewNote:'Los datos del CRM no prueban consentimiento. Utilice llamadas autorizadas solo después de la verificación.',
   device:'La llamada requiere autorización del servidor',queue:'Cuentas asignadas disponibles',nextUp:'Siguiente cuenta asignada',none:'No hay más cuentas asignadas disponibles',manual:'La llamada manual no se registra automáticamente. Guarde el resultado real abajo.',
   pending:'Guarde el resultado real abajo. Este panel no realiza llamadas.'}
 };
 function render(a,accounts,lang='en',now=new Date(),handled=[]){
  const w=words[lang==='es'?'es':'en'],elig=callEligibility(a,now),queue=assignedNavigationQueue(accounts),next=nextAssignedAccountId(accounts,a?.id,now,handled);
  const nextName=next?queue.find(x=>String(x.id)===next)?.businessName||next:w.none;
  const name=String(a?.businessName||'the business').slice(0,220);
  const opener=w.script+' '+name+w.scriptEnd;
  const phone=cleanPhone(a?.phone);
  return `<div class="sbc-cc-top"><div><p class="sbc-cc-eyebrow">${w.eyebrow}</p><h3>${w.title}</h3><p>${w.lead}</p></div><span class="sbc-cc-badge ${elig.allowed?'sbc-cc-ready':'sbc-cc-review'}">${elig.allowed?w.ready:w.review}</span></div>
   <div class="sbc-cc-grid"><div class="sbc-cc-main"><dl class="sbc-cc-facts"><div><dt>${w.phone}</dt><dd>${esc(a?.phone||'Not provided')}</dd></div><div><dt>${w.status}</dt><dd>${esc(a?.status||'Not verified')}</dd></div><div><dt>${w.follow}</dt><dd>${esc(a?.followUp||'Not scheduled')}</dd></div><div><dt>${w.manager}</dt><dd>${esc(a?.managerId||'Not assigned')}</dd></div></dl>
    <div class="sbc-cc-preflight" role="note"><strong>${esc(elig.reason)}</strong><p>${w.reviewNote}</p></div>
    <h4>${w.opener}</h4><blockquote class="sbc-cc-script">${esc(opener)}</blockquote>
    <div class="sbc-cc-actions"><button type="button" data-sbc-cc="copy-script">${w.copy}</button>
      <button type="button" data-sbc-cc="copy-phone" ${!phone||isSuppressed(a)?'disabled':''}>${w.copyPhone}</button>
      <button type="button" data-sbc-cc="outcome">${w.outcome}</button></div>
    <p class="sbc-cc-small">${elig.allowed?w.manual:w.pending}</p></div>
   <aside class="sbc-cc-side" aria-label="Account workflow"><strong>${w.queue}: ${queue.length}</strong><p>${w.nextUp}</p><p class="sbc-cc-next-name">${esc(nextName)}</p>
    <button type="button" class="sbc-cc-save" data-sbc-cc="save-next">${w.save}</button>
    <button type="button" data-sbc-cc="next" ${next?'':'disabled'}>${w.next}</button><p class="sbc-cc-small">${w.pending}</p>
   </aside></div><p id="sbcCallCommandStatus" role="status" aria-live="polite" class="sbc-cc-status"></p>`;
 }
 let current=null,confirmedAccount='';
 const handled=new Set();
 const coordinator=createSaveCoordinator();
 function mount(){
  const doc=window.document,detail=doc.getElementById('accountDetail');if(!detail)return null;
  let host=doc.getElementById('sbcCallCommandV1');
  if(!host){host=doc.createElement('section');host.id='sbcCallCommandV1';host.className='sbc-call-command';host.setAttribute('aria-label','SBC Call Command');
   detail.insertBefore(host,doc.getElementById('sbcManagerQuickActions')||detail.firstChild);
   host.addEventListener('click',onClick);
  }
  return host;
 }
 function notice(msg){const el=window.document.getElementById('sbcCallCommandStatus');if(el)el.textContent=msg}
 async function clipboard(text,success){
  try{if(!window.isSecureContext||!window.navigator?.clipboard?.writeText)throw Error('Clipboard requires HTTPS');
   await window.navigator.clipboard.writeText(text);notice(success)}
  catch{notice('Clipboard unavailable. Select and copy the text manually. No outbound action occurred.')}
 }
 function next(){
  if(!current)return;
  if(window.SBCCallCommandLiveV3?.isBusy())return notice('End the active call before switching accounts.');
  const nextId=nextAssignedAccountId(current.accounts,current.account.id,new Date(),handled);
  if(!nextId){notice('No more unworked assigned accounts to open. Return to My Accounts to review the full portfolio.');return}
  const form=window.document.getElementById('sbcManagerOutcomeForm');let deferred=false;
  if(form&&!form.closest('[hidden]')){
   const decision=outcomeNavigation(form,confirmedAccount===String(current.account.id),'next');
   if(decision==='saving')return notice('Saving the outcome. Stay on this account until the CRM confirms it.');
   if(decision==='draft'){
    if(current.onDefer?.()!==true)return notice('Could not preserve the unsaved outcome. Stay on this account.');
    deferred=true;
   }
  }
  coordinator.clear();handled.add(String(current.account.id));current.onNext(nextId);
  if(deferred)notice('Previous outcome deferred in this open workspace only, not saved to CRM. Reopen it in My Accounts before leaving.');
 }
 function onClick(e){
  if(!current)return;
  const b=e.target.closest('[data-sbc-cc]');if(!b)return;
  const a=current.account,act=b.dataset.sbcCc;
  if(act==='copy-script'){
   const w=words[current.lang==='es'?'es':'en'];return void clipboard(w.script+' '+String(a.businessName||'the business')+w.scriptEnd,'Conversation starter copied.');
  }
  if(act==='copy-phone'&&!isSuppressed(a)&&cleanPhone(a.phone))return void clipboard(cleanPhone(a.phone),'CRM phone copied. Confirm outreach eligibility before calling.');
  if(act==='outcome'){const field=window.document.querySelector('#sbcManagerOutcomeForm select[name="outcome"]');
   field?.scrollIntoView({behavior:'smooth',block:'center'});field?.focus();return}
  if(act==='next')return void next();
  if(act==='save-next'){
   const form=window.document.getElementById('sbcManagerOutcomeForm');
   if(!form||form.closest('[hidden]'))return void notice('Outcome form is unavailable. Nothing was saved.');
   if(window.SBCCallCommandLiveV3?.isBusy())return void notice('End the active call before saving and switching accounts.');
   const decision=outcomeNavigation(form,confirmedAccount===String(a.id),'save-next');
   if(decision==='saving')return void notice('Saving the outcome. Please do not submit it again.');
   if(decision==='advance')return void next();
   if(!form.reportValidity())return void notice('Complete the required outcome and notes before saving.');
   const id=String(a.id);
   coordinator.arm(id);notice('Saving in authoritative CRM. Next account opens only after confirmed persistence.');
   form.requestSubmit();
  }
 }
 function open({account,accounts,role,lang='en',onNext,onDefer}={}){
  if(!account||!['owner','account_manager'].includes(role)||typeof onNext!=='function')return clear();
  const id=String(account.id||'');if(!id||!Array.isArray(accounts))return clear();
  coordinator.clear();if(String(current?.account?.id||'')!==id)confirmedAccount='';current={account,accounts,lang,onNext,onDefer};
  const host=mount();if(host){host.hidden=false;host.innerHTML=render(account,accounts,lang,new Date(),handled);if(account.outcomeDraftPending)window.SBCCallCommandLiveV3?.close();else window.SBCCallCommandLiveV3?.open({account,role,lang});}
 }
 function saved(id){
  if(!current||String(current.account.id)!==String(id))return;
  confirmedAccount=String(id);
  handled.add(String(id));
  current.account.callQueueEligible=false;
  if(!coordinator.confirm(id)){refreshQueue();notice('Outcome saved in CRM. Use Next Account to open another assigned account.');return}
  handled.add(String(id));
  const target=nextAssignedAccountId(current.accounts,id,new Date(),handled);
  if(target){current.onNext(target)}else notice('Outcome saved. No more unworked assigned accounts to open.');
 }
 function refreshQueue(){
  if(!current||typeof window==='undefined')return;
  const target=nextAssignedAccountId(current.accounts,current.account.id,new Date(),handled);
  const host=window.document.getElementById('sbcCallCommandV1');if(!host)return;
  const name=host.querySelector('.sbc-cc-next-name');
  if(name)name.textContent=target?current.accounts.find(a=>String(a.id)===target)?.businessName||target:words[current.lang==='es'?'es':'en'].none;
  host.querySelectorAll('[data-sbc-cc="next"]').forEach(b=>b.disabled=!target);
 }
 function failed(id){if(current&&String(current.account.id)===String(id)){coordinator.clear();notice('Save was not confirmed. Retry or use Next Account to preserve an unsaved draft; no automatic navigation.')}}
 function clear(){window.SBCCallCommandLiveV3?.close();current=null;confirmedAccount='';coordinator.clear();handled.clear();if(typeof window!=='undefined'){const host=window.document.getElementById('sbcCallCommandV1');if(host){host.hidden=true;host.replaceChildren()}}}
 return Object.freeze({cleanPhone,isSuppressed,callEligibility,reviewQueue,queueRecovery,nextAccountId,assignedNavigationQueue,nextAssignedAccountId,outcomeNavigation,createOutcomeDraftStore,createSaveCoordinator,render,open,saved,refreshQueue,failed,clear});
});
