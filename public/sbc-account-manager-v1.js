/* SBC Account Management OS — authenticated tenant server owns every record.
 * Browser stores no customer details. All writes are server-authorized.
 */
(()=>{'use strict';
 const $=id=>document.getElementById(id),state={view:'today',portfolioStatus:'pending',accounts:[],handoffs:[],handoffStatus:'pending',channels:[],posts:[],accountAppointments:[],selected:new URLSearchParams(location.search).get('account')||null,lang:'en',role:'',busy:false};
 let accountOrigin=new URLSearchParams(location.search).get('accountView')==='calls'?'calls':'accounts',accountQueueScroll=0;
 const dict={es:{growQuestion:"Pregunte: ¿A dónde dirige a clientes interesados y cómo sabe qué acciones generan consultas?",growExample:"Ejemplo: Un salón puede enlazar un QR de folleto o publicación a una página de servicio y sus opciones de contacto o reserva autorizadas.",growText:"Una web puede ser el destino de tarjetas, folletos, recomendaciones, Google Business Profile, publicaciones y anuncios. Con medición autorizada y privacidad adecuada, se puede conocer qué páginas o campañas generan interés. Las llamadas a la acción ayudan a recibir consultas, sin garantizar ventas.",growTitle:"6 · Impulsar el marketing y el crecimiento",controlQuestion:"Pregunte: Si mañana su Facebook no estuviera disponible, ¿dónde encontrarían sus clientes información actualizada?",controlExample:"Ejemplo: Un restaurante puede mantener su menú y horarios en su web y enlazarlos desde redes sociales, códigos QR e impresos.",controlText:"Una web en un dominio controlado por la empresa ofrece un hogar coherente para su marca, servicios y contacto. Complementa Facebook, Instagram y directorios. Las plataformas pueden cambiar reglas, alcance o acceso; una web añade un canal propio sujeto a alojamiento y renovación del dominio.",controlTitle:"5 · Controlar su marca digital",showcaseQuestion:"Pregunte: ¿Sus clientes conocen toda su oferta o suele explicar cada servicio por separado?",showcaseExample:"Ejemplo: Un negocio de detallado de autos puede explicar paquetes, mostrar fotos reales y describir qué incluye cada servicio.",showcaseText:"Una web permite explicar toda la oferta: categorías, fotos, menús, precios autorizados y preguntas frecuentes. Ayuda a comparar opciones y entender su valor antes de hablar con el dueño. Los ejemplos claros reducen explicaciones repetidas.",showcaseTitle:"4 · Mostrar productos y servicios",contactQuestion:"Pregunte: ¿Cómo solicitan citas o presupuestos cuando está ocupado o cerrado?",contactExample:"Ejemplo: Una barbería puede publicar horarios y su enlace de reservas existente para evitar preguntas repetidas.",trustQuestion:"Pregunte: ¿Qué encontraría en línea un cliente nuevo para confiar en su trabajo?",trustExample:"Ejemplo: Un contratista puede mostrar fotos reales y credenciales comprobadas antes de recibir una solicitud de cotización.",findQuestion:"Pregunte: Cuando alguien busca su servicio, ¿dónde puede conocer su negocio?",findExample:"Ejemplo: Una tienda de neumáticos puede explicar tamaños, servicios y ubicación para orientar a quien busca cerca.",siteValue:"¿Por qué una página web?",siteValueTitle:"6 razones por las que una empresa puede beneficiarse de una web",siteValueHelp:"Use estas explicaciones, ejemplos y preguntas para identificar las necesidades reales. No prometa posiciones ni ventas. Confirme el paquete autorizado antes de ofrecer funciones.",findTitle:"1 · Que le encuentren",findText:"Una web ofrece un destino central al buscar una empresa por nombre, ubicación o servicio. Las descripciones, horarios y datos de contacto precisos ayudan a clientes y buscadores a entender su oferta. Puede apoyar la visibilidad, sin garantizar una posición en Google.",trustTitle:"2 · Inspirar confianza",trustText:"Una web profesional y precisa ayuda al cliente a evaluar una empresa antes de contratarla. Puede mostrar credenciales verificadas, trabajos reales, políticas y opiniones auténticas con permiso. La marca coherente y la información correcta ayudan a decidir.",contactTitle:"3 · Facilitar el contacto",contactText:"Una web puede reunir teléfono, indicaciones, horarios, solicitudes de presupuesto y enlaces de citas en un sitio adaptable al móvil. Los visitantes pueden consultar información fuera del horario comercial y contactar si las funciones están habilitadas. Confirme el alcance del paquete.",siteNeed:"“¿Por qué necesito una página web?”",siteNeedAnswer:"Una web puede ayudar a encontrarle, confiar en su negocio, contactarle, conocer su oferta, reconocer su marca y responder al marketing. ¿Qué beneficio sería más importante para usted?",socialQuestion:"“Pero ya tengo Facebook.”",socialAnswer:"¡Excelente! Mantenga Facebook. Una web ofrece un destino estable para sus publicaciones, servicios, horarios y contacto. No necesita abandonar los canales que funcionan.",careTitle:"Configuración y gestión mensual",careText:"El paquete inicial figura a $199. Una gestión opcional de $79 al mes está en revisión del propietario; no se debe presentar como disponible. Confirme alcance y facturación antes de ofrecerla.",accounts:'Mis cuentas',handoffs:'Transferencias de investigación',social:'Estudio de redes',controls:'Seguridad y controles',connected:'Conectado al CRM de SBC',back:'Centro de mando',signOut:'Cerrar sesión',refresh:'Actualizar',portfolio:'Cartera de clientes asignados',portfolioHelp:'Cada contacto pertenece a una empresa con un administrador responsable.',researchQueue:'Investigación → Gestión de cuentas',researchHelp:'Los clientes potenciales verificados se revisan antes de asignarse.',contentStudio:'Estudio de redes sociales',contentHelp:'Prepare publicaciones para Facebook e Instagram. El dueño autoriza cada publicación.',safety:'Controles operativos',customer:'Cliente',channel:'Cuenta social autorizada',caption:'Texto de la publicación',media:'URL pública HTTPS de la imagen (requerida para Instagram)',link:'URL de destino',createDraft:'Crear borrador',contentQueue:'Publicaciones y aprobaciones',note:'Nota de cuenta',saveNote:'Guardar nota',timeline:'Historial de relaciones',quickTitle:'Una acción · Guardar resultado',quickHelp:'Registre lo ocurrido, conserve el historial y programe el siguiente paso. Esto no realiza llamadas ni envía mensajes.',quickOutcome:'¿Qué sucedió?',quickPick:'Seleccione resultado…',quickConnected:'Hablé con el negocio',quickNoAnswer:'Sin respuesta',quickFollowUp:'Solicitó seguimiento',quickBadNumber:'Número incorrecto · requiere investigación',quickDnc:'No contactar · bloquear ahora',quickDate:'Fecha del próximo seguimiento',quickNote:'¿Qué se aprendió o solicitó?',quickGuard:'Use Llamar ahora en la consola de llamadas. Se respetan los bloqueos y las solicitudes de no contactar. Aquí no se inicia ninguna llamada.',quickSave:'Guardar resultado y siguiente paso',accountSearch:'Buscar cuenta'}};
 const t=k=>dict[state.lang]?.[k]||document.querySelector(`[data-t="${k}"]`)?.dataset.en||k;
 const escapeHtml=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
 const blockedAccount=a=>a?.doNotContact===true||a?.doNotCall===true||a?.salesSuppressed===true||a?.optedOut===true||a?.isSuppressed===true||
  /^(?:do not call|do not contact|dnc|opt.?out|unsubscribe|not interested|lost|deleted|bad number|wrong number)$/i.test(String(a?.status||'').trim());
 const CALLBACK_ZONES=['America/New_York','America/Chicago','America/Denver','America/Los_Angeles','America/Phoenix','America/Anchorage','Pacific/Honolulu','America/Puerto_Rico'];
 function callbackWall(ms,zone){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms).map(x=>[x.type,x.value]));
  return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};
 }
 function callbackInstant(date,time,zone){
  if(!CALLBACK_ZONES.includes(zone)||typeof date!=='string'||typeof time!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('CALLBACK_LOCAL_TIME_INVALID');
  const naive=Date.parse(date+'T'+time+':00Z');
  if(!Number.isFinite(naive)||new Date(naive).toISOString().slice(0,16)!==date+'T'+time)throw Error('CALLBACK_LOCAL_TIME_INVALID');
  const offsets=new Set(),matches=new Set();
  // Sample both sides of any US DST transition, then test the exact wall time.
  for(let delta=-36;delta<=36;delta+=6){
   const sample=naive+delta*3600000,wall=callbackWall(sample,zone);
   offsets.add(Date.parse(wall.date+'T'+wall.time+':00Z')-sample);
  }
  for(const offset of offsets){const instant=naive-offset,wall=callbackWall(instant,zone);if(wall.date===date&&wall.time===time)matches.add(instant);}
  if(matches.size!==1)throw Error(matches.size?'CALLBACK_LOCAL_TIME_AMBIGUOUS':'CALLBACK_LOCAL_TIME_NONEXISTENT');
  return [...matches][0];
 }
 function customerCallbackTime(date,time,zone){
  const instant=callbackInstant(date,time,zone),eastern=callbackWall(instant,'America/New_York');
  // The existing queue is keyed by Eastern wall time. Reject an ambiguous Eastern
  // time rather than silently select the wrong occurrence during fall-back.
  if(callbackInstant(eastern.date,eastern.time,'America/New_York')!==instant)throw Error('CALLBACK_EASTERN_TIME_AMBIGUOUS');
  return {...eastern,scheduledAt:new Date(instant).toISOString(),customerLocalDate:date,customerLocalTime:time,customerTimeZone:zone};
 }
 
 const localToday=()=>miamiToday();
 let pendingQuick=null,quickDrafts=null,quickDraftOwner='';
 const draftStore=()=>quickDrafts||(quickDrafts=window.SBCCallCommand?.createOutcomeDraftStore?.());
 function preserveQuickDraft(){
  if(state.view!=='account'||!state.selected)return true;
  const form=$('sbcManagerOutcomeForm'),account=state.accounts.find(a=>String(a.id)===String(state.selected));
  if(!form||$('sbcManagerQuickActions')?.hidden)return true;
  if(form.dataset.saving==='yes')return false;
  if(state.portfolioStatus!=='verified'||!account)return false;
  const store=draftStore();
  if(!store)return !['outcome','note','dueDate','callbackTime','callbackZone','callbackContact','callbackRole','callbackResponsibility','callbackProduct','callbackNextAction','callbackCorrection'].some(k=>String(form.elements[k]?.value||'').trim());
  if(!store.capture(account.id,form,pendingQuick))return false;
  account.outcomeDraftPending=store.has(account.id);
  return true;
 }
 function hasUnsavedQuickDraft(){
  const form=$('sbcManagerOutcomeForm');
  return Boolean(quickDrafts?.count()||(state.view==='account'&&state.selected&&form&&!$('sbcManagerQuickActions')?.hidden&&['outcome','note','dueDate','callbackTime','callbackZone','callbackContact','callbackRole','callbackResponsibility','callbackProduct','callbackNextAction','callbackCorrection'].some(k=>String(form.elements[k]?.value||'').trim())));
 }
 window.addEventListener('beforeunload',event=>{if(state.portfolioStatus==='verified'&&hasUnsavedQuickDraft()){event.preventDefault();event.returnValue='';}});
 function updateQuickForm(){
  const form=$('sbcManagerOutcomeForm');
  if(!form)return;
  const outcome=form.elements.outcome.value,
   dateField=$('sbcQuickDateField'),
   date=form.elements.dueDate;
  dateField.hidden=!['CONNECTED','FOLLOW_UP_REQUESTED'].includes(outcome);
  date.required=outcome==='FOLLOW_UP_REQUESTED';
  const zone=outcome==='FOLLOW_UP_REQUESTED'?form.elements.callbackZone?.value:'';
  date.min=zone&&CALLBACK_ZONES.includes(zone)?callbackWall(Date.now(),zone).date:localToday();
  const callbackFields=$('sbcCallbackBriefFields');if(callbackFields)callbackFields.hidden=outcome!=='FOLLOW_UP_REQUESTED';
  if(dateField.hidden)date.value='';
  const status=$('sbcQuickStatus');
  if(status&&status.dataset.saved!=='yes')status.textContent=outcome==='DO_NOT_CONTACT'?
   'This immediately suppresses future outreach when saved.':
   outcome==='SPANISH_CALLBACK'?'Route this business to the Spanish Call Station without changing CRM ownership.':
   outcome==='BAD_NUMBER'?'This removes the number from normal outreach pending new research.':
   outcome==='NOT_INTERESTED'?'This marks the prospect not interested and removes it from active calling; it does not create a Do Not Call request.':
   outcome==='LEFT_MESSAGE'?'Record that a voicemail or message was left. This is a manager-reported outcome, not provider-verified call evidence.':
   'Save this internal CRM record; no call or message will be sent.';
 }
 function configureQuickForm(account){
  const section=$('sbcManagerQuickActions');
  if(!section)return;
  section.hidden=!['owner','account_manager'].includes(state.role);
  $('noteForm').hidden=['owner','account_manager'].includes(state.role);
  if(section.hidden)return;
  const form=$('sbcManagerOutcomeForm'),blocked=blockedAccount(account);
  form.reset();form.dataset.saving='';pendingQuick=null;
  $('sbcQuickPhone').textContent='Account phone: '+String(account.phone||'Not verified')+
   ' · Use Call Now in the Call Console for live readiness.';
  $('sbcQuickStatus').dataset.saved='';
  $('sbcQuickStatus').textContent=blocked?
   'Contact suppressed or number invalid. This account is for internal review only.':
   'Ready to record a verified manual outcome. No call or message is initiated.';
  form.querySelectorAll('input,select,textarea,button').forEach(field=>field.disabled=blocked&&!['sbcQuickNext','sbcQuickSaveNext'].includes(field.id));
  $('sbcQuickSave').disabled=blocked;
  pendingQuick=draftStore()?.restore(account.id,form)||null;
  account.outcomeDraftPending=Boolean(draftStore()?.has(account.id));
  updateQuickForm();
  if(account.outcomeDraftPending)$('sbcQuickStatus').textContent='Unsaved draft restored. Resolve this note before calling again. Not saved to CRM; leaving this page may lose it.';
 }
 function setQuickSaving(form,saving,account){
  form.dataset.saving=saving?'yes':'';
  form.querySelectorAll('input,select,textarea,button').forEach(x=>x.disabled=saving||(!['sbcQuickNext','sbcQuickSaveNext'].includes(x.id)&&blockedAccount(account)));
 }
 function finishQuickOutcome(account,form,status,receipt){
  const id=String(account.id);
  if(String(state.selected)!==id)return;
  pendingQuick=null;
  draftStore()?.remove(id);account.outcomeDraftPending=false;
  account.callQueueEligible=false;account.batchHandled=true;account.callQueueReason=account.preferredContactLanguage==='es'?'SPANISH_HANDOFF':'ALREADY_WORKED_TODAY';
  form.reset();
  setQuickSaving(form,false,account);
  status.dataset.saved='yes';status.textContent=receipt;
  updateQuickForm();
  // Confirm navigation immediately after persistence, independent of optional history reads.
  renderAccountGrid();renderProfessionalWorkspace();
  document.dispatchEvent(new Event('sbc:crm-committed'));
  window.SBCCallCommand?.saved(id);
  void replenishQualifiedQueue([id]);
  if(String(state.selected)===id)void loadAccountHistoryV5(id);
 }
 let spanishHandoffBusy=false;
 async function reportSpanishBarrier(accountId){
  const account=state.accounts.find(x=>String(x.id)===String(accountId));
  const form=$('sbcManagerOutcomeForm'),status=$('sbcQuickStatus');
  if(form.dataset.saving==='yes'||spanishHandoffBusy||state.role!=='account_manager'||state.portfolioStatus!=='verified'||!account||String(state.selected)!==String(accountId)||blockedAccount(account)||window.SBCCallCommandLiveV3?.isBusy())return;
  form.elements.outcome.value='SPANISH_CALLBACK';updateQuickForm();
  const note=String(form.elements.note.value||'').trim();
  const reason=('Spanish-speaking business — language barrier reported by assigned manager. '+note).slice(0,1000);
  spanishHandoffBusy=true;setQuickSaving(form,true,account);status.dataset.saved='';status.textContent='Routing to the Spanish Call Station…';
  try{
   const res=await fetch('/api/sales/spanish-callbacks/'+encodeURIComponent(account.id)+'/move',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({managerReportedLanguage:true,reason})});
   const d=await res.json().catch(()=>({}));
   if(!res.ok||d.ok!==true||d.durable!==true)throw Error(d.error||'LANGUAGE_HANDOFF_UNCONFIRMED');
   if(String(state.selected)!==String(account.id))return;
   account.preferredContactLanguage='es';account.salesQueueState=d.queueState;
   finishQuickOutcome(account,form,status,'Saved. Spanish callback queued; CRM account and call history preserved.');
   window.SBCSpanishCallbacks?.reload();message('Spanish callback queued. No call or message was sent.');
  }catch(e){if(String(state.selected)===String(account.id)){window.SBCCallCommand?.failed(String(account.id));status.textContent='Spanish handoff not confirmed: '+String(e.message||e)+'. Refresh or retry.';message(status.textContent,true);}}
  finally{spanishHandoffBusy=false;if(String(state.selected)===String(account.id))setQuickSaving(form,false,account);}
 }
 async function submitQuickOutcome(event){
  event.preventDefault();
  const form=event.currentTarget,status=$('sbcQuickStatus');
  const account=state.accounts.find(x=>String(x.id)===String(state.selected));
  if(form.dataset.saving==='yes')return;
  if(!['owner','account_manager'].includes(state.role)||!account||blockedAccount(account)){
   status.textContent='This account is no longer authorized for contact. Refresh the account.';
   return;
  }
  const body={outcome:String(form.elements.outcome.value),
   note:String(form.elements.note.value||'').trim()};
  if(body.outcome==='SPANISH_CALLBACK'){await reportSpanishBarrier(account.id);return;}
  const due=String(form.elements.dueDate.value||'');
  if(due&&['CONNECTED','FOLLOW_UP_REQUESTED'].includes(body.outcome))body.dueDate=due;
  if(body.outcome==='FOLLOW_UP_REQUESTED')body.callbackBrief=Object.fromEntries(Object.entries({time:'callbackTime',contactName:'callbackContact',contactRole:'callbackRole',responsibility:'callbackResponsibility',product:'callbackProduct',nextAction:'callbackNextAction',businessCorrection:'callbackCorrection'}).map(([key,field])=>[key,String(form.elements[field]?.value||'').trim()]));
  const zone=body.outcome==='FOLLOW_UP_REQUESTED'?String(form.elements.callbackZone?.value||''):'';
  if(zone&&body.callbackBrief){
   if(!body.dueDate||!body.callbackBrief.time){status.textContent='Enter the customer-local date and time, or choose Eastern/date-only if the exact time is unknown.';return;}
   try{const converted=customerCallbackTime(body.dueDate,body.callbackBrief.time,zone);body.dueDate=converted.date;Object.assign(body.callbackBrief,{time:converted.time,customerLocalDate:converted.customerLocalDate,customerLocalTime:converted.customerLocalTime,customerTimeZone:converted.customerTimeZone});}
   catch(e){status.textContent='Time cannot be resolved uniquely: '+e.message+'. Confirm another time with the customer.';return;}
  }
  if(!['CONNECTED','NO_ANSWER','LEFT_MESSAGE','NOT_INTERESTED','FOLLOW_UP_REQUESTED','BAD_NUMBER','DO_NOT_CONTACT'].includes(body.outcome)||
   !body.note.length||body.note.length>1000||revenuePlays.some(([title])=>body.note===title+':')||(body.outcome==='FOLLOW_UP_REQUESTED'&&!body.dueDate)){
   window.SBCCallCommand?.failed(String(account.id));status.textContent='Choose an outcome, write a clear account note, and supply the required date.';
   return;
  }
  if(!window.crypto?.randomUUID){
   window.SBCCallCommand?.failed(String(account.id));status.textContent='A secure browser session is required to save this outcome.';return;
  }
  if(body.outcome==='DO_NOT_CONTACT'&&!window.confirm('Suppress this account from future outreach? This is an immediate CRM safety change.')){window.SBCCallCommand?.failed(String(account.id));return;}
  const signature=JSON.stringify(body),id=String(account.id);
  if(body.callbackBrief?.time&&body.dueDate&&(!pendingQuick||pendingQuick.id!==id||pendingQuick.signature!==signature)){
   const day=new Date(body.dueDate+'T00:00:00Z').getUTCDay(),[h,m]=body.callbackBrief.time.split(':').map(Number),mins=h*60+m;
   const outside=day===0||day===6||mins<600||mins>=960||(mins>=780&&mins<810);
   const converted=zone?'Customer-local '+body.callbackBrief.customerLocalDate+' '+body.callbackBrief.customerLocalTime+' ('+zone+') = '+body.dueDate+' '+body.callbackBrief.time+' Eastern. ':'';
   if(!window.confirm(converted+(outside?'Outside the standard reference hours. ':'')+'Confirm this requested time against your assigned callback schedule (Follow-ups & Tasks). If outside your schedule, offer an in-shift time first and request coverage before promising an appointment. This is not contact authorization.'))return;
  }
  if(!pendingQuick||pendingQuick.id!==id||pendingQuick.signature!==signature){
   pendingQuick={id,signature,requestId:'sbc-action-'+window.crypto.randomUUID().replace(/-/g,'')};
  }
  body.requestId=pendingQuick.requestId;
  setQuickSaving(form,true,account);status.dataset.saved='';
  status.textContent='Saving the outcome and any next step together…';
  try{
   const res=await fetch('/api/v6606/crm/account-portfolios/'+encodeURIComponent(id)+'/interaction',
    {method:'POST',credentials:'same-origin',cache:'no-store',
     headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body)});
   const data=await res.json().catch(()=>({}));
   if(!res.ok||data.ok!==true||data.durable!==true)
    throw Error(data.code||'ACCOUNT_INTERACTION_NOT_CONFIRMED');
   if(String(state.selected)!==id)return;
   pendingQuick=null;
   account.status=data.status;account.followUp=data.followUp;
   applyRecordedActivity(account,data.recordedAt,({CONNECTED:'Spoke with business',NO_ANSWER:'No answer',LEFT_MESSAGE:'Left message',NOT_INTERESTED:'Not interested',FOLLOW_UP_REQUESTED:'Follow-up requested',BAD_NUMBER:'Bad number',DO_NOT_CONTACT:'Do not contact'})[data.outcome]||'Recorded outcome','manager',data.duplicate?null:state.role==='account_manager'?true:null);
   account.doNotContact=data.outcome==='DO_NOT_CONTACT'||account.doNotContact===true;
   account.salesSuppressed=data.outcome==='BAD_NUMBER'||account.salesSuppressed===true;
   if(blockedAccount(account)){showRevenuePlays(account);void loadCloseDesk(account);}
   const receipt=data.outcome==='BAD_NUMBER'?
    'Saved. Number removed from normal outreach; return the account for research. No automatic retry.':
    data.outcome==='NOT_INTERESTED'?
    'Saved. Marked not interested and removed from active calling. This is not a Do Not Call designation.':
    data.outcome==='LEFT_MESSAGE'?
    'Saved. Left message recorded as a manager-reported outcome; provider call evidence remains separate.':
    data.outcome==='DO_NOT_CONTACT'?
    'Saved. Contact is suppressed and follow-up cleared. Do not contact this business.':
    'Saved in the existing CRM. '+(data.followUp?'Next review: '+data.followUp+'. ':'')+
     'No phone call or customer message was sent.';
   finishQuickOutcome(account,form,status,receipt);
  }catch(error){
   if(String(state.selected)!==id)return;
   window.SBCCallCommand?.failed(id);
   status.dataset.saved='';
   status.textContent='Not confirmed: '+String(error.message||error)+
    '. The same Save action safely retries the identical request.';
  }finally{
   if(String(state.selected)===id)setQuickSaving(form,false,account);
  }
 }

