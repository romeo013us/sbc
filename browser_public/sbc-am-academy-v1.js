'use strict';
(()=>{
 const COURSE='sbc-account-manager-mastery-20261122',PREFIX='/api/sbc/academy-am/v1';
 const STAGES=[
  [['Prospect intelligence','Inteligencia del prospecto'],['am-01','am-02','am-03']],
  [['Website-first discovery','Descubrimiento de necesidades'],['am-04','am-05']],
  [['Honest website demonstration','Demostración web honesta'],['am-07']],
  [['Consultative proposal','Propuesta consultiva'],['am-06','am-08']],
  [['Square & payment evidence','Square y evidencia de cobro'],['am-10']],
  [['Follow-up & owner controls','Seguimiento y controles'],['am-09']],
  [['Delivery & account care','Entrega y cuidado de cuenta'],['am-11']],
  [['Owner-observed capstone','Simulación final observada'],['am-12']]
 ];
 const $=id=>document.getElementById(id);
 const state={lang:'en',course:null,summary:null,attempts:[],certs:[],user:null,moduleId:'am-01',scene:0,questions:[],lab:null,nodes:null,path:[],node:'start',budget:null,readOnly:true,busy:false,tab:'Lesson',quizPage:0,proofReview:null,voice:null,speaking:false,paused:false};
 const t=(en,es)=>state.lang==='es'?es:en;
 const ES={skip:'Ir al estudio',journey:'SU RECORRIDO DE CERTIFICACIÓN',practiceOnly:'● EJERCICIOS FICTICIOS',isolated:'Desarrolle habilidades en casos aislados. Las cuentas reales y los pagos quedan fuera de esta aula.',workspace:'← Gestión de cuentas',ownerDesk:'Revisión del dueño →',loading:'Conectando su registro…',fastTrack:'INCORPORACIÓN PARA PERSONAL EXPERIMENTADO',headline:'Gane la confianza. Cuide la relación.',intro:'El proceso de SBC, desde la primera conversación hasta la próxima renovación. Vea la lección y luego demuestre lo aprendido.',eightStages:'8 etapas',twelveLabs:'12 laboratorios',ownerObserved:'Simulación observada por el dueño',progress:'avance',timeBudget:'SU PRESUPUESTO DE CAPACITACIÓN',budgetTitle:'4 turnos · 24 horas de trabajo pagadas',clockIn:'Registrar entrada e iniciar',clockOut:'Registrar salida',refresh:'Actualizar',nextMove:'SU SIGUIENTE PASO',continue:'Continuar →',lessonTab:'01 · Aprenda',labTab:'02 · Practique',knowledgeTab:'02 · Demuestre',visualStudio:'ESTUDIO VISUAL DE APRENDIZAJE',illustration:'PROCESO ILUSTRADO',fictional:'FICTICIO',proof:'EVIDENCIA',sourceFirst:'Primero la fuente',authority:'AUTORIDAD',ownerControlled:'Control del dueño',play:'▶ Narrar',pause:'Pausar',nextScene:'Siguiente →',speed:'Velocidad',voiceNote:'Narración del navegador. Es una ilustración, no una grabación del sistema real.',fieldNotes:'NOTAS DEL ENTRENADOR',mustKnow:'Lo que debe saber',critical:'LÍMITE CRÍTICO',tryPractice:'Ir a Demuestre →',workSample:'SU MUESTRA DE TRABAJO',objectionArena:'Conversación con decisiones',resetPractice:'Reiniciar conversación',submitLab:'Evaluar mi trabajo',humanSkill:'HABILIDAD HUMANA · EVIDENCIA',practiceConversation:'Explique su enfoque',ownResponse:'Su respuesta original · solo información ficticia',capstoneNote:'En la simulación final, coordine una llamada y una demostración observadas en inglés y español. Este texto es una nota; no demuestra fluidez oral.',submitPractice:'Guardar respuesta',noShortcuts:'SIN ATAJOS',sampleRule:'Mínimo 85%. Un error crítico causa una falla. El dueño revisa por separado la nota y la simulación observada.',knowledgeGate:'EVALUACIÓN EN EL SERVIDOR',proveUnderstanding:'Demuestre lo que entiende',quizRule:'Mínimo 95% en todas las evaluaciones oficiales de conocimientos, incluida la de productos y precios. Revise los comentarios y repita.',submitQuiz:'Evaluar conocimientos',nextLesson:'Siguiente lección →',sbcStandard:'EL ESTÁNDAR SBC',certEarned:'La certificación se gana.',certRequirements:'Conocimientos, decisiones prácticas, observación bilingüe y aprobación de Jonathan. Completar lecciones no otorga acceso a clientes.',proofIntro:'Demuestre lo aprendido con tres pasos breves.',proofSampleTitle:'1 · Tome las decisiones correctas',proofRoleplayTitle:'2 · Explique qué diría',proofQuizTitle:'3 · Responda las preguntas',moreHelp:'Progreso, instrucciones y más detalles',footer:'Successful By Choice LLC · Because Why Not? · Capacitación privada · Sin llamadas reales ni intentos de pago'};
 const original=new Map([...document.querySelectorAll('[data-i18n]')].map(e=>[e,e.innerHTML]));
 function translate(){document.documentElement.lang=state.lang;for(const [e,en] of original){if(state.lang==='es')e.textContent=ES[e.dataset.i18n]||e.textContent;else e.innerHTML=en;}for(const l of ['en','es'])$('lang'+(l==='en'?'En':'Es')).setAttribute('aria-pressed',String(state.lang===l));}
 function notice(text,bad=false){$('notice').textContent=text;$('notice').classList.toggle('error',bad);}
 async function call(path,{method='GET',body}={}){
  const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',redirect:'manual',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const d=await r.json().catch(()=>null);if(!r.ok||!d||d.ok===false)throw Error(d?.error||d?.message||t('Academy unavailable. Sign in again if your session expired.','Academia no disponible. Inicie sesión si ha caducado.')+' ('+r.status+')');return d;
 }
 const mod=()=>state.course?.modules.find(m=>m.id===state.moduleId);
 const localized=m=>state.lang==='es'?{...m,...m.translations.es}:m;
 const owner=()=>state.user?.role==='owner';
 const latest=(id,type)=>state.attempts.filter(a=>a.courseId===COURSE&&a.moduleId===id&&a.type===type).at(-1);
 const knowledge=id=>{const a=latest(id,'sbc_am_objective');if(id===state.moduleId&&state.assessmentId&&a?.assessmentId&&a.assessmentId!==state.assessmentId)return false;return a?.passed===true||(id==='am-06'&&a?.passed===false&&Number(a.score)>=95&&a.productMasteryTotal===27&&state.budget?.graduation?.modules?.find(m=>m.id===id)?.knowledge===true);};
 const practiced=id=>{const a=latest(id,'sbc_am_roleplay_for_owner_review');return Boolean(a&&String(a.response||'').trim().length>=20&&a.passed!==false);};
 const sampled=id=>latest(id,'sbc_am_work_sample')?.passed===true;
 const complete=id=>['completed','passed'].includes(state.summary?.modules.find(m=>m.id===id)?.status)&&knowledge(id)&&practiced(id)&&sampled(id);
 const stage=id=>STAGES.findIndex(s=>s[1].includes(id));
 const order=STAGES.flatMap(s=>s[1]);
 const moduleUnlocked=id=>order.includes(id);
 // This local preference affects navigation only; never grants assessment, time or certification credit.
 function chapterKey(){return !owner()&&state.user?.id?'sbc-academy-chapter:'+encodeURIComponent(String(state.user.tenantId??''))+':'+encodeURIComponent(String(state.user.id))+':'+COURSE:null;}
 function rememberedChapter(){try{const key=chapterKey(),id=key&&window.localStorage.getItem(key);return moduleUnlocked(id)?id:null;}catch(_){return null;}}
 function rememberChapter(id){try{const key=chapterKey();if(key&&moduleUnlocked(id))window.localStorage.setItem(key,id);}catch(_){}}
 function showRecoveryChoice(){
  $('panelLesson').hidden=true;$('proofPanel').hidden=true;$('academyStepGuide').hidden=true;$('resumeSectionPractice').hidden=true;
  const map=$('academyLessonMap');map.open=true;
  notice(t('Recovery practice complete. Choose the training section you want to continue. Earlier evidence is shown only when it exists in your saved record; ask the owner about missing work.','Práctica de recuperación completa. Elija la sección que desea continuar. Solo se muestra evidencia guardada; consulte al dueño si falta trabajo.'));
  map.scrollIntoView?.({block:'start'});
 }
 const dayPlan=[{end:5,title:['Technology foundations','Fundamentos tecnológicos']},{end:7,title:['Product and demonstration mastery','Productos y demostración']},{end:10,title:['Professional account management','Gestión profesional de cuentas']},{end:12,title:['Field readiness and capstone','Preparación y evaluación final']}];
 const writable=()=>!owner()&&!state.readOnly&&!state.busy&&state.budget?.active===true;

 function gradingBlocker(){
  if(!state.user)return t('Verifying your employee session.','Verificando la sesión del empleado.');
  if(owner())return t('Owner preview cannot score employee work. Use the test Account Manager login for official scoring; review submissions in the Owner Review Desk.','La vista del dueño no puede evaluar el trabajo del empleado. Use la cuenta de prueba de gerente para las evaluaciones oficiales y revise el trabajo en el panel del dueño.');
  if(state.readOnly)return t('Training is read-only during recovery. No score can be saved.','La capacitación está en modo de solo lectura por recuperación. No puede guardar calificaciones.');
  if(!state.budget)return t('Checking official training time.','Verificando el tiempo oficial de capacitación.');
  if(state.budget.ownerReviewRequired)return t('Your training time needs owner approval before scoring can continue.','Necesita aprobación del dueño para continuar las evaluaciones.');
  if(state.budget.onBreak)return t('Paid break in progress. Return from break to resume official assessments.','Pausa activa. Termine la pausa para continuar.');
  if(!state.budget.active)return t('Start your official training clock above to enable the Score buttons.','Inicie el reloj oficial de capacitación arriba para activar los botones de evaluación.');
  return '';
 }
 function nextMissingStep(){
  const id=state.moduleId;
   if(!sampled(id))return {tab:'Knowledge',label:t('Open Prove It →','Abrir Demuestre →'),message:t('In Prove It, complete step 1: choose the decisions and write at least 20 characters of fictional evidence.','En Demuestre, complete el paso 1: tome las decisiones y escriba al menos 20 caracteres de evidencia ficticia.')};
   if(!practiced(id))return {tab:'Knowledge',label:t('Continue Prove It →','Seguir Demuestre →'),message:t('In Prove It, complete step 2: explain what you would say in 20+ characters. The owner reviews it.','En Demuestre, complete el paso 2: explique qué diría en 20 caracteres o más. El dueño lo revisará.')};
   if(!knowledge(id))return {tab:'Knowledge',label:t('Score the knowledge check →','Evaluar conocimientos →'),message:t('Complete step 3: answer every question, submit and review your score.','En Demuestre, complete el paso 3: responda todas las preguntas.')};
  if(!complete(id))return {tab:'Knowledge',label:t('Refresh my lesson progress →','Actualizar mi avance →'),message:t('Your scores and practice note are recorded. Refresh your record to confirm lesson completion. Owner certification remains separate.','Sus calificaciones y notas ya están registradas. Actualice el expediente para confirmar la lección. La certificación del dueño es independiente.')};
  return {tab:'Lesson',label:t('Continue to next lesson →','Seguir a la próxima lección →'),message:t('This lesson is complete. Continue to the next unlocked lesson or arrange your owner-observed capstone for your assigned tier.','Esta lección está completa. Continúe a la próxima lección desbloqueada o coordine la simulación de su nivel con el dueño.')};
 }
 const GUIDED_ORDER=['day1-match','day2-quotes','day3-barber','day3-auto','day3-restaurant','day4-exam'],GUIDED_BOUNDARY=[5,7,10,10,10,12];
 let guidedView=null,guidedSending=false,sampleEpoch=0;
 function guidedStatus(){return state.budget?.guidedPracticum;}
 function guidedDue(){const g=guidedStatus(),i=GUIDED_ORDER.indexOf(g?.next);return !owner()&&g?.required===true&&i>=0&&order.slice(0,GUIDED_BOUNDARY[i]).every(complete);}
 function gt(tag,value){const n=document.createElement(tag);n.textContent=value;return n;}
 function openGuided(){
  const a=guidedStatus()?.activity;if(!a||!guidedDue())return;
  $('resumeSectionPractice').hidden=true;
  stopVoice();try{$('academyRecording').pause();$('academyAudioRecording').pause();}catch(_){}
  guidedView={activity:a,index:0,answers:[],verification:[],selected:null,simulation:null,result:null,error:''};guidedSending=false;
  $('panelLesson').hidden=true;$('proofPanel').hidden=true;$('academyStepGuide').hidden=true;
  $('guidedPracticumPanel').hidden=false;$('guidedPracticumPanel').dataset.activity=a.key;renderGuided();renderNav();$('guidedPracticumPanel').scrollIntoView?.({block:'start'});
 }
 function openRecoveryPractice(){
  const r=state.budget?.recoveryCheckpoint;if(!r||r.result?.passed||state.readOnly||owner()||!state.budget?.active||guidedView||guidedSending)return;
  const titles={'day3-barber':'Barbershop','day3-auto':'Auto repair','day3-restaurant':'Restaurant'};if(!titles[r.key])return;
  $('resumeSectionPractice').hidden=true;
  stopVoice();try{$('academyRecording').pause();$('academyAudioRecording').pause();}catch(_){}
  guidedView={recovery:true,activity:{key:r.key,day:3,title:'Recovery practice · '+titles[r.key],intro:'Resume a fictional call while earlier assessment evidence is reconciled. This does not grant certification or live access.',personaId:true},index:0,answers:[],verification:[],selected:null,simulation:null,result:null,error:''};
  $('panelLesson').hidden=true;$('proofPanel').hidden=true;$('academyStepGuide').hidden=true;$('guidedPracticumPanel').hidden=false;renderGuided();renderNav();$('guidedPracticumPanel').scrollIntoView?.({block:'start'});
 }
 function renderGuided(){
  if(!guidedView)return;const v=guidedView,a=v.activity,body=$('guidedActivityBody'),button=$('guidedContinue'),status=$('guidedActivityStatus');body.replaceChildren();
  $('guidedActivityStep').textContent=v.recovery?'RECOVERY PRACTICE · NOT CERTIFICATION':'DAY '+a.day+' · PRACTICAL CHECKPOINT · '+(GUIDED_ORDER.indexOf(a.key)+1)+' / 6';
  $('guidedActivityTitle').textContent=a.title;$('guidedActivityIntro').textContent=a.intro+(a.key==='day4-exam'?' · Final review intentionally revisits product exam questions; this is a separate required checkpoint.':'');button.disabled=guidedSending;status.textContent=v.error||'';const restart=$('guidedRestart');restart.hidden=!a.personaId||!v.simulation||Boolean(v.result);restart.disabled=guidedSending;
  if(v.result){status.textContent=(v.result.passed?'Passed':'Review and retry')+' · '+v.result.score+'%';for(const d of v.result.details||[])body.append(gt('p',(d.correct?'✓ ':'Review: ')+d.feedback));button.textContent=v.result.passed?(v.recovery?'Return to Academy →':'Complete & continue →'):'Try again';return;}
  if(a.personaId&&!v.simulation){body.append(gt('p','Select two discovery questions before making an offer.'));button.textContent=v.recover?'Resume simulated call':'Start simulated call';return;}
  const q=a.questions?.[v.index],bundle=a.bundles?.[v.index],sim=v.simulation;
  if(bundle){body.append(gt('h3','Quote '+(v.index+1)+' / '+a.bundles.length),gt('p',bundle.title));const list=document.createElement('ul');for(const item of bundle.items)list.append(gt('li',item.name+' · USD '+item.price.toFixed(2)+' ('+item.unit+')'));body.append(list);
   const amount=document.createElement('input');amount.id='guidedQuoteAmount';amount.type='number';amount.step='0.01';amount.min='0';amount.inputMode='decimal';amount.value=v.answers[v.index]!=null?String(v.answers[v.index]/100):'';const label=gt('label','One-time subtotal in USD');label.htmlFor=amount.id;
   const select=document.createElement('select');select.id='guidedQuoteVerify';const first=gt('option','Choose the required next step');first.value='';select.append(first);a.verification.forEach((x,i)=>{const o=gt('option',x);o.value=String(i);select.append(o);});select.value=v.verification[v.index]==null?'':String(v.verification[v.index]);const verify=gt('label','Before a real quote');verify.htmlFor=select.id;body.append(label,amount,verify,select);
   button.textContent=v.index===a.bundles.length-1?'Check my quotes':'Next quote →';return;
  }
  if(sim){const last=sim.transcript.filter(x=>x.speaker==='Kim').at(-1);body.append(gt('h3',sim.title),gt('p',last?.text||sim.prompt),gt('p',sim.feedback||''),gt('p',sim.prompt));}
  else if(q)body.append(gt('h3','Question '+(v.index+1)+' / '+a.questions.length),gt('p',q.prompt));
  (sim?.choices||q?.choices||[]).forEach((choice,i)=>{const b=gt('button',choice);b.type='button';b.dataset.guidedChoice=String(i);b.setAttribute('aria-pressed',String(v.selected===i));b.disabled=guidedSending;b.onclick=()=>{v.selected=i;for(const n of body.querySelectorAll('[data-guided-choice]'))n.setAttribute('aria-pressed',String(n===b));};body.append(b);});
  button.textContent=sim?'Send response →':v.index===a.questions.length-1?'Check my answers':'Next question →';
 }
 async function guidedSubmit(input){
  const v=guidedView;if(!v||guidedSending)return;guidedSending=true;v.error='';renderGuided();
  try{const data=await call(PREFIX+'/guided-practicum',{method:'POST',body:{key:v.activity.key,...input,...(v.recovery?{recovery:true}:{})}});if(guidedView!==v)return;
   state.budget.guidedPracticum=data.guidedPracticum;if(v.recovery&&data.recovery)state.budget.recoveryCheckpoint=data.recovery;if(data.simulation){v.simulation=data.simulation;v.recover=false;}if(data.result)v.result=data.result;v.selected=null;
  }catch(e){v.error=window.SBC_ACADEMY_FEEDBACK.guidedError(e.message);if(['KIM_SESSION_NOT_FOUND','KIM_REVISION_CONFLICT','ACADEMY_SAVE_NOT_CONFIRMED'].includes(e.message)||e instanceof TypeError){v.recover=true;v.simulation=null;v.selected=null;if(e instanceof TypeError)v.error='Connection interrupted. Resume the simulated call to recover the last saved response.';}if(e.message==='GUIDED_ACTIVITY_OUT_OF_ORDER')v.error='Your checkpoint may already be recorded. Refresh the Academy page to load the next required checkpoint.';}
  finally{guidedSending=false;renderGuided();renderGuidance();}
 }
 $('guidedRestart').onclick=()=>{if(guidedView?.simulation&&!guidedView.result&&!guidedSending&&window.confirm('Restart only this fictional call? Earlier completed checkpoints are kept.'))void guidedSubmit({action:'restart'});};
 $('guidedContinue').onclick=()=>{
  const v=guidedView;if(!v||guidedSending)return;const a=v.activity;
  if(v.result){if(!v.result.passed){guidedView={recovery:v.recovery,activity:a,index:0,answers:[],verification:[],selected:null,simulation:null,result:null,error:''};renderGuided();return;}
   guidedView=null;renderNav();$('guidedPracticumPanel').hidden=true;$('academyStepGuide').hidden=false;
   if(v.recovery){refreshBudget().catch(()=>{});showRecoveryChoice();return;}
   if(guidedDue()){openGuided();return;}if(order.every(complete)){showTab('Knowledge');renderGuidance();refreshBudget().then(()=>{$('academyGraduation').scrollIntoView?.({block:'start'});}).catch(e=>notice(e.message,true));return;}
   const next=order.find(id=>!complete(id));select(next).then(()=>{showTab('Lesson');$('lessonTitle').scrollIntoView?.({block:'start'});});return;
  }
  if(a.personaId){if(!v.simulation){void guidedSubmit({action:'start'});return;}if(v.selected===null){$('guidedActivityStatus').textContent='Select your response first.';return;}const sim=v.simulation;void guidedSubmit({action:'act',sessionId:sim.id,revision:sim.revision,kind:sim.stage==='discovery'?'question':sim.stage,choice:v.selected});return;}
  if(a.bundles){const amount=$('guidedQuoteAmount').value,verify=$('guidedQuoteVerify').value,n=Number(amount);if(amount===''||verify===''||!Number.isFinite(n)||n<0||n>1000000){$('guidedActivityStatus').textContent='Enter a valid subtotal and choose the next step.';return;}v.answers[v.index]=Math.round(n*100);v.verification[v.index]=Number(verify);if(v.index<a.bundles.length-1){v.index++;renderGuided();return;}void guidedSubmit({answers:v.answers,verification:v.verification});return;}
  if(v.selected===null){$('guidedActivityStatus').textContent='Choose an answer first.';return;}v.answers[v.index]=v.selected;v.selected=null;if(v.index<a.questions.length-1){v.index++;renderGuided();return;}void guidedSubmit({answers:v.answers});
 };
 let graduationSending=false;
 function renderGraduation(){
  let panel=$('academyGraduation');
  if(!panel){
   panel=gt('section','');panel.id='academyGraduation';panel.className='academy-guide';panel.setAttribute('aria-labelledby','graduationHeading');panel.hidden=true;
   const heading=gt('h2','');heading.id='graduationHeading';
   const status=gt('p','');status.id='graduationStatus';status.setAttribute('role','status');
   const detail=gt('p','');detail.id='graduationDetail';
   const list=gt('ul','');list.id='graduationMissing';
   const actions=gt('div','');actions.className='section-actions';
   for(const id of ['graduationSubmit','graduationRefresh','graduationResume','graduationPlaybook','graduationWorkspace']){
    const button=gt('button','');button.id=id;button.type='button';actions.append(button);
   }
   panel.append(heading,status,detail,list,actions);$('academyStepGuide').before(panel);
   $('graduationSubmit').onclick=async()=>{
    if(graduationSending||state.readOnly||state.busy)return;
    graduationSending=true;renderGraduation();
    try{const r=await call(PREFIX+'/graduation/request',{method:'POST',body:{}});state.budget.graduation=r.graduation;notice(t('Final review request saved.','Solicitud de revisión final guardada.'));await refreshBudget();}
    catch(e){notice(e.message,true);}finally{graduationSending=false;renderGraduation();}
   };
   $('graduationRefresh').onclick=async()=>{if(graduationSending||state.busy)return;graduationSending=true;renderGraduation();try{await loadData();await refreshBudget();}catch(e){notice(e.message,true);}finally{graduationSending=false;renderGraduation();}};
   $('graduationResume').onclick=async()=>{if(state.busy||graduationSending)return;const g=state.budget?.graduation;if(g?.missing?.length){await select(g.missing[0],true);showTab('Knowledge');if(knowledge(state.moduleId)&&practiced(state.moduleId)&&sampled(state.moduleId)&&!complete(state.moduleId)&&writable())await submit(()=>finishIfReady(state.moduleId));}else if(guidedDue())openGuided();};
   $('graduationPlaybook').onclick=()=>$('downloadMasterPlaybook').click();
   $('graduationWorkspace').onclick=()=>{window.location.href='/sbc-account-manager-v1.html';};
  }
  const g=state.budget?.graduation;
  panel.hidden=owner()||!state.user||Boolean(guidedView)||!(state.moduleId==='am-12'||g?.done===12);
  if(panel.hidden)return;
  const done=g?.done??order.filter(complete).length;
  const completeCourse=g?.status==='TRAINING_COMPLETED'||g?.status==='PENDING_OWNER_REVIEW'||g?.status==='CERTIFIED';
  $('graduationHeading').textContent=g?.certified?t('Congratulations! You are certified.','¡Felicidades! Está certificado.'):completeCourse?t('Congratulations! Training completed.','¡Felicidades! Capacitación completada.'):t('Academy 360 · Finish your training','Academy 360 · Termine su capacitación');
  $('graduationStatus').textContent=!g?t('Checking saved training evidence. Refresh to confirm.','Verificando evidencia guardada. Actualice para confirmar.'):g.certified?t('Owner certified · Workstation clearance current','Certificado por el dueño · Acceso vigente'):g.productionClearance?.active?t('Owner-authorized supervised sales · certification pending','Ventas supervisadas autorizadas · certificación pendiente'):g.status==='PENDING_OWNER_REVIEW'?t('Pending owner review · Request saved','Pendiente de revisión del dueño · Solicitud guardada'):g.status==='TRAINING_COMPLETED'?t('Training completed · Submit for final review','Capacitación completada · Enviar a revisión final'):g.status==='PRACTICUM_INCOMPLETE'?t('Chapters complete · Practical checkpoint still required','Capítulos completos · Falta práctica'):t('Training evidence incomplete · Review outstanding work','Evidencia incompleta · Revise el trabajo pendiente');
  $('graduationDetail').textContent=done+' / 12 '+t('chapters with verified proof.','capítulos con evidencia verificada.')+' '+(g?.practicalComplete?t('Guided practice complete.','Práctica guiada completa.'):t('Guided practice not yet confirmed.','Práctica guiada sin confirmar.'))+' '+t('Owner-observed capstone and certification remain separate from course completion.','La observación y certificación del dueño son independientes.');
  const list=$('graduationMissing');list.replaceChildren();for(const item of g?.overrides||[]){if(g.missing.includes(item.moduleId))list.append(gt('li',item.moduleId+' · '+t('Owner marked lesson complete; assessment evidence still required.','El dueño registró la finalización; falta evidencia de evaluación.')));}for(const id of g?.missing||[]){const m=g.modules.find(x=>x.id===id);const missing=m?[!m.knowledge&&t('knowledge','conocimiento'),!m.workSample&&t('work sample','muestra'),!m.practice&&t('written response','respuesta escrita'),!m.completed&&t('completion receipt','registro de finalización')].filter(Boolean).join(', '):'';list.append(gt('li',id+' · '+(state.course?.modules.find(x=>x.id===id)?title(state.course.modules.find(x=>x.id===id)):id)+' — '+missing));}
  const submitButton=$('graduationSubmit');submitButton.textContent=t('Submit for final review','Enviar a revisión final');submitButton.hidden=g?.status!=='TRAINING_COMPLETED';submitButton.disabled=state.readOnly||state.busy||graduationSending||g?.status!=='TRAINING_COMPLETED';
  const refresh=$('graduationRefresh');refresh.textContent=t('Refresh saved results','Actualizar resultados');refresh.disabled=graduationSending||state.busy;
  const resume=$('graduationResume');resume.hidden=!g||completeCourse||(!g.missing?.length&&!guidedDue());resume.disabled=state.busy||graduationSending;resume.textContent=t('Resume outstanding work','Continuar trabajo pendiente');
  $('graduationPlaybook').textContent=t('Review playbook','Revisar guía');
  $('graduationWorkspace').textContent=t('Open Account Manager workstation','Abrir puesto de gerente');$('graduationWorkspace').hidden=g?.certified!==true&&!g?.productionClearance?.active;
 }
 function renderGuidance(){
  const host=$('academyStepList');if(!host)return;
  const id=state.moduleId,blocker=gradingBlocker(),next=nextMissingStep();
   let context=$('proofChapterContext');if(!context){context=gt('h3','');context.id='proofChapterContext';$('proofPanel').prepend(context);}context.textContent=mod()?t('Chapter ','Capítulo ')+(order.indexOf(id)+1)+' · '+title(mod())+(practiced(id)?t(' · Conversation answer saved',' · Respuesta guardada'):''):'';
  const steps=[
   [t('Watch the SBC simulated workstation lesson','Vea la lección simulada del puesto SBC'),null],
   [t('Apply the expert coaching in this lesson: read the study guide; provider resources are optional references','Aplique la orientación de expertos de esta lección antes de Demuestre'),null],
   [t('Score the structured work sample (85% minimum)','Evalúe la práctica estructurada (mínimo 85%)'),sampled(id)],
   [t('Submit the written roleplay for owner review','Envíe la simulación escrita para revisión'),practiced(id)],
   [t('Score all knowledge answers','Evalúe todas las respuestas de conocimientos'),knowledge(id)],
   [t('Complete the lesson; owner certification is separate','Complete la lección; la certificación es independiente'),complete(id)]
  ];
  host.replaceChildren();
  for(const [label,done] of steps){const li=document.createElement('li');li.textContent=(done===true?'✓ ':done===false?'○ ':'▶ ')+label;if(done)li.className='complete';host.append(li);}
  const learning=state.tab==='Lesson';
  $('academyActionStatus').textContent=learning?t('Watch or listen to the lesson, read the key points and study guide below, then continue to practice.','Vea o escuche la lección, lea los puntos clave y continúe con la práctica.'):blocker||next.message;
  $('academyNextAction').hidden=!owner()&&(learning||complete(id)||!blocker);
  $('requestOwnerCertification').hidden=owner()||!order.every(complete)||state.budget?.guidedPracticum?.ready===false||state.budget?.clearance===true;
  const index=Math.max(0,order.indexOf(id)),day=dayPlan.findIndex(d=>index<d.end),start=day===0?0:dayPlan[day-1].end;
  $('classroomDay').textContent=t('Day ','Día ')+(day+1)+' / 4 · '+dayPlan[day].title[state.lang==='es'?1:0]+' · '+t('Module ','Módulo ')+(index-start+1)+' / '+(dayPlan[day].end-start);
  document.body.dataset.classroomRole=owner()?'owner':'learner';
  $('proofNext').hidden=!owner()&&!complete(id)&&id!=='am-12';
  $('nextLesson').hidden=!owner()&&!complete(id)&&id!=='am-12';
  $('nextLesson').textContent=id==='am-12'&&!owner()?t('View training results →','Ver resultados →'):t('Next lesson →','Siguiente lección →');
  $('labContinue').hidden=state.proofReview!=='proofSample'||!sampled(id);$('practiceContinue').hidden=state.proofReview!=='proofRoleplay'||!practiced(id);
  $('labContinue').disabled=state.busy;$('practiceContinue').disabled=state.busy;
  $('labContinue').textContent=t('Continue to conversation practice →','Continuar a la práctica de conversación →');$('practiceContinue').textContent=t('Continue to knowledge check →','Continuar a la evaluación →');$('reviewLesson').textContent=t('Review the lesson','Repasar la lección');
  $('academyNextAction').textContent=owner()?t('Next lesson (owner preview) →','Siguiente lección (vista del dueño) →'):blocker?t('Find scoring requirements ↑','Ver requisitos de evaluación ↑'):next.label;
  $('academyNextAction').disabled=state.busy||!state.course;
  $('labGateHint').textContent=blocker||t('Select each decision, write 20+ characters of fictional case evidence, then Score my work sample. The choices receive a server score; free-text roleplay is reviewed by the owner.','Seleccione cada decisión, escriba 20 caracteres de evidencia ficticia y evalúe la práctica. El servidor califica las decisiones; el dueño revisa la simulación escrita.');
  $('quizGateHint').textContent=!owner()&&knowledge(id)?t('Passing score saved. Continue with the remaining lesson steps.','Puntuación guardada. Continúe con los pasos pendientes.'):blocker|| t('Answer all '+state.questions.length+' questions. Pass with at least 95%. Review feedback and retry.','Responda las '+state.questions.length+' preguntas. Apruebe con al menos 95%. Revise y repita.');
  $('nextMove').textContent=blocker||next.message;
  $('academyInlineStatus').textContent=owner()?t('Owner preview: you can visit every lesson. Official employee scores require an Account Manager session.','Vista del dueño: puede visitar todas las lecciones. Las calificaciones oficiales requieren una sesión de gerente.'):blocker||'';
  $('previewNext').hidden=!owner();$('previewNext').textContent=t('Next lesson (owner preview) →','Siguiente lección (vista del dueño) →');
  $('previewNext').disabled=state.busy||!state.course;
  $('proofNext').textContent=owner()?t('Next lesson (preview only) →','Siguiente lección (vista previa) →'):complete(id)?t('Next lesson →','Siguiente lección →'):t('Show next required step →','Mostrar el siguiente paso →');
  if(!owner()&&id==='am-12')$('proofNext').textContent=t('View training results →','Ver resultados →');
  $('proofNext').disabled=state.busy||!state.course;
  $('proofStatus').textContent=owner()?t('Preview only — no employee result will be saved.','Solo vista previa — no se guardan resultados.'):blocker||next.message;
  $('lessonKicker').textContent=t('LESSON ','LECCIÓN ')+(STAGES.flatMap(s=>s[1]).indexOf(id)+1)+' / 12';
  updateCounts();renderGraduation();
 }

 function updateCounts(){
  for(const [field,label] of [['caseArtifact','caseCount'],['practiceResponse','practiceCount']]){
   const n=$(field).value.trim().length;
   $(label).textContent=n+' / 20 '+t('characters minimum','caracteres mínimos')+(n>=20?t(' — Ready to save',' — Listo para guardar'):'');
  }
 }
 function controls(){renderQuizPage();$('quizLanguage').disabled=state.busy;$('quizSubmit').disabled=!writable()||!state.questions.length||(!owner()&&knowledge(state.moduleId));$('labSubmit').disabled=!writable()||!state.lab;$('submitPractice').disabled=!writable()||practiced(state.moduleId);$('practiceResponse').readOnly=practiced(state.moduleId);renderGuidance();$('clockInAcademy').disabled=state.busy||state.readOnly||owner()||Boolean(state.budget?.clockedIn)||Boolean(state.budget?.ownerReviewRequired);$('clockOutAcademy').disabled=state.busy||state.readOnly||owner()||!state.budget?.clockedIn||Boolean(state.budget?.onBreak);$('academyLunch').disabled=state.busy||state.readOnly||owner()||!state.budget?.clockedIn||Boolean(state.budget?.onBreak&&!state.budget?.paidLunch);$('academyLunch').textContent=state.budget?.paidLunch?'End paid lunch':'Start paid lunch';}
 async function loadData(){
  const [data,record]=await Promise.all([call('/api/training/courses/'+COURSE),call('/api/training')]);
  state.course=data.course;state.summary=data.summary;state.user=record.user;state.attempts=record.attempts||[];state.certs=record.certifications||[];state.readOnly=Boolean(data.readOnly||record.readOnly||data.recoveryRequired);
  $('session').textContent=(state.user?.name||'SBC')+' · '+(owner()?t('Owner preview','Vista del dueño'):t('Account Manager','Gerente de cuentas'));
  $('ownerLink').hidden=!owner();$('downloadMasterPlaybook').disabled=!state.user||!state.course;renderNav();
 }
 async function refreshBudget(){
  try{state.budget=await call(PREFIX+'/window');state.readOnly=Boolean(state.readOnly||state.budget.readOnly);renderBudget();renderNav();controls();}
  catch(e){state.budget=null;renderNav();controls();$('budgetMessage').textContent=e.message;throw e;}
 }
 function renderBudget(){
  const b=state.budget;if(!b)return;
  $('budgetUsed').textContent=b.trainingMinutes+' / '+b.approvedMinutes+t(' training minutes',' minutos de capacitación');
  $('budgetShifts').textContent=(b.closedShifts||0)+' / '+b.approvedShifts+t(' shifts completed',' turnos completados');
  if(b.historicalTraining){$('budgetUsed').textContent=b.historicalTraining.overlapReview?b.trainingMinutes+' official minutes · historical evidence held for review':b.reconciledTrainingMinutes+' / '+b.approvedMinutes+' documented training minutes ('+b.trainingMinutes+' current official + '+b.historicalTraining.minutes+' historical; not payroll)';if(!b.historicalTraining.overlapReview)$('budgetShifts').textContent=b.reconciledClosedShifts+' / '+b.approvedShifts+' documented shifts completed';}
  $('budgetState').textContent=b.ownerReviewRequired?t('Owner review required','Revisión del dueño requerida'):b.onBreak?t('On break · payroll clock remains running','Pausa · reloj de pago activo'):b.clockedIn?t('Official clock running','Reloj oficial activo'):t('Clock stopped','Reloj detenido');
  $('budgetMessage').textContent=owner()?t('Owner preview. Review trainee time and certification from the owner desk.','Vista del dueño. Revise el tiempo y la certificación de cada empleado en su panel.'):b.ownerReviewRequired?t('Training budget reached. Additional assigned training needs the owner’s decision. Worked time remains payable.','Presupuesto agotado. El dueño debe decidir antes de asignar más capacitación. El trabajo realizado sigue siendo pagadero.'):t('720 minutes of core learning + 720 minutes for supervised practice, review and flexibility. ','720 minutos de contenido + 720 para práctica supervisada, revisión y flexibilidad. ')+b.minutesRemaining+t(' minutes remain. Only the official training clock counts.',' minutos restantes. Solo cuenta el reloj oficial.');
  let recovery=$('academyRecoveryPractice');if(!recovery){recovery=document.createElement('div');recovery.id='academyRecoveryPractice';$('budgetMessage').after(recovery);}
  recovery.replaceChildren();const checkpoint=b.recoveryCheckpoint;if(checkpoint&&!owner()){const note=gt('p','Owner-assigned recovery practice · '+checkpoint.key+(checkpoint.result?.passed?' · completed':' · available during training'));recovery.append(note);if(!checkpoint.result?.passed){const button=gt('button','Resume recovery practice');button.type='button';button.disabled=!b.active||state.readOnly;button.onclick=openRecoveryPractice;recovery.append(button);}}
  document.querySelector('.budget').classList.toggle('review',Boolean(b.ownerReviewRequired));
 }
 function title(m){return state.lang==='es'?m.translations.es.title:m.title;}
 function renderNav(){
  const nav=$('stageNav');nav.replaceChildren();let done=0;
  const F=window.SBC_ACADEMY_FEEDBACK;const rows=F.chapters(state.course,order,new Set(order.filter(complete)),new Set(order.filter(moduleUnlocked)),state.moduleId);
  done=rows.filter(row=>row.status==='complete').length;
  const query=$('academyChapterSearch').value,visibleRows=F.findChapters(state.course,rows,query,state.lang);$('academyChapterSearchStatus').textContent=query?(visibleRows.length+' matching available chapters'):'';
  for(const row of visibleRows){const m=state.course.modules.find(m=>m.id===row.id),b=document.createElement('button'),badge=document.createElement('span'),copy=document.createElement('span'),name=document.createElement('b'),status=document.createElement('small');b.type='button';b.disabled=!row.available||state.busy||guidedSending;b.className=(row.id===state.moduleId?'active ':'')+(row.status==='complete'?'chapter-complete':'');b.setAttribute('aria-current',row.id===state.moduleId?'step':'false');badge.className='step-num';badge.textContent=row.status==='complete'?'✓':String(row.number).padStart(2,'0');copy.className='step-copy';name.textContent=t('Chapter ','Capítulo ')+row.number+' · '+title(m);status.textContent=row.status==='complete'?t('Completed · revisit','Completado · repasar'):row.id===state.moduleId?t('Current chapter','Capítulo actual'):row.available?t('Available','Disponible'):t('Locked · previous work required','Bloqueado · trabajo previo requerido');copy.append(name,status);b.append(badge,copy);b.onclick=async()=>{if(state.busy||guidedSending||!moduleUnlocked(row.id))return;await select(row.id,true);if(state.moduleId===row.id){showTab('Lesson');$('lessonTitle').scrollIntoView?.({block:'start'});}};nav.append(b);}
  $('academyLessonMap').querySelector('summary').textContent=t('Choose a training section','Elegir una sección de capacitación')+' · '+done+' / '+order.length+' '+t('complete','completados');
  $('classroomProgress').value=done;$('classroomProgressLabel').textContent=done+' / 12 · '+Math.round(done/12*100)+'%';
  const pct=Math.round(done/12*100);$('percent').textContent=pct+'%';$('ring').style.background='conic-gradient(#f4ca75 '+pct*3.6+'deg,#26475b 0)';$('completionSummary').textContent=done+t(' of 12 lessons completed',' de 12 lecciones completadas');
  const cert=state.certs.filter(c=>c.courseId===COURSE).at(-1);
  const legacyCertified=done===12&&!cert?.tierBinding&&cert?.status==='Certified'&&cert.academyVersion==='2026.11.22.2'&&(!cert.expiresAt||Date.parse(cert.expiresAt)>Date.now())&&cert.capstoneAttemptId===latest('am-12','sbc_am_roleplay_for_owner_review')?.id&&cert.capstoneReviewId===latest('am-12','sbc_am_roleplay_for_owner_review')?.academyRubric?.reviewId;
  const certified=state.budget&&Object.hasOwn(state.budget,'clearance')?state.budget.clearance===true:legacyCertified;
  const standard=state.budget?.academyProfile?.tier==='standard';
  const note=document.querySelector('[data-i18n="capstoneNote"]'),requirements=document.querySelector('[data-i18n="certRequirements"]');
  if(note)note.textContent=standard?t('Final capstone: arrange an observed English mock call and demonstrate safe Spanish callback handoff. Written notes alone do not demonstrate spoken proficiency.','Simulación final: coordine una llamada en inglés y demuestre una transferencia segura a devolución en español. La nota no demuestra fluidez oral.'):t('Final capstone: arrange an owner-observed mock call and demonstration for your verified tier.','Simulación final: coordine una llamada y demostración observadas para su nivel verificado.');
  if(requirements)requirements.textContent=t('Knowledge, practical decisions, tier-specific observation and owner approval. Lesson completion alone does not grant customer access.','Conocimientos, decisiones prácticas, observación según nivel y aprobación del dueño. Completar lecciones no otorga acceso a clientes.');
  $('certLabel').textContent=certified?t('Owner certification recorded','Certificación del dueño registrada'):t('Live clearance requires owner approval','El acceso requiere aprobación del dueño');
  $('certState').textContent=certified?t('OWNER CERTIFIED','CERTIFICADO POR EL DUEÑO'):t('OWNER REVIEW REQUIRED','REVISIÓN DEL DUEÑO');
  $('nextMove').textContent=done===12?(certified?t('Your owner-approved clearance is current.','Su autorización del dueño está vigente.'):standard?t('Complete the observed English capstone and safe Spanish handoff; ask Jonathan to review.','Complete la simulación en inglés y la transferencia segura; solicite la revisión de Jonathan.'):t('Arrange the owner-observed capstone for your verified tier.','Coordine la simulación observada para su nivel verificado.')):t('Watch the lesson, then finish the three Prove It checks.','Vea la lección y complete los tres pasos de Demuestre.');
  renderGuidance();
  const modules=$('moduleNav');modules.replaceChildren();
  for(const id of STAGES[stage(state.moduleId)][1]){const m=state.course?.modules.find(m=>m.id===id);if(!m)continue;const b=document.createElement('button');b.type='button';b.textContent=(complete(id)?'✓ ':'')+title(m);b.setAttribute('aria-current',String(id===state.moduleId));b.disabled=!moduleUnlocked(id)||state.busy;b.onclick=()=>{select(id,true).then(()=>showTab('Lesson'));};modules.append(b);}
 }
 function scenes(){const m=mod(),x=localized(m);return state.lang==='es'?[x.scenario,x.learn[0],x.learn[3],x.script]:[m.academyMedia.scenario,m.lesson.learn[0],m.lesson.learn[3],m.academyMedia.script];}
 function stopVoice(){sampleEpoch++;state.speaking=false;state.paused=false;state.voice=null;state.voiceMode=null;try{window.speechSynthesis?.cancel()}catch(_){}$('playScene').textContent=t('▶ Narrate','▶ Narrar');$('pauseVoice').textContent=t('Pause','Pausar');resetLessonReader();}
 function renderScene(){
  if(!mod())return;const labels=state.lang==='es'?['Comprenda la necesidad','Haga una pregunta útil','Aplique el proceso','Confirme el siguiente paso']:['Understand the need','Ask a useful question','Apply the process','Confirm the next action'];
  $('sceneTitle').textContent=labels[state.scene];$('sceneCount').textContent=String(state.scene+1).padStart(2,'0')+' / 04';$('mockTitle').textContent=labels[state.scene];$('mockBody').textContent=scenes()[state.scene];$('screenLabel').textContent='SBC · '+t('FICTIONAL CASE','CASO FICTICIO');
  ['flowOne','flowTwo','flowThree'].forEach((id,i)=>{$(id).textContent=(state.lang==='es'?['INVESTIGAR','DESCUBRIR','APROBAR']:['RESEARCH','DISCOVER','APPROVE'])[i];$(id).classList.toggle('focus',Math.min(state.scene,2)===i);});
  $('prevScene').disabled=state.scene===0;$('nextScene').disabled=state.scene===3;
  $('motionCanvas').classList.remove('scene-enter');void $('motionCanvas').offsetWidth;$('motionCanvas').classList.add('scene-enter');
 }

 function chooseVoice(voices,lang,preferred){
  const candidates=Array.from(voices||[]).filter(v=>String(v.lang||'').toLowerCase().startsWith(lang));
  if(preferred&&preferred!=='auto'){const selected=candidates.find(v=>v.voiceURI===preferred);if(selected)return selected;}
  const score=v=>{
   const name=String(v.name||'').toLowerCase(),locale=String(v.lang||'').toLowerCase();
   return (/natural|neural|premium|enhanced/.test(name)?100:0)+(/google|microsoft|aria|jenny|samantha|paulina|monica|mónica|helena/.test(name)?30:0)+(locale===(lang==='es'?'es-es':'en-us')?8:0);
  };
  return candidates.sort((a,b)=>score(b)-score(a))[0]||null;
 }

 function resetLessonReader(){
  const start=$('readLessonAloud'),pause=$('pauseLessonAloud'),stop=$('stopLessonAloud'),status=$('lessonReadStatus'),progress=$('lessonReadProgress');
  if(!start||!pause||!stop||!status||!progress)return;
  start.textContent=t('🔊 Read lesson aloud','🔊 Leer lección en voz alta');
  pause.textContent=t('Pause','Pausar');stop.textContent=t('Stop','Detener');
  pause.disabled=true;stop.disabled=true;start.disabled=!mod();
  progress.value=0;progress.max=1;
  status.textContent=t('Listen to the complete written lesson at your own pace.','Escuche toda la lección escrita a su propio ritmo.');
 }
 function lessonReadingText(m,lang){
  if(!m)return [];
  const es=lang==='es',x=es?m.translations?.es:null,l=m.lesson||{},media=m.academyMedia||{};
  const parts=es?[x?.title,x?.objective,'Lo que debe saber.',...(x?.learn||[]),'Guía de estudio.',...(x?.deepDive||[]),'Límite crítico.',x?.redFlags,'Caso de práctica.',x?.scenario,'Ejemplo de conversación.',x?.script,'Ejercicio.',x?.practice]:[m.title,m.description,'What you must know.',...(l.learn||[]),'Study guide.',...(l.deepDive||[]),'Critical boundary.',media.redFlags,'Practice scenario.',media.scenario,'Sample conversation.',media.script,'Practice exercise.',l.practice?.prompt];
  return parts.filter(v=>typeof v==='string'&&v.trim()).flatMap(v=>{
   const words=v.trim().split(/\s+/),chunks=[];let chunk='';
   for(const word of words){if(chunk&&chunk.length+word.length+1>220){chunks.push(chunk);chunk='';}chunk+=(chunk?' ':'')+word;}
   if(chunk)chunks.push(chunk);return chunks;
  });
 }
 function playbackScope(){
  const key=chapterKey();
  return key&&state.user?.tenantId!=null?key+':'+String(state.course?.curriculumVersion||COURSE):null;
 }
 const narrationCheckpoints=new Map();
 function readingMark(key,value){
  if(value===null)narrationCheckpoints.delete(key);else narrationCheckpoints.set(key,value);
  if(!playbackScope())return;
  try{if(value===null)window.localStorage.removeItem(key);else window.localStorage.setItem(key,String(value));}catch(_){}
 }
 function readFullLesson(){
  const m=mod(),lang=state.lang,status=$('lessonReadStatus'),progress=$('lessonReadProgress');
  if(!m){status.textContent=t('Load a lesson first.','Cargue una lección primero.');return;}
  if(state.voiceMode==='lesson'&&state.speaking){stopVoice();return;}
  const parts=lessonReadingText(m,lang);
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance||!parts.length){status.textContent=t('Read aloud is unavailable on this device. The written lesson is still available.','La lectura no está disponible en este dispositivo. Puede leer la lección escrita.');return;}
  stopVoice();window.SBC_AM_EXPERT_CLASSROOM?.stopAll();
  for(const node of document.querySelectorAll('video,audio'))try{node.pause();}catch(_){}
  state.speaking=true;state.voiceMode='lesson';const id=m.id,checkpointKey=(playbackScope()||'session')+':read:'+id+':'+lang;
  let index=narrationCheckpoints.get(checkpointKey);
  if(index===undefined&&playbackScope())try{index=Number(window.localStorage.getItem(checkpointKey));}catch(_){}
  if(!Number.isSafeInteger(index)||index<0||index>=parts.length)index=0;
  $('readLessonAloud').textContent=t('🔊 Stop reading','🔊 Detener lectura');$('pauseLessonAloud').disabled=false;$('stopLessonAloud').disabled=false;progress.max=parts.length;progress.value=index;
  function next(){
   if(!state.speaking||state.voiceMode!=='lesson'||state.moduleId!==id||state.lang!==lang)return;
   if(index>=parts.length){readingMark(checkpointKey,null);stopVoice();progress.max=parts.length;progress.value=parts.length;status.textContent=t('Written lesson finished. Continue when ready.','Lección escrita terminada. Continúe cuando esté listo.');return;}
   readingMark(checkpointKey,index);const u=new window.SpeechSynthesisUtterance(parts[index]);u.lang=lang==='es'?'es-ES':'en-US';
   const v=chooseVoice(window.speechSynthesis.getVoices(),lang,null);if(v)u.voice=v;
   u.rate=Number($('lessonReadRate').value)||1;state.voice=u;
   progress.value=index;
   status.textContent=t('Reading lesson · section ','Leyendo lección · sección ')+(index+1)+' / '+parts.length;
   u.onend=()=>{if(state.voice!==u||!state.speaking||state.voiceMode!=='lesson')return;index++;readingMark(checkpointKey,index);next();};
   u.onerror=()=>{if(state.voice!==u)return;stopVoice();status.textContent=t('Voice playback was interrupted. Select Read lesson aloud to resume the interrupted section, or use the written lesson.','La voz se interrumpió. Seleccione Leer lección en voz alta para reanudar la sección o lea el texto.');};
   try{window.speechSynthesis.speak(u);}catch(_){u.onerror();}
  }
  next();
 }

 function narrate(){
  if(state.speaking){stopVoice();return;}
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){$('voiceStatus').textContent=t('Narration is unavailable. The full written lesson remains available.','La narración no está disponible. Puede leer la lección completa.');return;}
  stopVoice();state.speaking=true;state.voiceMode='scene';const id=state.moduleId,lang=state.lang;
  function next(){if(!state.speaking||state.moduleId!==id||state.lang!==lang)return;const u=new SpeechSynthesisUtterance(scenes()[state.scene]);const v=chooseVoice(speechSynthesis.getVoices(),lang,null);u.lang=lang==='es'?'es-ES':'en-US';if(v)u.voice=v;u.rate=Number($('voiceRate').value)||.95;state.voice=u;$('playScene').textContent=t('Stop narration','Detener narración');$('voiceStatus').textContent=t('Narrating scene ','Narrando escena ')+(state.scene+1)+' / 4';u.onend=()=>{if(state.voice!==u||!state.speaking)return;if(state.scene<3){state.scene++;renderScene();next();}else stopVoice();};u.onerror=()=>{if(state.voice===u){stopVoice();$('voiceStatus').textContent=t('Voice could not play. Read the written transcript.','No se pudo reproducir la voz. Lea la transcripción.');}};speechSynthesis.speak(u);}
  next();
 }
 function renderDeepReference(m){
  const box=$('academyDeepReference'),input=$('academyDeepSearch'),host=$('academyDeepResults');if(!box||!input||!host)return;
  $('academyDeepSummary').textContent=t('Chapter playbook · one study note at a time','Guía del capítulo · una nota a la vez');
  $('academyDeepLabel').textContent=t('Search this chapter only','Buscar solo en este capítulo');
  input.placeholder=t('Search pricing, hosting, calls, payments…','Buscar precios, alojamiento, llamadas, pagos…');input.value='';
  let index=0;
  const render=()=>{const notes=window.SBC_ACADEMY_FEEDBACK.reference(state.course,m.id,input.value,state.lang);host.replaceChildren();if(!notes.length){host.textContent=t('No matching notes in this chapter. Clear the search or download the full playbook.','No hay notas en este capítulo. Borre la búsqueda o descargue la guía completa.');return;}index=Math.max(0,Math.min(index,notes.length-1));const card=document.createElement('article'),count=document.createElement('p'),text=document.createElement('p'),nav=document.createElement('div'),prev=document.createElement('button'),next=document.createElement('button');card.className='chapter-reference-card';count.className='eyebrow';count.textContent=t('Study note ','Nota de estudio ')+(index+1)+' / '+notes.length;text.textContent=notes[index];nav.className='chapter-reference-controls';prev.type=next.type='button';prev.textContent=t('Previous note','Nota anterior');next.textContent=t('Next note','Siguiente nota');prev.disabled=index===0;next.disabled=index===notes.length-1;prev.onclick=()=>{index--;render();host.querySelector('button:not(:disabled)')?.focus();};next.onclick=()=>{index++;render();host.querySelector('button:not(:disabled)')?.focus();};nav.append(prev,next);card.append(count,text,nav);host.append(card);};input.oninput=()=>{index=0;render();};render();
 }
 function renderLesson(){const m=mod();if(!m)return;resetLessonReader();const x=localized(m),es=state.lang==='es';$('lessonKicker').textContent=t('CHAPTER ','CAPÍTULO ')+(order.indexOf(m.id)+1)+' / '+order.length+' · '+m.minutes+t(' core minutes',' minutos');$('lessonTitle').textContent=title(m);$('lessonObjective').textContent=es?x.objective:m.description;$('scenario').textContent=es?x.scenario:m.academyMedia.scenario;$('sampleScript').textContent='“'+(es?x.script:m.academyMedia.script)+'”';$('redFlags').textContent=es?x.redFlags:m.academyMedia.redFlags;$('practicePrompt').textContent=es?x.practice:m.lesson.practice.prompt;const list=document.createElement('ul');for(const point of es?x.learn:m.lesson.learn){const li=document.createElement('li');li.textContent=point;list.append(li);}$('learnPoints').replaceChildren(list);const guide=window.SBC_AM_PRACTICE_GUIDE;guide?.render($('sbcLessonPracticeGuide'),m.id,state.lang,'lesson');guide?.render($('sbcPracticeGuide'),m.id,state.lang,'sample');guide?.render($('sbcRoleplaySubmissionGuide'),m.id,state.lang,'roleplay');$('practicePrompt').hidden=Boolean(guide?.instructions);renderDeepReference(m);renderScene();window.SBC_ACADEMY_VIDEO?.render(m.id,state.lang,playbackScope());window.SBC_AM_EXPERT_CLASSROOM?.render($('academyExpertClassroom'),m.id,state.lang,()=>$('goProve').click());}
 function fieldset(q,i,prefix){const field=document.createElement('fieldset');field.className=prefix==='lab'?'lab-field':'quiz-item';const legend=document.createElement('legend');legend.textContent=(i+1)+'. '+(q.label||q.prompt);field.append(legend);for(const [j,choice] of (q.options||q.choices).entries()){const l=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');input.type='radio';input.name=prefix+'-'+(q.id||i);input.value=String(j);input.required=true;text.textContent=choice;l.append(input,text);field.append(l);}return field;}
 const quizLanguage=()=>$('quizLanguage').value==='auto'?state.lang:$('quizLanguage').value;
 // Browser-local learner-scoped drafts are navigation only, not official evidence.
 let activeQuizDraft=null,quizRequest=0;
 const quizDraftCache=new Map();
 function quizDraftIdentity(id,lang,questions){
  const key=chapterKey();
  if(!key||!questions.length)return null;
  return {key:key+':quiz:'+id+':'+lang,signature:JSON.stringify([state.assessmentId,questions.map(q=>[q.id,q.label||q.prompt,q.options||q.choices])])};
 }
 function saveQuizDraft(){
  if(!activeQuizDraft)return;
  const fields=Array.from($('quizQuestions').querySelectorAll('fieldset'));
  if(fields.length!==state.questions.length||!fields.length)return;
  const draft={signature:activeQuizDraft.signature,page:state.quizPage,answers:fields.map(f=>f.querySelector('input:checked')?.value??null)};
  quizDraftCache.set(activeQuizDraft.key,draft);
  try{window.localStorage.setItem(activeQuizDraft.key,JSON.stringify(draft));}catch(_){}
 }
 function restoreQuizDraft(){
  if(!activeQuizDraft)return;
  let draft=quizDraftCache.get(activeQuizDraft.key);
  if(!draft)try{draft=JSON.parse(window.localStorage.getItem(activeQuizDraft.key)||'null');}catch(_){}
  if(!draft||draft.signature!==activeQuizDraft.signature||!Array.isArray(draft.answers)||draft.answers.length!==state.questions.length)return;
  const fields=Array.from($('quizQuestions').querySelectorAll('fieldset'));
  fields.forEach((f,i)=>{const answer=draft.answers[i];if(typeof answer==='string')for(const input of f.querySelectorAll('input'))input.checked=input.value===answer;});
  if(Number.isInteger(draft.page))state.quizPage=Math.max(0,Math.min(draft.page,fields.length-1));
 }
 function showChapterPicker(){
  const map=$('academyLessonMap');map.open=true;map.scrollIntoView?.({block:'start'});map.querySelector('summary')?.focus();
 }
 $('quizChooseChapter')?.addEventListener('click',()=>{saveQuizDraft();showChapterPicker();});
 window.addEventListener('pagehide',saveQuizDraft);
 $('quizLanguage').onchange=async()=>{if(state.busy)return;const response=$('practiceResponse').value,artifact=$('caseArtifact').value;await select(state.moduleId);$('practiceResponse').value=response;$('caseArtifact').value=artifact;};
 function renderQuizPage(){
  const recorded=!owner()&&knowledge(state.moduleId);
  $('quizQuestions').hidden=recorded;
  if(recorded){
   for(const name of ['quizPrevQuestion','quizNextQuestion','quizSubmit'])$(name).hidden=true;
   $('quizQuestionProgress').textContent=t('Assessment passed','Evaluación aprobada');
   return;
  }
  const fields=Array.from($('quizQuestions').querySelectorAll('fieldset')),count=fields.length;
  state.quizPage=Math.max(0,Math.min(state.quizPage,Math.max(0,count-1)));
  fields.forEach((f,i)=>f.hidden=i!==state.quizPage);
  const last=state.quizPage>=count-1,answered=Boolean(fields[state.quizPage]?.querySelector('input:checked'));
  $('quizQuestionProgress').textContent=count?t('Question ','Pregunta ')+(state.quizPage+1)+' / '+count:'';
  $('quizPrevQuestion').hidden=state.quizPage===0;$('quizPrevQuestion').disabled=state.busy;
  $('quizNextQuestion').hidden=last;$('quizNextQuestion').disabled=state.busy||!answered;
  $('quizPrevQuestion').textContent=t('Previous question','Pregunta anterior');$('quizNextQuestion').textContent=t('Next question →','Siguiente pregunta →');$('quizSubmit').hidden=!last;
 }
 function renderQuestions(){const host=$('quizQuestions');host.replaceChildren();state.questions.forEach((q,i)=>host.append(fieldset(q,i,'quiz')));restoreQuizDraft();renderQuizPage();controls();}
 $('quizQuestions').addEventListener('change',()=>{renderQuizPage();saveQuizDraft();});
 $('quizPrevQuestion').onclick=()=>{if(state.busy)return;state.quizPage--;renderQuizPage();saveQuizDraft();};
 $('quizNextQuestion').onclick=()=>{if($('quizNextQuestion').disabled)return;state.quizPage++;renderQuizPage();saveQuizDraft();$('quizQuestions').querySelector('fieldset:not([hidden]) input')?.focus();};
 $('reviewLesson').onclick=()=>{showTab('Lesson');$('lessonTitle').scrollIntoView?.({block:'start'});};
 function renderLabFeedback(r){
  if(!r||!Array.isArray(r.feedback))return;
  const lang=r.lang==='es'?'es':r.lang==='fil'?'fil':'en',tr=(en,es,fil)=>lang==='es'?es:lang==='fil'?fil:en;
  const host=$('labFeedback'),lines=[(r.passed?t('PASS','APROBADO'):t('RETRY','REPETIR'))+' · '+r.score+'%',tr('Decision score only. Your written case note is separate owner-review evidence.','Solo se califican las decisiones. Su nota escrita es evidencia separada para revisión.','Marka ng mga desisyon lamang. Ang nakasulat na case note ay hiwalay na ebidensya para sa may-ari.')];
  for(const [i,f] of r.feedback.entries()){
   const field=state.lab?.fields?.find(x=>x.id===f.field),critical=f.critical===true||(r.critical||[]).includes(f.field),question=f.question||field?.label||f.field,selected=f.selected||field?.options?.[r.decisions?.[f.field]];
   lines.push('',(f.correct?'✓ ':'✕ ')+tr('Question ','Pregunta ','Tanong ')+(i+1)+' · '+question+(critical?' · '+tr('CRITICAL ERROR','ERROR CRÍTICO','KRITIKAL NA ERROR'):''));if(selected)lines.push(tr('Your selection: ','Su selección: ','Pinili mo: ')+selected);
   lines.push(tr(f.correct?'Why this works: ':'What to review: ',f.correct?'Por qué funciona: ':'Qué repasar: ',f.correct?'Bakit tama: ':'Ano ang dapat balikan: ')+f.feedback);
  }
  if(r.dialogue)lines.push('',tr('Conversation: ','Conversación: ','Usapan: ')+r.dialogue.score+'%',...r.dialogue.feedback.map(f=>f.message));
  if((r.critical||[]).length)lines.push('',tr('Critical boundary failed. Even a high percentage cannot pass with a critical error.','Falla de límite crítico. Un porcentaje alto no permite aprobar con un error crítico.','May kritikal na error. Hindi maaaring pumasa kahit mataas ang marka.'));
  if(!r.passed)lines.push('',tr('Review the marked decisions, then retry. Keep your written note if it is still accurate; you do not need to rewrite it just to correct a selection.','Repase las decisiones marcadas e intente de nuevo. Conserve su nota si sigue siendo correcta; no necesita reescribirla para corregir una selección.','Balikan ang minarkahang desisyon at subukan muli. Panatilihin ang note kung tama pa ito; hindi kailangang isulat muli para itama ang pinili.'));
  host.className='feedback '+(r.passed?'good':'bad');host.textContent=lines.join('\n');
 }
 function renderLab(){if(!state.lab)return;$('labTitle').textContent=state.lab.title;$('artifactPrompt').textContent=state.lab.artifactPrompt;const host=$('labFields');host.replaceChildren();state.lab.fields.forEach((f,i)=>host.append(fieldset(f,i,'lab')));$('dialogueArena').hidden=!['am-08','am-12'].includes(state.moduleId);renderDialogue();controls();}
 function renderDialogue(){if(!state.nodes)return;const node=state.nodes[state.node],host=$('dialogueChoices');host.replaceChildren();$('dialoguePrompt').textContent=node?.prompt||t('Conversation finished. Submit your work sample for server feedback.','Conversación terminada. Presente el trabajo para recibir comentarios.');if(node)node.choices.forEach((c,i)=>{const b=document.createElement('button');b.type='button';b.textContent=c.label;b.onclick=()=>{state.path.push(i);state.node=c.next;renderDialogue();};host.append(b);});}
 async function select(id,remember=false){
  if(state.busy||guidedSending||!moduleUnlocked(id))return;
  saveQuizDraft();activeQuizDraft=null;const request=++quizRequest,lang=quizLanguage();
  if(remember){rememberChapter(id);$('academyStepGuide').hidden=false;}
  if(guidedView){
   const suspended=guidedView;
   guidedView=null;
   $('guidedPracticumPanel').hidden=true;
   $('academyStepGuide').hidden=false;
   const resume=$('resumeSectionPractice');
   resume.hidden=false;
   resume.onclick=()=>{
    if(state.busy||guidedSending)return;
    resume.hidden=true;
    guidedView=suspended;
    $('panelLesson').hidden=true;
    $('proofPanel').hidden=true;
    $('academyStepGuide').hidden=true;
    $('guidedPracticumPanel').hidden=false;
    renderGuided();renderNav();
    $('guidedPracticumPanel').scrollIntoView?.({block:'start'});
   };
   showTab('Lesson');
  }
  voiceClear();stopVoice();state.moduleId=id;state.scene=0;state.quizPage=0;state.proofReview=null;state.questions=[];state.assessmentId=null;state.lab=null;state.path=[];state.node='start';
  $('quizFeedback').textContent='';$('labFeedback').textContent='';$('practiceStatus').textContent=practiced(id)?t('Already saved for owner review — no need to submit again.','Ya guardada para revisión del dueño; no necesita enviarla de nuevo.'):'';$('practiceResponse').value=latest(id,'sbc_am_roleplay_for_owner_review')?.response||'';$('caseArtifact').value=latest(id,'sbc_am_work_sample')?.response||'';
  renderNav();renderLesson();$('quizQuestions').replaceChildren();$('labFields').replaceChildren();controls();
  try{const [q,l]=await Promise.all([call(PREFIX+'/quiz/'+id+'?lang='+lang),call(PREFIX+'/lab/'+id+'?lang='+lang)]);if(state.moduleId!==id||request!==quizRequest)return;state.assessmentId=q.assessmentId||null;state.questions=q.questions;activeQuizDraft=quizDraftIdentity(id,lang,state.questions);state.lab=l.lab;state.nodes=l.dialogue;renderQuestions();const passed=latest(id,'sbc_am_objective');if(knowledge(id)){$('quizFeedback').textContent=t('Recorded passing assessment · ','Evaluación aprobada registrada · ')+passed.score+'% · '+t('No need to repeat this recorded assessment to study another chapter.','No necesita repetir esta evaluación para estudiar otro capítulo.');}renderLab();const saved=latest(id,'sbc_am_work_sample')?.workSample;if(saved)renderLabFeedback(saved);notice(state.readOnly?t('View-only recovery mode. Scores and evidence cannot be saved.','Modo de recuperación: solo lectura. No se guardan evaluaciones.'):t('Training record connected. Use fictional information throughout.','Registro conectado. Use solo información ficticia.'));}catch(e){notice(e.message,true);}
 }
  function openNextProof(){const id=state.proofReview||(!sampled(state.moduleId)?'proofSample':!practiced(state.moduleId)?'proofRoleplay':'proofQuiz');for(const name of ['proofSample','proofRoleplay','proofQuiz']){$(name).open=name===id;$(name).hidden=!owner()&&name!==id;}$(id).scrollIntoView?.({block:'nearest'});}
  function showTab(tab){const mode=tab==='Lesson'?'Lesson':'Knowledge';state.tab=mode;$('panelLesson').hidden=mode!=='Lesson';$('proofPanel').hidden=mode!=='Knowledge';for(const name of ['Lesson','Knowledge']){const selected=name===mode;$('tab'+name).setAttribute('aria-selected',String(selected));$('tab'+name).tabIndex=selected?0:-1;}if(mode==='Knowledge'){window.SBC_AM_EXPERT_CLASSROOM?.stop($('academyExpertClassroom'));stopVoice();try{$('academyRecording').pause();$('academyAudioRecording').pause();}catch(_){}openNextProof();}renderGuidance();}
 async function finishIfReady(id){if(!knowledge(id)||!practiced(id)||!sampled(id))return;await call('/api/training/progress',{method:'POST',body:{courseId:COURSE,moduleId:id,status:'completed',evidence:'Academy 360: server-scored knowledge and structured fictional work sample passed, and an original practice case note was submitted. Owner observation and certification remain separate.'}});await loadData();renderNav();notice(t('Lesson evidence saved. Continue to the next lesson.','Evidencia guardada. Continúe con la siguiente lección.'));}
 async function submit(action){if(!writable())return;state.busy=true;controls();try{await action();}catch(e){notice(e.message,true);}finally{state.busy=false;renderNav();await refreshBudget().catch(()=>{});controls();}}
 $('quiz').onsubmit=e=>{e.preventDefault();const id=state.moduleId;if(!owner()&&knowledge(id)){notice(t('This assessment is already complete. Review the saved results instead.','Esta evaluación ya está completa. Revise los resultados guardados.'));return;}submit(async()=>{const answers=state.questions.map(q=>Number(document.querySelector('input[name="quiz-'+q.id+'"]:checked')?.value??NaN));if(answers.some(n=>!Number.isInteger(n)))throw Error(t('Answer every question.','Responda todas las preguntas.'));const r=await call(PREFIX+'/quiz/'+id,{method:'POST',body:{answers,lang:quizLanguage(),assessmentId:state.assessmentId}});$('quizFeedback').className='feedback '+(r.passed?'good':'bad');$('quizFeedback').textContent=(r.passed?t('PASS','APROBADO'):t('RETRY','REPETIR'))+' · '+r.score+'%\n'+r.details.map((d,i)=>(i+1)+'. '+(d.correct?t('Correct','Correcta'):t('Review this answer','Revise esta respuesta'))+' — '+d.rationale).join('\n');if(!r.passed){const missed=r.details.findIndex(d=>!d.correct);if(missed>=0){state.quizPage=missed;renderQuizPage();saveQuizDraft();}}await loadData();await finishIfReady(id);});};
 $('labForm').onsubmit=e=>{e.preventDefault();const id=state.moduleId;if(!owner()&&complete(id)){notice(t('This work sample is already complete. Review the saved results instead.','Esta muestra ya está completa. Revise los resultados guardados.'));return;}submit(async()=>{const decisions=Object.fromEntries(state.lab.fields.map(f=>[f.id,Number(document.querySelector('input[name="lab-'+f.id+'"]:checked')?.value??NaN)]));if(Object.values(decisions).some(n=>!Number.isInteger(n)))throw Error(t('Make every work-sample decision.','Responda cada decisión.'));const r=await call(PREFIX+'/lab/'+id,{method:'POST',body:{decisions,artifact:$('caseArtifact').value,lang:quizLanguage(),dialogue:state.path}});renderLabFeedback(r);await loadData();await finishIfReady(id);state.proofReview=r.passed?'proofSample':null;openNextProof();});};
 $('submitPractice').onclick=()=>{const id=state.moduleId;if(practiced(id))return;if($('practiceResponse').value.trim().length<20){$('practiceStatus').textContent=t('Write at least 20 characters explaining your own fictional conversation or approach before submitting.','Escriba al menos 20 caracteres sobre su conversación o enfoque ficticio antes de enviar.');return;}submit(async()=>{await call(PREFIX+'/roleplay/'+id,{method:'POST',body:{response:$('practiceResponse').value}});await loadData();if(!practiced(id))throw Error('ACADEMY_SAVE_NOT_CONFIRMED');$('practiceStatus').textContent=t('Conversation response saved for owner review.','Respuesta guardada para la revisión del dueño.');await finishIfReady(id);state.proofReview='proofRoleplay';openNextProof();});};
  for(const tab of ['Lesson','Knowledge']){$('tab'+tab).onclick=()=>showTab(tab);$('tab'+tab).onkeydown=e=>{const names=['Lesson','Knowledge'];if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const i=names.indexOf(state.tab),n=e.key==='Home'?0:e.key==='End'?1:(i+1)%2;showTab(names[n]);$('tab'+names[n]).focus();}};}
  $('goProve').onclick=()=>{showTab('Knowledge');$('proofPanel').scrollIntoView?.({block:'start',behavior:'smooth'});};$('dialogueReset').onclick=()=>{state.path=[];state.node='start';renderDialogue();};
 function nextLesson(){if(!owner()&&guidedDue()){openGuided();return;}if(!owner()&&state.moduleId==='am-12'){renderGraduation();$('academyGraduation').scrollIntoView?.({block:'start'});return;}const order=STAGES.flatMap(s=>s[1]),i=order.indexOf(state.moduleId),id=order[i+1];if(!owner()&&!complete(state.moduleId)){const next=nextMissingStep();showTab(next.tab);notice(next.message,true);return;}if(id){select(id,true).then(()=>{showTab('Lesson');$('lessonTitle').scrollIntoView?.({block:'start',behavior:'smooth'});});}else notice(t('Finish this stage or arrange owner capstone review.','Complete esta etapa o coordine la revisión del dueño.'));}
 $('nextLesson').onclick=nextLesson;$('previewNext').onclick=nextLesson;
 $('proofNext').onclick=()=>{if(owner()){nextLesson();return;}if(complete(state.moduleId)||state.moduleId==='am-12')nextLesson();else followNext();};
 for(const id of ['caseArtifact','practiceResponse'])$(id).addEventListener('input',updateCounts);
 for(const id of ['proofSample','proofRoleplay','proofQuiz'])$(id).addEventListener('toggle',()=>{if($(id).open)for(const other of ['proofSample','proofRoleplay','proofQuiz'])if(other!==id)$(other).open=false;});
 function followNext(){if(owner()){nextLesson();return;}if(guidedDue()&&complete(state.moduleId)){openGuided();return;}if(state.tab==='Lesson'){showTab('Knowledge');$('proofPanel').scrollIntoView?.({block:'start',behavior:'smooth'});return;}const blocker=gradingBlocker();if(blocker){notice(blocker,true);$('clockInAcademy').focus();return;}const step=nextMissingStep();if(complete(state.moduleId)){nextLesson();return;}showTab(step.tab);$('proofPanel').scrollIntoView?.({block:'start',behavior:'smooth'});notice(step.message);}
 $('academyNextAction').onclick=followNext;
 $('labContinue').onclick=()=>{if(state.busy||!sampled(state.moduleId))return;state.proofReview=null;openNextProof();renderGuidance();};
 $('practiceContinue').onclick=()=>{if(state.busy||!practiced(state.moduleId))return;state.proofReview=null;openNextProof();renderGuidance();};
 $('academyChapterSearch').oninput=renderNav;
 $('classroomReference').onclick=()=>{const d=$('academyResourceLibrary');d.open=!d.open;if(d.open){d.scrollIntoView?.({block:'start',behavior:'smooth'});d.querySelector('summary')?.focus();}};
 $('academyResourceLibrary').addEventListener('toggle',()=>$('classroomReference').setAttribute('aria-expanded',String($('academyResourceLibrary').open)));
 function askTrainer(cert=false){const msg=cert?t('All lesson evidence is recorded. Ask your owner in Messaging 360 to schedule your observed capstone and certification review. Nothing has been sent automatically.','Solicite al dueño la revisión final en Mensajería 360. No se ha enviado nada automáticamente.'):t('Ask your trainer in Messaging 360.','Consulte a su entrenador en Mensajería 360.');$('classroomHelpStatus').textContent=msg;notice(msg);try{if(window.parent!==window&&window.parent.SBCConnect360?.open){window.parent.SBCConnect360.open();return;}}catch(_){}window.location.href='/sbc-account-manager-v1.html?classroomHelp=1';}
 $('classroomHelp').onclick=()=>askTrainer();$('requestOwnerCertification').onclick=()=>askTrainer(true);
 $('continueLesson').onclick=()=>{const id=STAGES.flatMap(s=>s[1]).find(id=>!complete(id));if(id&&id!==state.moduleId){select(id).then(()=>{showTab('Lesson');renderGuidance();});}else followNext();};
 $('readLessonAloud').onclick=readFullLesson;
 $('stopLessonAloud').onclick=stopVoice;
 $('pauseLessonAloud').onclick=()=>{if(!state.speaking||state.voiceMode!=='lesson')return;try{if(state.paused){window.speechSynthesis.resume();state.paused=false;}else{window.speechSynthesis.pause();state.paused=true;}$('pauseLessonAloud').textContent=state.paused?t('Resume','Continuar'):t('Pause','Pausar');}catch(_){stopVoice();}};
 for(const media of document.querySelectorAll('video,audio'))media.addEventListener('play',()=>{if(state.speaking)stopVoice();});
 $('clearNarration').onclick=()=>{$('academyIllustratedMore').open=true;window.SBC_AM_EXPERT_CLASSROOM?.stopAll();try{$('academyRecording').pause();$('academyAudioRecording').pause();}catch(_){}narrate();};
 $('playScene').onclick=()=>{window.SBC_AM_EXPERT_CLASSROOM?.stopAll();narrate();};$('pauseVoice').onclick=()=>{if(!state.speaking)return;if(state.paused){speechSynthesis.resume();state.paused=false;}else{speechSynthesis.pause();state.paused=true;}$('pauseVoice').textContent=state.paused?t('Resume','Continuar'):t('Pause','Pausar');};
 $('prevScene').onclick=()=>{stopVoice();state.scene=Math.max(0,state.scene-1);renderScene();};$('nextScene').onclick=()=>{stopVoice();state.scene=Math.min(3,state.scene+1);renderScene();};
 for(const lang of ['en','es'])$('lang'+(lang==='en'?'En':'Es')).onclick=async()=>{if(state.busy)return;const response=$('practiceResponse').value,artifact=$('caseArtifact').value;state.lang=lang;translate();renderBudget();await select(state.moduleId);$('practiceResponse').value=response;$('caseArtifact').value=artifact;};
 let filStudyData=null,filTurn=0,filCorrect=0;
 function filText(tag,value){const e=document.createElement(tag);e.textContent=value;return e;}
 function filRenderLessons(){
  const host=$('filStudyLessons');host.replaceChildren();
  for(const lesson of filStudyData.lessons){const details=document.createElement('details'),summary=filText('summary',lesson.moduleId+' · '+lesson.title),list=document.createElement('ul');for(const point of lesson.points)list.append(filText('li',point));details.append(summary,filText('p',lesson.objective),list,filText('p','Gawain: '+lesson.exercise));host.append(details);}
  const selector=$('filCase');selector.replaceChildren();for(const scenario of filStudyData.scenarios){const opt=filText('option',scenario.title);opt.value=scenario.id;selector.append(opt);} $('filPractice').hidden=false;filReset();
 }
 function filReset(){filTurn=0;filCorrect=0;$('filFeedback').textContent='';filRenderTurn();}
 function filRenderTurn(){
  const scenario=filStudyData?.scenarios.find(x=>x.id===$('filCase').value),turn=scenario?.turns[filTurn],host=$('filChoices');host.replaceChildren();
  if(!turn){$('filPrompt').textContent='Tapos ang pagsasanay: '+filCorrect+' / '+(scenario?.turns.length||0)+' ligtas na desisyon. Hindi ito opisyal na marka.';return;}
  $('filPrompt').textContent=turn.prompt;
  for(const choice of turn.choices){const b=filText('button',choice.label);b.type='button';b.onclick=()=>{if(choice.safe)filCorrect++;$('filFeedback').textContent=(choice.safe?'Tamang desisyon. ':'Kailangang baguhin. ')+choice.feedback;filTurn++;filRenderTurn();};host.append(b);}
 }
 $('filCase').onchange=filReset;$('filRestart').onclick=filReset;
 $('filStudyLoad').onclick=async()=>{const b=$('filStudyLoad');b.disabled=true;filStudyData=null;$('filStudyLessons').replaceChildren();$('filPractice').hidden=true;$('filStudyStatus').textContent='';try{const r=await call(PREFIX+'/window?filStudy=1');if(!Array.isArray(r.filipinoStudy?.lessons)||!Array.isArray(r.filipinoStudy?.scenarios))throw Error('FILIPINO_STUDY_UNAVAILABLE');filStudyData=r.filipinoStudy;filRenderLessons();aiReset();$('aiPracticeBox').hidden=r.aiPracticeAvailable!==true;$('aiPracticeAvailability').hidden=r.aiPracticeAvailable===true;$('filStudyStatus').textContent=filStudyData.lessons.length+' gabay · '+filStudyData.scenarios.length+' pagsasanay';}catch(e){$('filStudyStatus').textContent='Hindi mabuksan ang gabay. '+e.message;}finally{b.disabled=false;}};
 let aiPracticeTurns=[],aiPracticeEpoch=0;
 function aiReset(){aiPracticeEpoch++;aiPracticeTurns=[];$('aiPracticeHistory').replaceChildren();$('aiPracticeText').value='';$('aiPracticeStatus').textContent='';}
 $('aiPracticeReset').onclick=aiReset;$('aiPracticeLang').onchange=aiReset;
 $('filCase').addEventListener('change',aiReset);
 $('aiPracticeSend').onclick=async()=>{
  const button=$('aiPracticeSend'),value=$('aiPracticeText').value.trim(),epoch=aiPracticeEpoch;
  if(!value||button.disabled||aiPracticeTurns.length>=9)return;
  const turns=[...aiPracticeTurns,{role:'learner',text:value}];button.disabled=true;
  try{const r=await fetch(PREFIX+'/practice-ai',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'manual',headers:{'Content-Type':'application/json','Accept':'application/json','X-SBC-Academy-Practice':'1'},body:JSON.stringify({scenarioId:$('filCase').value,language:$('aiPracticeLang').value,turns})});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'AI practice unavailable');
   if(epoch!==aiPracticeEpoch)return;aiPracticeTurns=[...turns,{role:'customer',text:d.customer}];const host=$('aiPracticeHistory');host.append(filText('p','You: '+value),filText('p','Customer: '+d.customer),filText('p','Coach: '+d.coach));$('aiPracticeText').value='';$('aiPracticeStatus').textContent=aiPracticeTurns.length>=9?'Practice limit reached. Reset for another conversation.':'Advisory feedback only.';
  }catch(e){if(epoch===aiPracticeEpoch)$('aiPracticeStatus').textContent=e.message;}finally{button.disabled=false;}
 };
 let expertStudy=null;
 const expertCopy={en:'Optional review material. Original English videos; playback and timing pending review. No certification credit. Watch only the indicated 30 seconds; the full video is optional. Stop at the listed end time, then explain how SBC would apply the skill ethically. Never mislead, pressure or promise guaranteed results.',es:'Material opcional. Vídeos originales en inglés; reproducción y tiempos pendientes de revisión. Sin crédito de certificación. Vea solo los 30 segundos indicados; el video completo es opcional. Deténgase al final indicado y explique cómo aplicar la habilidad con ética. Sin engaños, presión ni garantías de resultados.',fil:'Opsyonal na materyal. Orihinal na video sa English; kailangan pang suriin ang playback at oras. Hindi ito nagbibigay ng sertipikasyon. Panoorin lamang ang tinukoy na 30 segundo; opsyonal ang buong video. Huminto sa nakasaad na oras at ipaliwanag kung paano gagamitin ng SBC ang kasanayan nang tapat. Huwag manlinlang, mamilit o mangako ng garantisadong resulta.'};
 function renderExpertStudy(){
  const lang=$('expertLanguage').value; $('expertNotice').textContent=expertCopy[lang]||expertCopy.en;
  const list=$('expertList');list.replaceChildren();if(!expertStudy)return;
  for(const c of expertStudy.clips){if(!/^[A-Za-z0-9_-]{11}$/.test(c.video)||!Number.isSafeInteger(c.start)||c.start<0||c.end-c.start!==30)continue;
   const li=document.createElement('li'),a=document.createElement('a');a.href='https://www.youtube.com/watch?v='+c.video+'&t='+c.start+'s';a.target='_blank';a.rel='noopener noreferrer';a.textContent=(c.title[lang]||c.title.en)+' — '+c.creator+' · '+Math.floor(c.start/60)+':'+String(c.start%60).padStart(2,'0')+'–'+Math.floor(c.end/60)+':'+String(c.end%60).padStart(2,'0')+' · 30s';li.append(a);if(c.sbcPractice){const note=document.createElement('p');note.className='expert-practice';note.textContent=c.sbcPractice[lang]||c.sbcPractice.en;li.append(note);}list.append(li);
  }
 }
 $('expertLanguage').onchange=renderExpertStudy;
 $('expertLoad').onclick=async()=>{const b=$('expertLoad');b.disabled=true;expertStudy=null;renderExpertStudy();$('expertStatus').textContent='';try{const r=await call(PREFIX+'/window?expert=1');if(!Array.isArray(r.expertStudy?.clips))throw Error('EXPERT_CATALOG_UNAVAILABLE');expertStudy=r.expertStudy;renderExpertStudy();$('expertStatus').textContent=expertStudy.clips.length+' clips · review pending / revisión pendiente / kailangan pang suriin';}catch(e){$('expertStatus').textContent=e.message;}finally{b.disabled=false;}};
 $('academyLunch').onclick=async()=>{if($('academyLunch').disabled)return;state.busy=true;controls();try{const current=await call('/api/v9/time/status');if(!current.open)throw Error('Clock in first.');const br=current.open.activeBreak;if(br&&br.kind!=='paid_lunch')throw Error('Another break is active.');await call('/api/v9/time/clock',{method:'POST',body:{action:br?'lunch_end':'lunch_start',shiftId:current.open.id}});if(!br)voiceClear();notice(br?'Paid lunch ended. Welcome back.':'Paid lunch started. Your payroll clock remains running.');}catch(e){notice(e.message,true);}finally{state.busy=false;await refreshBudget().catch(()=>{});controls();}};
 function saveLocal(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);}
 $('downloadMasterPlaybook').onclick=async()=>{if(!state.user||!state.course)return;const button=$('downloadMasterPlaybook');button.disabled=true;let study=null;try{study=(await call(PREFIX+'/product-study')).study;}catch(_){}finally{button.disabled=false;}const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());const text=window.SBC_ACADEMY_FEEDBACK.playbook(state.course,state.user,date,order,study);saveLocal(new Blob([text],{type:'text/plain;charset=utf-8'}),'SBC-Master-Playbook.txt');notice(study?'Master Playbook downloaded with product family references.':'Master Playbook downloaded; product references were unavailable.');};
 const printPlaybook=$('printMasterPlaybook');
 if(printPlaybook)printPlaybook.onclick=async()=>{
  if(!state.user||!state.course){notice('Load your saved course first.',true);return;}
  const win=window.open('','_blank');if(!win){notice('Allow the print window and try again.',true);return;}
  win.opener=null;printPlaybook.disabled=true;
  try{
   const doc=win.document;doc.title='SBC Master Playbook';const pre=doc.createElement('pre');pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:12pt/1.5 Arial,sans-serif;margin:24px';pre.textContent='Preparing your private training reference…';doc.body.replaceChildren(pre);
   let study=null;try{study=(await call(PREFIX+'/product-study')).study;}catch(_){}
   const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   pre.textContent=window.SBC_ACADEMY_FEEDBACK.playbook(state.course,state.user,date,order,study);
   if(!study)pre.append(doc.createTextNode('\nProduct family references unavailable. Verify current approved catalog before quoting.'));
   const style=doc.createElement('style');style.textContent='@page {margin:16mm} @media print {pre{margin:0!important}}';doc.head.append(style);
   win.focus();win.print();notice('Choose Save as PDF in the print dialog. Keep the private playbook within SBC.');
  }catch(e){notice('Unable to prepare PDF: '+String(e.message||e),true);win.close();}finally{printPlaybook.disabled=false;}
 };
 const sampleSelect=$('academySampleSelect'),sampleCalls=window.SBC_ACADEMY_FEEDBACK.calls;
 for(const [i,c] of sampleCalls.entries()){const o=gt('option',c.title);o.value=String(i);sampleSelect.append(o);}
 function renderSample(){stopVoice();const c=sampleCalls[Number(sampleSelect.value)]||sampleCalls[0],host=$('academySampleTranscript');host.replaceChildren(...c.turns.map(([speaker,words])=>gt('p',speaker+': '+words)),gt('p','Coaching: '+c.coach));$('academySampleStatus').textContent='Ready · fictional demonstration';}
 sampleSelect.onchange=renderSample;
 $('academySamplePlay').onclick=()=>{stopVoice();if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){$('academySampleStatus').textContent='Audio unavailable. Read the full transcript above.';return;}const c=sampleCalls[Number(sampleSelect.value)]||sampleCalls[0],epoch=sampleEpoch;let i=0;const voices=Array.from(window.speechSynthesis.getVoices()).filter(v=>String(v.lang).toLowerCase().startsWith('en'));function next(){if(epoch!==sampleEpoch)return;if(i>=c.turns.length){$('academySampleStatus').textContent='Demonstration finished. Practice explaining the value in your own words.';return;}const [speaker,words]=c.turns[i++],u=new window.SpeechSynthesisUtterance(words);u.lang='en-US';u.rate=.94;if(voices.length)u.voice=voices[speaker==='AM'?0:Math.min(1,voices.length-1)];$('academySampleStatus').textContent='Listening · '+speaker+' · '+i+' / '+c.turns.length;u.onend=next;u.onerror=()=>{if(epoch===sampleEpoch)$('academySampleStatus').textContent='Audio unavailable. Read the transcript.';};window.speechSynthesis.speak(u);}next();};
 $('academySampleStop').onclick=()=>{stopVoice();$('academySampleStatus').textContent='Audio stopped.';};renderSample();
 let voiceStream=null,voiceRecorder=null,voiceURL=null,voiceEpoch=0,voiceTimer=null;
 function voiceClear(){voiceEpoch++;clearTimeout(voiceTimer);if(voiceRecorder?.state==='recording')voiceRecorder.stop();voiceStream?.getTracks().forEach(t=>t.stop());voiceStream=null;voiceRecorder=null;if(voiceURL)URL.revokeObjectURL(voiceURL);voiceURL=null;$('academyVoicePlayer').removeAttribute('src');$('academyVoicePlayer').hidden=true;$('academyVoiceDownload').hidden=true;$('academyVoiceFile').value='';$('academyVoiceStart').disabled=false;$('academyVoiceStop').disabled=true;}
 function voicePreview(file){if(!window.SBC_ACADEMY_FEEDBACK.audioOK(file)){ $('academyVoiceStatus').textContent='Unsupported audio or file exceeds 10 MB.';return;}if(voiceURL)URL.revokeObjectURL(voiceURL);voiceURL=URL.createObjectURL(file);$('academyVoicePlayer').src=voiceURL;$('academyVoicePlayer').hidden=false;const link=$('academyVoiceDownload');link.href=voiceURL;link.download='SBC-voice-practice.'+(file.type.includes('webm')?'webm':file.type.includes('ogg')?'ogg':file.type.includes('mp4')?'m4a':file.type.includes('mpeg')?'mp3':file.type.includes('wav')?'wav':'audio');link.hidden=false;$('academyVoiceStatus').textContent='Local recording ready. No submission has been made.';}
 $('academyVoiceFile').onchange=()=>{const file=$('academyVoiceFile').files[0];if(file)voicePreview(file);};
 $('academyVoiceStart').onclick=async()=>{if(owner()||state.budget?.onBreak)return;voiceClear();const epoch=voiceEpoch;$('academyVoiceStart').disabled=true;try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Recording unavailable. Select an audio file instead.');const stream=await navigator.mediaDevices.getUserMedia({audio:true});if(epoch!==voiceEpoch){stream.getTracks().forEach(t=>t.stop());return;}voiceStream=stream;const rec=new MediaRecorder(stream);voiceRecorder=rec;const chunks=[];rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};rec.onstop=()=>{stream.getTracks().forEach(t=>t.stop());clearTimeout(voiceTimer);if(epoch!==voiceEpoch)return;voiceRecorder=null;voiceStream=null;$('academyVoiceStart').disabled=false;$('academyVoiceStop').disabled=true;voicePreview(new Blob(chunks,{type:rec.mimeType||'audio/webm'}));};rec.start(1000);$('academyVoiceStop').disabled=false;$('academyVoiceStatus').textContent='Recording fictional practice. Maximum 2 minutes.';voiceTimer=setTimeout(()=>{if(rec.state==='recording')rec.stop();},120000);}catch(e){voiceClear();$('academyVoiceStatus').textContent='Microphone unavailable. Select an audio file instead.';}};
 $('academyVoiceStop').onclick=()=>{if(voiceRecorder?.state==='recording')voiceRecorder.stop();};window.addEventListener('pagehide',voiceClear);
 $('budgetRefresh').onclick=()=>refreshBudget().catch(e=>notice(e.message,true));
 $('clockInAcademy').onclick=()=>{if(state.busy||state.readOnly||owner())return;state.busy=true;controls();(async()=>{try{const c=await call('/api/v9/time/status');if(c.open&&c.open.mode!=='training')throw Error(t('End your other official shift before training.','Termine el otro turno antes de capacitarse.'));if(!c.open)await call('/api/v9/time/clock',{method:'POST',body:{action:'in',mode:'training'}});await call(PREFIX+'/window/start',{method:'POST',body:{}});notice(t('Official training clock started.','Reloj oficial de capacitación iniciado.'));}catch(e){notice(e.message,true);}finally{state.busy=false;await refreshBudget().catch(()=>{});controls();}})();};
 $('clockOutAcademy').onclick=()=>{if(state.busy||state.readOnly||owner())return;state.busy=true;controls();(async()=>{try{await call('/api/v9/time/clock',{method:'POST',body:{action:'out'}});notice(t('Official clock-out recorded.','Salida registrada en el reloj oficial.'));}catch(e){notice(e.message,true);}finally{state.busy=false;await refreshBudget().catch(()=>{});controls();}})();};
 window.addEventListener('pagehide',stopVoice);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopVoice();});

 // Separate required sales reinforcement; no course-progress or production-clearance mutation.
 (() => {
  const panel=$('salesMastery360'),host=$('salesMasteryContent'),status=$('salesMasteryStatus'),load=$('salesMasteryLoad'),badge=$('salesMasteryBadge');
  if(!panel||!host||!status||!load||!badge)return;
  let busy=false;
  const el=(tag,text,parent)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(parent)parent.append(n);return n;};
  const label=(parent,text,control)=>{const n=el('label',text,parent);n.append(control);return n;};
  function area(parent,text,min,max,value=''){const n=el('textarea');n.required=true;n.minLength=min;n.maxLength=max;n.rows=4;n.value=value;label(parent,text,n);return n;}
  function check(parent,text){const n=el('input');n.type='checkbox';label(parent,text,n);return n;}
  function button(parent,text){const n=el('button',text,parent);n.type='button';return n;}
  const stateName=s=>({REQUIRED:'Required · not submitted',RETRY:'Review and retry',PENDING_OWNER_REVIEW:'Awaiting observed owner review',APPROVED:'Owner-approved Sales Mastery'}[s]||'Unverified');
  async function run(fn){if(busy)return;busy=true;load.disabled=true;try{await fn();}catch(e){status.textContent='Sales Mastery not confirmed: '+e.message+'. Refresh the record before retrying.';}finally{busy=false;load.disabled=false;}}
  async function refresh(){
   const d=await call(PREFIX+'/sales-mastery');const p=d.study;
   if(!p||p.required!==true||p.videoId!=='GCChOuvd7Sg'||!Array.isArray(p.questions)||p.questions.length!==20)throw Error('STUDY_UNVERIFIED');
   host.replaceChildren();
   el('h3','SBC conversation framework',host);const list=el('ol','',host);for(const x of p.framework)el('li',x,list);
   el('h3','Fictional practice scenarios',host);const cases=el('ol','',host);for(const x of p.practice)el('li',x,cases);
   el('p',p.sourceNote,host);
   el('p','Coaching targets, not guarantees: 60–80 calls, 15–20 meaningful conversations, 5–10 qualified opportunities and 3–5 booked demonstrations per day; stretch 7. Weekly collected-sales minimum: $500. Adjust coaching based on actual conversion data.',host);
   const jump=button(host,'Open AI Sales Arena for fictional practice');jump.onclick=()=>{const arena=$('sbcArenaPanel');if(arena){arena.open=true;arena.scrollIntoView({block:'start'});}};
   if(d.owner===true){
    badge.textContent='· Owner review desk';status.textContent='Review current employees. Observe a live fictional role-play before approving.';
    for(const r of d.employees||[]){
     const card=el('article','',host);card.style.borderTop='1px solid currentColor';card.style.padding='12px 0';
     el('h4',r.name+' · '+stateName(r.status),card);
     if(Number.isFinite(r.score))el('p','Knowledge score: '+r.score+'% · Viewing self-attested, not verified.',card);
     if(r.reflection)el('p','Video reflection: '+r.reflection,card);
     if(r.roleplay)el('p','Written role-play: '+r.roleplay,card);
     if(r.reviewNotes)el('p','Owner feedback: '+r.reviewNotes,card);
     if(r.status!=='PENDING_OWNER_REVIEW')continue;
     const form=el('form','',card),notes=area(form,'Observed practice / coaching notes',20,1500),observed=check(form,'I observed the fictional call, discovery, appointment setting and safe CRM handoff.');
     for(const action of ['approve','retry']){
      const b=button(form,action==='approve'?'Approve Sales Mastery':'Return for practice');
      b.onclick=()=>{if(!notes.reportValidity()||(action==='approve'&&!observed.checked)){status.textContent='Review notes and observed role-play confirmation are required for approval.';return;}void run(async()=>{const x=await call(PREFIX+'/sales-mastery/owner/'+encodeURIComponent(r.userId),{method:'POST',body:{attemptId:r.attemptId,action,observed:observed.checked,notes:notes.value}});if(x.record?.status!==(action==='approve'?'APPROVED':'RETRY'))throw Error('REVIEW_UNCONFIRMED');await refresh();});};
     }
    }return;
   }
   const r=d.record;if(!r)throw Error('RECORD_UNVERIFIED');
   badge.textContent='· '+stateName(r.status);status.textContent=stateName(r.status)+(Number.isFinite(r.score)?' · Knowledge '+r.score+'%':'');
   if(r.reviewNotes)el('p','Owner feedback: '+r.reviewNotes,host);
   if(r.status==='APPROVED'||r.status==='PENDING_OWNER_REVIEW')return;
   if(r.missed?.length)el('p','Review question numbers: '+r.missed.join(', ')+(r.criticalMissed?.length?' · Critical errors must be corrected.':''),host);
   const form=el('form','',host),watched=check(form,'I watched the full original video during authorized paid work/training time.');watched.required=true;
   const reflection=area(form,'Explain three things you learned from the video in your own words (no real customer information).',40,2000,r.reflection||'');
   const roleplay=area(form,'Write your fictional opener, discovery question, objection response, appointment request and CRM note.',40,3000,r.roleplay||'');
   el('h3','20-question knowledge assessment · 95% minimum',form);
   p.questions.forEach((q,i)=>{const f=el('fieldset','',form);el('legend',String(i+1)+'. '+q.prompt,f);q.choices.forEach((choice,j)=>{const n=el('input');n.type='radio';n.name='salesMasteryQ'+i;n.value=String(j);n.required=true;const l=el('label','',f);l.append(n,document.createTextNode(' '+choice));el('br','',f);});});
   const submit=el('button','Submit for server grading',form);submit.type='submit';
   const allowed=['INITIAL_TRAINING','IN_SHIFT_REINFORCEMENT'].includes(d.practiceAccess);submit.disabled=!allowed;
   if(!allowed)el('p','Study is available now. Submit during an authorized paid shift; use your normal time clock.',form);
   form.onsubmit=e=>{e.preventDefault();if(busy||!form.reportValidity())return;const answers=p.questions.map((_,i)=>Number(new FormData(form).get('salesMasteryQ'+i)));void run(async()=>{const x=await call(PREFIX+'/sales-mastery',{method:'POST',body:{version:p.version,watched:watched.checked,reflection:reflection.value,roleplay:roleplay.value,answers}});if(!x.record)throw Error('ASSESSMENT_UNCONFIRMED');await refresh();});};
  }
  load.onclick=()=>void run(refresh);
  // No recurring requests or autoplay. Explicitly open to read the current record.
 })();

 let poll;window.addEventListener('pagehide',()=>clearInterval(poll));
 (async()=>{try{await loadData();await refreshBudget();const due=guidedDue(),boundary=GUIDED_BOUNDARY[GUIDED_ORDER.indexOf(guidedStatus()?.next)];const remembered=rememberedChapter();state.moduleId=due?order[boundary-1]:remembered||order.find(id=>!complete(id))||order.at(-1);await select(state.moduleId);if(state.budget?.active&&state.budget.recoveryCheckpoint&&!state.budget.recoveryCheckpoint.result?.passed&&!state.readOnly&&!owner())openRecoveryPractice();else if(due)openGuided();else if(!owner()&&state.budget?.recoveryCheckpoint?.result?.passed&&!remembered)showRecoveryChoice();else if(!owner()&&(order.every(complete)||(remembered&&(sampled(state.moduleId)||practiced(state.moduleId)||knowledge(state.moduleId)))))showTab('Knowledge');poll=setInterval(()=>{if(!document.hidden&&!state.busy)refreshBudget().catch(()=>{});},30000);}catch(e){notice(e.message,true);controls();}})();
})();