/* Phase 9 — authoritative CRM commitments, separate from legacy delivery tasks. */
function bindFollowup360(){
 const host=$('sbcAmFollowup360Results'),refreshBtn=$('sbcAmFollowup360Refresh');if(!host||!refreshBtn)return;
 let epoch=0,loading=false,reminderRows=[],delegatedRows=[];
 const reminder=document.createElement('p');reminder.setAttribute('role','status');reminder.className='muted';host.before(reminder);
 function paintCallbackReminder(){if(state.view!=='followups'||state.portfolioStatus!=='verified'||loading||!reminderRows.length){reminder.textContent='';return;}
  const now=Date.now();
  const due=reminderRows.filter(x=>{try{const t=Date.parse(x.callbackBrief.scheduledAt||customerCallbackTime(x.dueDate,x.callbackBrief.time,'America/New_York').scheduledAt);return Number.isFinite(t)&&t>=now&&t<=now+30*60000;}catch{return false;}});reminder.textContent=due.length?'Callback reminder (loaded CRM snapshot; refresh to confirm): '+due.map(x=>x.businessName+' at '+x.callbackBrief.time+' ET').join(' · '):'';
 }
 setInterval(paintCallbackReminder,30000);
 async function refresh(){
  if(window.SBCCallCommandLiveV3?.isBusy())return;
  if(document.getElementById('sbcDelegatedCallbackPhoneHost')?.querySelector('#sbcCallCommandLiveV3'))window.SBCCallCommandLiveV3?.close();
  reminderRows=[];delegatedRows=[];reminder.textContent='';
  const n=++epoch;if(state.portfolioStatus!=='verified'||!['owner','account_manager'].includes(state.role)){host.textContent='Verified owner or Account Manager portfolio required.';return;}
  const role=state.role;
  loading=true;refreshBtn.disabled=true;host.textContent='Reading current CRM commitments…';
  const original=state.accounts,current=()=>n===epoch&&host.isConnected&&state.accounts===original&&state.portfolioStatus==='verified'&&state.role===role;
  try{
   const d=await api('/api/v6606/crm/account-portfolios/followup-queue');
   if(!current())return;
   if(d?.schema!=='SBC_AM_FOLLOWUP_V1'||d.readOnly!==true||d.contactAuthorized!==false||!Array.isArray(d.items)||!Array.isArray(d.held)||!Array.isArray(d.unscheduledQuotes)||!d.counts)throw Error('FOLLOWUP_EVIDENCE_UNVERIFIED');
   const accountById=new Map(state.accounts.map(a=>[String(a.id),a])),owned=new Set(state.accounts.map(a=>String(a.id))),inScope=a=>role==='owner'||(owned.has(String(a.id))&&!isSpanishAssignedAccount(accountById.get(String(a.id))||a)),rows=d.items.filter(inScope),quote=d.unscheduledQuotes.filter(inScope),held=d.held.filter(inScope);
   const label={overdue:'Overdue · owner review',dueToday:'Due today',upcoming:'Upcoming'};
   const names=new Map((d.managers||[]).map(m=>[String(m.managerId),String(m.name||m.managerId)]));
   const card=a=>{
    const brief=a.callbackBrief&&typeof a.callbackBrief==='object'?a.callbackBrief:null;
    const cv=a.callbackCoverage||{},work=cv.workState||'NONE',key=escapeHtml(cv.commitmentId||'');
    const action=(verb,label)=>'<button type="button" class="button secondary" data-callback-action="'+verb+'" data-callback-id="'+escapeHtml(a.id)+'" data-commitment="'+key+'">'+label+'</button>';
    const workPanel='<p><strong>Callback coverage:</strong> '+escapeHtml(({STANDARD_SHIFT:'Within assigned callback schedule',COVERAGE_REQUIRED:'Outside assigned selling hours or protected break — arrange coverage',OWNER_ASSISTANCE_REQUESTED:'Owner assistance requested',TIME_REVIEW_REQUIRED:'Confirm time in Eastern'})[cv.status]||'Review required')+' · '+escapeHtml(work)+'</p>'+(cv.schedule?'<p class="muted">Schedule: '+escapeHtml(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].filter((_,i)=>cv.schedule.days.includes(i)).join(', ')+' '+cv.schedule.start+'–'+cv.schedule.end+' ET'+(cv.schedule.breakStart?' · protected '+cv.schedule.breakStart+'–'+cv.schedule.breakEnd:'')+(cv.schedule.effectiveDate?' · effective '+cv.schedule.effectiveDate:' · standard reference'))+'</p>':'')+(role==='account_manager'&&cv.requestAvailable?action('request','Request paid callback time'):'')+(role==='account_manager'&&work==='APPROVED'?'<p>Approved for additional work. Clock in using My Time Clock in calling mode, then link the shift here. Clock out after all callback work.</p>'+action('link_shift','Link current callback shift'):'')+(work==='OWNER_ACCEPTED'?'<p>Owner accepted callback responsibility. This does not award sales commission.</p>':'')+(['DELEGATE_OFFERED','DELEGATE_ACCEPTED'].includes(work)?'<p>Another Account Manager '+(work==='DELEGATE_ACCEPTED'?'accepted':'was offered')+' this callback. Your account ownership is unchanged. Coordinate with the owner before promising another time.</p>':'');
    const detail=brief?(brief.customerTimeZone?'<p><strong>Customer-local time (manager reported):</strong> '+escapeHtml(brief.customerLocalDate+' '+brief.customerLocalTime+' · '+brief.customerTimeZone)+'</p>':'<p class="muted">Customer timezone not independently confirmed.</p>')+'<p><strong>Last recorded callback:</strong> '+escapeHtml(brief.time?brief.time+' ET':'Time unconfirmed')+' · '+escapeHtml(brief.responsibility==='owner_help'?'Owner assistance requested — not yet accepted':'Account Manager responsibility')+'</p>'+
     '<p><strong>Contact:</strong> '+escapeHtml(brief.contactName||'Unknown')+' · '+escapeHtml(brief.contactRole||'unknown')+'</p>'+
     '<p><strong>Conversation:</strong> '+escapeHtml(brief.summary||'Not recorded')+'</p>'+
     '<p><strong>Product / need:</strong> '+escapeHtml(brief.product||'Not yet established')+'</p>'+
     (brief.businessCorrection?'<p><strong>Reported correction (verify):</strong> '+escapeHtml(brief.businessCorrection)+'</p>':'')+
     '<p><strong>Next action:</strong> '+escapeHtml(brief.nextAction||'Confirm decision-maker and discovery')+'</p><p class="muted">Recorded by '+escapeHtml(brief.recordedBy||'SBC team')+' · callback request, not a confirmed appointment.</p>':'<p class="muted">No structured callback brief recorded for this commitment.</p>';
    return '<article class="account-card"><strong>'+escapeHtml(a.businessName)+'</strong><p>'+escapeHtml(label[a.priority]||'Quote-stage review')+' · '+escapeHtml(a.dueDate||'No commitment date')+' · '+escapeHtml(a.stage)+' · '+escapeHtml(names.get(String(a.managerId))||'Assigned manager')+'</p>'+detail+workPanel+
     (owned.has(String(a.id))?'<button type="button" class="button secondary" data-am-open="'+escapeHtml(a.id)+'">Open account</button>':'<p class="muted">Open this business from the owner CRM; it is outside the loaded account list.</p>')+
     (role==='account_manager'&&a.dueDate&&!['OWNER_ACCEPTED','DELEGATE_OFFERED','DELEGATE_ACCEPTED'].includes(work)?'<button type="button" class="button secondary" data-followup-complete="'+escapeHtml(a.id)+'" data-expected-date="'+escapeHtml(a.dueDate)+'" data-expected-commitment="'+key+'">Mark resolved</button>':'')+'</article>';
   };
   const due=rows.filter(a=>a.priority!=='upcoming'),upcoming=rows.filter(a=>a.priority==='upcoming');
   reminderRows=rows.filter(a=>a.callbackBrief?.time&&(role==='owner'?a.callbackCoverage?.workState==='OWNER_ACCEPTED':a.callbackCoverage?.status==='STANDARD_SHIFT'&&!['OWNER_ACCEPTED','DELEGATE_OFFERED','DELEGATE_ACCEPTED','REQUESTED'].includes(a.callbackCoverage?.workState)||['APPROVED','SHIFT_LINKED'].includes(a.callbackCoverage?.workState)));
   const ownSchedule=(role==='account_manager'&&Array.isArray(d.schedules)?d.schedules:[]).map(s=>'<p><strong>Your callback schedule:</strong> '+escapeHtml(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].filter((_,i)=>s.current.days.includes(i)).join(', ')+' '+s.current.start+'–'+s.current.end+' ET'+(s.current.breakStart?' · protected '+s.current.breakStart+'–'+s.current.breakEnd:''))+'</p>'+s.future.map(f=>'<p class="muted">Effective '+escapeHtml(f.effectiveDate)+': '+escapeHtml(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].filter((_,i)=>f.days.includes(i)).join(', ')+' '+f.start+'–'+f.end+' ET'+(f.breakStart?' · protected '+f.breakStart+'–'+f.breakEnd:''))+'</p>').join('')).join('');
   delegatedRows=role==='account_manager'&&Array.isArray(d.delegatedCallbacks)?d.delegatedCallbacks.filter(x=>!isSpanishAssignedAccount(accountById.get(String(x.id))||x)):[];
   reminderRows.push(...delegatedRows.filter(x=>x.state==='DELEGATE_ACCEPTED'&&!x.expired).map(x=>({businessName:x.businessName,dueDate:x.date,callbackBrief:{time:x.time,scheduledAt:x.scheduledAt}})));
   const delegatedCard=x=>{const button=(action,label)=>'<button type="button" class="button secondary" data-delegated-action="'+action+'" data-delegated-id="'+escapeHtml(x.id)+'">'+label+'</button>';return '<article class="account-card"><strong>'+escapeHtml(x.businessName)+'</strong><p>'+escapeHtml(x.date+' '+x.time+' ET · '+x.state)+(x.expired?' · expired':'')+'</p><p>'+escapeHtml(x.product||'')+' · '+escapeHtml(x.nextAction||'Confirm requested action')+'</p><p class="muted">Callback only — no account transfer or commission credit.</p>'+(x.state==='DELEGATE_OFFERED'&&!x.expired?button('accept_delegate','Accept callback')+button('decline_delegate','Decline'):'')+(x.state==='DELEGATE_ACCEPTED'?(!x.expired?button('call','Check delegated call readiness'):'')+button('complete','Record completed callback'):'')+'</article>';};
   const notices=d.callbackNotifications;
   const visibleNotices=Array.isArray(notices?.items)?notices.items.filter(n=>{const id=n.customerId??n.accountId??n.id,account=accountById.get(String(id))||state.accounts.find(a=>String(a.businessName||'')===String(n.businessName||''));return role==='owner'||!isSpanishAssignedAccount(account||n);}):[];
   const noticePanel='<details open><summary>Callback alerts · '+escapeHtml(notices?.total??'Unavailable')+'</summary>'+(Array.isArray(notices?.items)?(visibleNotices.length?visibleNotices.map(n=>'<p><strong>'+escapeHtml(n.businessName)+'</strong> · '+escapeHtml(n.date+' '+(n.time||'Time unconfirmed'))+' ET · '+escapeHtml(n.message)+' <small>· '+(n.backgroundRecorded===true?'Background receipt recorded':n.backgroundRecorded===false?'Current alert; no background receipt yet':'Background receipt unavailable')+'</small></p>').join(''):'<p>No active callback alerts in this snapshot.</p>')+(notices.truncated?'<p>Showing first 100 alerts. Review the remaining commitments.</p>':''):'<p>Alert evidence unavailable.</p>')+'<p class="muted">Current CRM snapshot; refresh to confirm. No customer messages are sent.</p></details>';
   host.innerHTML=ownSchedule+noticePanel+'<p><strong>'+escapeHtml(d.today)+' · Miami business date</strong> · '+escapeHtml(d.counts.overdue)+' overdue · '+escapeHtml(d.counts.dueToday)+' due today · '+escapeHtml(d.counts.upcoming)+' upcoming · '+escapeHtml(d.counts.held)+' held</p>'+
    '<h4>Delegated callbacks</h4>'+(delegatedRows.length?delegatedRows.map(delegatedCard).join(''):'<p>No delegated callbacks in your queue.</p>')+
    '<div id="sbcDelegatedCallbackPhoneHost"></div>'+
    '<h4>Due commitments</h4>'+(due.length?due.map(card).join(''):'<p>No due commitments in your loaded accounts.</p>')+
    '<details><summary>Upcoming · '+upcoming.length+'</summary>'+upcoming.map(card).join('')+'</details>'+
    '<details><summary>Quote-stage accounts without a scheduled follow-up · '+quote.length+'</summary><p>Review the actual quote before scheduling a next step; stage is not proof of an outstanding quote.</p>'+quote.map(card).join('')+'</details>'+
    '<details><summary>Held for internal review · '+held.length+'</summary>'+held.map(a=>'<p>'+escapeHtml(a.businessName)+' · '+escapeHtml(a.reason)+'</p>').join('')+'</details>'+
    '<p class="muted">One current CRM commitment per account. Review and resolve only after the agreed action is actually complete. No calls or messages are sent.</p>'+
    (rows.length+quote.length+held.length!==d.items.length+d.unscheduledQuotes.length+d.held.length?'<p>Some records are outside the loaded workspace. Refresh your portfolio or ask the owner to review coverage.</p>':'');
  }catch(e){if(current())host.textContent='Follow-up queue unavailable: '+String(e.message||e)+'. Missing data is not zero work.';}
  finally{if(n===epoch){loading=false;refreshBtn.disabled=false;paintCallbackReminder();}}
 }
 refreshBtn.addEventListener('click',refresh);
 host.addEventListener('click',async e=>{
  const delegated=e.target.closest('button[data-delegated-action]');if(delegated){if(loading||state.role!=='account_manager'||state.portfolioStatus!=='verified'||window.SBCCallCommandLiveV3?.isBusy())return;
   const x=delegatedRows.find(r=>r.id===delegated.dataset.delegatedId);if(!x)return;const action=delegated.dataset.delegatedAction;
   if(action==='call'){window.SBCCallCommandLiveV3?.open({account:{id:x.id,businessName:x.businessName},role:state.role,lang:state.lang,delegated:true});return;}
   let endpoint='/callback-coverage',body={action,commitmentId:x.commitmentId};if(action==='complete'){const note=window.prompt('Describe the actual completed callback. This records your report, not provider proof or sale credit.','');if(!note?.trim())return;endpoint='/follow-up-complete';body={expectedDate:x.date,expectedCommitmentId:x.commitmentId,note:note.trim()};}
   delegated.disabled=true;try{const result=await salesJson('/api/v6606/crm/account-portfolios/'+encodeURIComponent(x.id)+endpoint,{method:'POST',body});if(result.durable!==true)throw Error('DELEGATION_NOT_CONFIRMED');message('Delegated callback updated.');await refresh();}catch(err){message('Delegated callback not confirmed: '+err.message,true);}finally{delegated.disabled=false;}return;
  }
  const c=e.target.closest('button[data-callback-action]');
  if(c){if(loading||state.role!=='account_manager'||state.portfolioStatus!=='verified'||window.SBCCallCommandLiveV3?.isBusy())return;
   c.disabled=true;try{const body={action:c.dataset.callbackAction,commitmentId:c.dataset.commitment};if(body.action==='link_shift'){const response=await fetch('/api/v9/time/status',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});const clock=await response.json();if(!response.ok||!clock?.open?.id)throw Error('Clock in using My Time Clock before linking');body.shiftId=String(clock.open.id);}
    const r=await salesJson('/api/v6606/crm/account-portfolios/'+encodeURIComponent(c.dataset.callbackId)+'/callback-coverage',{method:'POST',body});if(r.durable!==true)throw Error('CALLBACK_SAVE_UNCONFIRMED');message('Callback coverage saved.');await refresh();
   }catch(err){message('Callback coverage not confirmed: '+err.message,true);}finally{c.disabled=false;}return;}
  const b=e.target.closest('button[data-followup-complete]');if(!b||loading||state.portfolioStatus!=='verified'||state.role!=='account_manager'||window.SBCCallCommandLiveV3?.isBusy())return;
  const account=state.accounts.find(a=>String(a.id)===b.dataset.followupComplete);if(!account)return;
  const date=b.dataset.expectedDate,note=window.prompt('Describe the completed agreed action. This clears the current CRM commitment, notifies no customer, and does not delete history.','');
  if(note===null||!note.trim())return;
  b.disabled=true;
  try{
   const result=await salesJson('/api/v6606/crm/account-portfolios/'+encodeURIComponent(account.id)+'/follow-up-complete',{method:'POST',body:{expectedDate:date,note:note.trim(),...(b.dataset.expectedCommitment?{expectedCommitmentId:b.dataset.expectedCommitment}:{})}});
   if(result.durable!==true||result.contactSent!==false||result.followUp!==null)throw Error('FOLLOWUP_SAVE_UNCONFIRMED');
   if(state.portfolioStatus!=='verified'||!state.accounts.includes(account))return;
   account.followUp=null;renderAccountGrid();renderProfessionalWorkspace();void loadRevenueActions();message('Follow-up resolved and audited. No customer message sent.');await refresh();
  }catch(e){message('Follow-up resolution not confirmed: '+e.message+'. Refresh before retrying.',true);}
  finally{b.disabled=false;}
 });
 document.addEventListener('sbc:crm-committed',()=>{if(state.view==='followups')void refresh();});
 return refresh;
}

 const refreshFollowup360=bindFollowup360();
 function amWorkspaceModel(accounts,day){
  const stages=[['new','New & prospecting'],['discovery','Discovery & qualified'],['proposal','Proposal & decision'],['customer','Existing customers'],['restricted','Restricted / closed'],['review','Other · review']].map(([key,label])=>({key,label,accounts:[]}));
  const byKey=new Map(stages.map(s=>[s.key,s]));
  const overdue=[],today=[],upcoming=[],unscheduled=[],delivery=[],restricted=[];
  const unique=new Set();
  for(const a of Array.isArray(accounts)?accounts:[]){
   if(!a||!a.id||unique.has(String(a.id)))continue;unique.add(String(a.id));
   const status=String(a.status||'').trim().toLowerCase();
   const blocked=a.doNotContact===true||a.doNotCall===true||a.salesSuppressed===true||/^(?:do not call|do not contact|dnc|opt.?out|unsubscribe|lost|deleted|bad number|wrong number|not interested|not qualified|closed|duplicate)$/.test(status);
   let key=blocked?'restricted':status==='customer'?'customer':/^(?:lead|prospect|new|new lead)$/.test(status)?'new':/^(?:contacted|follow up|qualified|interested|appointment set|appointment scheduled)$/.test(status)?'discovery':/^(?:proposal|proposal sent|quote sent|quoted|negotiation|decision|won|paid)$/.test(status)?'proposal':'review';
   byKey.get(key).accounts.push(a);
   if(blocked){restricted.push(a);continue;}
   const date=String(a.followUp||'').slice(0,10);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date))unscheduled.push(a);
   else if(date<day)overdue.push(a);
   else if(date===day)today.push(a);
   else upcoming.push(a);
   if(Array.isArray(a.productionFollowups)&&a.productionFollowups.length)delivery.push(a);
  }
  const cmp=(a,b)=>String(a.followUp||'').localeCompare(String(b.followUp||''))||String(a.businessName||'').localeCompare(String(b.businessName||''));
  overdue.sort(cmp);today.sort(cmp);upcoming.sort(cmp);
  return {total:unique.size,customers:byKey.get('customer').accounts.length,restricted:restricted.length,stages,overdue,today,upcoming,unscheduled,delivery,restrictedAccounts:restricted};
 }
 function apexNext(status,accounts,rows){
  if(status!=='verified'||!Array.isArray(accounts)||!Array.isArray(rows))return null;
  const assigned=new Set(accounts.filter(a=>a&&a.id!=null&&!isSpanishAssignedAccount(a)).map(a=>String(a.id)));
  return rows.find(row=>row&&row.customerId!=null&&assigned.has(String(row.customerId)))||null;
 }
 // Confirmed Spanish contacts belong in the Spanish Call Station, not the English AM workspace.
 const isSpanishLanguage=value=>{const v=String(value||'').trim().toLowerCase().replace(/_/g,'-');return v==='es'||v.startsWith('es-')||v==='spanish'||v.startsWith('spanish ')||v.startsWith('spanish-')||v==='español'||v.startsWith('español ')||v.startsWith('español-')||v==='espanol'||v.startsWith('espanol ')||v.startsWith('espanol-');};
 function isSpanishAssignedAccount(account){return Boolean(account&&(isSpanishLanguage(account.preferredContactLanguage)||['spanish_callback','callback_assigned'].includes(String(account.salesQueueState||''))));}
 function amEnglishWorkspaceAccounts(accounts){return (Array.isArray(accounts)?accounts:[]).filter(account=>!isSpanishAssignedAccount(account));}
 function apexPage(rows,index,size=40){
  size=Number.isSafeInteger(size)&&size>0&&size<=40?size:40;
  const total=Math.max(1,Math.ceil(rows.length/size));
  index=Math.min(total-1,Math.max(0,Number.isSafeInteger(index)?index:0));
  return {rows:rows.slice(index*size,(index+1)*size),index,total};
 }
 function apexBrief(status,account,day,loadedNotes=null){
  if(status!=='verified'||!account||account.id==null)return null;
  const stage=String(account.status||'').trim();
  const restricted=account.doNotContact===true||account.doNotCall===true||account.salesSuppressed===true||/^(?:do not call|do not contact|dnc|opt.?out|unsubscribe|lost|deleted|bad number|wrong number|not interested|not qualified|closed|duplicate)$/i.test(stage);
  const date=String(account.followUp||'').slice(0,10);
  const validDate=/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
  const deliveryCount=Array.isArray(account.productionFollowups)?account.productionFollowups.length:null;
  const historyCount=Array.isArray(loadedNotes)?loadedNotes.length:null;
  const action=restricted?'Review restriction with owner; do not contact.':deliveryCount>0?'Review recorded delivery tasks and customer needs.':validDate&&date<=day?'Review the recorded follow-up and confirm contact permission.':stage.toLowerCase()==='customer'?'Review current services and customer needs; confirm records before recommending changes.':'Review verified business information and discover needs before recommending any product.';
  return {stage:stage||'Not recorded',contact:restricted?'Restricted — internal review only':'Check Call Console for live readiness',followup:validDate?(date<day?'Overdue':date===day?'Due today':'Upcoming')+' · '+date:'No valid follow-up recorded',deliveryCount,historyCount,action};
 }
 async function apexHeadset(w){
  const result={microphone:false,voiceSdk:typeof w?.Twilio?.Device==='function',providerVerified:false};
  if(!w?.isSecureContext||typeof w.navigator?.mediaDevices?.getUserMedia!=='function')return result;
  let stream;
  try{
   stream=await w.navigator.mediaDevices.getUserMedia({audio:true,video:false});
   result.microphone=stream.getAudioTracks().some(t=>t.readyState==='live');
  }catch(_){result.microphone=false;}
  finally{if(stream){for(const t of stream.getTracks()){try{t.stop();}catch(_){}}}}
  return result;
 }
 let apexRows=null,recoveryRows=null,apexIndex=0;
 function renderApexStart(){
  const button=$('sbcApexStartDay'),label=$('sbcApexStartStatus');if(!button||!label)return;
  const row=apexNext(state.portfolioStatus,state.accounts,apexRows);
  button.disabled=!row;
  label.textContent=state.portfolioStatus==='training'?'Training mode · practice in Academy. Live work unlocks after certification.':state.portfolioStatus!=='verified'?'Verified portfolio required.':apexRows===null?'Checking server priorities or waiting for retry.':row?'Next server-ranked priority: '+String(row.businessName||'Assigned account')+' · '+String(row.nextAction||row.title||'Review next action'):'No accessible priority in this loaded queue. Review accounts and refresh; this does not prove no work is due.';
 }
 function apexNavMatches(items,query){const q=String(query||'').trim().toLowerCase();if(!q)return [];const synonyms={today:'daily dashboard priority',accounts:'customer client lead crm',calls:'phone dial call',sales:'revenue commission payment',playbook:'product price package service',pipeline:'deal stage',followups:'task callback appointment',handoffs:'research return',social:'marketing social media',resources:'guide script reference', 'website-value':'website value benefits',controls:'policy safety permission',profile:'employee onboarding',academy:'training lesson course certification'};return items.filter(x=>x.available&&q.split(/\s+/).every(word=>(x.label+' '+x.view+' '+(synonyms[x.view]||'')).toLowerCase().includes(word))).slice(0,8);}
 function renderWorkspaceFinder(){const input=$('sbcAmWorkspaceSearch'),host=$('sbcAmWorkspaceResults');if(!input||!host)return;host.replaceChildren();if(!input.value.trim())return;if(!['owner','account_manager'].includes(state.role)){host.textContent='Sign in to find your workspace tools.';return;}const buttons=[...document.querySelectorAll('.sidebar nav[aria-label="Account management"] .tab[data-view],.top-actions [data-view="academy"]')];const permitted=b=>!b.disabled&&!b.closest('[hidden]');const items=buttons.map(b=>({view:b.dataset.view,label:b.textContent.trim(),available:permitted(b),button:b}));const matches=apexNavMatches(items,input.value);if(!matches.length){host.textContent='No matching available tools.';return;}for(const item of matches){const result=document.createElement('button');result.type='button';result.className='button secondary';result.textContent=item.label;result.onclick=()=>{if(!permitted(item.button))return;item.button.click();input.value='';host.replaceChildren();};host.append(result);}}
 function verifiedPortfolioAccounts(p){if(!p||!Array.isArray(p.accounts))throw Error('ACCOUNT_PORTFOLIO_RESPONSE_UNVERIFIED');return p.accounts;}
 function renderCrmConnection(){
  const label=$('sbcAmCrmConnection'),indicator=$('sbcAmCrmIndicator');
  if(!label||!indicator)return;
  const labels=state.lang==='es'?{pending:'Verificando cartera CRM…',training:'CRM en modo de capacitación',unavailable:'Cartera CRM no verificada',verified:'Cartera CRM verificada'}:{pending:'Checking CRM portfolio…',training:'CRM training mode',unavailable:'CRM portfolio unavailable',verified:'CRM portfolio verified'};
  const visible=amEnglishWorkspaceAccounts(state.accounts),phoneIncident=state.portfolioStatus==='verified'&&visible.length>0&&visible.every(a=>a?.phoneStatus==='missing'||a?.phoneStatus==='invalid'||(!a?.phoneStatus&&!globalThis.SBCCallCommand?.cleanPhone(a?.phone)));
  label.textContent=phoneIncident?(state.lang==='es'?'Cartera cargada · teléfonos requieren revisión del propietario':'CRM loaded · all phone fields require owner review'):(labels[state.portfolioStatus]||labels.unavailable);
  indicator.style.visibility=state.portfolioStatus==='verified'&&!phoneIncident?'visible':'hidden';
 }
 function renderProfessionalWorkspace(){
  renderCrmConnection();
  renderWorkspaceFinder();
  document.body.dataset.amPortfolioState=state.portfolioStatus;
  // Navigation is available before certification; only live CRM operations are gated.
  const exploring=state.portfolioStatus==='training',live=state.portfolioStatus==='verified';
  if($('guidedTrainingNav'))$('guidedTrainingNav').hidden=true;
  if($('sbcAmExplorationNotice'))$('sbcAmExplorationNotice').hidden=!exploring;
  if($('sbcAmManualReview'))$('sbcAmManualReview').disabled=!live;
  const draft=$('socialForm')?.querySelector('button[type="submit"]');if(draft)draft.disabled=!live;
  if(exploring){
   $('sbcAmManualStatus').textContent='Explore the keypad without placing a call. The live console opens after certification.';
   $('socialList').textContent='Exploration only: try writing a sample caption here. No draft is saved or sent before certification.';
   $('handoffList').textContent='Explore this screen: reviewed leads appear here for assignment or return to research after clearance. No live handoffs are loaded.';
  }
  const summary=$('sbcAmTodaySummary'),board=$('sbcAmPipelineBoard'),list=$('sbcAmFollowupList'),count=$('sbcAmPipelineCount'),fc=$('sbcAmFollowupCount');
  if(!summary||!board||!list)return;
  if(state.portfolioStatus!=='verified'){
   const msg=state.portfolioStatus==='training'?'Exploration mode · All workstation tabs are open. Review the layout, products and workflow; live customer activity unlocks after certification.':state.portfolioStatus==='pending'?'Checking authenticated portfolio…':'Portfolio unavailable · Refresh or sign in again. No customer records are being shown.';
   summary.innerHTML='<h3>'+escapeHtml(msg)+'</h3><button class="button secondary" type="button" data-am-go="academy">Open onboarding &amp; Academy</button> <button class="button secondary" type="button" data-am-go="playbook">Open product playbook</button>';
   if(exploring){
    board.innerHTML=amWorkspaceModel([],miamiToday()).stages.map(s=>'<section><h3>'+escapeHtml(s.label)+'</h3><p class="muted">Preview of pipeline stage · live records not loaded.</p></section>').join('');
    list.innerHTML='<p class="muted">Example workflow (not a CRM record): review due follow-ups, record the conversation, and set the next agreed action. Use Academy practice to rehearse.</p>';
    count.textContent='Pipeline layout preview · no customer data';fc.textContent='Explore the queue filters above';
   }else{board.textContent=msg;list.textContent=msg;count.textContent='';fc.textContent='';}return;
  }
  const visibleAccounts=amEnglishWorkspaceAccounts(state.accounts);
  const m=amWorkspaceModel(visibleAccounts,miamiToday());
  const stat=(label,value)=>'<article><div class="muted">'+escapeHtml(label)+'</div><p class="sbc-am-pro-stat">'+escapeHtml(value)+'</p></article>';
  const activity=accountActivityModel(visibleAccounts,miamiToday());
  const next=m.overdue[0]||m.today[0]||activity.remaining[0];
  
  summary.innerHTML='<div class="sbc-am-sales-desk-intro"><div><p class="eyebrow">YOUR SALES DESK · TODAY</p><h3>Make the next business conversation count.</h3><p>Start with due follow-ups, review remaining calls, and record every outcome against the relationship.</p></div><button type="button" class="button" data-am-go="calls">Open call center</button></div>'+
   '<div class="sbc-am-pro-grid sbc-am-sales-desk-stats">'+stat('Assigned relationships',m.total)+stat('Remaining calls',activity.remaining.length)+stat('Due today',m.today.length)+stat('Overdue',m.overdue.length)+stat('Existing customers',m.customers)+'</div>'+
   '<section class="sbc-am-next-action"><div><span class="eyebrow">NEXT BEST ACTION</span><h3>'+(next?escapeHtml(next.businessName||'Assigned business'):'No next action is currently queued')+'</h3><p>'+(next?escapeHtml(next.followUp?'Follow-up date: '+String(next.followUp).slice(0,10):'Open the relationship and decide the next step.'):'Open the call center to review the next call opportunity.')+'</p></div>'+(next?'<button type="button" class="button" data-am-open="'+escapeHtml(next.id)+'">Open relationship</button>':'<button type="button" class="button" data-am-go="accounts">Open my accounts</button>')+'</section>'+
   '<div class="sbc-am-sales-desk-actions"><button type="button" class="button secondary" data-am-activity="remaining">☎ Remaining calls · '+activity.remaining.length+'</button><button type="button" class="button secondary" data-am-activity="followups">↻ Follow-ups · '+m.overdue.length+'</button><button type="button" class="button secondary" data-am-go="accounts">◈ My accounts · '+m.total+'</button><button type="button" class="button secondary" data-am-go="sales">▣ My sales</button></div>';
  const term=String($('sbcAmPipelineSearch')?.value||'').trim().toLowerCase();
  const lanes=[['new','New · no recorded work'],['attempted','Attempted / worked'],['discovery','Contacted / discovery'],['qualified','Qualified / appointments'],['proposal','Proposal / decision'],['customer','Existing customers'],['restricted','Restricted / closed'],['review','Evidence review']];
  const groups=Object.fromEntries(lanes.map(([key])=>[key,[]]));
  for(const a of visibleAccounts)if(!term||[a.businessName,a.contactName,a.status,a.phone,a.email,a.address,a.city,a.id,a.activity?.last?.outcome].some(v=>String(v||'').toLowerCase().includes(term)))groups[pipelineLane(a)].push(a);
  const matches=Object.values(groups).reduce((n,rows)=>n+rows.length,0);
  const card=a=>'<article><strong>'+escapeHtml(a.businessName||a.id)+'</strong><p class="muted">'+escapeHtml(a.status||'Unrecorded status')+' · '+escapeHtml(a.followUp?String(a.followUp).slice(0,10):'No follow-up')+'</p>'+accountActivityMarkup(a)+'<button type="button" class="button secondary" data-am-open="'+escapeHtml(a.id)+'">Open account</button></article>';
  const day=miamiToday(),rank=a=>a.followUp&&String(a.followUp).slice(0,10)<=day?0:a.followUp?1:2;
  board.innerHTML='<div class="controls" role="group" aria-label="Pipeline lane">'+[['all','All lanes'],...lanes].map(([key,label])=>'<button type="button" class="button secondary" aria-pressed="'+(pipelineFilter===key)+'" data-am-pipeline="'+key+'">'+escapeHtml(label)+' · '+(key==='all'?matches:groups[key].length)+'</button>').join('')+'</div>'+
   lanes.filter(([key])=>pipelineFilter==='all'||pipelineFilter===key).map(([key,label])=>{
    const rows=groups[key].slice().sort((a,b)=>rank(a)-rank(b)||String(a.followUp||'').localeCompare(String(b.followUp||''))||String(a.businessName||a.id).localeCompare(String(b.businessName||b.id)));
    const p=apexPage(rows,pipelinePages[key]||0,pipelineFilter==='all'?5:10);pipelinePages[key]=p.index;
    return '<section><h3>'+escapeHtml(label)+' · '+rows.length+'</h3>'+(p.rows.map(card).join('')||'<p class="muted">No matching accounts</p>')+(p.total>1?'<div class="controls"><button type="button" class="button secondary" data-am-pipeline-page="'+key+'" data-page="'+(p.index-1)+'" '+(p.index===0?'disabled':'')+'>Previous</button><span>Page '+(p.index+1)+' / '+p.total+'</span><button type="button" class="button secondary" data-am-pipeline-page="'+key+'" data-page="'+(p.index+1)+'" '+(p.index===p.total-1?'disabled':'')+'>Next</button></div>':'')+'</section>';
   }).join('');
  count.textContent=matches+' matching accounts · activity lanes supplement, not change, CRM stage. Due follow-ups first; no projected revenue.';
  const filter=$('sbcAmFollowupFilter').value;
  const rows=filter==='upcoming'?m.upcoming:filter==='unscheduled'?m.unscheduled:filter==='delivery'?m.delivery:filter==='restricted'?m.restrictedAccounts:[...m.overdue,...m.today];
  fc.textContent=rows.length+' account'+(rows.length===1?'':'s')+' in this view.';
  list.innerHTML=rows.length?'<div class="sbc-am-pro-list">'+rows.map(a=>'<article><strong>'+escapeHtml(a.businessName||a.id)+'</strong><p>'+escapeHtml(a.status||'Review')+' · '+escapeHtml(String(a.followUp||'No date recorded').slice(0,10))+'</p>'+productionReview(a)+'<button class="button secondary" type="button" data-am-open="'+escapeHtml(a.id)+'">Open account &amp; review next step</button></article>').join('')+'</div>':'<p class="empty">No matching records. This is not a guarantee that no work is outstanding.</p>';
 }
 let pipelineFilter='all',pipelinePages={};
 let refillStatus='Refill status not yet checked. Only eligible, owner-enabled inventory can be assigned.';
function pipelineLane(a){
 const s=String(a.status||'').trim().toLowerCase();
 if(a.doNotContact||a.doNotCall||a.salesSuppressed||/^(?:do not call|do not contact|dnc|opt.?out|unsubscribe|lost|deleted|bad number|wrong number|not interested|not qualified|closed|duplicate)$/.test(s))return 'restricted';
 if(s==='customer')return 'customer';
 if(/^(?:proposal|proposal sent|quote sent|quoted|negotiation|decision|won|paid)$/.test(s))return 'proposal';
 if(/^(?:qualified|interested|appointment set|appointment scheduled)$/.test(s))return 'qualified';
 if(/^(?:contacted|follow up)$/.test(s))return 'discovery';
 if(/^(?:lead|prospect|new|new lead)$/.test(s)){
  if(a.activity?.last?.source==='manager'&&['Spoke with business','Follow-up requested'].includes(a.activity.last.outcome))return 'discovery';
  if(a.activity?.last)return 'attempted';
  return a.activity?.complete===true?'new':'review';
 }return 'review';
}
 function workdayEvidence(accounts,day){
  const p={ready:0,research:0,spanish:0,restricted:0,workedToday:0,calledToday:0,conversationsReported:0,historyComplete:true};
  for(const a of accounts){const r=a.callQueueReason;
   if(a.doNotContact||r==='CONTACT_RESTRICTED')p.restricted++;
   else if(a.callQueueEligible===true&&['READY','FOLLOWUP_DUE'].includes(r))p.ready++;
   else if(['PHONE_RESEARCH_REQUIRED','RESEARCH_UNVERIFIED'].includes(r))p.research++;
   else if(r==='SPANISH_HANDOFF')p.spanish++;
   const e=a.activity;if(e?.complete!==true)p.historyComplete=false;
   if(e?.last?.day===day&&e.last.byAssignedManager===true){p.workedToday++;if(e.last.source==='manager'&&e.last.outcome==='Spoke with business')p.conversationsReported++;}
   if(e?.lastCall?.day===day&&e.lastCall.byAssignedManager===true)p.calledToday++;
  }return p;
 }
 function miamiToday(){
  const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');
 }
 const amProducts=[
  ['Website design','Business visibility, trust and inquiries','What should visitors do: call, request a quote, book or buy? What site and content already exist?','Confirm approved package, pages, integrations, content and maintenance. A booking link is not a custom booking system.','https://sbcmia.com/'],
  ['Domains','A memorable business address','Do you own your domain? Who controls the registrar and renewal?','Confirm availability, registration/transfer costs and authorization; renewal may differ from first-year price.','https://sbcwebsites.com/'],
  ['Hosting & WordPress','Reliable website operation','What software, traffic, email and storage does the customer need?','Confirm compatible plan, resource limits, backups, migration scope and renewal; do not promise unlimited resources or uptime beyond terms.','https://sbcwebsites.com/'],
  ['SSL & backups','Secure connections and recovery','Does the site have HTTPS? How would the business restore its data?','Confirm included vs separate SSL, backup frequency and restoration responsibility. SSL alone is not complete security.','https://sbcwebsites.com/'],
  ['Professional email / Microsoft 365','Business email and collaboration','How many mailboxes, existing mail and collaboration tools are required?','Confirm license, domain ownership, migration, recurring billing and administrator access. Do not request passwords in CRM notes.','https://sbcwebsites.com/'],
  ['Printing · cards & flyers','Professional physical marketing','What quantity, paper, finish, dimensions, deadline and artwork are needed?','Confirm print-ready artwork, proof, taxes, shipping and vendor timeline before quoting.','https://sbcmia.com/'],
  ['Signs & banners','Visible location and event promotion','Where will the sign be used? What size, material, mounting and exposure?','Confirm artwork, specs, installation responsibility and approved quote. No unverified installation or permit claims.','https://sbcmia.com/'],
  ['DTF apparel','Branded clothing and merchandise','What garment, quantity, sizes, color and artwork are required?','Check print area, artwork rights, material, proof and delivery expectations before order.','https://sbcmia.com/'],
  ['SEO & Google Business Profile','Findability and accurate business information','How do customers find the business? Who controls the profile?','Verify listing eligibility and access, current information and agreed deliverables. Never guarantee ranking or fabricate reviews.','https://sbcmia.com/'],
  ['Office Box CRM','Organize leads and business relationships','How does the owner manage contacts, follow-ups and team work today?','Demonstrate the approved product, confirm current plan and limits, and obtain explicit subscription consent.','https://sbcmia.com/office-box.php'],
  ['Website management & e-commerce','Ongoing changes or online selling','What changes, products, payment method and fulfillment process are needed?','Confirm service scope, checkout/payment provider, recurring terms, product data and support. Never collect card details in notes.','https://sbcmia.com/']
 ];
 function renderProductPlaybook(){
  const host=$('sbcAmProductGuide');if(!host)return;
  const term=String($('sbcAmProductSearch')?.value||'').trim().toLowerCase();
  const rows=amProducts.filter(p=>!term||p.join(' ').toLowerCase().includes(term));
  host.innerHTML=rows.length?rows.map(([title,benefit,question,guard,url])=>'<details><summary>'+escapeHtml(title)+'</summary><p><strong>Value:</strong> '+escapeHtml(benefit)+'</p><p><strong>Discovery:</strong> '+escapeHtml(question)+'</p><p><strong>Before quoting:</strong> '+escapeHtml(guard)+'</p><a class="button secondary" target="_blank" rel="noopener noreferrer" href="'+escapeHtml(url)+'">Current SBC product information ↗</a></details>').join(''):'<p>No matching guide. Try a different product or ask the team.</p>';
 }
 function openWorkspaceAccount(id){
  if(state.portfolioStatus!=='verified'||!state.accounts.some(a=>String(a.id)===String(id)))return message('Verified assigned account required.',true);
  if(window.SBCCallCommandLiveV3?.isBusy())return message('End the active call before switching workspace.',true);
  page('accounts');if(state.view==='accounts')openAccount(String(id));
 }
 const amQualificationStages=['Lead','Prospect','Contacted','Qualified','Interested','Follow Up'];
 function renderExecutionDesk(account){
  const host=$('sbcAmExecutionDesk');if(!host)return;
  if(state.portfolioStatus!=='verified'||!account||String(state.selected)!==String(account.id)){host.replaceChildren();return;}
  const id=escapeHtml(account.id),restricted=blockedAccount(account);
  const btn=(label,action)=>'<button type="button" class="button secondary" data-am-execution="'+action+'" data-id="'+id+'">'+label+'</button>';
  const priority=[...(Array.isArray(recoveryRows)?recoveryRows:[]),...(Array.isArray(apexRows)?apexRows:[])].find(x=>String(x.customerId)===String(account.id));
  const actionPlan={
   PAYMENT_REVIEW:['Review payment with owner','support'],
   INBOUND_REVIEW:['Review customer request','delivery'],
   MEETING_REVIEW:['Review discussion & record outcome','outcome'],
   DUE_CALLBACK:['Review call console','call'],
   MEETING_PREP:['Review the discovery brief','research'],
   CHECKOUT_RECOVERY:['Review existing checkout','checkout'],
   QUOTE_RECOVERY:['Review quote & checkout','checkout'],
   QUALIFIED_REVIEW:['Review scope & quote request','quote'],
   RENEWAL_REVIEW:['Review service and renewal','delivery'],
   CUSTOMER_AFTERCARE:['Review delivery & aftercare','delivery'],
   RESEARCHED_LEAD:['Review lead research first','research']
  };
  const guidance=restricted?['Contact restricted — internal review only','support']:
   (priority&&Object.hasOwn(actionPlan,priority.type)?actionPlan[priority.type]:['Review relationship & evidence','research']);
  const explanation=restricted?'Do not contact. Review the restriction internally.':
   (priority?.nextAction||'No current server priority is loaded for this account. Review the recorded history and next action; this does not establish permission or payment.');
  host.innerHTML='<h3>Revenue lifecycle · next action</h3><p class="muted">One account, one agreed next action. No automatic contact or payment promise.</p>'+
   '<p><strong>'+escapeHtml(explanation)+'</strong></p>'+recoveryTiming(priority)+(priority?.type==='CUSTOMER_AFTERCARE'?'<p class="muted">Existing review task: '+escapeHtml(priority.aftercare.taskId)+' · '+escapeHtml(priority.aftercare.openReviews)+' due order review(s). Satisfaction not yet verified.</p>':'')+'<div class="controls">'+btn(guidance[0],guidance[1])+(priority?.type==='CUSTOMER_AFTERCARE'&&!restricted?btn('Record actual customer outcome','outcome'):'')+'</div>'+
   '<details><summary>Full customer journey · as needed</summary><ol>'+
    '<li><strong>Discover:</strong> Verify decision maker, current setup, need, timing and budget. '+btn('Review research','research')+
    (restricted?'':btn('Call console','call')+btn('Record outcome','outcome')+btn('Schedule follow-up','followup'))+'</li>'+
    (restricted?'':'<li><strong>Demonstrate:</strong> Show an approved website concept, Office Box workflow or relevant print example; avoid speculative work. '+btn('Book appointment','appointment')+btn('Prepare website preview','preview')+'</li>'+
    '<li><strong>Scope &amp; accept:</strong> Confirm one primary offer, deliverables, total, recurring terms and customer decision. '+btn('Request quote','quote')+'</li>'+
    '<li><strong>Pay:</strong> Open an existing approved checkout or request the authorized handoff; verify the provider receipt before fulfillment. '+btn('Quotes &amp; checkout','checkout')+'</li>')+
    '<li><strong>Deliver &amp; retain:</strong> Verify payment, intake, proof and approval; review customer satisfaction, renewal and relevant upgrades. '+btn('Delivery &amp; renewals','delivery')+'</li></ol></details>'+
   '<p id="sbcAmExecutionStatus" role="status" aria-live="polite"></p>';
 }
 function runExecutionAction(kind,id){
  const account=state.accounts.find(a=>String(a.id)===String(id));
  if(state.portfolioStatus!=='verified'||!account||String(state.selected)!==String(id))return;
  if(window.SBCCallCommandLiveV3?.isBusy())return message('End the active call before changing workflow.',true);
  if(blockedAccount(account)&&!['research','support','delivery'].includes(kind))return message('Contact restricted. Internal review only.',true);
  const openPanel=target=>{const node=$(target);if(!node)return message('This panel is not available yet. Refresh the account.',true);for(let p=node;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;node.scrollIntoView?.({block:'start'});};
  if(kind==='research')return openPanel('sbcAmPreCallBrief');
  if(kind==='call')return openPanel('sbcCallCommandV1');
  if(kind==='outcome'){openPanel('sbcManagerQuickActions');$('sbcManagerOutcomeForm')?.elements.outcome.focus();return;}
  if(kind==='checkout')return openPanel('sbcAMCloseDeskDisclosure');
  if(kind==='delivery'){window.location.assign('/sbc-customer-journey.html?account='+encodeURIComponent(id));return;}
  if(kind==='appointment')return action('book-zoom',id);
  if(kind==='preview')return action('generate-website',id);
  if(['quote','followup','support'].includes(kind))return openAmAccountEditor(kind,id);
 }
 function renderAccountActions(account){
  renderExecutionDesk(account);
  const host=$('sbcAmAccountActions');if(!host)return;
  const id=escapeHtml(account.id),blocked=blockedAccount(account);
  const brief=apexBrief(state.portfolioStatus,account,miamiToday());
  const briefing=brief?'<section class="panel apex-brief" aria-label="Contextual account briefing"><h4>Kim · account preparation</h4><p class="muted">Rule-based guidance from your loaded CRM record; not AI analysis or authorization to contact.</p><p><strong>Next step:</strong> '+escapeHtml(brief.action)+'</p><p><strong>Recorded stage:</strong> '+escapeHtml(brief.stage)+' · <strong>Follow-up:</strong> '+escapeHtml(brief.followup)+'</p><p><strong>Contact:</strong> '+escapeHtml(brief.contact)+'</p><p>Recent CRM notes loaded: <span id="sbcApexNoteCount">'+escapeHtml(brief.historyCount??'Not loaded')+'</span> · Delivery tasks: '+escapeHtml(brief.deliveryCount??'Unknown')+'</p></section>':'';
  host.innerHTML='<h3>Account 360 · quick actions</h3><p>Keep discovery, follow-up, quote requests and delivery attached to the same relationship.</p>'+briefing+'<div id="sbcAmVerifiedContact"><p class="muted">Loading verified CRM contact record…</p></div><div class="controls">'+
   (!blocked&&amQualificationStages.includes(account.status)?'<button type="button" class="button secondary" data-am-account-action="stage" data-am-id="'+id+'">Update qualification stage</button>':'')+
   '<button class="button secondary" type="button" data-am-account-action="note" data-am-id="'+id+'">Add CRM note</button>'+
   (!blocked?'<button class="button secondary" type="button" data-am-account-action="followup" data-am-id="'+id+'">Schedule follow-up</button><button class="button secondary" type="button" data-am-account-action="quote" data-am-id="'+id+'">Prepare quote request</button><button class="button secondary" type="button" data-action="book-zoom" data-id="'+id+'">Book appointment</button>':'')+
   '<button class="button secondary" type="button" data-am-account-action="support" data-am-id="'+id+'">Internal support / escalation</button>'+
   '<button class="button secondary" type="button" data-am-account-action="research" data-am-id="'+id+'">Return to Research</button>'+
   '<a class="button secondary" href="/sbc-customer-journey.html?account='+encodeURIComponent(account.id)+'">Orders, delivery &amp; renewals →</a></div><p id="sbcAmAccountActionStatus" role="status" aria-live="polite"></p>';
 }
 function openAmAccountEditor(kind,id){
  const account=state.accounts.find(a=>String(a.id)===String(id));
  if(state.portfolioStatus!=='verified'||!account||String(state.selected)!==String(id)||!['note','followup','quote','support','stage','research'].includes(kind))return;
  if(blockedAccount(account)&&['followup','quote','stage'].includes(kind))return message('Contact restricted. Internal review only.',true);
  let dialog=$('sbcAmProfessionalDialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='sbcAmProfessionalDialog';document.body.append(dialog);}
  const title={note:'Add account note',followup:'Schedule follow-up',quote:'Prepare owner quote request',support:'Prepare internal support escalation',stage:'Update qualification stage',research:'Return account to Research'}[kind];
  const handoff=kind==='quote'||kind==='support'||kind==='research',expectedStatus=String(account.status||'');let pendingStage=null;
  if(kind==='stage'&&!amQualificationStages.includes(expectedStatus))return message('This stage requires owner or order evidence review.',true);
  dialog.innerHTML='<form style="max-width:560px;width:min(80vw,500px);color:inherit"><h3>'+escapeHtml(title)+'</h3><p>'+escapeHtml(account.businessName||account.id)+'</p>'+
   (kind==='followup'?'<label>Due date (Miami business date)<input name="dueDate" type="date" min="'+miamiToday()+'" required></label>':'')+
   (kind==='stage'?'<label>New stage<select name="stage" required><option value="">Select…</option>'+amQualificationStages.filter(s=>s!==expectedStatus).map(s=>'<option>'+escapeHtml(s)+'</option>').join('')+'</select></label>':'')+
   (kind==='research'?'<label>Research issue<select name="issue" required><option value="">Choose issue…</option><option value="BAD_NUMBER">Bad / wrong number</option><option value="MISSING_CONTACT">Missing contact</option><option value="INCORRECT_BUSINESS">Wrong business or industry</option><option value="SOURCE_CONFLICT">Conflicting information</option><option value="CLOSED_BUSINESS">Possibly closed business</option></select></label>':'')+
   (kind==='quote'?'<label>Product<select name="product">'+amProducts.map(p=>'<option>'+escapeHtml(p[0])+'</option>').join('')+'</select></label><fieldset id="sbcAmWebsitePayment" style="padding:12px;border:1px solid currentColor;border-radius:10px"><legend>Payment preference</legend><label>Package<select name="paymentPackage"><option value="starter">Business Starter ($199)</option><option value="website-custom">Business Custom ($499)</option><option value="website-advanced">Business Advanced ($799)</option><option value="website-growth">Business Growth ($999)</option><option value="quickstart">Business Visibility ($99)</option></select></label><label>Preference<select name="paymentPreference"><option value="">Not yet discussed</option><option value="once">One-time payment</option><option value="installments">Fixed monthly installments (signed agreement required)</option></select></label><label>Fixed monthly payments<select name="paymentMonths"><option value="4" selected>4 months (standard)</option><option value="6">6 months (extended)</option></select></label><button type="button" class="button secondary" id="sbcAmWebsitePaymentCompare">Compare payment choices</button><p id="sbcAmWebsitePaymentResult" role="status" aria-live="polite">These are draft payment choices. The owner must approve terms before quoting or accepting money.</p></fieldset>':'')+
   '<label>'+ (kind==='followup'?'Purpose':kind==='quote'?'Requested scope, assets and confirmed customer need':kind==='support'?'Issue, customer impact and requested next action':kind==='research'?'What is wrong and what should the researcher verify?':kind==='stage'?'Actual evidence for this stage change':'Internal note')+'<textarea name="note" rows="5" required minlength="12" maxlength="'+(kind==='followup'?500:1000)+'"></textarea></label>'+
   '<p class="muted">'+(kind==='research'?'Create a durable internal research task for the active researcher. No customer contact, reassignment or CRM change.':handoff?'Save an account-linked internal owner-review task. No quote, payment, refund or customer message is created automatically.':'Saves to the existing authorized CRM record. No customer message or call will be sent.')+'</p><p role="alert" id="sbcAmProfessionalError"></p><button type="button" class="button secondary" id="sbcAmProfessionalCancel">Cancel</button> <button class="button" type="submit">'+(handoff?'Submit internal request':'Save to CRM')+'</button></form>';
  dialog.showModal();$('sbcAmProfessionalCancel').onclick=()=>dialog.close();
  const form=dialog.querySelector('form');let paymentPreview=null;
  const paymentKey=()=>JSON.stringify([form.elements.paymentPackage?.value,form.elements.paymentMonths?.value]);
  if(kind==='quote'){
   const paymentBox=$('sbcAmWebsitePayment'),compare=$('sbcAmWebsitePaymentCompare'),out=$('sbcAmWebsitePaymentResult');
   const reset=()=>{paymentPreview=null;const website=form.elements.product.value==='Website design';form.elements.paymentPackage.closest('label').hidden=!website;form.elements.paymentMonths.closest('label').hidden=false;compare.hidden=!website;out.textContent=website?'Compare the selected draft payment options before requesting review.':'Request either one-time payment or a four- or six-payment business agreement; the owner confirms pricing and scope. Recurring services remain separate.';};
   form.elements.product.addEventListener('change',reset);form.elements.paymentPackage.addEventListener('change',reset);form.elements.paymentMonths.addEventListener('change',reset);
   compare.onclick=async()=>{
    const key=paymentKey(),packageId=form.elements.paymentPackage.value,months=form.elements.paymentMonths.value;
    compare.disabled=true;out.textContent='Calculating approved catalog price and draft schedule…';
    try{
     const r=await salesJson('/api/v6606/crm/account-portfolios/website-payment-preview?'+new URLSearchParams({packageId,months})),p=r.preview;
     if(!dialog.open||!form.isConnected||String(state.selected)!==String(id)||paymentKey()!==key||form.elements.product.value!=='Website design')return;
     if(p?.quoteOnly!==true||p.customerOfferApproved!==false||p.providerPaymentCreated!==false||p.packageId!==packageId||p.installment?.months!==Number(months)||p.installment.payments.reduce((s,x)=>s+x.amountCents,0)!==p.totalCents)throw Error('PAYMENT_PREVIEW_UNCONFIRMED');
     paymentPreview={p,key};const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
     out.textContent='One-time '+money(p.totalCents)+' · '+p.installment.months+' fixed payments: '+p.installment.payments.map(x=>money(x.amountCents)).join(' + ')+'. Total '+money(p.totalCents)+'. Subject to owner review; no customer offer or automatic charge.';
    }catch(e){out.textContent='Preview unavailable. No payment created: '+String(e.message||e);}
    finally{compare.disabled=false;}
   };
   reset();
  }
  if(kind==='research'){const issue=account.callQueueReason==='PHONE_RESEARCH_REQUIRED'?(account.phoneStatus==='missing'?'MISSING_CONTACT':'BAD_NUMBER'):account.callQueueReason==='RESEARCH_UNVERIFIED'?'SOURCE_CONFLICT':'';form.elements.issue.value=issue;}form.onsubmit=async e=>{
   e.preventDefault();const submit=form.querySelector('[type=submit]'),err=$('sbcAmProfessionalError');
   if(state.portfolioStatus!=='verified'||String(state.selected)!==String(id)||!state.accounts.includes(account)){err.textContent='Account session changed. Reopen the record.';return;}
   const note=form.elements.note.value.trim();if(note.length<12){err.textContent='Enter at least 12 characters.';return;}
   if(blockedAccount(account)&&['followup','quote','stage'].includes(kind)){err.textContent='Contact restricted.';return;}
   submit.disabled=true;
   try{
    if(kind==='research'){
     const result=await api('/api/workforce/am-research-handoffs',{method:'POST',body:{customerId:String(id),issue:form.elements.issue.value,note}});
     if(result.durable!==true||result.contactAuthorized!==false||!result.item?.id)throw Error('RESEARCH_NOT_CONFIRMED');
     if(state.portfolioStatus!=='verified'||String(state.selected)!==String(id))return dialog.close();
     dialog.close();message((result.duplicate?'Existing research task confirmed: ':'Research task assigned: ')+result.item.status+' · '+(result.item.researcher||'Research')+'. No outreach sent.');void loadHandoffs();return;
    }
    if(handoff){
     let handoffNote=note;
     if(kind==='quote'&&form.elements.product.value==='Website design'&&form.elements.paymentPreference.value){
      if(!paymentPreview||paymentPreview.key!==paymentKey())throw Error('Compare the selected website payment options before sending the internal quote request.');
      const p=paymentPreview.p,mode=form.elements.paymentPreference.value;
      const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
      handoffNote+='\nWebsite payment preference (DRAFT, owner review only): '+p.title+'; '+(mode==='once'?'one-time '+money(p.totalCents):p.installment.months+' fixed payments '+p.installment.payments.map(x=>money(x.amountCents)).join(' + ')+' = '+money(p.totalCents))+' before any applicable tax/scope changes. No automatic billing. '+p.version;
      if(handoffNote.length>1000)throw Error('Shorten your notes to include the payment preference in the owner handoff.');
     }
     if(kind==='quote'&&form.elements.product.value!=='Website design'&&form.elements.paymentPreference.value){handoffNote+='\nPayment preference: '+(form.elements.paymentPreference.value==='once'?'One-time payment':(form.elements.paymentMonths.value+'-payment business agreement, owner-approved scope and Square links required'))+'.';if(handoffNote.length>1000)throw Error('Shorten your notes to include payment preference.');}const payload={kind,customerId:String(id),note:handoffNote,...(kind==='quote'?{product:form.elements.product.value}:{})};
     const result=await salesJson('/api/workforce/account-handoffs',{method:'POST',body:payload});
     if(result.durable!==true||result.handoffSaved!==true||result.quoteCreated!==false||result.paymentCreated!==false||result.contactSent!==false)throw Error('HANDOFF_NOT_CONFIRMED');
     if(state.portfolioStatus!=='verified'||String(state.selected)!==String(id))return dialog.close();
     dialog.close();const status=$('sbcAmExecutionStatus');
     const receipt=(result.duplicate?'Existing request confirmed: ':'Internal request saved: ')+String(result.status||'Open')+' · owner review. No quote or payment created.';
     if(status)status.textContent=receipt;message(receipt);return;
    }
    const due=kind==='followup'?form.elements.dueDate.value:null;
    if(kind==='followup'&&(!due||due<miamiToday()))throw Error('Choose a valid follow-up date.');
    const route='/api/v6606/crm/account-portfolios/'+encodeURIComponent(id)+(kind==='followup'?'/follow-up':kind==='stage'?'/stage':'/note');
    let payload=kind==='followup'?{dueDate:due,purpose:note}:{note};
    if(kind==='stage'){const stage=form.elements.stage.value;if(!amQualificationStages.includes(stage)||stage===expectedStatus||!window.crypto?.randomUUID)throw Error('Choose a valid qualification stage in a secure session.');const signature=JSON.stringify([expectedStatus,stage,note]);if(!pendingStage||pendingStage.signature!==signature)pendingStage={signature,requestId:'sbc-stage-'+window.crypto.randomUUID().replace(/-/g,'')};payload={note,stage,expectedStatus,requestId:pendingStage.requestId};}
    const result=await salesJson(route,{method:'POST',body:payload});
    if(result.durable!==true)throw Error('SAVE_NOT_CONFIRMED');
    if(state.portfolioStatus!=='verified'||String(state.selected)!==String(id))return dialog.close();
    if(due)account.followUp=due;
    if(kind==='stage')account.status=String(result.stage||account.status);
    dialog.close();renderAccountActions(account);renderAccountGrid();renderProfessionalWorkspace();void loadRevenueActions();void loadAccountHistoryV5(String(id));
    message(kind==='followup'?'Follow-up saved in CRM. No message sent.':kind==='stage'?'Qualification stage and evidence saved. No payment or contact action.':'Account note saved in CRM.');
   }catch(error){err.textContent='Not confirmed: '+String(error.message||error)+'. Refresh the record before retrying.';}
   finally{submit.disabled=false;}
  };
 }

 const message=(s,bad=false)=>{$('alert').textContent=s||'';$('alert').style.borderColor=bad?'#ba696d':''};
 async function api(route,{method='GET',body}={}){
  const r=await fetch(route,{credentials:'same-origin',method,headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok!==true){const e=Error(String(d.error||d.code||'REQUEST_NOT_AUTHORIZED'));e.status=r.status;const retry=Number(r.headers?.get('Retry-After')||d.retryAfterSeconds||0);if(Number.isFinite(retry)&&retry>0)e.retryAfterSeconds=retry;throw e;}
  return d.data;
 }
 function setAccountLocation(id){
  try{const url=new URL(location.href);if(id){url.searchParams.set('account',String(id));url.searchParams.set('accountView',accountOrigin);}else{url.searchParams.delete('account');url.searchParams.delete('accountView');}window.history.replaceState(window.history.state,'',url);}catch(_){/* explicit Back remains available */}
 }
 function returnToAccountQueue(){
  if(window.SBCCallCommandLiveV3?.isBusy()){message('End the active call first.',true);return;}
  const id=state.selected,origin=accountOrigin;
  page(origin);
  const button=[...$('accountGrid').querySelectorAll('[data-action="open-account"]')].find(b=>String(b.dataset.id)===String(id));
  button?.focus?.({preventScroll:true});
  window.scrollTo?.(0,accountQueueScroll);
 }
 function page(view){
  if(!document.getElementById('view-'+view))return;
  if(view==='account'&&!state.selected)return;
  if(view!==state.view&&window.SBCCallCommandLiveV3?.isBusy()){message('End the active call before switching workspace tabs.',true);return;}
  const prior=state.view,wasCalls=prior==='calls'||(prior==='account'&&accountOrigin==='calls');
  if(prior==='account'&&view!=='account'){
   if(state.portfolioStatus==='verified'&&!preserveQuickDraft()){message('Finish saving or preserve the current outcome before leaving.',true);return;}
   window.SBCCallCommandLiveV3?.close();window.SBCCallCommand?.clear();
   $('accountDetail').hidden=true;state.selected=null;pendingQuick=null;setAccountLocation(null);
  }
  if(prior==='calls'&&view!=='calls'&&$('sbcAmIndependentPhoneHost')?.children.length)window.SBCCallCommandLiveV3?.close();
  state.view=view;const navView=view==='account'?accountOrigin:view;
  document.body.dataset.sbcAmPhoneFirst=String(navView==='calls');
  const more=$('sbcApexMoreTools');if(more&&more.querySelector('[data-view="'+navView+'"]'))more.open=true;
  if(view==='accounts'||view==='calls'){
   const content=$('sbcAmPortfolioContent'),host=$(view==='calls'?'sbcAmCallsHost':'sbcAmPortfolioHome');
   if(content&&host&&content.parentElement!==host)host.appendChild(content);
   const searchLabel=document.querySelector('label[for="sbcAccountSearch"]'),searchInput=$('sbcAccountSearch');
   if(searchLabel)searchLabel.textContent=view==='calls'?'Find a business to call':'Find an account';
   if(searchInput)searchInput.placeholder=view==='calls'?'Business name, phone or CRM ID…':'Business name, phone or account ID…';
   if(wasCalls!==(view==='calls'))apexIndex=0;
   renderAccountGrid();
  }
  $('metrics').hidden=!['accounts','calls'].includes(view);
  document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===navView);b.setAttribute('aria-current',b.dataset.view===navView?'page':'false')});
  document.querySelectorAll('main .view').forEach(el=>el.hidden=el.id!==`view-${view}`);
  $('pageTitle').textContent=view==='account'?($('detailTitle').textContent||'Account workspace'):(document.querySelector(`[data-view="${view}"] span`)?.textContent||view);
  const guide=$('sbcPolicyGuide');if(guide){if(view==='resources')guide.open=true;else guide.open=false;}
  if(view==='social'&&state.portfolioStatus==='verified')socialLoad().catch(showSocialUnavailable);if(view==='handoffs'&&state.portfolioStatus==='verified')void loadHandoffs();if(['today','pipeline','followups'].includes(view))renderProfessionalWorkspace();if(view==='followups'&&state.portfolioStatus==='verified'&&['owner','account_manager'].includes(state.role))void refreshFollowup360?.();if(view==='playbook')renderProductPlaybook();
 }
 function accountOptions(){return amEnglishWorkspaceAccounts(state.accounts).map(a=>`<option value="${escapeHtml(a.id)}">${escapeHtml(a.businessName)}</option>`).join('');}
 async function salesJson(path,options={}){
  const response=await fetch(path,{method:options.method||'GET',credentials:'same-origin',cache:'no-store',
   headers:{Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{})},
   ...(options.body?{body:JSON.stringify(options.body)}:{})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.ok!==true)throw Error(result.code||'SALES_ACTION_NOT_CONFIRMED');
  return result;
 }
 function todayActionHost(){
  let host=$('sbcAMTodayRevenueActions');
  if(!host){host=document.createElement('section');host.id='sbcAMTodayRevenueActions';host.className='account-card';
   host.style.cssText='border:1px solid #74a6c4;padding:16px;margin:12px 0 22px;border-radius:14px;background:#f5faff;color:#19304a';
   $('sbcAmTodayRevenueHost').appendChild(host);}
  return host;
 }
 const recoveryGroups={all:{label:'All priorities',types:null,keys:[]},callbacks:{label:'Callbacks & qualified',types:['DUE_CALLBACK','QUALIFIED_REVIEW'],keys:['dueCallbacks','qualifiedReview']},checkout:{label:'Quotes & checkout',types:['QUOTE_RECOVERY','CHECKOUT_RECOVERY'],keys:['quoteRecovery','checkoutRecovery']},inbound:{label:'Inbound requests',types:['INBOUND_REVIEW'],keys:['inboundReviews']},meetings:{label:'Meetings & demos',types:['MEETING_REVIEW','MEETING_PREP'],keys:['meetingReviews','meetingPrep']},renewals:{label:'Renewals',types:['RENEWAL_REVIEW'],keys:['renewalReview']},retention:{label:'Customer aftercare',types:['CUSTOMER_AFTERCARE'],keys:['retentionReview']},payment:{label:'Payment review',types:['PAYMENT_REVIEW'],keys:['paymentReviews']},research:{label:'Research opportunities',types:['RESEARCHED_LEAD'],keys:['newResearchLeads']}};
 function recoveryPageEvidence(data,focus,offset,limit){
  const p=data?.selection,counts=data?.counts,group=recoveryGroups[focus];
  const keys=Object.values(recoveryGroups).flatMap(g=>g.keys);
  const count=x=>Number.isSafeInteger(x)&&x>=0;
  if(data?.ok!==true||!Object.hasOwn(recoveryGroups,focus)||!count(data.total)||!Number.isFinite(Date.parse(data.generatedAt))||!counts||keys.some(k=>!count(counts[k]))||keys.reduce((n,k)=>n+counts[k],0)!==data.total||data.safety?.automaticOutreach!==false||data.safety?.paidTransactions!==false||!p||p.focus!==focus||p.limit!==limit||!count(p.matched)||p.matched!==(group.types?group.keys.reduce((n,k)=>n+counts[k],0):data.total)||p.offset!==Math.min(offset,p.matched)||!Array.isArray(data.rows)||!Array.isArray(data.primaryRows)||data.primaryRows.length!==Math.min(data.total,30)||p.returned!==data.rows.length||p.returned!==Math.min(limit,p.matched-p.offset)||p.hasMore!==(p.offset+p.returned<p.matched))return false;
  const allTypes=Object.values(recoveryGroups).flatMap(g=>g.types||[]);
  const validAftercare=r=>r.type!=='CUSTOMER_AFTERCARE'||(r.paymentVerified===true&&r.aftercare?.satisfactionVerified===false&&r.aftercare.contactAuthorized===false&&r.aftercare.automaticCharge===false&&typeof r.aftercare.orderId==='string'&&Boolean(r.aftercare.orderId)&&typeof r.aftercare.taskId==='string'&&Boolean(r.aftercare.taskId)&&Number.isSafeInteger(r.aftercare.openReviews)&&r.aftercare.openReviews>0&&Number.isFinite(Date.parse(r.aftercare.deliveredAt))&&r.aftercare.dueAt===r.dueAt&&Number.isFinite(Date.parse(r.dueAt))&&Date.parse(r.aftercare.deliveredAt)<=Date.parse(r.dueAt)&&Date.parse(r.dueAt)<=Date.parse(data.generatedAt));
  const validRows=(rows,types)=>rows.every(r=>r&&typeof r.customerId==='string'&&r.customerId&&types.includes(r.type)&&r.outboundTriggered===false&&validAftercare(r))&&new Set(rows.map(r=>r.customerId)).size===rows.length;
  return validRows(data.rows,group.types||allTypes)&&validRows(data.primaryRows,allTypes);
 }
 function recoveryTiming(row){
  if(!row)return '';
  const display=value=>{if(typeof value!=='string'||!value)return '';if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value+' (business date)';const ms=Date.parse(value);return Number.isFinite(ms)?new Date(ms).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET':'';};
  const due=display(row.dueAt),scheduled=display(row.scheduledFollowUp);
  const label={DUE_CALLBACK:'Recorded callback',MEETING_PREP:'Meeting',MEETING_REVIEW:'Meeting',RENEWAL_REVIEW:'Recorded renewal date',CUSTOMER_AFTERCARE:'Existing aftercare task due',CHECKOUT_RECOVERY:'Recorded order activity',QUOTE_RECOVERY:'Recorded quote activity',INBOUND_REVIEW:'Recorded request'}[row.type]||'Recorded date';
  return (due?'<p class="muted">'+label+': '+escapeHtml(due)+'</p>':'')+(scheduled&&row.contactBeforeCommitmentAuthorized===false?'<p><strong>Next agreed follow-up: '+escapeHtml(scheduled)+'</strong> · Internal review only before scheduled commitment.</p>':'');
 }
 let revenueActionsRequest=0,closingCatalog=[],revenueFocus='all';
 async function loadRevenueActions(focus=revenueFocus,offset=0){
  if(state.portfolioStatus!=='verified'||!['owner','account_manager'].includes(state.role)||!Object.hasOwn(recoveryGroups,focus)||!Number.isSafeInteger(offset)||offset<0)return;
  const request=++revenueActionsRequest,role=state.role,limit=30;
  revenueFocus=focus;
  const host=todayActionHost();
  host.setAttribute('aria-busy','true');
  host.textContent='Loading revenue actions…';apexRows=null;recoveryRows=null;renderApexStart();renderExecutionDesk(state.accounts.find(a=>String(a.id)===String(state.selected)));
  try{
   const params=new URLSearchParams({limit:String(limit),focus,offset:String(offset)});
   const data=await salesJson('/api/sbc/sales/actions/today?'+params.toString());
   if(request!==revenueActionsRequest||state.role!==role||state.portfolioStatus!=='verified')return;
   if(!recoveryPageEvidence(data,focus,offset,limit))throw Error('REVENUE_QUEUE_INVALID');
   closingCatalog=Array.isArray(data.closingOffers)?data.closingOffers:[];
   renderClosingOffers();
   const visibleAction=row=>{const account=state.accounts.find(a=>String(a.id)===String(row.customerId));return state.role==='owner'||Boolean(account&&!isSpanishAssignedAccount(account));};
   apexRows=data.primaryRows.filter(visibleAction);recoveryRows=data.rows.filter(visibleAction);renderApexStart();renderExecutionDesk(state.accounts.find(a=>String(a.id)===String(state.selected)));
   const [next,...remaining]=recoveryRows;
   const labels={PAYMENT_REVIEW:'Payment evidence review',INBOUND_REVIEW:'Inbound customer request',MEETING_REVIEW:'Review past meeting',DUE_CALLBACK:'Due callback',
    MEETING_PREP:'Prepare upcoming meeting',CHECKOUT_RECOVERY:'Pending checkout review',QUOTE_RECOVERY:'Sent quote review',RENEWAL_REVIEW:'Renewal review',CUSTOMER_AFTERCARE:'Customer aftercare review',QUALIFIED_REVIEW:'Qualified account · next action',RESEARCHED_LEAD:'Research-backed prospect'};
   const scopeChoices=offer=>{
    if(!['website','visibility'].includes(offer?.play)||offer.requiresScopeAndPriceReview!==true||offer.buyingIntentConfirmed!==false||!Array.isArray(offer.scopeOptions)||!Array.isArray(offer.discoveryQuestions))return '';
    const choices=offer.scopeOptions.filter(x=>['starter','website-custom','quickstart'].includes(x?.catalogId)&&typeof x.title==='string'&&Number.isSafeInteger(x.priceCents)&&x.priceCents>0&&x.requiresScopeReview===true);
    if(!choices.length)return '';
    return '<details><summary>Compare packages and prepare discovery</summary><p>Indicative package prices, not a quote. Confirm the scope and approved terms before presenting.</p><ul>'+choices.map(x=>'<li>'+escapeHtml(x.title)+' · $'+escapeHtml((x.priceCents/100).toFixed(2))+' — '+escapeHtml(x.fit||'Confirm scope.')+'</li>').join('')+'</ul><p><strong>Discovery questions</strong></p><ul>'+offer.discoveryQuestions.filter(x=>typeof x==='string').slice(0,4).map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ul></details>';
   };
   const renderAction=(row,primary)=>'<article class="timeline-row"><strong>'+escapeHtml(row.businessName)+'</strong> · '+
    escapeHtml(row.title||labels[row.type])+'<p>'+escapeHtml(row.nextAction)+'</p>'+recoveryTiming(row)+(['MEETING_PREP','RESEARCHED_LEAD','QUALIFIED_REVIEW'].includes(row.type)&&['website','visibility'].includes(row.offer?.play)&&Number.isSafeInteger(row.offer.indicativePriceCents)?'<p><strong>Suggested offer:</strong> '+escapeHtml(row.offer.suggestedPackage)+' · indicative $'+escapeHtml((row.offer.indicativePriceCents/100).toFixed(2))+' · confirm scope and price.</p>':'')+
    (['MEETING_PREP','RESEARCHED_LEAD','QUALIFIED_REVIEW'].includes(row.type)?scopeChoices(row.offer):'')+
    (row.demoBrief?.previewVerified===false&&Array.isArray(row.demoBrief.checklist)?'<details><summary>Prepared discovery brief</summary><p>Demo or preview not verified.</p><ul>'+row.demoBrief.checklist.map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ul></details>':'')+
    '<button type="button" class="button'+(primary?'':' secondary')+'" data-action="open-revenue-account" data-id="'+
    escapeHtml(row.customerId)+'">'+(primary?'Open next opportunity':'Open account')+'</button></article>';
   host.innerHTML='<header><h2>Revenue Actions</h2><p>Work payment checks, inbound requests, callbacks and qualified conversations before cold prospecting. Verify identity and permission before contacting anyone.</p></header>'+ '<p><strong>'+escapeHtml(data.counts?.paymentReviews??0)+'</strong> payment reviews · <strong>'+escapeHtml(data.counts?.inboundReviews??0)+'</strong> inbound requests · <strong>'+escapeHtml(data.counts?.dueCallbacks??0)+'</strong> due callbacks · <strong>'+escapeHtml(data.counts?.meetingPrep??0)+'</strong> meeting preparations · <strong>'+escapeHtml(data.counts?.meetingReviews??0)+'</strong> meeting reviews · <strong>'+escapeHtml(data.counts?.qualifiedReview??'Unavailable')+'</strong> qualified accounts needing next action · <strong>'+escapeHtml(data.counts?.newResearchLeads??0)+'</strong> research-backed opportunities · <strong>'+escapeHtml(data.counts?.checkoutRecovery??0)+'</strong> checkout reviews · <strong>'+escapeHtml(data.counts?.quoteRecovery??0)+'</strong> quote reviews · <strong>'+escapeHtml(data.counts?.renewalReview??0)+'</strong> renewals · <strong>'+escapeHtml(data.counts?.retentionReview??'Unavailable')+'</strong> customer aftercare reviews</p>'+
    (data.captureSummary&&Number.isSafeInteger(data.captureSummary.capturedCents)?'<p><strong>$'+escapeHtml((data.captureSummary.capturedCents/100).toFixed(2))+'</strong> recorded Square captures · '+escapeHtml(data.captureSummary.orderCount)+' orders · last 14 days in authorized accounts. Not bank settlement, profit, or individual commission.</p>':'')+
    (Array.isArray(data.captureSummary?.products)&&data.captureSummary.products.length?'<details><summary>Recorded captures by product · 14 days</summary><p>Portfolio capture amounts, not profit or employee commission.</p>'+data.captureSummary.products.map(x=>'<p>'+escapeHtml(x.product)+' · '+escapeHtml(x.orderCount)+' orders · $'+escapeHtml((x.capturedCents/100).toFixed(2))+'</p>').join('')+'</details>':'')+
    (data.salesDna?'<details><summary>Sales activity · last 14 days</summary><p>'+escapeHtml(data.salesDna.callRecords)+' unique recorded call outcomes · '+escapeHtml(data.salesDna.outcomes?.CONNECTED??0)+' connected · '+escapeHtml(data.salesDna.outcomes?.NO_ANSWER??0)+' no answer · '+escapeHtml(data.salesDna.outcomes?.FOLLOW_UP_REQUESTED??0)+' follow-up requested. Activity is not collected revenue.</p></details>':'')+
    '<h3>Sales Recovery 360</h3><p>Choose a work queue; priorities are ranked across your authorized accounts before paging. Review recorded evidence first, and honor future callbacks.</p>'+
    '<div class="controls" role="group" aria-label="Recovery work queues">'+Object.entries(recoveryGroups).map(([key,g])=>'<button type="button" class="button '+(key===focus?'':'secondary')+'" aria-pressed="'+String(key===focus)+'" data-action="recovery-focus" data-id="'+key+'">'+g.label+' ('+(g.types?g.keys.reduce((n,k)=>n+data.counts[k],0):data.total)+')</button>').join('')+'</div>'+
    '<p role="status">'+escapeHtml(data.selection.returned?((data.selection.offset+1)+'–'+(data.selection.offset+data.selection.returned)+' of '+data.selection.matched+' '+recoveryGroups[focus].label):(data.selection.matched?'This page has changed; use Previous page or refresh.':'No matching priorities in this queue.'))+' · Refreshed '+escapeHtml(new Date(data.generatedAt).toLocaleString('en-US',{timeZone:'America/New_York'}))+' ET</p>'+
    (next?'<h3>'+((focus==='all'&&data.selection.offset===0)?'Next best action':'Selected work queue')+'</h3>'+renderAction(next,focus==='all'&&data.selection.offset===0):'')+
    remaining.map(row=>renderAction(row,false)).join('')+
    '<div class="controls">'+(data.selection.offset>0?'<button type="button" class="button secondary" data-action="recovery-page" data-id="'+Math.max(0,data.selection.offset-limit)+'">Previous page</button>':'')+
    (data.selection.hasMore?'<button type="button" class="button secondary" data-action="recovery-page" data-id="'+(data.selection.offset+data.selection.returned)+'">Next page</button>':'')+
    '<button type="button" class="button secondary" data-action="refresh-revenue-actions">Refresh priorities</button><button type="button" class="button secondary" data-action="recovery-followups">All scheduled callbacks</button></div>';
  }catch(error){
   if(request!==revenueActionsRequest||state.role!==role)return;
   apexRows=null;recoveryRows=null;renderApexStart();renderExecutionDesk(state.accounts.find(a=>String(a.id)===String(state.selected)));
   host.innerHTML='<details class="sbc-am-revenue-error"><summary>Revenue actions temporarily unavailable · Retry</summary><p role="status">Priority recommendations could not be loaded. Your accounts, call queue and saved work remain available.</p><button type="button" class="button secondary" data-action="refresh-revenue-actions">Retry</button> <button type="button" class="button secondary" data-action="recovery-focus" data-id="all">Show all priorities</button></details>';
  }finally{
   if(request===revenueActionsRequest)host.removeAttribute('aria-busy');
  }
 }
 document.addEventListener('sbc:crm-committed',()=>void loadRevenueActions());
 async function loadAccountAppointments(id){
  let host=$('sbcAMAppointmentBooking');if(!host){host=document.createElement('section');host.id='sbcAMAppointmentBooking';host.className='account-card';$('accountDetail').appendChild(host);}
  host.textContent='Loading appointment calendar…';
  try{
   const data=await salesJson('/api/appointments?customerId='+encodeURIComponent(id));
   if(state.selected!==id)return;
   state.accountAppointments=data.appointments||[];
   host.innerHTML='<a class="button secondary" href="/sbc-customer-journey.html?account='+encodeURIComponent(id)+'">Open customer journey →</a><h3>📅 Discovery appointments · 10-minute Zoom</h3>'+ 
    '<p class="muted">Call first → Book Zoom → Prepare the private ChatGPT website concept → Present. No website is required to book.</p>'+ 
    '<button type="button" class="button" data-action="book-zoom" data-id="'+escapeHtml(id)+'">Book 10-minute Zoom</button>'+ 
    (state.accountAppointments.length?state.accountAppointments.map(a=>
      '<article class="timeline-row"><strong>'+escapeHtml(a.title)+'</strong> · '+escapeHtml(a.status)+
      '<p>'+escapeHtml(new Date(a.startAt).toLocaleString())+' · '+escapeHtml(a.location||'Location not yet confirmed')+'</p>'+ 
      (a.status==='Scheduled'?'<button type="button" class="button secondary" data-action="reschedule-zoom" data-id="'+escapeHtml(a.id)+'">Reschedule</button>':'')+'</article>').join(''):
     '<p class="muted">No appointment on this account yet.</p>')+
    '<p class="muted">Saving an appointment does not send a text, email, Zoom invitation, or create a meeting link.</p>';
  }catch(error){if(state.selected===id)host.textContent='Could not load appointment calendar: '+String(error.message||error)}
 }
 function toLocalInput(value){
  const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';
  const z=v=>String(v).padStart(2,'0');return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
 }
 async function openBookingEditor(accountId,appointmentId=''){
  const account=state.accounts.find(x=>String(x.id)===String(accountId));if(!account)throw Error('ASSIGNED_ACCOUNT_REQUIRED');
  const existing=state.accountAppointments.find(x=>String(x.id)===String(appointmentId));
  if(appointmentId&&!existing)throw Error('APPOINTMENT_NOT_IN_ASSIGNED_ACCOUNT');
  let dialog=$('sbcAMBookingDialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='sbcAMBookingDialog';document.body.append(dialog);}
  const start=existing?new Date(existing.startAt):new Date(Math.ceil((Date.now()+60*60*1000)/(30*60*1000))*(30*60*1000));
  const end=existing?new Date(existing.endAt):new Date(start.getTime()+10*60000);
  dialog.innerHTML='<form id="sbcAMBookingForm" style="min-width:min(90vw,390px);max-width:560px;color:#1e293b">'+
   '<h3 style="margin-top:0">'+(existing?'Reschedule':'Book 10-minute Zoom')+'</h3>'+ 
   '<p><strong>'+escapeHtml(account.businessName)+'</strong></p>'+ 
   '<label>Starts (your device local time)<input type="datetime-local" name="startAt" required value="'+escapeHtml(toLocalInput(start))+'"></label>'+ 
   '<label>Ends<input type="datetime-local" name="endAt" required value="'+escapeHtml(toLocalInput(end))+'"></label>'+ 
   '<label>Confirmed Zoom link or meeting method<input type="text" name="location" maxlength="255" value="'+escapeHtml(existing?.location||'Video / Zoom link pending')+'"></label>'+ 
   '<label>Internal preparation notes<textarea name="notes" rows="3" maxlength="3000">'+escapeHtml(existing?.notes||'Prepare a private SBC website concept after this meeting is booked. Confirm meeting link with the customer.')+'</textarea></label>'+ 
   '<p class="muted">SBC calendar only. No automatic invitation or reminder is sent.</p>'+ 
   '<p id="sbcAMBookingError" role="alert" style="color:#b91c1c"></p>'+ 
   '<div style="display:flex;gap:8px;justify-content:end"><button type="button" class="button secondary" id="sbcAMBookingCancel">Cancel</button> '+
   '<button class="button" type="submit">'+(existing?'Save new time':'Confirm booking')+'</button></div></form>';
  dialog.showModal();$('sbcAMBookingCancel').onclick=()=>dialog.close();
  $('sbcAMBookingForm').onsubmit=async event=>{
   event.preventDefault();const form=event.currentTarget,submit=form.querySelector('[type=submit]');submit.disabled=true;
   try{
    const inputs=new FormData(form);
    const start=new Date(String(inputs.get('startAt')||'')),end=new Date(String(inputs.get('endAt')||''));
    if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start)throw Error('Choose valid meeting start/end times.');
    const value={customerId:String(account.id),title:existing?.title||'10-minute SBC website preview',
     startAt:start.toISOString(),endAt:end.toISOString(),
     location:String(inputs.get('location')||''),notes:String(inputs.get('notes')||'')};
    if(existing)value.status=existing.status;
    const result=await salesJson('/api/appointments'+(existing?'/'+encodeURIComponent(existing.id):''),{method:existing?'PUT':'POST',body:value});
    if(result.durable!==true)throw Error('APPOINTMENT_NOT_CONFIRMED');
    dialog.close();await loadAccountAppointments(account.id);await loadRevenueActions();
    message('Appointment saved in SBC CRM. Add a real Zoom link and confirm it with the customer; reminders are not being sent.');
   }catch(error){$('sbcAMBookingError').textContent='Booking not saved: '+String(error.message||error);}
   finally{submit.disabled=false;}
  };
 }
 function productionReview(account){
  const reviews=Array.isArray(account.productionFollowups)?account.productionFollowups:[];
  if(!reviews.length)return '';
  const spanish=state.lang==='es',label=spanish?'Revisión de satisfacción y crecimiento después de la entrega':'Post-delivery satisfaction & growth review';
  return reviews.map(x=>'<div class="meta"><strong>'+escapeHtml(label)+'</strong> · '+escapeHtml(spanish?'Fecha límite':'Due')+': '+escapeHtml(String(x.dueAt||'').slice(0,10))+' · '+escapeHtml(x.orderId||'')+'<br>'+escapeHtml(account.doNotContact?(spanish?'Contacto bloqueado; consulte al propietario.':'Contact suppressed; refer to owner.'):(spanish?'Revisar la satisfacción y las oportunidades; no autoriza contacto.':'Review satisfaction and service opportunities; this is not contact permission.'))+'</div>').join('');
 }

 let activityFilter='remaining';
 const activityLabels={remaining:'Remaining calls',all:'All accounts',untouched:'No recorded history',worked:'Worked',called:'Recorded calls',today:'Worked today',followups:'Follow-ups',review:'Needs review',unknown:'History unverified'};
 function accountActivityModel(accounts,day){
  const groups={remaining:typeof remainingBatch==='function'?remainingBatch(accounts):[],all:[],untouched:[],worked:[],called:[],today:[],followups:[],review:[],unknown:[]};
  for(const a of accounts){
   groups.all.push(a);
   const evidence=a.activity,last=evidence?.last;
   if(last){groups.worked.push(a);if(last.day===day)groups.today.push(a);}
   else if(evidence?.complete===true)groups.untouched.push(a);
   else groups.unknown.push(a);
   if(evidence?.lastCall)groups.called.push(a);
   if(/^\d{4}-\d{2}-\d{2}$/.test(String(a.followUp||'').slice(0,10)))groups.followups.push(a);
   if(evidence?.complete!==true||a.doNotContact||a.salesSuppressed||a.outcomeDraftPending||['missing','invalid'].includes(a.phoneStatus)||a.preferredContactLanguage==='es'||(a.callQueueReason&&!['READY','FOLLOWUP_DUE','ALREADY_WORKED_TODAY','FUTURE_FOLLOWUP'].includes(a.callQueueReason)))groups.review.push(a);
  }
  const recent=(field)=>(a,b)=>String(b.activity?.[field]?.at||b.activity?.[field]?.day||'').localeCompare(String(a.activity?.[field]?.at||a.activity?.[field]?.day||''))||String(a.businessName||a.id).localeCompare(String(b.businessName||b.id));
  groups.worked.sort(recent('last'));groups.today.sort(recent('last'));groups.called.sort(recent('lastCall'));
  groups.followups.sort((a,b)=>String(a.followUp).slice(0,10).localeCompare(String(b.followUp).slice(0,10))||String(a.businessName||a.id).localeCompare(String(b.businessName||b.id)));
  return groups;
 }
 function renderAccountActivityFilters(queueView){
  const grid=$('accountGrid');if(!grid)return null;
  let host=$('sbcAmAccountActivity360');
  if(queueView!=='accounts'||state.portfolioStatus!=='verified'){if(host){host.hidden=true;host.replaceChildren();}return null;}
  if(!host){host=document.createElement('section');host.id='sbcAmAccountActivity360';host.className='panel';host.setAttribute('aria-label','Account Activity 360');grid.before(host);}
  host.hidden=false;
  const groups=accountActivityModel(amEnglishWorkspaceAccounts(state.accounts),miamiToday());
  const primary=[['remaining',activityLabels.remaining],['all','All accounts'],['followups',activityLabels.followups],['worked',activityLabels.worked]];
  const advanced=[['untouched',activityLabels.untouched],['called',activityLabels.called],['today',activityLabels.today],['review',activityLabels.review],['unknown',activityLabels.unknown]];
  const filterButton=([key,label])=>'<button type="button" class="button '+(activityFilter===key?'':'secondary')+'" aria-pressed="'+(activityFilter===key)+'" data-activity-filter="'+key+'">'+escapeHtml(label)+' · '+groups[key].length+'</button>';
  const advancedOpen=advanced.some(([key])=>key===activityFilter)?' open':'';
  host.innerHTML='<div class="sbc-am-accounts-head"><div><p class="eyebrow">MY ACCOUNTS · RELATIONSHIP WORKLIST</p><h3>Choose the next business to move forward.</h3><p>'+escapeHtml(miamiToday())+' · '+groups.worked.length+' of '+groups.all.length+' relationships have recorded work.</p></div><div class="sbc-am-accounts-snapshot"><strong>'+groups.all.length+'</strong><span>Assigned relationships</span></div></div>'+
   '<div class="controls sbc-am-activity-filters" role="group" aria-label="Primary account work filters">'+primary.map(filterButton).join('')+'</div>'+
   '<details class="sbc-am-activity-more"'+advancedOpen+'><summary>Activity history &amp; review</summary><div class="controls sbc-am-activity-filters sbc-am-activity-filters-advanced" role="group" aria-label="Optional activity evidence filters">'+advanced.map(filterButton).join('')+'</div><p class="muted">These optional history filters do not block accounts from the worklist.</p></details>'+
   '<details class="sbc-am-batch-tools"><summary>Lead supply &amp; portfolio maintenance</summary>'+batchControlMarkup()+'</details>';
  bindBatchControls(host);host.querySelectorAll('[data-activity-filter]').forEach(button=>button.onclick=()=>{if(!Object.hasOwn(groups,button.dataset.activityFilter))return;activityFilter=button.dataset.activityFilter;apexIndex=0;renderAccountGrid();host.querySelector('[aria-pressed="true"]')?.focus();});
  return groups;
 }
 function accountActivityNext(a,day){
  if(a.doNotContact||a.doNotCall||a.salesSuppressed||/^(?:do not call|do not contact|dnc|opt.?out|unsubscribe|bad number|wrong number|lost|deleted|closed)$/i.test(String(a.status||'').trim()))return {label:'Restricted · review only',tone:'restricted'};
  if(a.outcomeDraftPending)return {label:'Finish unsaved outcome',tone:'review'};
  const reason=a.callQueueReason||'';
  const reasons={PHONE_RESEARCH_REQUIRED:'Verify phone / research',SPANISH_HANDOFF:'Spanish handoff',RESEARCH_UNVERIFIED:'Verify research',CRM_RECONCILIATION_REQUIRED:'Reconcile CRM',INTERACTION_EVIDENCE_UNREADABLE:'Review history',RELATIONSHIP_REVIEW:'Review relationship',ROUTING_HOLD:'Review routing hold',CONTACT_RESTRICTED:'Restricted · review only'};
  if(Object.hasOwn(reasons,reason))return {label:reasons[reason],tone:'review'};
  if(a.phoneStatus==='missing'||a.phoneStatus==='invalid')return {label:'Verify phone / research',tone:'review'};
  const due=String(a.followUp||'').slice(0,10);
  if(/^\d{4}-\d{2}-\d{2}$/.test(due))return {label:due<day?'Overdue follow-up':due===day?'Follow-up due today':'Future follow-up',tone:'followup'};
  if(a.activity?.last?.day===day||reason==='ALREADY_WORKED_TODAY')return {label:'Worked today · review next step',tone:'today'};
  if(a.activity?.complete!==true)return {label:'Verify history',tone:'review'};
  return {label:reason==='READY'?'Ready for call review':a.activity?.last?'Review next step':'Review new account',tone:'neutral'};
 }
 function accountActivityMarkup(a){
  const evidence=a.activity,last=evidence?.last,call=evidence?.lastCall;
  const fmt=record=>record?escapeHtml(record.day||'Date unavailable')+' · '+escapeHtml(record.outcome||'Outcome not recorded')+' · '+escapeHtml(({manager:'Manager reported',provider:'Provider recorded',call_log:'Call log'})[record.source]||'Recorded activity')+(record.byAssignedManager===false?' · Prior staff':''):'';
  const label=last?(last.day===miamiToday()?'Worked today':'Previously worked'):evidence?.complete===true?'Not worked · no record':'History unverified';
  const due=String(a.followUp||'').slice(0,10);
  const tone=last?(last.day===miamiToday()?'today':'worked'):evidence?.complete===true?'untouched':'unknown';
  const next=accountActivityNext(a,miamiToday());
  return '<div class="sbc-am-activity-detail"><strong class="sbc-am-activity-label" data-work-state="'+tone+'">'+escapeHtml(label)+'</strong>'+(last?'<div class="muted">'+fmt(last)+'</div>':'')+(call&&call.at!==last?.at?'<div class="muted">Last recorded call: '+fmt(call)+'</div>':'')+(/^\d{4}-\d{2}-\d{2}$/.test(due)?'<div class="muted">Follow-up: '+escapeHtml(due)+'</div>':'')+(evidence?.complete!==true&&last?'<div class="muted">History coverage partial</div>':'')+'<div class="sbc-am-activity-next" data-next-state="'+next.tone+'">'+escapeHtml(next.label)+'</div></div>';
 }
 function applyRecordedActivity(account,at,outcome,source='manager',byAssignedManager=null){
  const time=Date.parse(at||'');if(!Number.isFinite(time))return;
  const iso=new Date(time).toISOString(),day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time));
  const activity=account.activity||{complete:false,last:null,lastCall:null};
  const record={at:iso,day,outcome,source,byAssignedManager};
  if(!activity.last||iso>=activity.last.at)activity.last=record;
  if(source==='provider'&&(!activity.lastCall||iso>=activity.lastCall.at))activity.lastCall=record;
  account.activity=activity;
 }
 const recoveryLabels={ready:'Ready for call review',scheduled:'Future callbacks',worked:'Worked today',phone:'Phone research needed',research:'Research verification needed',restricted:'Restricted · do not contact',review:'Other internal review'};
 let recoveryFilter='ready';
 function renderCallQueueRecovery(queueView){
  const grid=$('accountGrid');if(!grid)return null;
  let host=$('sbcCallQueueRecovery360');
  const visible=queueView==='calls'&&state.role==='account_manager'&&state.portfolioStatus==='verified';
  if(!visible){if(host){host.hidden=true;host.replaceChildren();}return null;}
  if(!host){host=document.createElement('section');host.id='sbcCallQueueRecovery360';host.className='panel';host.setAttribute('aria-label','Call Queue Recovery 360');grid.before(host);}
  host.hidden=false;
  const visibleAccounts=amEnglishWorkspaceAccounts(state.accounts);
  const report=window.SBCCallCommand?.queueRecovery?.(visibleAccounts);
  if(!report){host.textContent='Call queue diagnostics unavailable. Refresh the verified workspace.';return null;}
  report.groups.worked=accountActivityModel(visibleAccounts,miamiToday()).today;
  host.innerHTML='<div class="sbc-am-call-queue-head"><div><p class="eyebrow">CALL CENTER · LIVE WORK QUEUE</p><h3>Work the next eligible relationship.</h3><p><strong>'+remainingBatch(amEnglishWorkspaceAccounts(state.accounts)).length+' remaining</strong> · '+report.groups.ready.length+' ready for call review. Review eligibility is not permission to place a call; live call permission is still checked by the call console.</p></div><div class="sbc-am-call-queue-count"><strong>'+report.groups.ready.length+'</strong><span>Ready for review</span></div></div><label class="sbc-am-call-filter" for="sbcCallRecoveryFilter">Work queue</label><select id="sbcCallRecoveryFilter">'+Object.entries(recoveryLabels).map(([k,label])=>'<option value="'+k+'"'+(recoveryFilter===k?' selected':'')+'>'+escapeHtml(label)+' · '+report.groups[k].length+'</option>').join('')+'</select><p class="muted">'+(recoveryFilter==='ready'?'Open a call console to verify live readiness and provider status.':'Internal review only. Resolve the recorded reason through the existing account workflow; do not call from a held queue.')+'</p>';
  $('sbcCallRecoveryFilter').onchange=e=>{if(window.SBCCallCommandLiveV3?.isBusy()){e.target.value=recoveryFilter;return;}if(!Object.hasOwn(recoveryLabels,e.target.value))return;recoveryFilter=e.target.value;apexIndex=0;renderAccountGrid();$('sbcCallRecoveryFilter')?.focus();};
  return report;
 }
 function renderAccountGrid(){
  if(state.portfolioStatus==='verified')renderBatchMetrics();
  const pager=$('sbcApexAccountPager');if(pager)pager.hidden=true;
  if(state.portfolioStatus!=='verified'){for(const id of ['sbcCallQueueRecovery360','sbcAmAccountActivity360']){const host=$(id);if(host){host.hidden=true;host.replaceChildren();}}}
  if(state.portfolioStatus==='training'){
   $('sbcAccountCount').textContent='Exploration mode · live records are not loaded.';
   $('accountGrid').innerHTML='<article class="account-card"><h3>Example workflow · no customer record</h3><p>After clearance, select an assigned account to review its contact, conversation history, next action, quotation and delivery. You can practice those steps in Academy 360.</p></article>';return;
  }
  const visibleAccounts=amEnglishWorkspaceAccounts(state.accounts);
  const term=String($('sbcAccountSearch')?.value||'').trim().toLowerCase();
  const queueView=state.view==='account'?accountOrigin:state.view;
  const recovery=renderCallQueueRecovery(queueView),heldQueue=Boolean(recovery&&recoveryFilter!=='ready');
  const activityGroups=renderAccountActivityFilters(queueView);
  const source=queueView==='calls'?(recovery?recovery.groups[recoveryFilter]:(window.SBCCallCommand?.reviewQueue(visibleAccounts)||[])):(activityGroups?.[activityFilter]||visibleAccounts);
  const matches=source.filter(a=>!term||
   [a.businessName,a.contactName,a.phone,a.email,a.id,a.address,a.city,a.state,a.zip,a.status,a.activity?.last?.outcome,a.activity?.lastCall?.outcome,a.callQueueReason].some(v=>String(v??'').toLowerCase().includes(term)));
  const page=apexPage(matches,apexIndex,10),shown=page.rows,count=matches.length,spanish=state.lang==='es';apexIndex=page.index;
  if(pager&&state.portfolioStatus==='verified'&&page.total>1){pager.hidden=false;$('sbcApexPrev').disabled=page.index===0;$('sbcApexNext').disabled=page.index>=page.total-1;$('sbcApexPageStatus').textContent=(spanish?'Página ':'Page ')+(page.index+1)+' / '+page.total+' · '+count+' loaded matches';}
  if(state.portfolioStatus!=='verified'){
   $('sbcAccountCount').textContent=state.portfolioStatus==='pending'?'Checking assigned accounts…':'Account list temporarily unavailable or authorization unverified.';
   $('accountGrid').innerHTML='<p class="empty">Account records are not currently verified. This does not mean your portfolio is empty. Retry after access is restored.</p>';return;
  }
  if(visibleAccounts.length===0){
   const summary=state.portfolioSummary||{},assigned=Number(summary.assignedRelationshipCount||0),phone=Number(summary.phoneResearchCount||0),hiddenSpanish=state.accounts.length;
   $('sbcAccountCount').textContent=hiddenSpanish?`${hiddenSpanish} Spanish-language relationship(s) routed separately`:'No assigned relationships.';
   $('accountGrid').innerHTML='<p class="empty">'+(hiddenSpanish?`${hiddenSpanish} confirmed Spanish-language relationship(s) are routed separately and are not shown in this English workspace. Your English and unclassified relationships remain visible when assigned.`:assigned?`Your CRM assignments are still recorded (${assigned}). No contacts currently meet the active call-readiness checks. Blank and non-Spanish language values are not blockers. ${phone} need phone research. Existing records remain in the owner CRM; the pending fresh-lead request is separate from your assigned relationships.`:'No accounts have been assigned to your authenticated session. No sample customer data is displayed.')+'</p>';
   return;
  }
  $('sbcAccountCount').textContent=term?
   (spanish?'Mostrando '+shown.length+' de '+count+' coincidencias.':'Showing '+shown.length+' of '+count+' matching accounts.'):
   (count>shown.length?
    (spanish?'Mostrando '+shown.length+' de '+count+' cuentas. Busque para encontrar otra empresa.':'Showing '+shown.length+' of '+count+' accounts. Search to find another business.'):
    (spanish?count+' cuentas asignadas.':count+' assigned accounts.'));
  if(!shown.length){
   if(queueView==='calls'&&!term){$('sbcAccountCount').textContent=heldQueue?'No assigned accounts in this review category.':'No assigned accounts ready for call review.';$('accountGrid').innerHTML='<p class="empty">'+(heldQueue?'Choose another work queue.':'Choose another work queue above to see why assigned accounts are held and what needs review.')+'</p>';return;}
   $('accountGrid').innerHTML='<p class="empty">'+(spanish?
    'No se encontraron cuentas asignadas con esa búsqueda.':'No matching assigned accounts. Try a business name, phone or CRM ID.')+'</p>';
   return;
  }
  $('accountGrid').innerHTML=shown.map(a=>
   '<article class="account-card sbc-am-account-row"><div class="sbc-am-row-top"><div class="sbc-am-row-business"><h3>'+escapeHtml(a.businessName||'Business name not recorded')+'</h3><p class="sbc-am-row-contact">'+escapeHtml(a.contactName||'Contact not recorded')+'</p><p class="sbc-am-row-address">'+escapeHtml([a.address,a.city,a.state,a.zip].filter(Boolean).join(', ')||'Business address not recorded')+'</p></div><span class="status">'+escapeHtml(a.status||'Account')+'</span></div>'+productionReview(a)+
   '<div class="sbc-am-row-phone"><span>PHONE</span><strong>'+escapeHtml(a.phoneStatus==='invalid'?'Invalid phone · needs research':a.phone||'Phone not recorded')+'</strong></div>'+
   '<div>'+accountActivityMarkup(a)+'</div>'+(a.outcomeDraftPending?'<p class="muted">Unsaved draft · reopen to resolve before calling</p>':'')+
   (heldQueue?'<p class="muted">'+escapeHtml(recoveryLabels[recoveryFilter])+' · '+escapeHtml(a.callQueueReason||'Evidence review required')+'</p>':'')+
   '<button class="button secondary" data-action="'+(heldQueue?'review-held-account':'open-account')+'" data-id="'+escapeHtml(a.id)+'" aria-label="'+escapeHtml((heldQueue?'Review account internally: ':queueView==='calls'?'Open call console for ':'Open account for ')+(a.businessName||'business'))+'">'+(heldQueue?'Review account internally':queueView==='calls'?'Open call console':'Open account')+'</button>'+(['PHONE_RESEARCH_REQUIRED','RESEARCH_UNVERIFIED'].includes(a.callQueueReason)||['missing','invalid'].includes(a.phoneStatus)?'<button class="button secondary" type="button" data-action="research-account" data-id="'+escapeHtml(a.id)+'">Send to Research</button>':'')+'</article>'
  ).join('');
 }
 async function signOut(){
  const button=$('amSignOut');
  if(button.disabled)return;
  if(window.SBCCallCommandLiveV3?.isBusy()){message(state.lang==='es'?'Termine la llamada antes de cerrar sesión.':'End the active call before signing out.',true);return;}
  if($('sbcManagerOutcomeForm')?.dataset.saving==='yes'){message('Finish saving the current outcome before signing out.',true);return;}
  if(hasUnsavedQuickDraft()&&!window.confirm('Unsaved account outcomes will be lost on sign-out. Save them or arrange an owner handoff first. Sign out anyway?'))return;
  button.disabled=true;
  try{
   const response=await fetch('/api/logout',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const result=await response.json().catch(()=>({}));
   if(!response.ok||result.ok!==true||result.signedOut!==true)throw Error('SIGN_OUT_NOT_CONFIRMED');
   quickDrafts?.clear();quickDraftOwner='';
   state.accounts=[];state.handoffs=[];state.channels=[];state.posts=[];state.accountAppointments=[];state.selected=null;state.role='';pendingQuick=null;state.portfolioStatus='unavailable';
   const workspace=document.getElementById('workspace');
   if(workspace){workspace.hidden=true;workspace.replaceChildren?.();}
   // Confirmed server logout must not depend on optional workspace rendering or call cleanup.
   try{window.SBCCallCommand?.clear();}catch(_){/* Server session is already closed. */}
   location.replace('/');
  }catch(error){button.disabled=false;message(state.lang==='es'?'No se confirmó el cierre de sesión. Inténtelo de nuevo.':'Sign-out not confirmed. Please retry.',true);}
 }
  // Self-service onboarding uses the existing authenticated V9 record.
 async function loadAmOnboarding(user,force=false){
  const panel=$('sbcAmOnboarding'),form=$('sbcAmOnboardingForm'),status=$('sbcAmOnboardingStatus'),retry=$('sbcAmOnboardingRetry');
  if(!panel||!form||!status||!retry)return;
  const tab=$('sbcAmProfileTab');if(tab)tab.hidden=user?.role!=='account_manager'||!user?.id;
  if(user?.role!=='account_manager'||!user.id){panel.hidden=true;form.reset();form.hidden=true;delete panel.dataset.loadedUser;delete panel.dataset.setupReady;return;}
  panel.hidden=false;$('sbcAmWelcome').textContent='Welcome to Successful By Choice, '+(user.name||'Account Manager')+'!';
  if(panel.dataset.loadedUser===String(user.id)&&!force)return;
  if(panel.dataset.loading==='1')return;
  panel.dataset.loading='1';form.hidden=true;retry.hidden=true;status.textContent='Checking your saved profile…';
  const fields=["legalName","preferredName","email","phone","address","city","region","postalCode","country","timezone","remoteLocation","paymentMethod"],checks=["contractorAgreementAccepted","confidentialityAccepted","codeOfConductAccepted","remoteLocationConfirmed","headsetConfirmed"];
  function show(record){
   const stamp=record.updatedAt&&Number.isFinite(Date.parse(record.updatedAt))?'Saved '+new Date(record.updatedAt).toLocaleString():'No saved timestamp yet';
   status.textContent=stamp+' · '+(record.status||'Not Started')+' · '+(record.ownerVerified===true?'Owner verification recorded.':'Owner verification pending.')+' · Academy certification is separate.';
   const ready=['Approved','Pending Owner Verification'].includes(record.status)&&record.headsetConfirmed===true;
   panel.dataset.setupReady=String(ready);$('guidedLessonHost').hidden=state.portfolioStatus==='training'&&!ready;
   panel.hidden=false;form.hidden=false;$('sbcAmOnboardingDetails').open=true;
  }
  async function request(path,options={}){
   const response=await fetch(path,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{})},...options});
   const data=await response.json().catch(()=>null);
   if(!response.ok||!data||typeof data!=='object'||Array.isArray(data)||data.error||typeof data.status!=='string')throw Error('Profile request not confirmed.');
   return data;
  }
  retry.onclick=()=>void loadAmOnboarding(user,true);
  try{
   const record=await request('/api/v9/onboarding');
   for(const key of fields)form.elements.namedItem(key).value=typeof record[key]==='string'?record[key]:'';
   for(const key of checks)form.elements.namedItem(key).checked=record[key]===true;
   show(record);retry.hidden=false;panel.dataset.loadedUser=String(user.id);
   if(record.status!=='Approved')$('sbcAmOnboardingDetails').open=true;
   form.onsubmit=async event=>{
    event.preventDefault();const button=form.querySelector('button[type="submit"]');button.disabled=true;status.textContent='Saving your profile…';
    try{
     const data={};for(const key of fields)data[key]=form.elements.namedItem(key).value.trim();
     for(const key of checks)data[key]=form.elements.namedItem(key).checked;
     const saved=await request('/api/v9/onboarding/'+encodeURIComponent(user.id),{method:'PUT',body:JSON.stringify(data)});
     const confirmed=await request('/api/v9/onboarding');
     if([...fields,...checks].some(key=>confirmed[key]!==data[key]))throw Error('Saved values could not be confirmed.');
     show(confirmed);status.textContent='Saved and confirmed from SBC records · '+status.textContent;
    }catch(_){status.textContent='Profile save not confirmed. Your entries are still here; try again or contact the owner.';}
    finally{button.disabled=false;}
   };
  }catch(_){delete panel.dataset.loadedUser;status.textContent='Could not verify your profile. Retry or use Help Chat to contact the owner.';retry.hidden=false;}
  finally{delete panel.dataset.loading;}
 }
// Owner-controlled batch supply; no automatic assignment from the workstation.
 const batchRoot='/api/v6606/crm/account-portfolios';
 let batchPending=null,batchBusy=false,pendingBatchReturns=new Set(),batchStatus='Fresh batches are assigned by the owner.';
 function isSpanishAssignedAccount(account){
  const language=String(account?.preferredContactLanguage??account?.preferred_contact_language??'').trim().toLowerCase().replace(/_/g,'-');
  const queue=String(account?.salesQueueState??account?.sales_queue_state??'').trim().toLowerCase();
  return language==='es'||language.startsWith('es-')||language==='spanish'||language.startsWith('spanish ')||language.startsWith('spanish-')||language==='español'||language.startsWith('español ')||language.startsWith('español-')||language==='espanol'||language.startsWith('espanol ')||language.startsWith('espanol-')||account?.callQueueReason==='SPANISH_HANDOFF'||['spanish_callback','callback_assigned'].includes(queue);
 }
 function amEnglishWorkspaceAccounts(accounts){return Array.isArray(accounts)?accounts.filter(account=>!isSpanishAssignedAccount(account)):[];}
 function remainingBatch(accounts){
  if(state.role==='owner')return accounts||[];
  return (window.SBCCallCommand?.assignedNavigationQueue?.(accounts)||[]).filter(x=>!x.batchHandled&&!(x.activity?.last?.byAssignedManager===true&&x.activity.last.day===miamiToday()));
 }
 function batchControlMarkup(){
  if(state.role!=='account_manager')return '';
  return '<div class="controls"><strong>'+remainingBatch(amEnglishWorkspaceAccounts(state.accounts)).length+' calls remaining</strong><button type="button" class="button" data-batch-request '+(batchBusy||batchPending?'disabled':'')+'>'+(batchPending?'Batch request pending':'Request new batch')+'</button><button type="button" class="button secondary" data-batch-return '+(batchBusy?'disabled':'')+'>Sync worked leads</button></div><p role="status">'+escapeHtml(batchStatus)+'</p>';
 }
 function bindBatchControls(host){
  const b=host.querySelector('[data-batch-request]');if(b)b.onclick=()=>void requestNewBatch();
  const r=host.querySelector('[data-batch-return]');if(r)r.onclick=()=>void reconcileWorkedBatch();
 }
 async function refreshBatchRequest(){
  const loadedAccounts=state.accounts;
  const current=()=>state.role==='account_manager'&&state.portfolioStatus==='verified'&&state.accounts===loadedAccounts;
  try{const data=await api(batchRoot+'/batch-requests');if(!current())return;batchPending=data.items?.[0]||null;if(batchPending)batchStatus='Request sent to the owner for '+batchPending.amount+' fresh leads. Awaiting assignment.';}
  catch{if(current())batchStatus='Request status unavailable. Retry after refreshing.';}
 }
 async function requestNewBatch(){
  if(batchBusy||batchPending||state.role!=='account_manager'||state.portfolioStatus!=='verified'||window.SBCCallCommandLiveV3?.isBusy())return;
  batchBusy=true;batchStatus='Sending request to owner…';renderAccountGrid();
  try{const data=await api(batchRoot+'/batch-request',{method:'POST',body:{amount:50}});if(data?.durable!==true||!data.request)throw Error('BATCH_REQUEST_UNCONFIRMED');
   batchPending=data.request;batchStatus='Request sent to the owner for '+batchPending.amount+' fresh leads. Awaiting assignment.';}
  catch(e){batchStatus='Request not confirmed: '+String(e.message||e);}
  finally{batchBusy=false;refillStatus=batchStatus;renderAccountGrid();renderProfessionalWorkspace();}
 }
 async function reconcileWorkedBatch(accountIds){
  if(state.role!=='account_manager'||state.portfolioStatus!=='verified')return;
  if(accountIds)for(const id of accountIds)pendingBatchReturns.add(String(id));
  if(batchBusy||window.SBCCallCommandLiveV3?.isBusy())return;
  if(accountIds){accountIds=[...pendingBatchReturns];pendingBatchReturns.clear();}
  if(!accountIds&&hasUnsavedQuickDraft())return;
  const original=state.accounts;batchBusy=true;
  try{
   const d=await api(batchRoot+'/release-worked',{method:'POST',body:accountIds?{accountIds}:{}});
   if(d?.durable!==true||!Array.isArray(d.items)||d.returned!==d.items.length)throw Error('BATCH_RETURN_UNCONFIRMED');
   if(state.accounts!==original||state.portfolioStatus!=='verified')return;
   const returned=new Set(d.items.map(i=>String(i.id)));
   for(let i=original.length-1;i>=0;i--)if(returned.has(String(original[i].id)))original.splice(i,1);
   if(returned.has(String(state.selected))){window.SBCCallCommand?.clear();state.selected=null;setAccountLocation(null);if(state.view==='account')page(accountOrigin);}
   batchStatus=d.returned?d.returned+' worked or handed-off leads returned to the master CRM. Call history preserved.':'Worked-lead sync confirmed. No eligible records to return.';
   await refreshBatchRequest();
   if(state.accounts!==original||state.portfolioStatus!=='verified')return;
   renderBatchMetrics();$('socialCustomer').innerHTML=accountOptions();window.SBCCallCommand?.refreshQueue?.();
  }catch(e){batchStatus='Worked-lead sync not confirmed: '+String(e.message||e)+'. Use Sync worked leads to retry.';}
  finally{batchBusy=false;refillStatus=batchStatus;if(state.accounts===original&&state.portfolioStatus==='verified'){renderAccountGrid();renderProfessionalWorkspace();if(pendingBatchReturns.size&&!window.SBCCallCommandLiveV3?.isBusy())void reconcileWorkedBatch([...pendingBatchReturns]);}}
 }
 async function replenishQualifiedQueue(accountIds){
  if(state.role!=='account_manager'||state.portfolioStatus!=='verified')return;
  return reconcileWorkedBatch(accountIds);
 }
 function renderBatchMetrics(){
  if(!$('metrics'))return;
  const visible=amEnglishWorkspaceAccounts(state.accounts);
  $('metrics').innerHTML=[['Remaining calls',remainingBatch(visible).length],['Assigned relationships / leads',visible.length],['Scheduled callbacks',visible.filter(x=>x.followUp).length],['Contact restricted',visible.filter(x=>x.doNotContact).length]].map(([label,v])=>'<div class="metric"><strong>'+escapeHtml(v)+'</strong><small>'+escapeHtml(label)+'</small></div>').join('');
 }
let workspaceLoad=null,handoffRead=0,socialRead=0,workspaceRetryAt=0;
async function load(){
 if(window.SBCCallCommandLiveV3?.isBusy()){message('End the active call before refreshing the workspace.',true);return;}
 if(workspaceLoad)return workspaceLoad;
 if(Date.now()<workspaceRetryAt){message('Workspace temporarily rate limited. Retry in approximately '+Math.ceil((workspaceRetryAt-Date.now())/60000)+' minute(s).',true);return;}
 if(state.portfolioStatus==='verified'&&!preserveQuickDraft()){message('Finish saving the current outcome before refreshing the workspace.',true);return;}
 workspaceLoad=loadWorkspace().finally(()=>{workspaceLoad=null;});
 return workspaceLoad;
}
async function loadWorkspace(){if(window.SBCCallCommandLiveV3?.isBusy())return message('End the active call before refreshing.',true);if($('sbcAmIndependentPhoneHost')?.children.length)window.SBCCallCommandLiveV3?.close();message('');state.portfolioStatus='pending';state.workday=null;state.socialStatus='pending';refillStatus='Refill status not yet checked.';++revenueActionsRequest;++handoffRead;++socialRead;apexRows=null;if(state.view!=='account')apexIndex=0;renderApexStart();renderProfessionalWorkspace();try{
  const me=await fetch('/api/me',{credentials:'same-origin',headers:{Accept:'application/json'}});
  const identity=await me.json().catch(()=>({}));
  if(me.status===429){const e=Error('SBC API rate limit reached. Try again later.');e.status=429;e.retryAfterSeconds=Number(me.headers?.get('Retry-After')||identity.retryAfterSeconds||900);throw e;}
  if(!me.ok||identity.ok!==true||!['owner','account_manager'].includes(identity.user?.role)||identity.user.active===false)throw Error('ACCOUNT_MANAGER_AUTHORIZATION_REQUIRED');
  state.role=identity.user.role;batchPending=null;pendingBatchReturns.clear();if(state.role==='owner'&&activityFilter==='remaining')activityFilter='all';
  void loadAmOnboarding(identity.user);
  try{globalThis.SBCWorkforceTheme?.attach(identity.user.role,identity.user.id);}catch(_){/* Optional visual preference must never block account loading. */}
  const p=await api('/api/v6606/crm/account-portfolios/mine');
  closingCatalog=[];
  const scope=[identity.user.role,identity.user.id,p.tenantId].map(String).join(':');
  if(quickDraftOwner&&quickDraftOwner!==scope){quickDrafts?.clear();pendingQuick=null;state.selected=null;$('sbcManagerOutcomeForm')?.reset();if(state.view==='account')page(accountOrigin);}
  quickDraftOwner=scope;
  state.accounts=verifiedPortfolioAccounts(p);state.portfolioSummary=p.portfolioSummary||{assignedRelationshipCount:state.accounts.length,englishReadyCount:state.accounts.length,languageReviewCount:0,phoneResearchCount:0,spanishExcludedCount:0};
  draftStore()?.retain(state.accounts.map(a=>a.id));
  state.workday=p.workday||null;pipelinePages={};
  for(const a of state.accounts)a.outcomeDraftPending=Boolean(draftStore()?.has(a.id));
  state.portfolioStatus='verified';if(state.view==='followups')void refreshFollowup360?.();renderApexStart();renderProfessionalWorkspace();$('guidedLessonHost').hidden=false;if(new URLSearchParams(location.search).get('classroomHelp')==='1')setTimeout(()=>window.SBCConnect360?.open(),0);
  // Social Studio maintains separate permissions; its queue cannot hide valid CRM accounts.
  state.handoffs=[];state.handoffStatus='pending';
  $('rolePill').textContent=(state.role==='owner'?'OWNER':'ACCOUNT MANAGER')+' · TENANT '+p.tenantId;
  $('metrics').innerHTML=[['Assigned relationships',state.portfolioSummary.assignedRelationshipCount],['English-ready accounts',state.portfolioSummary.englishReadyCount],['Language review · owner',state.portfolioSummary.languageReviewCount],['Phone research · owner',state.portfolioSummary.phoneResearchCount]].map(([label,v])=>`<div class="metric"><strong>${escapeHtml(v)}</strong><small>${escapeHtml(label)}</small></div>`).join('');
  renderBatchMetrics();renderAccountGrid();
  // Navigation and refresh are read-only. Release worked leads after a verified outcome or explicit Sync worked leads.
  if(state.role==='account_manager'){
   const loadedAccounts=state.accounts;
   void refreshBatchRequest().then(()=>{if(state.portfolioStatus==='verified'&&state.accounts===loadedAccounts){refillStatus=batchStatus;renderAccountGrid();renderProfessionalWorkspace();}});
  }
  void loadRevenueActions();
  $('socialCustomer').innerHTML=accountOptions();renderHandoffs();if(state.selected){if(state.accounts.some(a=>String(a.id)===String(state.selected)))openAccount(state.selected);else{state.selected=null;setAccountLocation(null);if(state.view==='account')page(accountOrigin);}}void loadHandoffs();if(state.view==='social')void socialLoad().catch(showSocialUnavailable);
 }catch(e){
  // Access may have expired while this page was open. Clear *every* previously
  // authorized customer view (not just the primary account cards).
  closingCatalog=[];
  state.accounts=[];state.handoffs=[];state.channels=[];state.posts=[];state.accountAppointments=[];
  if($('sbcAMTodayRevenueActions'))$('sbcAMTodayRevenueActions').replaceChildren();
  if($('sbcAMAppointmentBooking'))$('sbcAMAppointmentBooking').replaceChildren();
  quickDrafts?.clear();quickDraftOwner='';$('sbcManagerOutcomeForm')?.reset();
  state.selected=null;state.role='';pendingQuick=null;window.SBCCallCommand?.clear();state.portfolioStatus=e.message==='ACCOUNT_MANAGER_ACADEMY_CERTIFICATION_REQUIRED'?'training':'unavailable';renderApexStart();renderProfessionalWorkspace();if($('sbcAmAccountActions'))$('sbcAmAccountActions').replaceChildren();if(state.portfolioStatus!=='training')void loadAmOnboarding(null);
  $('accountDetail').hidden=true;setAccountLocation(null);if(state.view==='account')page(accountOrigin);
  for(const id of ['metrics','handoffList','socialCustomer','socialChannel','socialList',
    'accountFacts','timeline','detailTitle','sbcAccountRevenuePlays']){
    const node=$(id);if(node)node.replaceChildren();
  }
  for(const id of ['sbcAccountResearchV4','sbcAccountPlanV5','sbcAmPreCallBriefBody','sbcAmPreCallProvider','sbcAmPreCallApprovedResearch','sbcAmExecutionDesk']){
    const node=$(id);if(node)node.replaceChildren();
  }
  $('sbcAccountCount').textContent=state.portfolioStatus==='training'?'Training mode · account access unlocks after certification.':'Account list unavailable. Sign in or ask the owner for access.';
  $('accountGrid').innerHTML=state.portfolioStatus==='training'?'<p class="empty">Live accounts are locked until Academy certification. Open your training or Product Playbook.</p>':'<p class="empty">Account data could not be verified. Check your login or ask the owner to enable the workstation.</p>';
  if(e.message==='ACCOUNT_MANAGER_ACADEMY_CERTIFICATION_REQUIRED'){
   const setup=$('sbcAmOnboarding');$('guidedLessonHost').hidden=setup?.dataset.setupReady!=='true';if(setup)setup.hidden=false;
   if(new URLSearchParams(location.search).get('classroomHelp')==='1'){setTimeout(()=>window.SBCConnect360?.open(),0);}
   $('rolePill').textContent='WORKSTATION EXPLORATION';
   renderAccountGrid();page(new URLSearchParams(location.search).get('classroomHelp')==='1'?'academy':state.view);
  }else if(e.status===429){const seconds=Number.isFinite(e.retryAfterSeconds)&&e.retryAfterSeconds>0?e.retryAfterSeconds:900;workspaceRetryAt=Date.now()+seconds*1000;message('Workspace temporarily rate limited. Assigned records have not been confirmed for this view. Retry in approximately '+Math.ceil(seconds/60)+' minute(s).',true);$('rolePill').textContent='TEMPORARILY UNAVAILABLE';}else{message('Workspace unavailable: '+e.message,true);$('rolePill').textContent='NOT AUTHORIZED';}}}
 const revenuePlays=[
  ['Personalized website preview','For a qualified business with no site or a clear website gap. Build and review a real account-specific preview before mentioning it on a human-led call.','generate-website','Prepare website preview'],
  ['Website package sale','Match the customer’s needs to Starter $199, Custom $499, Advanced $799, or Growth $999. Confirm current scope, hosting terms, and SSL before quoting.','book-zoom','Book a 10-minute walkthrough'],
  ['Business Visibility · $99','For customers who need a Google Business Profile setup or cleanup. Confirm ownership, eligibility and the agreed scope.'],
  ['Website and printing bundle','Offer matching cards, flyers, or signage at launch. Check the website package for included cards before adding printing to a quote.'],
  ['Hosting and domain renewals','Review the customer’s renewal dates, provider, and actual renewal terms. Confirm the account and domain before promising a transfer.'],
  ['Business email and SSL','Check whether branded email or an SSL add-on solves a specific need. Verify existing coverage and renewal terms before quoting.'],
  ['Website management','Use a concrete need such as content updates or maintenance. Confirm the approved scope and recurring rate before offering a plan.'],
  ['SEO improvements','Use a specific issue found on the customer’s site or profile. Quote measurable work after review and discuss how progress will be tracked.'],
  ['Printing and branding reorders','Check the prior order or proof, then confirm quantity, artwork and delivery date before quoting a reorder.'],
  ['Office Box subscriptions','Record interest and the workflow the customer wants to improve. Subscription checkout depends on verified recurring billing acceptance.']
 ];
 function showRevenuePlays(account){
  const host=$('sbcAccountRevenuePlays');
  host.replaceChildren();
  host.hidden=!['owner','account_manager'].includes(state.role)||blockedAccount(account);
  if(host.hidden)return;
  host.innerHTML='<summary>Sales plays for this account</summary>'+
   '<p>Choose one offer that fits the customer, then record the outcome and next step in the CRM.</p>'+
   '<label for="sbcRevenuePlay">Offer</label><select id="sbcRevenuePlay">'+
   revenuePlays.map(([title],index)=>'<option value="'+index+'">'+escapeHtml(title)+'</option>').join('')+
   '</select><p id="sbcRevenuePlayHelp" aria-live="polite"></p><div class="controls">'+
   '<button type="button" class="button secondary" id="sbcRevenuePlayAction"></button>'+
   '<button type="button" class="button secondary" id="sbcRevenuePlayOutcome">Record outcome</button>'+
   '<a class="button secondary" href="/sbc-customer-journey.html">Open Customer Journey</a></div>';
  const select=$('sbcRevenuePlay'),next=$('sbcRevenuePlayAction');
  function updatePlay(){
   const [,help,actionName,actionLabel]=revenuePlays[Number(select.value)];
   $('sbcRevenuePlayHelp').textContent=help;
   next.hidden=!actionName;
   next.dataset.action=actionName||'';
   next.dataset.id=account.id;
   next.textContent=actionLabel||'';
  }
  select.addEventListener('change',updatePlay);
  $('sbcRevenuePlayOutcome').addEventListener('click',()=>{
   if(state.selected!==account.id||blockedAccount(account))return;
   const form=$('sbcManagerOutcomeForm');
   const note=form.elements.note;
   if(!note.value.trim())note.value=revenuePlays[Number(select.value)][0]+': ';
   form.elements.outcome.focus();
  });
  host.open=false;
  updatePlay();
 }

 function openAccount(id){if(window.SBCCallCommandLiveV3?.isBusy()){message('End the active call before opening another account.',true);return;}const a=state.accounts.find(x=>String(x.id)===String(id));if(!a||state.portfolioStatus!=='verified')return;if(isSpanishAssignedAccount(a)){state.selected=null;setAccountLocation(null);if(state.view==='account')page(accountOrigin);message('This relationship is routed separately and is not available in the English workspace.');return;}id=a.id;
  if($('sbcManagerOutcomeForm')?.dataset.saving==='yes'){message('Finish saving the current outcome before switching accounts.',true);return;}
  if(!preserveQuickDraft()){message('The current unsaved outcome could not be preserved. Stay on this account.',true);return;}
  if(state.view!=='account'){accountOrigin=state.view==='calls'?'calls':state.view==='accounts'?'accounts':accountOrigin;accountQueueScroll=window.scrollY||0;}
  state.selected=id;$('accountDetail').hidden=false;$('detailTitle').textContent=a.businessName;
  $('closeDetail').textContent=accountOrigin==='calls'?'← Back to Call Center':'← Back to My Accounts';
  $('sbcAmAccountBreadcrumb').textContent=accountOrigin==='calls'?'Call Center · assigned account':'My Accounts · assigned account';
  page('account');setAccountLocation(id);const advanced=$('sbcAmAdvancedAccount');if(advanced)advanced.open=false;
  $('accountFacts').innerHTML=`<p class="muted">${escapeHtml(a.status)} · ${escapeHtml(a.phone||'Phone not recorded')}${a.doNotContact?' · Contact restricted':''}</p>`+productionReview(a)+
   '<button type="button" class="button secondary" data-action="generate-website" data-id="'+escapeHtml(a.id)+'">✨ Generate website · ChatGPT + Website ZIP</button>';
  $('timeline').innerHTML=(a.timeline||[]).length?a.timeline.map(x=>`<div class="timeline-row"><span class="tag">${escapeHtml(x.kind)}</span> ${escapeHtml(x.summary)}<div class="muted">${escapeHtml(x.createdAt)}</div></div>`).join(''):'<p class="empty">No recorded account interactions yet.</p>';
  renderAccountActions(a);
  configureQuickForm(a);
  showRevenuePlays(a);
  void loadCloseDesk(a);
  window.SBCCallCommand?.open({account:a,accounts:state.accounts,role:state.role,lang:state.lang,onNext:openAccount,onDefer:preserveQuickDraft});
  if(window.SBC_MANAGER_DESIGN_BRIEFS?.open)window.SBC_MANAGER_DESIGN_BRIEFS.open(a.id,a.businessName,state.role);
  $('detailTitle').focus?.({preventScroll:true});window.scrollTo?.(0,0);
  void loadAccountAppointments(id);
  void loadAccountHistoryV5(id);if(state.role==='account_manager'){void loadAccountResearchV4(id);void loadAccountPlanV5(id);}
 }


 // Open existing checkout for customer review only; never collect card data or infer payment.
 function renderClosingOffers(){
  const host=$('sbcAMClosingOffers'),account=state.accounts.find(a=>String(a.id)===String(state.selected));
  if(!host||!account||host.dataset.accountId!==String(account.id)||blockedAccount(account)||!['owner','account_manager'].includes(state.role))return;
  host.replaceChildren();
  if(host.dataset.paymentHold==='true'){host.textContent='Checkout options held: review existing payment records with the owner before requesting another payment.';return;}
  const title=document.createElement('h4');title.textContent='Approved checkout & quote options';host.append(title);
  const help=document.createElement('p');help.className='muted';help.textContent='Confirm scope, costs and terms first. The customer completes checkout themselves. A link is not payment evidence or an account-linked receipt. Monthly services require explicit opt-in.';host.append(help);
  if(!closingCatalog.length){const p=document.createElement('p');p.textContent='Offer catalog unavailable. Refresh revenue priorities.';host.append(p);return;}
  const list=document.createElement('div');list.className='controls';
  for(const item of closingCatalog){
   if(!item||item.autoCharge!==false||item.paymentVerified!==false||item.requiresScopeAndPriceReview!==true||!Number.isSafeInteger(item.priceCents)||item.priceCents<=0)continue;
   if((item.kind==='subscription'&&item.explicitOptInRequired!==true)||(item.kind==='quote'&&item.requiresOwnerScopeReview!==true))continue;
   if(!['checkout','quote','subscription'].includes(item.kind))continue;
   let url;try{url=new URL(item.url)}catch{continue;}
   const safe=url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&(
    item.kind==='checkout'&&url.hostname==='sbcmia.com'&&url.pathname==='/checkout.php'&&['visibility','starter','custom'].includes(url.searchParams.get('package'))||
    item.kind==='quote'&&url.hostname==='sbcmia.com'&&url.pathname==='/contact.php'&&['Business Advanced','Business Growth'].includes(url.searchParams.get('package'))||
    item.kind==='subscription'&&url.hostname==='square.link'&&['/u/gxqiOz5W','/u/3q3PgBWR','/u/kT4kfeCf'].includes(url.pathname)
   );
   if(!safe||url.hash)continue;
   const a=document.createElement('a');a.className='button secondary';a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';
   a.textContent=String(item.title||'Approved offer')+' · $'+(item.priceCents/100).toFixed(2)+(item.kind==='subscription'?'/month · opt-in':item.kind==='quote'?' · request quote':' · review checkout');
   if(item.kind==='checkout'){
    const row=document.createElement('div'),check=document.createElement('button'),status=document.createElement('span');
    check.type='button';check.className='button secondary';check.textContent='Check margin · '+String(item.title||'Offer')+' · $'+(item.priceCents/100).toFixed(2);
    status.setAttribute('role','status');status.className='muted';a.hidden=true;const initialRole=state.role;
    // A stale response must not reveal a link after account changes or a payment hold.
    const current=()=>host.isConnected&&row.isConnected&&host.dataset.paymentHold!=='true'&&String(state.selected)===String(account.id)&&state.accounts.some(c=>String(c.id)===String(account.id)&&!blockedAccount(c))&&state.role===initialRole&&['owner','account_manager'].includes(state.role);
    check.addEventListener('click',async()=>{
     if(!current())return;
     a.hidden=true;a.remove();check.disabled=true;status.textContent='Checking verified cost records…';
     try{
      const d=await salesJson('/api/sbc/sales/profit-preview?customerId='+encodeURIComponent(account.id)+'&offer='+encodeURIComponent(item.catalogId||''));
      if(!current())return;
      const v=d.assessment;
      if(String(d.customerId)!==String(account.id)||d.offer!==item.catalogId||v?.authorizationGranted!==false||v?.estimated!==true||v?.priceCents!==item.priceCents)throw Error('PREVIEW_MISMATCH');
      if(v.status==='ESTIMATE_MEETS_FLOOR'){status.textContent='Estimated margin meets policy. Confirm scope and complete the existing checkout approval; this is not authorization.';a.hidden=false;row.append(a);}
      else status.textContent=v.status==='BELOW_MARGIN_FLOOR'?'Below minimum margin — ask the owner to review.':'Cost or financial data unavailable — ask the owner to review.';
     }catch{if(current())status.textContent='Profit Guardian unavailable — owner review required.';}
     finally{if(current())check.disabled=false;}
    });
    a.addEventListener('click',e=>{if(!current()||a.hidden)e.preventDefault();});
    row.append(check,status);list.append(row);
   }else{
    // Recurring and custom-scope offers require the existing separate review workflow.
    a.textContent+=' · confirm terms and costs';
    list.append(a);
   }
  }
  if(!list.children.length){const p=document.createElement('p');p.textContent='No verified offer links available.';host.append(p);return;}
  host.append(list);
 }
 // Read-only correlation to the already scoped Customer Journey payment projection.
 function linkedPaidQuote(q,orders){
  if(!q||!q.linkedOrderId||!Number.isSafeInteger(q.priceCents)||q.priceCents<=0||!Array.isArray(orders))return false;
  const matches=orders.filter(o=>o&&String(o.id)===String(q.linkedOrderId));
  return matches.length===1&&matches[0].protectedQa===false&&matches[0].paymentVerified===true&&Number.isFinite(Number(matches[0].price))&&Math.abs(Number(matches[0].price)*100-q.priceCents)<0.0001;
 }
 function confirmedCheckoutUrl(data,q,accountId){
  if(data?.ok!==true||String(data.customerId)!==String(accountId)||data.createsPayment!==false||data.readOnly!==false||!Array.isArray(data.quotes)||!q?.linkedOrderId||q.state!=='CHECKOUT_RECORDED'||q.checkoutCreated!==true)return '';
  const matches=data.quotes.filter(x=>x&&String(x.quoteId)===String(q.quoteId));
  if(matches.length!==1)return '';
  const fresh=matches[0];
  if(fresh.state!=='CHECKOUT_RECORDED'||fresh.checkoutCreated!==true||String(fresh.linkedOrderId)!==String(q.linkedOrderId)||fresh.priceCents!==q.priceCents||fresh.checkoutUrl!==q.checkoutUrl)return '';
  return typeof fresh.checkoutUrl==='string'&&/^https:\/\/square\.link\/u\/[A-Za-z0-9_-]{1,200}$/.test(fresh.checkoutUrl)?fresh.checkoutUrl:'';
 }
 // Existing approved quotes only. Owner retains financial and provider authority.
 async function loadCheckoutHandoffs(account,host,current,orders=[]){
  host.textContent='Checking account-linked quotes…';
  try{
   const d=await salesJson('/api/sbc/sales/checkout-handoff?customerId='+encodeURIComponent(account.id));
   if(!current()||!host.isConnected)return;
   if(String(d.customerId)!==String(account.id)||d.createsPayment!==false||!Array.isArray(d.quotes))throw Error('HANDOFF_SCOPE_MISMATCH');
   host.replaceChildren();
   const h=document.createElement('h4');h.textContent='Smart Checkout · owner handoff';host.append(h);
   const note=document.createElement('p');note.className='muted';note.textContent='Customer says yes? Confirm the exact scope and price, request owner review, then verify and share the recorded checkout with the intended customer. The customer pays securely. Refresh for payment evidence before onboarding. The review request itself does not create a payment link, order or charge.';host.append(note);
   if(!d.quotes.length){const p=document.createElement('p');p.textContent='No eligible account-linked quotes. Ask the owner to prepare an approved quote.';host.append(p);return;}
   for(const q of d.quotes){
    if(!Number.isSafeInteger(q.priceCents)||q.priceCents<=0)continue;
    const row=document.createElement('div'),label=document.createElement('p'),status=document.createElement('span');
    label.textContent=String(q.quoteNumber)+' · $'+(q.priceCents/100).toFixed(2)+' · '+String(q.quoteStatus);row.append(label);status.setAttribute('role','status');
    if(linkedPaidQuote(q,orders)){
     status.textContent='Payment evidence recorded — do not request another payment. Continue intake and fulfillment in Customer Journey.';
     const a=document.createElement('a');a.className='button secondary';a.href='/sbc-customer-journey.html?account='+encodeURIComponent(account.id);a.textContent='Continue customer onboarding';row.append(a);
    }else if(q.state==='CHECKOUT_RECORDED'&&q.checkoutCreated===true){
     let url;try{url=new URL(q.checkoutUrl)}catch{}
     if(url&&url.protocol==='https:'&&url.hostname==='square.link'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&/^\/u\/[A-Za-z0-9_-]+$/.test(url.pathname)){
      const a=document.createElement('a');a.className='button secondary';a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Open recorded customer checkout';row.append(a);status.textContent='Pending customer payment — not a paid sale.';
      a.addEventListener('click',e=>{if(!current()||!row.isConnected)e.preventDefault();});
      // Sharing is a deliberate staff action, never an automatic message. Refresh the
      // authoritative account-linked record immediately before exposing a copyable URL.
      if(d.readOnly===false&&q.linkedOrderId){
       const copy=document.createElement('button');copy.type='button';copy.className='button secondary';copy.textContent='Verify & copy checkout link';row.append(copy);
       copy.addEventListener('click',async()=>{
        if(!current()||!row.isConnected||copy.disabled)return;
        copy.disabled=true;status.textContent='Verifying this exact checkout is still pending…';
        row.querySelector('[data-verified-checkout-copy]')?.remove();
        try{
         const latest=await salesJson('/api/sbc/sales/checkout-handoff?customerId='+encodeURIComponent(account.id));
         if(!current()||!row.isConnected)return;
         const verified=confirmedCheckoutUrl(latest,q,account.id);
         if(!verified){a.remove();status.textContent='Checkout changed or could not be verified. Refresh payment evidence; do not request another payment.';return;}
         try{
          if(!navigator.clipboard?.writeText)throw Error('CLIPBOARD_UNAVAILABLE');
          await navigator.clipboard.writeText(verified);
          if(!current()||!row.isConnected)return;
          status.textContent='Checkout link copied. Share only with the confirmed customer using an authorized channel. No message was sent; payment is still unverified.';
         }catch{
          if(!current()||!row.isConnected)return;
          const field=document.createElement('input');field.type='text';field.readOnly=true;field.value=verified;field.dataset.verifiedCheckoutCopy='true';field.setAttribute('aria-label','Verified checkout link — manually copy');row.append(field);field.focus();field.select();
          status.textContent='Clipboard unavailable. Copy the selected secure link manually. Share only with the confirmed customer; no message was sent.';
         }
        }catch{if(current()&&row.isConnected){a.remove();status.textContent='Checkout verification unavailable. Refresh and reconcile before sharing.';}}
        finally{if(current()&&row.isConnected)copy.disabled=false;}
       });
      }
     }else status.textContent='Recorded link needs reconciliation.';
    }else if(q.state==='ORDER_REVIEW_REQUIRED')status.textContent='Existing order — reconcile with owner before requesting payment.';
    else if(q.state==='OWNER_REVIEW_REQUESTED'){
     status.textContent='Owner review already requested.';
     if(state.role==='owner'&&q.ownerApprovalAvailable===true&&d.readOnly===false){
      const label=document.createElement('label'),checkbox=document.createElement('input'),b=document.createElement('button');
      checkbox.type='checkbox';label.append(checkbox,document.createTextNode(' I confirm customer acceptance of this exact scope and price.'));b.type='button';b.className='button secondary';b.textContent='Approve and create checkout';b.disabled=true;
      checkbox.addEventListener('change',()=>{b.disabled=!checkbox.checked;});row.append(label,b);
      b.addEventListener('click',async()=>{
       if(!current()||!row.isConnected||state.role!=='owner'||b.disabled||!checkbox.checked)return;
       b.disabled=true;checkbox.disabled=true;status.textContent='Saving order and requesting checkout…';
       try{const r=await salesJson('/api/sbc/sales/checkout-approve',{method:'POST',body:{customerId:String(account.id),quoteId:q.quoteId,confirmCustomerAcceptance:true}});
        if(!current()||!row.isConnected)return;
        if(r.checkoutRecorded!==true||r.paymentVerified!==false)throw Error('CHECKOUT_UNCONFIRMED');
        await loadCheckoutHandoffs(account,host,current,orders);
       }catch{if(current()&&row.isConnected)status.textContent='Checkout not confirmed. Refresh and reconcile existing order; do not request another payment.';}
      });
     }
    }
    else if(q.state==='OWNER_REVIEW_AVAILABLE'&&d.readOnly===false){
     const b=document.createElement('button');b.type='button';b.className='button secondary';b.textContent='Request owner checkout review';row.append(b);
     b.addEventListener('click',async()=>{
      if(!current()||!row.isConnected||b.disabled)return;
      b.disabled=true;status.textContent='Saving owner review request…';
      try{
       const r=await salesJson('/api/sbc/sales/checkout-handoff',{method:'POST',body:{customerId:String(account.id),quoteId:q.quoteId}});
       if(!current()||!row.isConnected)return;
       if(r.durable!==true||r.checkoutCreated!==false)throw Error('HANDOFF_NOT_CONFIRMED');
       b.remove();status.textContent='Owner review requested. No payment created.';
      }catch{if(current()&&row.isConnected){status.textContent='Request not confirmed. Refresh and reconcile before trying again.';}}
     });
    }else status.textContent='Owner review unavailable in this workspace.';
    row.append(status);host.append(row);
   }
  }catch{if(current()&&host.isConnected)host.textContent='Account-linked quote review unavailable. Use the existing owner workflow.';}
 }
 // Read-only closing and recovery desk. The established Customer Journey remains authoritative.
 let closeDeskEpoch=0;
 async function loadCloseDesk(account){
  const seq=++closeDeskEpoch,role=state.role,id=String(account.id);
  const facts=$('accountFacts');
  if(!facts||!['owner','account_manager'].includes(role))return;
  const old=$('sbcAMCloseDeskDisclosure'),wasOpen=old?.open===true;if(old)old.remove();
  const disclosure=document.createElement('details');disclosure.id='sbcAMCloseDeskDisclosure';disclosure.className='panel';disclosure.open=wasOpen;const summary=document.createElement('summary');summary.textContent='Quotes, checkout & delivery';disclosure.append(summary);
  const host=document.createElement('section');host.id='sbcAMCloseDesk';host.className='account-card';
  host.setAttribute('aria-live','polite');disclosure.append(host);facts.appendChild(disclosure);
  if(blockedAccount(account)){host.textContent='Close desk: contact restricted. Internal review only.';return;}
  host.textContent='Checking existing customer inquiries and order payment evidence…';
  const current=()=>seq===closeDeskEpoch&&state.role===role&&String(state.selected)===id&&host.isConnected&&state.accounts.some(a=>String(a.id)===id&&!blockedAccount(a));
  try{
   const r=await fetch('/api/sbc/journey/accounts/'+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const d=await r.json().catch(()=>({}));
   if(!current())return;
   if(!r.ok||d.ok!==true||String(d.account?.customerId)!==id||!Array.isArray(d.orders)||!Array.isArray(d.inquiries))throw Error('JOURNEY_NOT_VERIFIED');
   if(d.account.contactSuppressed){host.textContent='Close desk: contact restricted. Review internally.';return;}
   const realOrders=d.orders.filter(o=>o&&o.protectedQa===false);
   const captured=realOrders.filter(o=>o.paymentVerified===true);
   const review=realOrders.filter(o=>o.paymentVerified!==true);
   const pending=d.inquiries.filter(i=>i?.status==='Needs review');
   host.innerHTML='<h3>Close &amp; recover</h3><p class="muted">Existing customer records only. No checkout, charge, message or order is created here.</p>'+
    '<p><strong>'+escapeHtml(pending.length)+'</strong> inquiries to verify · <strong>'+escapeHtml(review.length)+'</strong> orders without recorded payment evidence · <strong>'+escapeHtml(captured.length)+'</strong> orders with recorded payment evidence</p>'+
    '<p>'+escapeHtml(d.account.nextAction||'Confirm the customer need, scope and approved offer.')+'</p>'+
    (review.length?'<p><strong>Payment review:</strong> A pending checkout is not a paid order. Verify provider evidence before delivery; use the recorded checkout below only when eligible.</p>':'')+
    (d.readOnly!==false?'<p>Customer Journey is read-only.</p>':'')+
    '<a class="button secondary" href="/sbc-customer-journey.html?account='+encodeURIComponent(id)+'">Open this customer’s journey</a><div id="sbcAMClosingOffers"></div>';
   $('sbcAMClosingOffers').dataset.accountId=id;
   $('sbcAMClosingOffers').dataset.paymentHold=review.length?'true':'false';
   renderClosingOffers();
   const handoff=document.createElement('section');handoff.className='account-card';host.append(handoff);
   const refresh=document.createElement('button');refresh.type='button';refresh.className='button secondary';refresh.textContent='Refresh payment & delivery evidence';refresh.addEventListener('click',()=>{if(current())void loadCloseDesk(state.accounts.find(a=>String(a.id)===id));});host.append(refresh);
   void loadCheckoutHandoffs(account,handoff,current,realOrders);
  }catch(error){if(current())host.textContent='Close desk unavailable. Verify Customer Journey access before making any payment or delivery promise.';}
 }

 async function openAccountWebsite(id){
  if(!['owner','account_manager'].includes(state.role))throw Error('WEBSITE_PERMISSION_REQUIRED');
  const account=state.accounts.find(x=>String(x.id)===String(id)&&String(state.selected)===String(id));
  if(!account)throw Error('SELECT_ASSIGNED_ACCOUNT_FIRST');
  let dialog=document.getElementById('sbcAMWebsiteDialog');
  if(!dialog){
   dialog=document.createElement('dialog');dialog.id='sbcAMWebsiteDialog';
   dialog.setAttribute('aria-label','SBC private website production');
   document.body.append(dialog);
   dialog.addEventListener('click',event=>{
    if(event.target.closest('[data-close-am-website]'))dialog.close();
   });
  }
  const openModal=(title,content)=>{
   dialog.innerHTML='<header class="sbc-am-site-header"><strong>'+escapeHtml(title)+'</strong>'+
    '<button type="button" class="button secondary" data-close-am-website>Close</button></header>'+
    '<div class="sbc-am-site-content">'+content+'</div>';
   if(!dialog.open)dialog.showModal();
  };
  if(!window.SBC_AI_SITE_HANDOFF){
   await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='/sbc-ai-site-handoff-v1.js?v=20261120-am';
    script.onload=resolve;script.onerror=()=>reject(Error('WEBSITE_HANDOFF_SCRIPT_UNAVAILABLE'));
    document.head.appendChild(script);
   });
  }
  if(typeof window.SBC_AI_SITE_HANDOFF?.open!=='function')throw Error('WEBSITE_HANDOFF_UNAVAILABLE');
  const serviceApi=async(route,options={})=>{
   const response=await fetch(route,{...options,credentials:'same-origin',cache:'no-store',
    headers:{Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{}),...(options.headers||{})}});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||data.ok!==true)throw Error(String(data.code||'WEBSITE_ACCESS_DENIED'));
   return data;
  };
  return window.SBC_AI_SITE_HANDOFF.open(account,{serviceApi,openModal});
 }
 let apexHistoryEpoch=0;
 function safePreCallUrl(value){
  try{const u=new URL(String(value||''));return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&u.hostname?u.href:''}catch{return ''}
 }
 function renderPreCallBrief(data,account){
  const host=$('sbcAmPreCallBriefBody');if(!host)return;
  const p=data.profile||{},r=data.research||{},notes=Array.isArray(data.notes)?data.notes:[];
  const website=safePreCallUrl(p.website),lookup=safePreCallUrl(r.googleBusinessUrl);
  const assessment=r.websiteAssessment==='recorded_website'?'Website recorded — verify it is current':
   r.websiteAssessment==='research_reported_not_found'?'No website found in recorded research — recheck before pitching':'Website not yet verified';
  const business=String(p.businessName||account.businessName||'').trim(),address=String(p.address||'').trim();
  const mapSearch=business?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([business,address].filter(Boolean).join(' ')):'';
  const external=(url,label)=>url?'<a class="button secondary" href="'+escapeHtml(url)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(label)+'</a>':'';
  const assets=[],gaps=[],verify=[];
  if(r.websiteAssessment==='recorded_website')assets.push('Website recorded — verify current condition');
  else if(r.websiteAssessment==='research_reported_not_found')gaps.push('Dedicated website — not found in recorded research');
  else verify.push('Dedicated website — not verified');
  if(r.googleBusinessPresence==='found')assets.push('Google Business Profile — found in research');
  else if(r.googleBusinessPresence==='not_found')gaps.push('Google Business Profile — not found in recorded research');
  else verify.push('Google Business Profile — not verified');
  if(r.bookingPlatform)assets.push('Booking platform — '+r.bookingPlatform);
  else verify.push('Online booking — not recorded');
  if(p.email)assets.push('Business email — recorded');else verify.push('Business email — not recorded');
  if(p.contactName)assets.push('Contact name — recorded, decision-making role unverified');else verify.push('Decision maker — not recorded');
  if(p.phone)assets.push('Phone — recorded, check live readiness');else verify.push('Phone — missing from account');
  const summaryList=(label,rows,empty)=>'<section><h4>'+escapeHtml(label)+'</h4>'+(rows.length?'<ul>'+rows.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'<p>'+escapeHtml(empty)+'</p>')+'</section>';
  const noteBlocks=[['Original research notes',r.notes],['Researcher findings',r.sourceNotes],['Verification tasks',r.verificationNotes]].filter(([,v])=>String(v||'').trim());
  const language=account.preferredContactLanguage==='es'?'Spanish':account.preferredContactLanguage==='en'?'English':'Unknown';
  const offer=blockedAccount(account)?'Internal review only. Do not contact.':r.websiteAssessment==='research_reported_not_found'?'If reverified and qualified, discuss Starter Website from $199; confirm current scope and price.':'Verify the current website and business needs before recommending a package.';
  const opener=blockedAccount(account)?'No outreach permitted.':language==='Spanish'&&account.spanishCallbackCallable!==true?'Route to the Spanish Call Station; do not redial from the English queue.':'Hi, this is [your name] with Successful By Choice. Am I speaking with the person who handles your business website? Do you have a quick minute?';
  host.innerHTML='<div class="sbc-am-pro-grid">'+[['Business',business],['Business owner / contact',p.contactName?String(p.contactName)+' · Owner not confirmed':'Owner not confirmed — contact name not recorded'],['Phone',p.phone||'Not recorded'],['Industry',p.industry||'Not recorded'],['Website status',assessment],['Language preference',language],['Research source',r.source||'Not recorded'],['Evidence date',r.evidenceDate||'Not recorded'],['Next follow-up',data.followUp||'Not scheduled']].map(([label,value])=>'<div><strong>'+escapeHtml(label)+'</strong><p>'+escapeHtml(value)+'</p></div>').join('')+'</div>'+
   '<div class="controls">'+external(lookup,'Open recorded Google business link')+external(mapSearch,'Find business on Google Maps (verify match)')+external(website,'Open recorded website')+'</div>'+
   (r.recordedWebsiteStatus?'<p class="muted">Imported CRM status: '+escapeHtml(r.recordedWebsiteStatus)+' · not independent verification.</p>':'')+
   '<div class="sbc-am-pro-grid sbc-lead-research-summary">'+summaryList('What the business has',assets,'No business assets recorded.')+summaryList('What research did not find',gaps,'No documented gaps. Do not assume missing services.')+summaryList('Needs verification',verify,'No additional checks listed.')+'</div>'+
   (r.opportunityType&&r.opportunityType!=='Unclassified'?'<p><strong>Recorded opportunity:</strong> '+escapeHtml(r.opportunityType)+' · confirm with the business.</p>':'')+
   '<h4>Original lead research notes</h4>'+(noteBlocks.length?noteBlocks.map(([label,value])=>'<p><strong>'+escapeHtml(label)+'</strong></p><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+escapeHtml(value)+'</p>').join(''):'<p>No original research notes attached to this account.</p>')+
   '<h4>Last recorded interactions</h4>'+(notes.length?notes.slice(0,5).map(n=>'<div class="timeline-row"><strong>'+escapeHtml(n.outcome||'CRM note')+'</strong><p>'+escapeHtml(n.note)+'</p><small>'+escapeHtml(n.createdAt)+' · '+escapeHtml(n.authorName)+'</small></div>').join(''):'<p>No account interactions recorded yet.</p>')+
   '<h4>Sales opportunity and opening</h4><p>'+escapeHtml(offer)+'</p><p>'+escapeHtml(opener)+'</p><p class="muted">Recorded details and research do not authorize calling or establish consent. Do not claim a website is missing until verified.</p>';
 }
 async function loadPreCallProviderEvidence(id,current){
  const host=$('sbcAmPreCallProvider');if(!host)return;
  host.textContent='Checking last provider-confirmed call…';
  try{
   const response=await fetch('/api/v6606/crm/account-portfolios/'+encodeURIComponent(id)+'/call-history',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json().catch(()=>({}));
   if(!current())return;
   if(!response.ok||data.ok!==true||!Array.isArray(data.history))throw Error('CALL_HISTORY_UNAVAILABLE');
   const account=state.accounts.find(a=>String(a.id)===String(id));
   const providerLabels={completed:'Call completed','no-answer':'No answer',busy:'Busy',failed:'Call failed',canceled:'Call canceled',initiated:'Call initiated',ringing:'Ringing','in-progress':'Call connected'};
   const confirmed=data.history.find(h=>/^CA[a-f0-9]{32}$/i.test(String(h.callSid||''))&&Object.hasOwn(providerLabels,h.providerStatus));
   if(account&&confirmed)applyRecordedActivity(account,confirmed.endedAt||confirmed.startedAt,providerLabels[confirmed.providerStatus],'provider');
   const latest=data.history[0];host.textContent=latest?'Last provider call: '+[latest.startedAt,latest.providerStatus||latest.status,Number.isInteger(latest.durationSeconds)?latest.durationSeconds+' seconds':'Duration not verified'].filter(Boolean).join(' · '):'No provider-confirmed call attempts recorded.';
  }catch{if(current())host.textContent='Provider history unavailable — see Call Console for a retry.';}
 }
 async function loadAccountHistoryV5(id){
  const epoch=++apexHistoryEpoch,account=state.accounts.find(a=>String(a.id)===String(id));
  const current=()=>epoch===apexHistoryEpoch&&state.portfolioStatus==='verified'&&String(state.selected)===String(id)&&state.accounts.includes(account);
  const initial=$('sbcApexNoteCount');if(initial)initial.textContent='Not loaded';
  const brief=$('sbcAmPreCallBriefBody');if(brief)brief.textContent='Loading assigned account research and notes…';
  void loadPreCallProviderEvidence(id,current);
  try{
   const response=await fetch('/api/v6606/crm/account-portfolios/'+encodeURIComponent(id)+'/history',
    {credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json().catch(()=>({}));
   if(!current())return;
   if(!response.ok||data.ok!==true||String(data.id)!==String(id)||!Array.isArray(data.notes))throw Error(data.code||'CRM_HISTORY_UNAVAILABLE');
   renderPreCallBrief(data,account);
   const count=$('sbcApexNoteCount');if(count)count.textContent=String(apexBrief(state.portfolioStatus,account,miamiToday(),data.notes).historyCount)+(data.notes.length===25?' (latest 25)':'');
   const contact=$('sbcAmVerifiedContact');
   if(contact&&data.profile&&String(data.id)===String(id)){
    const fields=[['Contact',data.profile.contactName],['Phone',data.profile.phone],['Email',data.profile.email],['Website',data.profile.website],['Industry',data.profile.industry],['Address',data.profile.address]];
    contact.innerHTML='<div class="sbc-am-pro-grid">'+fields.map(([label,value])=>'<div><strong>'+escapeHtml(label)+'</strong><p>'+escapeHtml(value||'Not recorded')+'</p></div>').join('')+'</div><p class="muted">Recorded information is not consent or verification of contact permission.</p>';
   }
   $('timeline').innerHTML=(data.notes||[]).length?data.notes.map(n=>'<div class="timeline-row"><span class="tag">CRM note</span> '+
    escapeHtml(n.note)+'<div class="muted">'+escapeHtml(n.createdAt)+' · '+escapeHtml(n.authorName)+'</div></div>').join(''):
    '<p class="empty">No CRM account notes yet. All notes are attached to this existing business record.</p>';
  }catch(error){if(current()){if(brief)brief.textContent='Research and notes could not be verified. Refresh this account.';const count=$('sbcApexNoteCount');if(count)count.textContent='Unavailable';$('timeline').textContent='CRM history not confirmed: '+String(error.message||error);const contact=$('sbcAmVerifiedContact');if(contact)contact.textContent='CRM contact details could not be verified. Refresh this account.';}}
 }
 async function loadAccountResearchV4(id){
  let host=$('sbcAccountResearchV4');
  if(!host){host=document.createElement('section');host.id='sbcAccountResearchV4';host.className='account-card';$('accountDetail').appendChild(host);}
  host.textContent='Loading owner-approved account research…';
  const summary=$('sbcAmPreCallApprovedResearch');if(summary)summary.textContent='Checking approved research…';
  try{
   const response=await fetch('/api/prospect-intelligence/v4/accounts/'+encodeURIComponent(id)+'/research',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const result=await response.json().catch(()=>({}));
   if(state.selected!==id||state.portfolioStatus!=='verified')return;
   if(!response.ok||result.ok!==true)throw Error(result.code||'RESEARCH_ACCESS_NOT_VERIFIED');
   const list=Array.isArray(result.research)?result.research:[];
   if(summary)summary.textContent=list.length?list.slice(0,3).map(x=>String(x.nextAction||'Review approved research')).join(' · '):'No approved V4 findings attached.';
   if(!list.length){host.innerHTML='<h3>Approved Account Research</h3><p>No owner-reviewed V4 findings attached to this account yet.</p>';return}
   host.innerHTML='<h3>Approved Account Research</h3><p class="muted">Evidence-based suggestions; no automatic contact, charge or ranking promise.</p>'+
    list.map(r=>'<article class="timeline-row"><strong>'+escapeHtml(r.business?.businessName||'Business')+'</strong>'+
    '<p>Evidence: '+escapeHtml(r.opportunity?.verification||'unverified')+' · Priority: '+escapeHtml(r.opportunity?.score??'Not verified')+'</p>'+
    '<p>'+escapeHtml(r.nextAction)+'</p><p class="muted">Audit: '+escapeHtml(r.opportunity?.evidenceDate||'Unverified')+
    ' · '+escapeHtml(r.opportunity?.outreach?.action||'VERIFY_PERMISSION')+'</p></article>').join('');
  }catch(e){if(state.selected===id&&state.portfolioStatus==='verified'){host.textContent='Research access not verified. Ask the owner to check assignment. '+String(e.message||e);if(summary)summary.textContent='Approved research unavailable.';}}
 }

 async function loadAccountPlanV5(id){
  let host=$('sbcAccountPlanV5');
  if(!host){host=document.createElement('section');host.id='sbcAccountPlanV5';host.className='account-card';$('accountDetail').appendChild(host);}
  host.textContent='Loading approved account opportunity plan…';
  try{
   const response=await fetch('/api/prospect-intelligence/v5/accounts/'+encodeURIComponent(id)+'/plan',
    {credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json().catch(()=>({}));
   if(state.selected!==id)return;
   if(!response.ok||data.ok!==true||!data.plan)throw Error(data.code||'PLAN_NOT_VERIFIED');
   const plan=data.plan,contactBlocked=plan.contactStatus==='SUPPRESSED';
   host.innerHTML='<h3>Account Revenue Intelligence V5</h3>'+
    '<p class="muted">Assigned Account Manager workspace · planning only. No automatic calls, messages, quotes, or charges.</p>'+
    '<p><strong>Account:</strong> '+escapeHtml(plan.businessName)+' · '+escapeHtml(plan.customerStage)+
    ' · Research: '+escapeHtml(plan.auditStatus)+'</p>'+
    '<p><strong>Next CRM follow-up:</strong> '+escapeHtml(plan.nextFollowUp||'Not scheduled')+
    ' · Contact status: '+escapeHtml(plan.contactStatus)+'</p>'+
    '<h4>Recommended internal next steps</h4><ul>'+plan.actions.map(a=>'<li><strong>'+escapeHtml(a.title)+'</strong> — '+escapeHtml(a.details)+'</li>').join('')+'</ul>'+
    '<p class="muted">'+escapeHtml(plan.caveat)+'</p>'+
    (contactBlocked?'<p><strong>Contact suppressed. Do not schedule outreach.</strong></p>':
     '<form id="sbcV5FollowUpForm" class="form-grid" aria-label="Record internal CRM follow-up">'+
      '<label>Next follow-up date<input name="dueDate" type="date" min="'+escapeHtml(localToday())+'" required></label>'+ 
      '<label class="wide">Specific account follow-up reason<textarea name="purpose" rows="2" minlength="12" maxlength="500" required placeholder="Document the confirmed next step; no customer message will be sent."></textarea></label>'+ 
      '<button type="submit" class="button secondary" id="sbcV5ManualFollowUp">Save internal follow-up</button></form>')+
    '<p id="sbcV5PlanStatus" role="status" class="muted">Recommendations are not orders or verified revenue.</p>';
   const action=$('sbcV5ManualFollowUp'),form=$('sbcV5FollowUpForm');
   form?.addEventListener('submit',async event=>{
    event.preventDefault();
    if(state.selected!==id)return;
    const date=String(form.elements.dueDate.value||'');
    const purpose=String(form.elements.purpose.value||'').trim();
    const note=$('sbcV5PlanStatus');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<localToday()||purpose.length<12||purpose.length>500){
     note.textContent='Choose a current or future date and enter a specific reason (12–500 characters).';return;
    }
    action.disabled=true;note.textContent='Saving the CRM follow-up with assignment and suppression checks…';
    try{
     const answer=await fetch('/api/v6606/crm/account-portfolios/'+encodeURIComponent(id)+'/follow-up',
      {method:'POST',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json'},
       body:JSON.stringify({dueDate:date,purpose:purpose.trim()})});
     const saved=await answer.json().catch(()=>({}));
     if(!answer.ok||saved.ok!==true||saved.durable!==true)throw Error(saved.code||'FOLLOW_UP_NOT_CONFIRMED');
     note.textContent='Verified: internal CRM follow-up saved for '+saved.followUp+'. No call or message was sent.';
    }catch(error){note.textContent='Not saved: '+String(error.message||error)+'. Confirm ownership and account status.'}
    finally{action.disabled=false}
   });
  }catch(error){if(state.selected===id)host.textContent='V5 account plan unavailable or access denied: '+String(error.message||error)}
 }
 async function loadHandoffs(){
  if(state.portfolioStatus!=='verified'||!state.role)return;
  const role=state.role,request=++handoffRead;
  const current=()=>request===handoffRead&&state.portfolioStatus==='verified'&&state.role===role;
  try{const response=await api('/api/workforce/am-research-handoffs');if(!current())return;if(!Array.isArray(response.items))throw Error('HANDOFF_RESPONSE_INVALID');state.handoffs=response.items;state.handoffStatus='ready';state.handoffTruncated=response.truncated===true;state.legacyResearch=[];state.legacyResearchAvailable=false;
    try{const legacy=await api('/api/account-social/v1/research/queue');if(!current())return;if(Array.isArray(legacy)){state.legacyResearch=legacy;state.legacyResearchAvailable=true;}}catch{/* Optional lane must never hide native research. */}}
  catch(error){if(!current())return;state.handoffs=[];state.handoffStatus='unavailable';}
  renderHandoffs();
 }
 function renderSocialReview(){
 const host=$('sbcAmSocialReview');if(!host)return;host.hidden=state.portfolioStatus!=='verified'||!['owner','account_manager'].includes(state.role);
 const button=$('sbcAmSocialReviewSubmit');if(button)button.disabled=host.hidden||!state.accounts.some(a=>String(a.id)===$('socialCustomer').value);
 const status=$('sbcAmSocialReadiness');if(status)status.textContent=state.socialStatus==='ready'?(state.channels.length?'Channel records loaded; publishing capability is not verified.':'No authorized channel returned. Internal review only.'):state.socialStatus==='unavailable'?'Social integration unavailable; use internal content review.':'Channel availability not yet verified.';
 }
 function showSocialUnavailable(){state.channels=[];state.posts=[];state.socialStatus='unavailable';$('socialChannel').replaceChildren();$('socialList').textContent='Social Studio unavailable. Owner must configure the authorized integration. Internal content review remains available.';renderSocialReview();}
 function renderHandoffs(){const list=$('handoffList');if(state.portfolioStatus!=='verified'||state.handoffStatus==='pending'){list.textContent='Checking assigned research requests…';return;}if(state.handoffStatus==='unavailable'){list.textContent='Research handoffs unavailable. Native workforce requests could not be verified. Refresh before resubmitting.';return;}
  list.innerHTML='<p class="muted">Native research tasks linked to your currently assigned CRM accounts. Completed research requires review; it does not authorize outreach.'+(state.handoffTruncated?' Showing a bounded subset.':'')+'</p><button class="button secondary" type="button" data-action="refresh-research">Refresh research requests</button>'+ (state.handoffs.length?state.handoffs.map(h=>'<article class="handoff-row"><div><h3>'+escapeHtml(h.businessName||h.customerId)+'</h3><span class="tag">'+escapeHtml(h.status)+'</span><p>'+escapeHtml(h.issue)+'</p><p class="muted">Researcher: '+escapeHtml(h.researcher||'Not recorded')+(h.reviewRequired?' · Owner review required':'')+'</p></div><button class="button secondary" data-action="open-revenue-account" data-id="'+escapeHtml(h.customerId)+'">Open account</button></article>').join(''):'<p class="empty">No research requests found. Open an account and choose Return to Research.</p>')+(state.legacyResearchAvailable?'<details><summary>Existing research integration</summary>'+renderLegacyResearch(state.legacyResearch||[])+'</details>':'');
 }
 function renderLegacyResearch(rows){return rows.length?rows.map(h=>`<article class="handoff-row"><div><h3>${escapeHtml(h.customerId)}</h3><span class="tag">${escapeHtml(h.status)}</span><p class="muted">${escapeHtml(h.summary||'')}</p><p class="muted">Researcher: ${escapeHtml(h.researcherId)} · Manager: ${escapeHtml(h.managerId||'Awaiting assignment')}</p>${h.retryNotBefore?`<p class="muted">No phone retry before ${escapeHtml(h.retryNotBefore)}</p>`:''}</div><div class="controls">${h.status==='READY_FOR_REVIEW'&&state.role==='owner'?`<button class="button secondary" data-action="assign" data-id="${escapeHtml(h.id)}">Assign manager</button>`:''}${h.status==='ASSIGNED'?`<button class="button secondary" data-action="return" data-id="${escapeHtml(h.id)}">Return for research</button>`:''}</div></article>`).join(''):'<p class="empty">No handoff records for this account. Research remains in Lorna’s own workstation.</p>';}
 async function socialLoad(){const select=$('socialCustomer');if(state.portfolioStatus!=='verified')return;
  const visible=amEnglishWorkspaceAccounts(state.accounts);if(!select.value&&visible.length)select.value=visible[0].id;
  const id=select.value,request=++socialRead,role=state.role;
  const current=()=>request===socialRead&&state.portfolioStatus==='verified'&&state.role===role&&select.value===id;
  state.channels=[];state.posts=[];state.socialStatus='pending';$('socialChannel').innerHTML='';renderSocialReview();
  if(!id){$('socialList').innerHTML='<p class="empty">Assign a customer account first.</p>';return;}
  $('socialList').innerHTML='<p class="empty">Checking authorized social accounts…</p>';
  let channels,posts;
  try{[channels,posts]=await Promise.all([api(`/api/account-social/v1/accounts/${encodeURIComponent(id)}/channels`),api(`/api/account-social/v1/accounts/${encodeURIComponent(id)}/posts`)]);}
  catch(error){if(current())throw error;return;}
  if(!current())return;
  if(!Array.isArray(channels)||!Array.isArray(posts))throw Error('SOCIAL_RESPONSE_INVALID');
  state.channels=channels;state.posts=posts;state.socialStatus='ready';renderSocialReview();
  $('socialChannel').innerHTML=state.channels.length?state.channels.map(c=>`<option value="${escapeHtml(c.id)}">${escapeHtml(c.platform)} · ${escapeHtml(c.providerAccountId)} · ${escapeHtml(c.status)}</option>`).join(''):'<option value="">No authorized social account</option>';
  $('socialList').innerHTML=state.posts.length?state.posts.map(p=>`<article class="post-row"><div><span class="tag">${escapeHtml(p.platform)} · ${escapeHtml(p.status)}</span><p>${escapeHtml(p.body)}</p><p class="muted">Created ${escapeHtml(p.createdAt||'')} · Approval ${escapeHtml(p.approvedBy||'Required')}</p></div><div class="controls">${p.status==='DRAFT'?`<button class="button secondary" data-action="submit" data-id="${escapeHtml(p.id)}">Submit for approval</button>`:''}${p.status==='PENDING_APPROVAL'&&state.role==='owner'?`<button class="button secondary" data-action="approve" data-id="${escapeHtml(p.id)}">Owner approve</button>`:''}${p.status==='APPROVED'&&state.role==='owner'?`<button class="button" data-action="schedule" data-id="${escapeHtml(p.id)}">Schedule</button>`:''}</div></article>`).join(''):'<p class="empty">No posts for this customer. Create a draft only after you have verified the business details.</p>';
 }
 async function action(name,id){if(state.portfolioStatus!=='verified'){message('Exploration only · live actions require certification.',true);return;}try{state.busy=true;message('');
  if(['approve','schedule','assign'].includes(name)&&state.role!=='owner')throw Error('OWNER_APPROVAL_REQUIRED');if(name==='open-revenue-account'){openWorkspaceAccount(id);return;}if(name==='review-held-account'){if(window.SBCCallCommandLiveV3?.isBusy())return;page('accounts');openAccount(id);return;}if(name==='open-account'){openAccount(id);return;}if(name==='generate-website'){await openAccountWebsite(id);return;}
  if(name==='refresh-revenue-actions'){await loadRevenueActions();return;}
  if(name==='recovery-followups'){page('followups');return;}
  if(name==='recovery-focus'&&Object.hasOwn(recoveryGroups,id)){await loadRevenueActions(id,0);return;}
  if(name==='recovery-page'&&/^\d+$/.test(String(id))){await loadRevenueActions(revenueFocus,Number(id));return;}
  if(name==='refresh-research'){await loadHandoffs();renderProfessionalWorkspace();return;}
  if(name==='open-eos'){if(state.workday?.day===miamiToday()&&window.SBCConnect360?.openCloseout)window.SBCConnect360.openCloseout(state.workday);else window.SBCConnect360?.open();return;}
  if(name==='copy-closeout'){const w=state.workday;if(!w||w.day!==miamiToday())throw Error('Refresh workday evidence first');const text='SBC workday '+w.day+' | Accounts worked '+w.workedToday+' | Recorded call accounts '+w.calledToday+' | Reported conversations '+w.conversationsReported+' | Due internal reviews '+w.dueReview+' | Restricted due '+w.restrictedDue+' | Upcoming '+w.upcoming+' | Qualified '+w.qualifiedAccounts+' | Proposal '+w.proposalAccounts+' | History '+(w.historyComplete?'observed':'partial')+' | Revenue: review My Sales. No automatic outreach.';await navigator.clipboard.writeText(text);const el=$('sbcAmCloseoutStatus');if(el)el.textContent='Summary copied for your notes. Review the existing EOS report questions separately.';return;}
  if(name==='research-account'){if(window.SBCCallCommandLiveV3?.isBusy())return message('End the active call first.',true);page('accounts');openAccount(id);if(String(state.selected)===String(id))openAmAccountEditor('research',id);return;}
  if(name==='book-zoom'){await openBookingEditor(id);return;}
  if(name==='reschedule-zoom'){await openBookingEditor(state.selected,id);return;}
  if(name==='submit'){await api(`/api/account-social/v1/posts/${encodeURIComponent(id)}/submit`,{method:'POST'});message('Post submitted to owner approval.');await socialLoad();return;}
  if(name==='approve'){await api(`/api/account-social/v1/posts/${encodeURIComponent(id)}/approve`,{method:'POST'});message('Post approved; not yet published.');await socialLoad();return;}
  if(name==='schedule'){const val=window.prompt('Schedule ISO-8601 time with timezone (example: 2026-12-01T14:00:00-05:00):');if(!val)return;await api(`/api/account-social/v1/posts/${encodeURIComponent(id)}/schedule`,{method:'POST',body:{scheduledAt:val}});message('Scheduled. Publishing remains guarded by verified server permissions.');await socialLoad();return;}
  if(name==='assign'){const managerId=window.prompt('Enter the verified account-manager staff ID:');if(!managerId)return;await api(`/api/account-social/v1/research/handoffs/${encodeURIComponent(id)}/assign`,{method:'POST',body:{managerId}});message('Account manager assigned.');await load();return;}
  if(name==='return'){const issue=window.prompt('Issue code: BAD_NUMBER, MISSING_CONTACT, INCORRECT_BUSINESS or SOURCE_CONFLICT');if(!issue)return;const reason=window.prompt('Explain the issue with specifics so Lorna can research efficiently:');if(!reason)return;await api(`/api/account-social/v1/research/handoffs/${encodeURIComponent(id)}/return`,{method:'POST',body:{issue,reason}});message('Feedback returned to researcher; existing account preserved.');await load();return;}
 }catch(e){message('Action not completed: '+e.message,true)}finally{state.busy=false;}}
 document.querySelectorAll('[data-t]').forEach(x=>x.dataset.en=x.textContent);
 const manualNumber=$('sbcAmManualNumber'),manualStatus=$('sbcAmManualStatus');
 const manualSay=s=>{if(manualStatus)manualStatus.textContent=s;};
 if(manualNumber&&manualStatus){
  function invalidateManualReview(){if($('sbcAmIndependentPhoneHost')?.children.length&&!window.SBCCallCommandLiveV3?.isBusy()){window.SBCCallCommandLiveV3?.close();manualSay('Number changed. Open the console for this number.');}}
  manualNumber.addEventListener('input',invalidateManualReview);
  $('sbcAmManualKeys').addEventListener('click',e=>{
   const b=e.target.closest('[data-am-dial-key]');if(!b)return;
   const k=b.dataset.amDialKey;
   if(k==='⌫')manualNumber.value=manualNumber.value.slice(0,-1);
   else if(manualNumber.value.length<24&&(k!=='+'||!manualNumber.value))manualNumber.value+=k;
   invalidateManualReview();manualNumber.focus();
  });
  $('sbcAmManualClear').onclick=()=>{manualNumber.value='';invalidateManualReview();manualNumber.focus();manualSay('Enter a phone number.');};
  $('sbcAmManualReview').onclick=()=>{
   if(window.SBCCallCommandLiveV3?.isBusy())return manualSay('End the active call first.');
   if(!['account_manager','owner'].includes(state.role))return manualSay('Complete training and verify your session first.');
   const phone=window.SBCCallCommand?.cleanPhone(manualNumber.value);
   if(!phone)return manualSay('Enter a valid phone number, including country code when needed.');
   if(!window.SBCCallCommandLiveV3?.openManual)return manualSay('Phone console did not load. Refresh the page.');
   const matches=state.accounts.filter(a=>window.SBCCallCommand?.cleanPhone(a.phone)===phone);
   if(matches.some(blockedAccount))return manualSay('This number is restricted. Do not call it.');
   if(matches.length>1)return manualSay('Multiple matching accounts. Choose the correct contact.');
   if(matches.length===0){
    if(!preserveQuickDraft())return manualSay('Finish saving the current account before opening another number.');
    window.SBCCallCommand?.clear();state.selected=null;$('accountDetail').hidden=true;
    window.SBCCallCommandLiveV3.openManual({phone,role:state.role,lang:state.lang});
    $('sbcAmIndependentPhoneHost')?.scrollIntoView?.({block:'nearest'});
    return manualSay('Console open for '+phone+'. Press Call Now to dial.');
   }
   openAccount(matches[0].id);
   manualSay(matches[0].outcomeDraftPending?'Unsaved account outcome. Resolve it before calling again.':'Matched '+String(matches[0].businessName||'assigned account')+'. Press Call Now in the console.');
  };
  manualNumber.addEventListener('keydown',event=>{
   if(event.key==='Enter'){event.preventDefault();$('sbcAmManualReview').click();}
  });
 }
 // Section switches change presentation only; no dial, account write or policy change.
 function selectAmPane(root,choice){
  if(!root||!['view-calls','view-accounts'].includes(root.id))return false;
  const allowed=root.id==='view-calls'?['queue','dialer','review']:['queue','review'];
  if(!allowed.includes(choice))return false;
  if(root.dataset.amPane!==choice&&window.SBCCallCommandLiveV3?.isBusy()){
   message('End the active call before changing Call Center sections.',true);return false;
  }
  root.dataset.amPane=choice;
  root.querySelectorAll('[data-am-pane-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.amPaneChoice===choice)));
  if(choice==='queue')renderAccountGrid();
  if(choice==='review')window.SBC_FREE_ACTIONS_V1?.refresh?.();
  return true;
 }
 for(const root of [$('view-calls'),$('view-accounts')])root?.querySelectorAll('[data-am-pane-choice]').forEach(b=>b.addEventListener('click',()=>selectAmPane(root,b.dataset.amPaneChoice)));
 $('sbcAmWorkspaceSearch').addEventListener('input',renderWorkspaceFinder);
 document.querySelectorAll('.tab[data-view]').forEach(b=>b.addEventListener('click',()=>{page(b.dataset.view);if(state.view===b.dataset.view&&['calls','accounts'].includes(state.view))selectAmPane($('view-'+state.view),'queue');}));
 $('guidedMyLesson').onclick=()=>{page('academy');$('sbcAmMyProgress').open=false;};
 $('guidedHelp').onclick=()=>{if(window.SBCConnect360?.open)window.SBCConnect360.open();else message('Messaging 360 is unavailable. Refresh or contact the owner.',true);};
 $('guidedProgress').onclick=()=>{const p=$('sbcAmMyProgress');p.open=!p.open;if(p.open)p.scrollIntoView?.({block:'nearest'});};
 document.querySelectorAll('.top-actions [data-view="academy"]').forEach(b=>b.addEventListener('click',()=>page('academy')));
 $('amSignOut').addEventListener('click',signOut);
 $('refresh').addEventListener('click',load);$('sbcAccountSearch').addEventListener('input',()=>{apexIndex=0;renderAccountGrid();});$('closeDetail').addEventListener('click',returnToAccountQueue);
 $('noteForm').addEventListener('submit',async e=>{e.preventDefault();if(!state.selected)return;
  try{const form=e.target,summary=form.elements.summary.value.trim(),id=state.selected;
   if(state.role==='account_manager'){
    if(summary.length<12)throw Error('Write a specific account note of at least 12 characters.');
    const response=await fetch('/api/v6606/crm/account-portfolios/'+encodeURIComponent(id)+'/note',
     {method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({note:summary})});
    const saved=await response.json().catch(()=>({}));
    if(!response.ok||saved.ok!==true||saved.durable!==true)throw Error(saved.code||'NOTE_NOT_PERSISTED');
    form.reset();await loadAccountHistoryV5(id);message('CRM account note saved. No customer message sent.');
   }else{
    await api('/api/account-social/v1/accounts/'+encodeURIComponent(id)+'/interactions',{method:'POST',body:{kind:'note',summary}});
    form.reset();await load();message('Account timeline updated.');
   }
  }catch(error){message(error.message,true)}
 });
 $('sbcManagerOutcomeForm').addEventListener('submit',submitQuickOutcome);
 $('sbcQuickSaveNext')?.addEventListener('click',()=>document.querySelector('#sbcCallCommandV1 [data-sbc-cc="save-next"]')?.click());
 $('sbcQuickNext')?.addEventListener('click',()=>document.querySelector('#sbcCallCommandV1 [data-sbc-cc="next"]')?.click());

 $('sbcSpanishHandoffQuick')?.addEventListener('click',()=>reportSpanishBarrier(state.selected));
 document.addEventListener('sbc:spanish-language-report',e=>reportSpanishBarrier(e.detail?.accountId));

 $('sbcManagerOutcomeForm').elements.outcome.addEventListener('change',()=>{ $('sbcQuickStatus').dataset.saved='';updateQuickForm();});
 $('sbcManagerOutcomeForm').elements.callbackZone?.addEventListener('change',()=>{ $('sbcQuickStatus').dataset.saved='';updateQuickForm();});
 $('socialCustomer').addEventListener('change',()=>{if(state.portfolioStatus==='verified'){renderSocialReview();socialLoad().catch(showSocialUnavailable);}});
 $('sbcAmSocialReviewSubmit')?.addEventListener('click',async()=>{
  const button=$('sbcAmSocialReviewSubmit'),status=$('sbcAmSocialReviewStatus'),form=$('socialForm'),id=$('socialCustomer').value;
  if(state.portfolioStatus!=='verified'||!state.accounts.some(a=>String(a.id)===id)||button.disabled)return;
  const payload={kind:'social_review',customerId:id,platform:$('sbcAmReviewPlatform').value,caption:form.elements.body.value.trim(),mediaUrl:form.elements.mediaUrl.value.trim(),ctaUrl:form.elements.ctaUrl.value.trim()};
  if(payload.caption.length<12||payload.caption.length>650){status.textContent='Internal review requires 12–650 caption characters.';return;}
  const owner=state.role,accounts=state.accounts;button.disabled=true;status.textContent='Saving internal owner review…';
  try{const receipt=await salesJson('/api/workforce/account-handoffs',{method:'POST',body:payload});
   if(receipt.durable!==true||receipt.handoffSaved!==true||receipt.kind!=='social_review'||receipt.contactSent!==false||receipt.quoteCreated!==false||receipt.paymentCreated!==false)throw Error('Review storage not confirmed');
   if(state.portfolioStatus==='verified'&&state.accounts===accounts&&state.role===owner&&$('socialCustomer').value===id)status.textContent=(receipt.duplicate?'Existing review confirmed: ':'Owner review saved: ')+receipt.taskId+'. No social post was created, scheduled or published.';
  }catch(e){if(state.accounts===accounts)status.textContent='Review not confirmed: '+e.message+'. Retry unchanged after recovery.';}finally{renderSocialReview();}
 });
 $('socialForm').addEventListener('submit',async e=>{e.preventDefault();if(state.portfolioStatus!=='verified'){message('Exploration only · no social draft was saved.',true);return;}try{const f=e.target;
  await api('/api/account-social/v1/posts',{method:'POST',body:{channelId:f.elements.channelId.value,body:f.elements.body.value,mediaUrl:f.elements.mediaUrl.value,ctaUrl:f.elements.ctaUrl.value}});
  f.elements.body.value='';f.elements.mediaUrl.value='';f.elements.ctaUrl.value='';await socialLoad();message('Draft saved. No public post was sent.');}catch(error){message('Draft not saved: '+error.message,true)}});
 document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b&&!state.busy)action(b.dataset.action,b.dataset.id)});
 ['en','es'].forEach(lang=>{$('lang-'+lang).addEventListener('click',()=>{state.lang=lang;document.documentElement.lang=lang;renderCrmConnection();document.querySelectorAll('[data-t]').forEach(x=>{x.textContent=dict[lang]?.[x.dataset.t]||x.dataset.en});$('lang-en').setAttribute('aria-pressed',String(lang==='en'));$('lang-es').setAttribute('aria-pressed',String(lang==='es'));page(state.view);renderAccountGrid();if(state.selected){const a=state.accounts.find(x=>x.id===state.selected);if(a)window.SBCCallCommand?.open({account:a,accounts:state.accounts,role:state.role,lang:state.lang,onNext:openAccount,onDefer:preserveQuickDraft});}});});
 $('sbcAmTodayRefresh').addEventListener('click',load);
 $('sbcApexHeadsetTest')?.addEventListener('click',async()=>{
  const button=$('sbcApexHeadsetTest'),output=$('sbcApexHeadsetStatus');if(!button||!output||button.disabled)return;
  button.disabled=true;output.textContent='Checking local microphone permission and voice SDK…';
  try{const r=await apexHeadset(window);output.textContent=(r.microphone?'Microphone access detected.':'Microphone unavailable or permission denied. Check browser and device settings.')+' '+(r.voiceSdk?'Voice SDK detected.':'Voice SDK not detected.')+' Provider connectivity and call quality still require an authorized internal test call.';}
  catch(_){output.textContent='Local diagnostic could not complete. No call was placed.';}
  finally{button.disabled=false;}
 });
 $('sbcApexStartDay')?.addEventListener('click',()=>{const row=apexNext(state.portfolioStatus,state.accounts,apexRows);if(row)openWorkspaceAccount(String(row.customerId));});
 for(const [id,delta] of [['sbcApexPrev',-1],['sbcApexNext',1]])$(id)?.addEventListener('click',()=>{if(state.portfolioStatus!=='verified'||window.SBCCallCommandLiveV3?.isBusy())return;apexIndex+=delta;renderAccountGrid();});
 $('sbcAmPipelineSearch').addEventListener('input',()=>{pipelinePages={};renderProfessionalWorkspace();});
  $('sbcAmPipelineBoard').addEventListener('click',e=>{const filter=e.target.closest('[data-am-pipeline]'),pager=e.target.closest('[data-am-pipeline-page]');if(state.portfolioStatus!=='verified')return;if(filter){pipelineFilter=filter.dataset.amPipeline;pipelinePages={};renderProfessionalWorkspace();}else if(pager&&!pager.disabled){pipelinePages[pager.dataset.amPipelinePage]=Number(pager.dataset.page);renderProfessionalWorkspace();}});
 $('sbcAmFollowupFilter').addEventListener('change',renderProfessionalWorkspace);
 $('sbcAmProductSearch').addEventListener('input',renderProductPlaybook);
 $('sbcAmTeamHelp').addEventListener('click',()=>{if(window.SBCConnect360?.open)window.SBCConnect360.open();else message('Use the Messaging 360 sidebar entry to contact the team.');});
 document.addEventListener('click',e=>{const b=e.target.closest('[data-am-execution]');if(b&&!state.busy)runExecutionAction(b.dataset.amExecution,b.dataset.id);});
 document.addEventListener('click',e=>{const go=e.target.closest('[data-am-go]'),open=e.target.closest('[data-am-open]'),act=e.target.closest('[data-am-account-action]'),work=e.target.closest('[data-am-activity]');if(work){if(state.portfolioStatus!=='verified'||window.SBCCallCommandLiveV3?.isBusy()||!Object.hasOwn(activityLabels,work.dataset.amActivity))return;activityFilter=work.dataset.amActivity;apexIndex=0;const search=$('sbcAccountSearch');if(search)search.value='';page('accounts');}else if(go)page(go.dataset.amGo);else if(open)openWorkspaceAccount(open.dataset.amOpen);else if(act)openAmAccountEditor(act.dataset.amAccountAction,act.dataset.amId);});
 renderProductPlaybook();page('today');load();
})();


/* SBC paid lunch controls: authenticated server timestamps are authoritative. */
;(()=>{
 const host=document.getElementById('sbcAmTodaySummary');if(!host)return;
 const panel=document.createElement('section');panel.className='panel';panel.hidden=true;panel.setAttribute('aria-label','Shift time clock');
 const heading=document.createElement('h3');heading.textContent='My Time Clock';
 const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Checking time clock…';
 const button=document.createElement('button');button.type='button';button.className='button secondary';button.disabled=true;button.textContent='Start Lunch';
 const shiftStatus=document.createElement('p');shiftStatus.setAttribute('role','status');shiftStatus.textContent='Checking shift…';
 const shiftButton=document.createElement('button');shiftButton.type='button';shiftButton.className='button';shiftButton.disabled=true;shiftButton.textContent='Clock In';
 const mealHeading=document.createElement('h4');mealHeading.textContent='Paid lunch · 1:00–1:30 PM Eastern';
 panel.append(heading,shiftStatus,shiftButton,mealHeading,status,button);const support=document.querySelector('#view-today .sbc-am-support-details');if(support){panel.hidden=false;support.append(panel);}else{panel.hidden=true;}
 let open=null,busy=false,ready=false,verified=false,requestVersion=0,mode='training';
 async function request(url,body){const options={credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};if(body){options.method='POST';options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}const r=await fetch(url,options);const d=await r.json().catch(()=>null);if(!r.ok||!d||d.ok===false)throw Error(d?.error||'Time clock unavailable');return d;}
 function paint(){shiftButton.textContent=open?'Clock Out':'Clock In';shiftButton.disabled=!ready||busy||!verified||Boolean(open?.activeBreak);shiftStatus.textContent=!verified?'Shift status not verified. Refresh before taking action.':open?'Clocked in · '+new Date(open.clockIn).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET'+(open.activeBreak?' · End your active break before clocking out.':''):'Not clocked in. Start your shift when ready.';if(!ready||busy||!verified){button.disabled=true;return;}const b=open?.activeBreak;const lunch=b?.kind==='paid_lunch'&&b?.paid===true;button.textContent=lunch?'End Lunch':'Start Lunch';const finished=Array.isArray(open?.breaks)&&open.breaks.some(x=>x.kind==='paid_lunch'&&x.paid===true);
  button.disabled=!open||Boolean(b&&!lunch)||Boolean(!b&&finished);
  if(!b&&finished){button.textContent='Lunch recorded';status.textContent='Your paid lunch is recorded for this shift.';return;}
  if(lunch){const elapsed=Math.max(0,Math.floor((Date.now()-Date.parse(b.start))/1000));const remaining=Math.max(0,1800-elapsed);status.textContent=remaining?'On paid lunch · '+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0')+' remaining. End lunch when you return.':'Scheduled lunch duration reached. End lunch when you return; actual time is recorded.';}else status.textContent=!open?'Clock in using the authorized workforce clock first.':b?'Another break is active. End it before starting lunch.':new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23'}).format(new Date())==='13'?'Paid lunch is scheduled now. Finish any active call, then start lunch.':'Paid lunch is scheduled for 1:00–1:30 PM Eastern. Keep the shift clock running.';}
 async function refresh(){if(busy||!ready)return;const version=++requestVersion;try{const d=await request('/api/v9/time/status');if(version!==requestVersion||busy)return;if(!Object.hasOwn(d,'open'))throw Error('Shift status unverified');open=d.open||null;verified=true;paint();}catch(e){if(version!==requestVersion)return;verified=false;shiftButton.disabled=true;button.disabled=true;shiftStatus.textContent='Time clock is temporarily unavailable. Refresh the workspace before taking clock actions.';status.textContent='Time clock is temporarily unavailable. Please retry.';}}
 button.addEventListener('click',async()=>{if(busy||!open||!verified)return;busy=true;++requestVersion;button.disabled=true;shiftButton.disabled=true;try{const action=open.activeBreak?.kind==='paid_lunch'?'lunch_end':'lunch_start';open=await request('/api/v9/time/clock',{action,shiftId:open.id});busy=false;paint();}catch(e){busy=false;button.disabled=true;status.textContent='Lunch update could not be confirmed. Checking the saved shift before retry.';await refresh();}});
 shiftButton.addEventListener('click',async()=>{
  if(!verified||busy||open?.activeBreak)return;
  if(window.SBCCallCommandLiveV3?.isBusy()) {shiftStatus.textContent='End the active call before changing your shift.';return;}
  const body=open?{action:'out',shiftId:open.id}:{action:'in',mode:document.body.dataset.amPortfolioState==='verified'?'calling':'training'};
  busy=true;verified=false;++requestVersion;shiftButton.disabled=true;button.disabled=true;
  try{await request('/api/v9/time/clock',body);shiftStatus.textContent='Checking saved shift…';}
  catch(e){shiftStatus.textContent='Shift update could not be confirmed. Checking the saved shift before retry.';}
  finally{busy=false;await refresh();}
 });
 request('/api/me').then(d=>{if(d.user?.role!=='account_manager'||d.user?.active===false)return;ready=true;panel.hidden=false;refresh();setInterval(()=>{if(open?.activeBreak?.kind==='paid_lunch'&&!busy)paint();},1000);setInterval(refresh,15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});}).catch(()=>{});
})();

/* SBC practice-only call review; no transport or persistence. */
;(()=>{'use strict';
 const $=id=>document.getElementById(id),review=$('sbcAmCoachReview'),reset=$('sbcAmCoachReset'),result=$('sbcAmCoachResult'),summary=$('sbcAmCoachSummary');
 const rubric=[['rapport','Rapport',10],['discovery','Discovery',15],['listening','Active listening',15],['fit','Product fit',15],['pricing','Pricing accuracy',15],['objections','Objection handling',10],['closing','Next step / closing',10],['documentation','CRM documentation',10]];
 const fields=rubric.map(([key])=>$('sbcAmCoach-'+key));
 if(!review||!reset||!result||!summary||fields.some(f=>!f))return;
 const clear=()=>{result.textContent='Not scored · review all eight skills, then calculate.';summary.value='';};
 const calculate=()=>{
  clear();const values=fields.map(f=>f.value);if(values.some(v=>!['0','1','2'].includes(v)))return;
  const scores=rubric.map(([,label,weight],i)=>({label,weight,rating:Number(values[i]),points:Number(values[i])*weight/2}));
  const total=scores.reduce((n,s)=>n+s.points,0),lowest=Math.min(...scores.map(s=>s.rating));
  const focus=lowest===2?'Repeat the exercise with a new objection.':scores.filter(s=>s.rating===lowest).map(s=>s.label).join(', ');
  result.textContent=total+'/100 · self/coach assessment only. Focus: '+focus;
  summary.value=['SBC Call Coaching — Practice coaching only','Score: '+total+'/100',...scores.map(s=>s.label+': '+s.points+'/'+s.weight),'Focus: '+focus,'Next action: repeat a fictional practice call and review the focus skills.','Not an official KPI, certification, or live calling authorization.'].join('\n');
 };
 fields.forEach(f=>f.addEventListener('change',clear));review.addEventListener('click',calculate);reset.addEventListener('click',()=>{fields.forEach(f=>{f.value='';});clear();});clear();
})();

/* Employee Feedback 360 — no customer records or paid AI. */
;(()=>{'use strict';
 const $=id=>document.getElementById(id),form=$('sbcEmployeeFeedbackForm'),host=$('sbcFeedbackItems'),status=$('sbcFeedbackStatus');if(!form||!host||!status)return;
 let busy=false,pending=null,items=[];
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function api(path,body){const res=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const d=await res.json().catch(()=>({}));if(!res.ok||d.ok!==true)throw Error(d.error||'Feedback not confirmed.');return d;}
 const labels={SUBMITTED:'Submitted',IN_REVIEW:'In review',AWAITING_VERIFICATION:'Ready for your verification',VERIFIED:'Verified'};
 async function refresh(){const d=await api('/api/workforce/feedback');if(!Array.isArray(d.items))throw Error('Feedback list unverified.');items=d.items;host.innerHTML=items.length?items.map(t=>'<article class="account-card"><strong>'+esc(t.title)+'</strong> · '+esc(labels[t.status]||t.status)+'<p>'+esc(t.detail)+'</p><p>'+esc(t.category)+' · '+esc(t.updatedAt)+'</p>'+ (t.history||[]).filter(h=>h.note).map(h=>'<p>'+esc(h.action)+': '+esc(h.note)+'</p>').join('')+(t.status==='AWAITING_VERIFICATION'&&!d.readOnly?'<button type="button" class="button" data-feedback-action="verify" data-id="'+esc(t.id)+'">Confirm fixed</button><button type="button" class="button secondary" data-feedback-action="reopen" data-id="'+esc(t.id)+'">Still not fixed</button>':'')+'</article>').join(''):'<p>No feedback submitted yet.</p>';if(d.truncated)host.insertAdjacentHTML('beforeend','<p>Showing 100 most recently updated reports.</p>');}
 async function run(fn){if(busy)return;busy=true;form.querySelector('button[type=submit]').disabled=true;try{await fn();}catch(e){status.textContent=String(e.message||e);}finally{busy=false;form.querySelector('button[type=submit]').disabled=false;}}
 form.addEventListener('submit',e=>{e.preventDefault();void run(async()=>{const fields={category:form.elements.category.value,title:form.elements.title.value.trim(),detail:form.elements.detail.value.trim()},sig=JSON.stringify(fields);if(pending&&pending.sig!==sig)throw Error('Previous submission is unconfirmed. Restore the original report before retrying.');if(!pending)pending={sig,id:crypto.randomUUID().replace(/-/g,'')};const d=await api('/api/workforce/feedback',{...fields,requestId:pending.id});if(d.durable!==true)throw Error('Feedback save unconfirmed. Retry the same report.');pending=null;form.reset();status.textContent='Feedback saved for owner review. Thank you for helping improve SBC.';await refresh();});});
 $('sbcFeedbackRefresh')?.addEventListener('click',()=>void run(refresh));
 host.addEventListener('click',e=>{const b=e.target.closest('[data-feedback-action]');if(!b)return;const t=items.find(x=>x.id===b.dataset.id),action=b.dataset.feedbackAction;if(!t||t.status!=='AWAITING_VERIFICATION'||!['verify','reopen'].includes(action))return;const note=window.prompt(action==='reopen'?'What still needs fixing?':'What did you verify? (optional)','');if(note===null||(action==='reopen'&&!note.trim()))return;void run(async()=>{const d=await api('/api/workforce/feedback/'+encodeURIComponent(t.id)+'/action',{action,revision:t.revision,note});if(d.durable!==true)throw Error('Action not confirmed. Refresh.');status.textContent=action==='verify'?'Verified by you. Thank you!':'Returned to owner review.';await refresh();});});
 void run(refresh);
})();
