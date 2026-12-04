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
 const ES={skip:'Ir al estudio',journey:'SU RECORRIDO DE CERTIFICACIÓN',practiceOnly:'● EJERCICIOS FICTICIOS',isolated:'Desarrolle habilidades en casos aislados. Las cuentas reales y los pagos quedan fuera de esta aula.',workspace:'← Gestión de cuentas',ownerDesk:'Revisión del dueño →',loading:'Conectando su registro…',fastTrack:'INCORPORACIÓN PARA PERSONAL EXPERIMENTADO',headline:'Gane la confianza. Cuide la relación.',intro:'El proceso de SBC, desde la primera conversación hasta la próxima renovación. Vea la lección y luego demuestre lo aprendido.',eightStages:'8 etapas',twelveLabs:'12 laboratorios',ownerObserved:'Simulación observada por el dueño',progress:'avance',timeBudget:'SU PRESUPUESTO DE CAPACITACIÓN',budgetTitle:'4 turnos · 24 horas de trabajo pagadas',clockIn:'Registrar entrada e iniciar',clockOut:'Registrar salida',refresh:'Actualizar',nextMove:'SU SIGUIENTE PASO',continue:'Continuar →',lessonTab:'01 · Aprenda',labTab:'02 · Practique',knowledgeTab:'02 · Demuestre',visualStudio:'ESTUDIO VISUAL DE APRENDIZAJE',illustration:'PROCESO ILUSTRADO',fictional:'FICTICIO',proof:'EVIDENCIA',sourceFirst:'Primero la fuente',authority:'AUTORIDAD',ownerControlled:'Control del dueño',play:'▶ Narrar',pause:'Pausar',nextScene:'Siguiente →',speed:'Velocidad',voiceNote:'Narración del navegador. Es una ilustración, no una grabación del sistema real.',fieldNotes:'NOTAS DEL ENTRENADOR',mustKnow:'Lo que debe saber',critical:'LÍMITE CRÍTICO',tryPractice:'Ir a Demuestre →',workSample:'SU MUESTRA DE TRABAJO',objectionArena:'Conversación con decisiones',resetPractice:'Reiniciar conversación',submitLab:'Evaluar mi trabajo',humanSkill:'HABILIDAD HUMANA · EVIDENCIA',practiceConversation:'Explique su enfoque',ownResponse:'Su respuesta original · solo información ficticia',capstoneNote:'En la simulación final, coordine una llamada y una demostración observadas en inglés y español. Este texto es una nota; no demuestra fluidez oral.',submitPractice:'Guardar respuesta',noShortcuts:'SIN ATAJOS',sampleRule:'Mínimo 85%. Un error crítico causa una falla. El dueño revisa por separado la nota y la simulación observada.',knowledgeGate:'EVALUACIÓN EN EL SERVIDOR',proveUnderstanding:'Demuestre lo que entiende',quizRule:'Mínimo 85% en lecciones estándar; productos y precios requiere 100% en la evaluación ampliada. Revise los comentarios y repita.',submitQuiz:'Evaluar conocimientos',nextLesson:'Siguiente lección →',sbcStandard:'EL ESTÁNDAR SBC',certEarned:'La certificación se gana.',certRequirements:'Conocimientos, decisiones prácticas, observación bilingüe y aprobación de Jonathan. Completar lecciones no otorga acceso a clientes.',proofIntro:'Demuestre lo aprendido con tres pasos breves.',proofSampleTitle:'1 · Tome las decisiones correctas',proofRoleplayTitle:'2 · Explique qué diría',proofQuizTitle:'3 · Responda las preguntas',moreHelp:'Progreso, instrucciones y más detalles',footer:'Successful By Choice LLC · Because Why Not? · Capacitación privada · Sin llamadas reales ni intentos de pago'};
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
 const knowledge=id=>latest(id,'sbc_am_objective')?.passed===true;
 const practiced=id=>{const a=latest(id,'sbc_am_roleplay_for_owner_review');return Boolean(a&&String(a.response||'').trim().length>=20&&a.passed!==false);};
 const sampled=id=>latest(id,'sbc_am_work_sample')?.passed===true;
 const complete=id=>['completed','passed'].includes(state.summary?.modules.find(m=>m.id===id)?.status)&&knowledge(id)&&practiced(id)&&sampled(id);
 const stage=id=>STAGES.findIndex(s=>s[1].includes(id));
 const unlocked=i=>owner()||STAGES.slice(0,i).every(s=>s[1].every(complete));
 const order=STAGES.flatMap(s=>s[1]);
 const moduleUnlocked=id=>owner()||(order.includes(id)&&order.slice(0,order.indexOf(id)).every(complete)&&!guidedBlocks(order.indexOf(id)));
 const dayPlan=[{end:5,title:['Technology foundations','Fundamentos tecnológicos']},{end:7,title:['Product and demonstration mastery','Productos y demostración']},{end:10,title:['Professional account management','Gestión profesional de cuentas']},{end:12,title:['Field readiness and capstone','Preparación y evaluación final']}];
 const writable=()=>!owner()&&!state.readOnly&&!state.busy&&state.budget?.active===true;

 function gradingBlocker(){
  if(!state.user)return t('Verifying your employee session.','Verificando la sesión del empleado.');
  if(owner())return t('Owner preview cannot score employee work. Use the test Account Manager login for official scoring; review submissions in the Owner Review Desk.','La vista del dueño no puede evaluar el trabajo del empleado. Use la cuenta de prueba de gerente para las evaluaciones oficiales y revise el trabajo en el panel del dueño.');
  if(state.readOnly)return t('Training is read-only during recovery. No score can be saved.','La capacitación está en modo de solo lectura por recuperación. No puede guardar calificaciones.');
  if(!state.budget)return t('Checking official training time.','Verificando el tiempo oficial de capacitación.');
  if(state.budget.ownerReviewRequired)return t('Your training time needs owner approval before scoring can continue.','Necesita aprobación del dueño para continuar las evaluaciones.');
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
 let guidedView=null,guidedSending=false;
 function guidedStatus(){return state.budget?.guidedPracticum;}
 function guidedBlocks(index){const g=guidedStatus();return g?.required===true&&GUIDED_ORDER.some((k,i)=>index>=GUIDED_BOUNDARY[i]&&!g.passed.includes(k));}
 function guidedDue(){const g=guidedStatus(),i=GUIDED_ORDER.indexOf(g?.next);return !owner()&&g?.required===true&&i>=0&&order.slice(0,GUIDED_BOUNDARY[i]).every(complete);}
 function gt(tag,value){const n=document.createElement(tag);n.textContent=value;return n;}
 function openGuided(){
  const a=guidedStatus()?.activity;if(!a||!guidedDue())return;
  stopVoice();try{$('academyRecording').pause();$('academyAudioRecording').pause();}catch(_){}
  guidedView={activity:a,index:0,answers:[],verification:[],selected:null,simulation:null,result:null,error:''};guidedSending=false;
  $('panelLesson').hidden=true;$('proofPanel').hidden=true;$('academyStepGuide').hidden=true;
  $('guidedPracticumPanel').hidden=false;$('guidedPracticumPanel').dataset.activity=a.key;renderGuided();$('guidedPracticumPanel').scrollIntoView?.({block:'start'});
 }
 function renderGuided(){
  if(!guidedView)return;const v=guidedView,a=v.activity,body=$('guidedActivityBody'),button=$('guidedContinue'),status=$('guidedActivityStatus');body.replaceChildren();
  $('guidedActivityStep').textContent='DAY '+a.day+' · PRACTICAL CHECKPOINT · '+(GUIDED_ORDER.indexOf(a.key)+1)+' / 6';
  $('guidedActivityTitle').textContent=a.title;$('guidedActivityIntro').textContent=a.intro;button.disabled=guidedSending;status.textContent=v.error||'';
  if(v.result){status.textContent=(v.result.passed?'Passed':'Review and retry')+' · '+v.result.score+'%';for(const d of v.result.details||[])body.append(gt('p',(d.correct?'✓ ':'Review: ')+d.feedback));button.textContent=v.result.passed?'Complete & continue →':'Try again';return;}
  if(a.personaId&&!v.simulation){body.append(gt('p','Select two discovery questions before making an offer.'));button.textContent='Start simulated call';return;}
  const q=a.questions?.[v.index],bundle=a.bundles?.[v.index],sim=v.simulation;
  if(bundle){body.append(gt('h3','Quote '+(v.index+1)+' / '+a.bundles.length),gt('p',bundle.title));const list=document.createElement('ul');for(const item of bundle.items)list.append(gt('li',item.name+' · 
  const host=$('academyStepList');if(!host)return;
  const id=state.moduleId,blocker=gradingBlocker(),next=nextMissingStep();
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
  $('proofNext').hidden=!owner()&&(!complete(id)||id==='am-12');
  $('nextLesson').hidden=!owner()&&(!complete(id)||(id==='am-12'&&!guidedDue()));
  $('labContinue').hidden=state.proofReview!=='proofSample'||!sampled(id);$('practiceContinue').hidden=state.proofReview!=='proofRoleplay'||!practiced(id);
  $('labContinue').disabled=state.busy;$('practiceContinue').disabled=state.busy;
  $('labContinue').textContent=t('Continue to conversation practice →','Continuar a la práctica de conversación →');$('practiceContinue').textContent=t('Continue to knowledge check →','Continuar a la evaluación →');$('reviewLesson').textContent=t('Review the lesson','Repasar la lección');
  $('academyNextAction').textContent=owner()?t('Next lesson (owner preview) →','Siguiente lección (vista del dueño) →'):blocker?t('Find scoring requirements ↑','Ver requisitos de evaluación ↑'):next.label;
  $('academyNextAction').disabled=state.busy||!state.course;
  $('labGateHint').textContent=blocker||t('Select each decision, write 20+ characters of fictional case evidence, then Score my work sample. The choices receive a server score; free-text roleplay is reviewed by the owner.','Seleccione cada decisión, escriba 20 caracteres de evidencia ficticia y evalúe la práctica. El servidor califica las decisiones; el dueño revisa la simulación escrita.');
  $('quizGateHint').textContent=blocker|| (id==='am-06'?t('Answer all '+state.questions.length+' questions. The product exam requires 100%. Review feedback and retry.','Responda las '+state.questions.length+' preguntas. El examen de productos requiere 100%. Revise y repita.'):t('Answer all '+state.questions.length+' questions. Pass with at least 85%. Review feedback and retry.','Responda las '+state.questions.length+' preguntas. Apruebe con al menos 85%. Revise y repita.'));
  $('nextMove').textContent=blocker||next.message;
  $('academyInlineStatus').textContent=owner()?t('Owner preview: you can visit every lesson. Official employee scores require an Account Manager session.','Vista del dueño: puede visitar todas las lecciones. Las calificaciones oficiales requieren una sesión de gerente.'):blocker||'';
  $('previewNext').hidden=!owner();$('previewNext').textContent=t('Next lesson (owner preview) →','Siguiente lección (vista del dueño) →');
  $('previewNext').disabled=state.busy||!state.course;
  $('proofNext').textContent=owner()?t('Next lesson (preview only) →','Siguiente lección (vista previa) →'):complete(id)?t('Next lesson →','Siguiente lección →'):t('Show next required step →','Mostrar el siguiente paso →');
  $('proofNext').disabled=state.busy||!state.course;
  $('proofStatus').textContent=owner()?t('Preview only — no employee result will be saved.','Solo vista previa — no se guardan resultados.'):blocker||next.message;
  $('lessonKicker').textContent=t('LESSON ','LECCIÓN ')+(STAGES.flatMap(s=>s[1]).indexOf(id)+1)+' / 12';
  updateCounts();
 }

 function updateCounts(){
  for(const [field,label] of [['caseArtifact','caseCount'],['practiceResponse','practiceCount']]){
   const n=$(field).value.trim().length;
   $(label).textContent=n+' / 20 '+t('characters minimum','caracteres mínimos')+(n>=20?t(' — Ready to save',' — Listo para guardar'):'');
  }
 }
 function controls(){renderQuizPage();$('quizLanguage').disabled=state.busy;$('quizSubmit').disabled=!writable()||!state.questions.length;$('labSubmit').disabled=!writable()||!state.lab;$('submitPractice').disabled=!writable();renderGuidance();$('clockInAcademy').disabled=state.busy||state.readOnly||owner()||Boolean(state.budget?.clockedIn)||Boolean(state.budget?.ownerReviewRequired);$('clockOutAcademy').disabled=state.busy||state.readOnly||owner()||!state.budget?.clockedIn;}
 async function loadData(){
  const [data,record]=await Promise.all([call('/api/training/courses/'+COURSE),call('/api/training')]);
  state.course=data.course;state.summary=data.summary;state.user=record.user;state.attempts=record.attempts||[];state.certs=record.certifications||[];state.readOnly=Boolean(data.readOnly||record.readOnly||data.recoveryRequired);
  $('session').textContent=(state.user?.name||'SBC')+' · '+(owner()?t('Owner preview','Vista del dueño'):t('Account Manager','Gerente de cuentas'));
  $('ownerLink').hidden=!owner();renderNav();
 }
 async function refreshBudget(){
  try{state.budget=await call(PREFIX+'/window');state.readOnly=Boolean(state.readOnly||state.budget.readOnly);renderBudget();renderNav();controls();}
  catch(e){state.budget=null;renderNav();controls();$('budgetMessage').textContent=e.message;throw e;}
 }
 function renderBudget(){
  const b=state.budget;if(!b)return;
  $('budgetUsed').textContent=b.trainingMinutes+' / '+b.approvedMinutes+t(' training minutes',' minutos de capacitación');
  $('budgetShifts').textContent=(b.closedShifts||0)+' / '+b.approvedShifts+t(' shifts completed',' turnos completados');
  $('budgetState').textContent=b.ownerReviewRequired?t('Owner review required','Revisión del dueño requerida'):b.clockedIn?t('Official clock running','Reloj oficial activo'):t('Clock stopped','Reloj detenido');
  $('budgetMessage').textContent=owner()?t('Owner preview. Review trainee time and certification from the owner desk.','Vista del dueño. Revise el tiempo y la certificación de cada empleado en su panel.'):b.ownerReviewRequired?t('Training budget reached. Additional assigned training needs the owner’s decision. Worked time remains payable.','Presupuesto agotado. El dueño debe decidir antes de asignar más capacitación. El trabajo realizado sigue siendo pagadero.'):t('720 minutes of core learning + 720 minutes for supervised practice, review and flexibility. ','720 minutos de contenido + 720 para práctica supervisada, revisión y flexibilidad. ')+b.minutesRemaining+t(' minutes remain. Only the official training clock counts.',' minutos restantes. Solo cuenta el reloj oficial.');
  document.querySelector('.budget').classList.toggle('review',Boolean(b.ownerReviewRequired));
 }
 function title(m){return state.lang==='es'?m.translations.es.title:m.title;}
 function renderNav(){
  const nav=$('stageNav');nav.replaceChildren();let done=0;
  STAGES.forEach((s,i)=>{const b=document.createElement('button'),finished=s[1].every(complete);done+=s[1].filter(complete).length;b.type='button';b.disabled=!unlocked(i)||state.busy;b.className=stage(state.moduleId)===i?'active':'';b.setAttribute('aria-current',stage(state.moduleId)===i?'step':'false');const badge=document.createElement('span');badge.className='step-num';badge.textContent=finished?'✓':String(i+1).padStart(2,'0');const copy=document.createElement('span');copy.className='step-copy';const label=document.createElement('b');label.textContent=s[0][state.lang==='es'?1:0];const small=document.createElement('small');small.textContent=finished?t('Complete · review','Completo · revisar'):unlocked(i)?t('Learn and prove competence','Aprenda y demuestre competencia'):t('Previous stage required','Requiere la etapa anterior');copy.append(label,small);b.append(badge,copy);b.onclick=()=>select(s[1].find(id=>!complete(id))||s[1][0]);nav.append(b);});
  $('classroomProgress').value=done;$('classroomProgressLabel').textContent=done+' / 12 · '+Math.round(done/12*100)+'%'+(guidedStatus()?.required?' · '+guidedStatus().passed.length+' / 6 checkpoints':'');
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
  for(const id of STAGES[stage(state.moduleId)][1]){const m=state.course?.modules.find(m=>m.id===id);if(!m)continue;const b=document.createElement('button');b.type='button';b.textContent=(complete(id)?'✓ ':'')+title(m);b.setAttribute('aria-current',String(id===state.moduleId));b.disabled=!moduleUnlocked(id)||state.busy;b.onclick=()=>select(id);modules.append(b);}
 }
 function scenes(){const m=mod(),x=localized(m);return state.lang==='es'?[x.scenario,x.learn[0],x.learn[3],x.script]:[m.academyMedia.scenario,m.lesson.learn[0],m.lesson.learn[3],m.academyMedia.script];}
 function stopVoice(){state.speaking=false;state.paused=false;state.voice=null;try{window.speechSynthesis?.cancel()}catch(_){}$('playScene').textContent=t('▶ Narrate','▶ Narrar');$('pauseVoice').textContent=t('Pause','Pausar');}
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
 function narrate(){
  if(state.speaking){stopVoice();return;}
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){$('voiceStatus').textContent=t('Narration is unavailable. The full written lesson remains available.','La narración no está disponible. Puede leer la lección completa.');return;}
  stopVoice();state.speaking=true;const id=state.moduleId,lang=state.lang;
  function next(){if(!state.speaking||state.moduleId!==id||state.lang!==lang)return;const u=new SpeechSynthesisUtterance(scenes()[state.scene]);const v=chooseVoice(speechSynthesis.getVoices(),lang,null);u.lang=lang==='es'?'es-ES':'en-US';if(v)u.voice=v;u.rate=Number($('voiceRate').value)||.95;state.voice=u;$('playScene').textContent=t('Stop narration','Detener narración');$('voiceStatus').textContent=t('Narrating scene ','Narrando escena ')+(state.scene+1)+' / 4';u.onend=()=>{if(state.voice!==u||!state.speaking)return;if(state.scene<3){state.scene++;renderScene();next();}else stopVoice();};u.onerror=()=>{if(state.voice===u){stopVoice();$('voiceStatus').textContent=t('Voice could not play. Read the written transcript.','No se pudo reproducir la voz. Lea la transcripción.');}};speechSynthesis.speak(u);}
  next();
 }
 function renderDeepReference(m){
  const box=$('academyDeepReference'),input=$('academyDeepSearch'),host=$('academyDeepResults');if(!box||!input||!host)return;
  $('academyDeepSummary').textContent=t('Study guide · required company knowledge','Guía de estudio · conocimiento obligatorio de SBC');
  $('academyDeepLabel').textContent=t('Search the SBC playbook','Buscar en la guía de SBC');
  input.placeholder=t('Search pricing, hosting, calls, payments…','Buscar precios, alojamiento, llamadas, pagos…');input.value='';
  const render=()=>{const query=input.value.trim().toLocaleLowerCase(),modules=query?state.course.modules:[m];host.replaceChildren();let count=0;for(const item of modules){const data=localized(item),points=state.lang==='es'?data.deepDive:item.lesson?.deepDive;const found=(points||[]).filter(point=>!query||(title(item)+' '+point).toLocaleLowerCase().includes(query));if(!found.length)continue;const heading=document.createElement('h3');heading.textContent=title(item);const list=document.createElement('ul');for(const point of found){const li=document.createElement('li');li.textContent=point;list.append(li);count++;}host.append(heading,list);}if(!count)host.textContent=t('No matching study notes. Try a different term or ask the owner.','No hay notas coincidentes. Pruebe otra palabra o consulte al dueño.');};input.oninput=render;render();
 }
 function renderLesson(){const m=mod();if(!m)return;const x=localized(m),es=state.lang==='es';$('lessonKicker').textContent=t('STAGE ','ETAPA ')+(stage(m.id)+1)+' / 8 · '+m.minutes+t(' core minutes',' minutos');$('lessonTitle').textContent=title(m);$('lessonObjective').textContent=es?x.objective:m.description;$('scenario').textContent=es?x.scenario:m.academyMedia.scenario;$('sampleScript').textContent='“'+(es?x.script:m.academyMedia.script)+'”';$('redFlags').textContent=es?x.redFlags:m.academyMedia.redFlags;$('practicePrompt').textContent=es?x.practice:m.lesson.practice.prompt;const list=document.createElement('ul');for(const point of es?x.learn:m.lesson.learn){const li=document.createElement('li');li.textContent=point;list.append(li);}$('learnPoints').replaceChildren(list);renderDeepReference(m);renderScene();window.SBC_ACADEMY_VIDEO?.render(m.id,state.lang);window.SBC_AM_EXPERT_CLASSROOM?.render($('academyExpertClassroom'),m.id,state.lang,()=>$('goProve').click());}
 function fieldset(q,i,prefix){const field=document.createElement('fieldset');field.className=prefix==='lab'?'lab-field':'quiz-item';const legend=document.createElement('legend');legend.textContent=(i+1)+'. '+(q.label||q.prompt);field.append(legend);for(const [j,choice] of (q.options||q.choices).entries()){const l=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');input.type='radio';input.name=prefix+'-'+(q.id||i);input.value=String(j);input.required=true;text.textContent=choice;l.append(input,text);field.append(l);}return field;}
 const quizLanguage=()=>$('quizLanguage').value==='auto'?state.lang:$('quizLanguage').value;
 $('quizLanguage').onchange=async()=>{if(state.busy)return;const response=$('practiceResponse').value,artifact=$('caseArtifact').value;await select(state.moduleId);$('practiceResponse').value=response;$('caseArtifact').value=artifact;};
 function renderQuizPage(){
  const fields=Array.from($('quizQuestions').querySelectorAll('fieldset')),count=fields.length;
  state.quizPage=Math.max(0,Math.min(state.quizPage,Math.max(0,count-1)));
  fields.forEach((f,i)=>f.hidden=i!==state.quizPage);
  const last=state.quizPage>=count-1,answered=Boolean(fields[state.quizPage]?.querySelector('input:checked'));
  $('quizQuestionProgress').textContent=count?t('Question ','Pregunta ')+(state.quizPage+1)+' / '+count:'';
  $('quizPrevQuestion').hidden=state.quizPage===0;$('quizPrevQuestion').disabled=state.busy;
  $('quizNextQuestion').hidden=last;$('quizNextQuestion').disabled=state.busy||!answered;
  $('quizPrevQuestion').textContent=t('Previous question','Pregunta anterior');$('quizNextQuestion').textContent=t('Next question →','Siguiente pregunta →');$('quizSubmit').hidden=!last;
 }
 function renderQuestions(){const host=$('quizQuestions');host.replaceChildren();state.questions.forEach((q,i)=>host.append(fieldset(q,i,'quiz')));renderQuizPage();controls();}
 $('quizQuestions').addEventListener('change',renderQuizPage);
 $('quizPrevQuestion').onclick=()=>{if(state.busy)return;state.quizPage--;renderQuizPage();};
 $('quizNextQuestion').onclick=()=>{if($('quizNextQuestion').disabled)return;state.quizPage++;renderQuizPage();$('quizQuestions').querySelector('fieldset:not([hidden]) input')?.focus();};
 $('reviewLesson').onclick=()=>{showTab('Lesson');$('lessonTitle').scrollIntoView?.({block:'start'});};
 function renderLab(){if(!state.lab)return;$('labTitle').textContent=state.lab.title;$('artifactPrompt').textContent=state.lab.artifactPrompt;const host=$('labFields');host.replaceChildren();state.lab.fields.forEach((f,i)=>host.append(fieldset(f,i,'lab')));$('dialogueArena').hidden=!['am-08','am-12'].includes(state.moduleId);renderDialogue();controls();}
 function renderDialogue(){if(!state.nodes)return;const node=state.nodes[state.node],host=$('dialogueChoices');host.replaceChildren();$('dialoguePrompt').textContent=node?.prompt||t('Conversation finished. Submit your work sample for server feedback.','Conversación terminada. Presente el trabajo para recibir comentarios.');if(node)node.choices.forEach((c,i)=>{const b=document.createElement('button');b.type='button';b.textContent=c.label;b.onclick=()=>{state.path.push(i);state.node=c.next;renderDialogue();};host.append(b);});}
 async function select(id){
  if(state.busy)return;if(!moduleUnlocked(id)){notice(t('Finish the previous stage first.','Complete primero la etapa anterior.'),true);return;}
  stopVoice();state.moduleId=id;state.scene=0;state.quizPage=0;state.proofReview=null;state.questions=[];state.lab=null;state.path=[];state.node='start';
  $('quizFeedback').textContent='';$('labFeedback').textContent='';$('practiceStatus').textContent='';$('practiceResponse').value=latest(id,'sbc_am_roleplay_for_owner_review')?.response||'';$('caseArtifact').value=latest(id,'sbc_am_work_sample')?.response||'';
  renderNav();renderLesson();$('quizQuestions').replaceChildren();$('labFields').replaceChildren();controls();
  try{const [q,l]=await Promise.all([call(PREFIX+'/quiz/'+id+'?lang='+quizLanguage()),call(PREFIX+'/lab/'+id+'?lang='+quizLanguage())]);if(state.moduleId!==id)return;state.questions=q.questions;state.lab=l.lab;state.nodes=l.dialogue;renderQuestions();renderLab();notice(state.readOnly?t('View-only recovery mode. Scores and evidence cannot be saved.','Modo de recuperación: solo lectura. No se guardan evaluaciones.'):t('Training record connected. Use fictional information throughout.','Registro conectado. Use solo información ficticia.'));}catch(e){notice(e.message,true);}
 }
  function openNextProof(){const id=state.proofReview||(!sampled(state.moduleId)?'proofSample':!practiced(state.moduleId)?'proofRoleplay':'proofQuiz');for(const name of ['proofSample','proofRoleplay','proofQuiz']){$(name).open=name===id;$(name).hidden=!owner()&&name!==id;}$(id).scrollIntoView?.({block:'nearest'});}
  function showTab(tab){const mode=tab==='Lesson'?'Lesson':'Knowledge';state.tab=mode;$('panelLesson').hidden=mode!=='Lesson';$('proofPanel').hidden=mode!=='Knowledge';for(const name of ['Lesson','Knowledge']){const selected=name===mode;$('tab'+name).setAttribute('aria-selected',String(selected));$('tab'+name).tabIndex=selected?0:-1;}if(mode==='Knowledge'){window.SBC_AM_EXPERT_CLASSROOM?.stop($('academyExpertClassroom'));stopVoice();try{$('academyRecording').pause();$('academyAudioRecording').pause();}catch(_){}openNextProof();}renderGuidance();}
 async function finishIfReady(id){if(!knowledge(id)||!practiced(id)||!sampled(id))return;await call('/api/training/progress',{method:'POST',body:{courseId:COURSE,moduleId:id,status:'completed',evidence:'Academy 360: server-scored knowledge and structured fictional work sample passed, and an original practice case note was submitted. Owner observation and certification remain separate.'}});await loadData();renderNav();notice(t('Lesson evidence saved. Continue to the next lesson.','Evidencia guardada. Continúe con la siguiente lección.'));}
 async function submit(action){if(!writable())return;state.busy=true;controls();try{await action();}catch(e){notice(e.message,true);}finally{state.busy=false;renderNav();await refreshBudget().catch(()=>{});controls();}}
 $('quiz').onsubmit=e=>{e.preventDefault();const id=state.moduleId;submit(async()=>{const answers=state.questions.map(q=>Number(document.querySelector('input[name="quiz-'+q.id+'"]:checked')?.value??NaN));if(answers.some(n=>!Number.isInteger(n)))throw Error(t('Answer every question.','Responda todas las preguntas.'));const r=await call(PREFIX+'/quiz/'+id,{method:'POST',body:{answers,lang:quizLanguage()}});$('quizFeedback').className='feedback '+(r.passed?'good':'bad');$('quizFeedback').textContent=(r.passed?t('PASS','APROBADO'):t('RETRY','REPETIR'))+' · '+r.score+'%\n'+r.details.map((d,i)=>(i+1)+'. '+d.rationale).join('\n');await loadData();await finishIfReady(id);});};
 $('labForm').onsubmit=e=>{e.preventDefault();const id=state.moduleId;submit(async()=>{const decisions=Object.fromEntries(state.lab.fields.map(f=>[f.id,Number(document.querySelector('input[name="lab-'+f.id+'"]:checked')?.value??NaN)]));if(Object.values(decisions).some(n=>!Number.isInteger(n)))throw Error(t('Make every work-sample decision.','Responda cada decisión.'));const r=await call(PREFIX+'/lab/'+id,{method:'POST',body:{decisions,artifact:$('caseArtifact').value,lang:quizLanguage(),dialogue:state.path}});$('labFeedback').className='feedback '+(r.passed?'good':'bad');$('labFeedback').textContent=(r.passed?t('PASS','APROBADO'):t('RETRY','REPETIR'))+' · '+r.score+'%\n'+r.feedback.map(f=>(f.correct?'✓ ':'• ')+f.feedback).join('\n')+(r.dialogue?'\n'+t('Conversation: ','Conversación: ')+r.dialogue.score+'%\n'+r.dialogue.feedback.map(f=>f.message).join('\n'):'')+(r.critical.length?'\n'+t('Critical boundary failed.','Falla de límite crítico.'):'');await loadData();await finishIfReady(id);state.proofReview=r.passed?'proofSample':null;openNextProof();});};
 $('submitPractice').onclick=()=>{const id=state.moduleId;if($('practiceResponse').value.trim().length<20){$('practiceStatus').textContent=t('Write at least 20 characters of original fictional case notes before submitting.','Escriba al menos 20 caracteres originales de su caso ficticio antes de enviar.');return;}submit(async()=>{await call(PREFIX+'/roleplay/'+id,{method:'POST',body:{response:$('practiceResponse').value}});$('practiceStatus').textContent=t('Case note saved for owner review.','Nota guardada para la revisión del dueño.');await loadData();await finishIfReady(id);state.proofReview='proofRoleplay';openNextProof();});};
  for(const tab of ['Lesson','Knowledge']){$('tab'+tab).onclick=()=>showTab(tab);$('tab'+tab).onkeydown=e=>{const names=['Lesson','Knowledge'];if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const i=names.indexOf(state.tab),n=e.key==='Home'?0:e.key==='End'?1:(i+1)%2;showTab(names[n]);$('tab'+names[n]).focus();}};}
  $('goProve').onclick=()=>{showTab('Knowledge');$('proofPanel').scrollIntoView?.({block:'start',behavior:'smooth'});};$('dialogueReset').onclick=()=>{state.path=[];state.node='start';renderDialogue();};
 function nextLesson(){if(!owner()&&guidedDue()){openGuided();return;}const order=STAGES.flatMap(s=>s[1]),i=order.indexOf(state.moduleId),id=order[i+1];if(!owner()&&!complete(state.moduleId)){const next=nextMissingStep();showTab(next.tab);notice(next.message,true);return;}if(id&&unlocked(stage(id))){select(id).then(()=>{showTab('Lesson');$('lessonTitle').scrollIntoView?.({block:'start',behavior:'smooth'});});}else notice(t('Finish this stage or arrange owner capstone review.','Complete esta etapa o coordine la revisión del dueño.'));}
 $('nextLesson').onclick=nextLesson;$('previewNext').onclick=nextLesson;
 $('proofNext').onclick=()=>{if(owner()){nextLesson();return;}if(complete(state.moduleId))nextLesson();else followNext();};
 for(const id of ['caseArtifact','practiceResponse'])$(id).addEventListener('input',updateCounts);
 for(const id of ['proofSample','proofRoleplay','proofQuiz'])$(id).addEventListener('toggle',()=>{if($(id).open)for(const other of ['proofSample','proofRoleplay','proofQuiz'])if(other!==id)$(other).open=false;});
 function followNext(){if(owner()){nextLesson();return;}if(guidedDue()&&complete(state.moduleId)){openGuided();return;}if(state.tab==='Lesson'){showTab('Knowledge');$('proofPanel').scrollIntoView?.({block:'start',behavior:'smooth'});return;}const blocker=gradingBlocker();if(blocker){notice(blocker,true);$('clockInAcademy').focus();return;}const step=nextMissingStep();if(complete(state.moduleId)){nextLesson();return;}showTab(step.tab);$('proofPanel').scrollIntoView?.({block:'start',behavior:'smooth'});notice(step.message);}
 $('academyNextAction').onclick=followNext;
 $('labContinue').onclick=()=>{if(state.busy||!sampled(state.moduleId))return;state.proofReview=null;openNextProof();renderGuidance();};
 $('practiceContinue').onclick=()=>{if(state.busy||!practiced(state.moduleId))return;state.proofReview=null;openNextProof();renderGuidance();};
 $('classroomReference').onclick=()=>{const d=$('academyResourceLibrary');d.open=!d.open;if(d.open){d.scrollIntoView?.({block:'start',behavior:'smooth'});d.querySelector('summary')?.focus();}};
 $('academyResourceLibrary').addEventListener('toggle',()=>$('classroomReference').setAttribute('aria-expanded',String($('academyResourceLibrary').open)));
 function askTrainer(cert=false){const msg=cert?t('All lesson evidence is recorded. Ask your owner in Messaging 360 to schedule your observed capstone and certification review. Nothing has been sent automatically.','Solicite al dueño la revisión final en Mensajería 360. No se ha enviado nada automáticamente.'):t('Ask your trainer in Messaging 360.','Consulte a su entrenador en Mensajería 360.');$('classroomHelpStatus').textContent=msg;notice(msg);try{if(window.parent!==window&&window.parent.SBCConnect360?.open){window.parent.SBCConnect360.open();return;}}catch(_){}window.location.href='/sbc-account-manager-v1.html?classroomHelp=1';}
 $('classroomHelp').onclick=()=>askTrainer();$('requestOwnerCertification').onclick=()=>askTrainer(true);
 $('continueLesson').onclick=()=>{const id=STAGES.flatMap(s=>s[1]).find(id=>!complete(id));if(id&&id!==state.moduleId){select(id).then(()=>{showTab('Lesson');renderGuidance();});}else followNext();};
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
 const expertCopy={en:'Optional review material. Original English videos; playback and timing pending review. No certification credit. Watch the indicated 30 seconds, then explain how SBC would apply the skill ethically. Never mislead, pressure or promise guaranteed results.',es:'Material opcional. Vídeos originales en inglés; reproducción y tiempos pendientes de revisión. Sin crédito de certificación. Vea los 30 segundos indicados y explique cómo aplicar la habilidad con ética. Sin engaños, presión ni garantías de resultados.',fil:'Opsyonal na materyal. Orihinal na video sa English; kailangan pang suriin ang playback at oras. Hindi ito nagbibigay ng sertipikasyon. Panoorin ang tinukoy na 30 segundo at ipaliwanag kung paano gagamitin ng SBC ang kasanayan nang tapat. Huwag manlinlang, mamilit o mangako ng garantisadong resulta.'};
 function renderExpertStudy(){
  const lang=$('expertLanguage').value; $('expertNotice').textContent=expertCopy[lang]||expertCopy.en;
  const list=$('expertList');list.replaceChildren();if(!expertStudy)return;
  for(const c of expertStudy.clips){if(!/^[A-Za-z0-9_-]{11}$/.test(c.video)||!Number.isSafeInteger(c.start)||c.start<0||c.end-c.start!==30)continue;
   const li=document.createElement('li'),a=document.createElement('a');a.href='https://www.youtube.com/watch?v='+c.video+'&t='+c.start+'s';a.target='_blank';a.rel='noopener noreferrer';a.textContent=(c.title[lang]||c.title.en)+' — '+c.creator+' · '+c.start+'–'+c.end+'s';li.append(a);if(c.sbcPractice){const note=document.createElement('p');note.className='expert-practice';note.textContent=c.sbcPractice[lang]||c.sbcPractice.en;li.append(note);}list.append(li);
  }
 }
 $('expertLanguage').onchange=renderExpertStudy;
 $('expertLoad').onclick=async()=>{const b=$('expertLoad');b.disabled=true;expertStudy=null;renderExpertStudy();$('expertStatus').textContent='';try{const r=await call(PREFIX+'/window?expert=1');if(!Array.isArray(r.expertStudy?.clips))throw Error('EXPERT_CATALOG_UNAVAILABLE');expertStudy=r.expertStudy;renderExpertStudy();$('expertStatus').textContent=expertStudy.clips.length+' clips · review pending / revisión pendiente / kailangan pang suriin';}catch(e){$('expertStatus').textContent=e.message;}finally{b.disabled=false;}};
 $('budgetRefresh').onclick=()=>refreshBudget().catch(e=>notice(e.message,true));
 $('clockInAcademy').onclick=()=>{if(state.busy||state.readOnly||owner())return;state.busy=true;controls();(async()=>{try{const c=await call('/api/v9/time/status');if(c.open&&c.open.mode!=='training')throw Error(t('End your other official shift before training.','Termine el otro turno antes de capacitarse.'));if(!c.open)await call('/api/v9/time/clock',{method:'POST',body:{action:'in',mode:'training'}});await call(PREFIX+'/window/start',{method:'POST',body:{}});notice(t('Official training clock started.','Reloj oficial de capacitación iniciado.'));}catch(e){notice(e.message,true);}finally{state.busy=false;await refreshBudget().catch(()=>{});controls();}})();};
 $('clockOutAcademy').onclick=()=>{if(state.busy||state.readOnly||owner())return;state.busy=true;controls();(async()=>{try{await call('/api/v9/time/clock',{method:'POST',body:{action:'out'}});notice(t('Official clock-out recorded.','Salida registrada en el reloj oficial.'));}catch(e){notice(e.message,true);}finally{state.busy=false;await refreshBudget().catch(()=>{});controls();}})();};
 window.addEventListener('pagehide',stopVoice);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopVoice();});
 let poll;window.addEventListener('pagehide',()=>clearInterval(poll));
 (async()=>{try{await loadData();await refreshBudget();const due=guidedDue(),boundary=GUIDED_BOUNDARY[GUIDED_ORDER.indexOf(guidedStatus()?.next)];state.moduleId=due?order[boundary-1]:order.find(id=>!complete(id))||order.at(-1);await select(state.moduleId);if(due)openGuided();else if(!owner()&&order.every(complete))showTab('Knowledge');poll=setInterval(()=>{if(!document.hidden&&!state.busy)refreshBudget().catch(()=>{});},30000);}catch(e){notice(e.message,true);controls();}})();
})();
+item.price.toFixed(2)+' ('+item.unit+')'));body.append(list);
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
  try{const data=await call(PREFIX+'/guided-practicum',{method:'POST',body:{key:v.activity.key,...input}});if(guidedView!==v)return;
   state.budget.guidedPracticum=data.guidedPracticum;if(data.simulation)v.simulation=data.simulation;if(data.result)v.result=data.result;v.selected=null;
  }catch(e){v.error=e.message;if(v.simulation){v.simulation=null;v.selected=null;}}
  finally{guidedSending=false;renderGuided();renderGuidance();}
 }
 $('guidedContinue').onclick=()=>{
  const v=guidedView;if(!v||guidedSending)return;const a=v.activity;
  if(v.result){if(!v.result.passed){guidedView={activity:a,index:0,answers:[],verification:[],selected:null,simulation:null,result:null,error:''};renderGuided();return;}
   guidedView=null;$('guidedPracticumPanel').hidden=true;$('academyStepGuide').hidden=false;
   if(guidedDue()){openGuided();return;}if(order.every(complete)){showTab('Knowledge');renderGuidance();$('requestOwnerCertification').scrollIntoView?.({block:'center'});return;}
   const next=order.find(id=>!complete(id));select(next).then(()=>{showTab('Lesson');$('lessonTitle').scrollIntoView?.({block:'start'});});return;
  }
  if(a.personaId){if(!v.simulation){void guidedSubmit({action:'start'});return;}if(v.selected===null){$('guidedActivityStatus').textContent='Select your response first.';return;}const sim=v.simulation;void guidedSubmit({action:'act',sessionId:sim.id,revision:sim.revision,kind:sim.stage==='discovery'?'question':sim.stage,choice:v.selected});return;}
  if(a.bundles){const amount=$('guidedQuoteAmount').value,verify=$('guidedQuoteVerify').value,n=Number(amount);if(amount===''||verify===''||!Number.isFinite(n)||n<0||n>1000000){$('guidedActivityStatus').textContent='Enter a valid subtotal and choose the next step.';return;}v.answers[v.index]=Math.round(n*100);v.verification[v.index]=Number(verify);if(v.index<a.bundles.length-1){v.index++;renderGuided();return;}void guidedSubmit({answers:v.answers,verification:v.verification});return;}
  if(v.selected===null){$('guidedActivityStatus').textContent='Choose an answer first.';return;}v.answers[v.index]=v.selected;v.selected=null;if(v.index<a.questions.length-1){v.index++;renderGuided();return;}void guidedSubmit({answers:v.answers});
 };
 function renderGuidance(){
  const host=$('academyStepList');if(!host)return;
  const id=state.moduleId,blocker=gradingBlocker(),next=nextMissingStep();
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
  $('proofNext').hidden=!owner()&&(!complete(id)||id==='am-12');
  $('nextLesson').hidden=!owner()&&(!complete(id)||(id==='am-12'&&!guidedDue()));
  $('labContinue').hidden=state.proofReview!=='proofSample'||!sampled(id);$('practiceContinue').hidden=state.proofReview!=='proofRoleplay'||!practiced(id);
  $('labContinue').disabled=state.busy;$('practiceContinue').disabled=state.busy;
  $('labContinue').textContent=t('Continue to conversation practice →','Continuar a la práctica de conversación →');$('practiceContinue').textContent=t('Continue to knowledge check →','Continuar a la evaluación →');$('reviewLesson').textContent=t('Review the lesson','Repasar la lección');
  $('academyNextAction').textContent=owner()?t('Next lesson (owner preview) →','Siguiente lección (vista del dueño) →'):blocker?t('Find scoring requirements ↑','Ver requisitos de evaluación ↑'):next.label;
  $('academyNextAction').disabled=state.busy||!state.course;
  $('labGateHint').textContent=blocker||t('Select each decision, write 20+ characters of fictional case evidence, then Score my work sample. The choices receive a server score; free-text roleplay is reviewed by the owner.','Seleccione cada decisión, escriba 20 caracteres de evidencia ficticia y evalúe la práctica. El servidor califica las decisiones; el dueño revisa la simulación escrita.');
  $('quizGateHint').textContent=blocker|| (id==='am-06'?t('Answer all '+state.questions.length+' questions. The product exam requires 100%. Review feedback and retry.','Responda las '+state.questions.length+' preguntas. El examen de productos requiere 100%. Revise y repita.'):t('Answer all '+state.questions.length+' questions. Pass with at least 85%. Review feedback and retry.','Responda las '+state.questions.length+' preguntas. Apruebe con al menos 85%. Revise y repita.'));
  $('nextMove').textContent=blocker||next.message;
  $('academyInlineStatus').textContent=owner()?t('Owner preview: you can visit every lesson. Official employee scores require an Account Manager session.','Vista del dueño: puede visitar todas las lecciones. Las calificaciones oficiales requieren una sesión de gerente.'):blocker||'';
  $('previewNext').hidden=!owner();$('previewNext').textContent=t('Next lesson (owner preview) →','Siguiente lección (vista del dueño) →');
  $('previewNext').disabled=state.busy||!state.course;
  $('proofNext').textContent=owner()?t('Next lesson (preview only) →','Siguiente lección (vista previa) →'):complete(id)?t('Next lesson →','Siguiente lección →'):t('Show next required step →','Mostrar el siguiente paso →');
  $('proofNext').disabled=state.busy||!state.course;
  $('proofStatus').textContent=owner()?t('Preview only — no employee result will be saved.','Solo vista previa — no se guardan resultados.'):blocker||next.message;
  $('lessonKicker').textContent=t('LESSON ','LECCIÓN ')+(STAGES.flatMap(s=>s[1]).indexOf(id)+1)+' / 12';
  updateCounts();
 }

 function updateCounts(){
  for(const [field,label] of [['caseArtifact','caseCount'],['practiceResponse','practiceCount']]){
   const n=$(field).value.trim().length;
   $(label).textContent=n+' / 20 '+t('characters minimum','caracteres mínimos')+(n>=20?t(' — Ready to save',' — Listo para guardar'):'');
  }
 }
 function controls(){renderQuizPage();$('quizLanguage').disabled=state.busy;$('quizSubmit').disabled=!writable()||!state.questions.length;$('labSubmit').disabled=!writable()||!state.lab;$('submitPractice').disabled=!writable();renderGuidance();$('clockInAcademy').disabled=state.busy||state.readOnly||owner()||Boolean(state.budget?.clockedIn)||Boolean(state.budget?.ownerReviewRequired);$('clockOutAcademy').disabled=state.busy||state.readOnly||owner()||!state.budget?.clockedIn;}
 async function loadData(){
  const [data,record]=await Promise.all([call('/api/training/courses/'+COURSE),call('/api/training')]);
  state.course=data.course;state.summary=data.summary;state.user=record.user;state.attempts=record.attempts||[];state.certs=record.certifications||[];state.readOnly=Boolean(data.readOnly||record.readOnly||data.recoveryRequired);
  $('session').textContent=(state.user?.name||'SBC')+' · '+(owner()?t('Owner preview','Vista del dueño'):t('Account Manager','Gerente de cuentas'));
  $('ownerLink').hidden=!owner();renderNav();
 }
 async function refreshBudget(){
  try{state.budget=await call(PREFIX+'/window');state.readOnly=Boolean(state.readOnly||state.budget.readOnly);renderBudget();renderNav();controls();}
  catch(e){state.budget=null;renderNav();controls();$('budgetMessage').textContent=e.message;throw e;}
 }
 function renderBudget(){
  const b=state.budget;if(!b)return;
  $('budgetUsed').textContent=b.trainingMinutes+' / '+b.approvedMinutes+t(' training minutes',' minutos de capacitación');
  $('budgetShifts').textContent=(b.closedShifts||0)+' / '+b.approvedShifts+t(' shifts completed',' turnos completados');
  $('budgetState').textContent=b.ownerReviewRequired?t('Owner review required','Revisión del dueño requerida'):b.clockedIn?t('Official clock running','Reloj oficial activo'):t('Clock stopped','Reloj detenido');
  $('budgetMessage').textContent=owner()?t('Owner preview. Review trainee time and certification from the owner desk.','Vista del dueño. Revise el tiempo y la certificación de cada empleado en su panel.'):b.ownerReviewRequired?t('Training budget reached. Additional assigned training needs the owner’s decision. Worked time remains payable.','Presupuesto agotado. El dueño debe decidir antes de asignar más capacitación. El trabajo realizado sigue siendo pagadero.'):t('720 minutes of core learning + 720 minutes for supervised practice, review and flexibility. ','720 minutos de contenido + 720 para práctica supervisada, revisión y flexibilidad. ')+b.minutesRemaining+t(' minutes remain. Only the official training clock counts.',' minutos restantes. Solo cuenta el reloj oficial.');
  document.querySelector('.budget').classList.toggle('review',Boolean(b.ownerReviewRequired));
 }
 function title(m){return state.lang==='es'?m.translations.es.title:m.title;}
 function renderNav(){
  const nav=$('stageNav');nav.replaceChildren();let done=0;
  STAGES.forEach((s,i)=>{const b=document.createElement('button'),finished=s[1].every(complete);done+=s[1].filter(complete).length;b.type='button';b.disabled=!unlocked(i)||state.busy;b.className=stage(state.moduleId)===i?'active':'';b.setAttribute('aria-current',stage(state.moduleId)===i?'step':'false');const badge=document.createElement('span');badge.className='step-num';badge.textContent=finished?'✓':String(i+1).padStart(2,'0');const copy=document.createElement('span');copy.className='step-copy';const label=document.createElement('b');label.textContent=s[0][state.lang==='es'?1:0];const small=document.createElement('small');small.textContent=finished?t('Complete · review','Completo · revisar'):unlocked(i)?t('Learn and prove competence','Aprenda y demuestre competencia'):t('Previous stage required','Requiere la etapa anterior');copy.append(label,small);b.append(badge,copy);b.onclick=()=>select(s[1].find(id=>!complete(id))||s[1][0]);nav.append(b);});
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
  for(const id of STAGES[stage(state.moduleId)][1]){const m=state.course?.modules.find(m=>m.id===id);if(!m)continue;const b=document.createElement('button');b.type='button';b.textContent=(complete(id)?'✓ ':'')+title(m);b.setAttribute('aria-current',String(id===state.moduleId));b.disabled=!moduleUnlocked(id)||state.busy;b.onclick=()=>select(id);modules.append(b);}
 }
 function scenes(){const m=mod(),x=localized(m);return state.lang==='es'?[x.scenario,x.learn[0],x.learn[3],x.script]:[m.academyMedia.scenario,m.lesson.learn[0],m.lesson.learn[3],m.academyMedia.script];}
 function stopVoice(){state.speaking=false;state.paused=false;state.voice=null;try{window.speechSynthesis?.cancel()}catch(_){}$('playScene').textContent=t('▶ Narrate','▶ Narrar');$('pauseVoice').textContent=t('Pause','Pausar');}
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
 function narrate(){
  if(state.speaking){stopVoice();return;}
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance){$('voiceStatus').textContent=t('Narration is unavailable. The full written lesson remains available.','La narración no está disponible. Puede leer la lección completa.');return;}
  stopVoice();state.speaking=true;const id=state.moduleId,lang=state.lang;
  function next(){if(!state.speaking||state.moduleId!==id||state.lang!==lang)return;const u=new SpeechSynthesisUtterance(scenes()[state.scene]);const v=chooseVoice(speechSynthesis.getVoices(),lang,null);u.lang=lang==='es'?'es-ES':'en-US';if(v)u.voice=v;u.rate=Number($('voiceRate').value)||.95;state.voice=u;$('playScene').textContent=t('Stop narration','Detener narración');$('voiceStatus').textContent=t('Narrating scene ','Narrando escena ')+(state.scene+1)+' / 4';u.onend=()=>{if(state.voice!==u||!state.speaking)return;if(state.scene<3){state.scene++;renderScene();next();}else stopVoice();};u.onerror=()=>{if(state.voice===u){stopVoice();$('voiceStatus').textContent=t('Voice could not play. Read the written transcript.','No se pudo reproducir la voz. Lea la transcripción.');}};speechSynthesis.speak(u);}
  next();
 }
 function renderDeepReference(m){
  const box=$('academyDeepReference'),input=$('academyDeepSearch'),host=$('academyDeepResults');if(!box||!input||!host)return;
  $('academyDeepSummary').textContent=t('Study guide · required company knowledge','Guía de estudio · conocimiento obligatorio de SBC');
  $('academyDeepLabel').textContent=t('Search the SBC playbook','Buscar en la guía de SBC');
  input.placeholder=t('Search pricing, hosting, calls, payments…','Buscar precios, alojamiento, llamadas, pagos…');input.value='';
  const render=()=>{const query=input.value.trim().toLocaleLowerCase(),modules=query?state.course.modules:[m];host.replaceChildren();let count=0;for(const item of modules){const data=localized(item),points=state.lang==='es'?data.deepDive:item.lesson?.deepDive;const found=(points||[]).filter(point=>!query||(title(item)+' '+point).toLocaleLowerCase().includes(query));if(!found.length)continue;const heading=document.createElement('h3');heading.textContent=title(item);const list=document.createElement('ul');for(const point of found){const li=document.createElement('li');li.textContent=point;list.append(li);count++;}host.append(heading,list);}if(!count)host.textContent=t('No matching study notes. Try a different term or ask the owner.','No hay notas coincidentes. Pruebe otra palabra o consulte al dueño.');};input.oninput=render;render();
 }
 function renderLesson(){const m=mod();if(!m)return;const x=localized(m),es=state.lang==='es';$('lessonKicker').textContent=t('STAGE ','ETAPA ')+(stage(m.id)+1)+' / 8 · '+m.minutes+t(' core minutes',' minutos');$('lessonTitle').textContent=title(m);$('lessonObjective').textContent=es?x.objective:m.description;$('scenario').textContent=es?x.scenario:m.academyMedia.scenario;$('sampleScript').textContent='“'+(es?x.script:m.academyMedia.script)+'”';$('redFlags').textContent=es?x.redFlags:m.academyMedia.redFlags;$('practicePrompt').textContent=es?x.practice:m.lesson.practice.prompt;const list=document.createElement('ul');for(const point of es?x.learn:m.lesson.learn){const li=document.createElement('li');li.textContent=point;list.append(li);}$('learnPoints').replaceChildren(list);renderDeepReference(m);renderScene();window.SBC_ACADEMY_VIDEO?.render(m.id,state.lang);window.SBC_AM_EXPERT_CLASSROOM?.render($('academyExpertClassroom'),m.id,state.lang,()=>$('goProve').click());}
 function fieldset(q,i,prefix){const field=document.createElement('fieldset');field.className=prefix==='lab'?'lab-field':'quiz-item';const legend=document.createElement('legend');legend.textContent=(i+1)+'. '+(q.label||q.prompt);field.append(legend);for(const [j,choice] of (q.options||q.choices).entries()){const l=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');input.type='radio';input.name=prefix+'-'+(q.id||i);input.value=String(j);input.required=true;text.textContent=choice;l.append(input,text);field.append(l);}return field;}
 const quizLanguage=()=>$('quizLanguage').value==='auto'?state.lang:$('quizLanguage').value;
 $('quizLanguage').onchange=async()=>{if(state.busy)return;const response=$('practiceResponse').value,artifact=$('caseArtifact').value;await select(state.moduleId);$('practiceResponse').value=response;$('caseArtifact').value=artifact;};
 function renderQuizPage(){
  const fields=Array.from($('quizQuestions').querySelectorAll('fieldset')),count=fields.length;
  state.quizPage=Math.max(0,Math.min(state.quizPage,Math.max(0,count-1)));
  fields.forEach((f,i)=>f.hidden=i!==state.quizPage);
  const last=state.quizPage>=count-1,answered=Boolean(fields[state.quizPage]?.querySelector('input:checked'));
  $('quizQuestionProgress').textContent=count?t('Question ','Pregunta ')+(state.quizPage+1)+' / '+count:'';
  $('quizPrevQuestion').hidden=state.quizPage===0;$('quizPrevQuestion').disabled=state.busy;
  $('quizNextQuestion').hidden=last;$('quizNextQuestion').disabled=state.busy||!answered;
  $('quizPrevQuestion').textContent=t('Previous question','Pregunta anterior');$('quizNextQuestion').textContent=t('Next question →','Siguiente pregunta →');$('quizSubmit').hidden=!last;
 }
 function renderQuestions(){const host=$('quizQuestions');host.replaceChildren();state.questions.forEach((q,i)=>host.append(fieldset(q,i,'quiz')));renderQuizPage();controls();}
 $('quizQuestions').addEventListener('change',renderQuizPage);
 $('quizPrevQuestion').onclick=()=>{if(state.busy)return;state.quizPage--;renderQuizPage();};
 $('quizNextQuestion').onclick=()=>{if($('quizNextQuestion').disabled)return;state.quizPage++;renderQuizPage();$('quizQuestions').querySelector('fieldset:not([hidden]) input')?.focus();};
 $('reviewLesson').onclick=()=>{showTab('Lesson');$('lessonTitle').scrollIntoView?.({block:'start'});};
 function renderLab(){if(!state.lab)return;$('labTitle').textContent=state.lab.title;$('artifactPrompt').textContent=state.lab.artifactPrompt;const host=$('labFields');host.replaceChildren();state.lab.fields.forEach((f,i)=>host.append(fieldset(f,i,'lab')));$('dialogueArena').hidden=!['am-08','am-12'].includes(state.moduleId);renderDialogue();controls();}
 function renderDialogue(){if(!state.nodes)return;const node=state.nodes[state.node],host=$('dialogueChoices');host.replaceChildren();$('dialoguePrompt').textContent=node?.prompt||t('Conversation finished. Submit your work sample for server feedback.','Conversación terminada. Presente el trabajo para recibir comentarios.');if(node)node.choices.forEach((c,i)=>{const b=document.createElement('button');b.type='button';b.textContent=c.label;b.onclick=()=>{state.path.push(i);state.node=c.next;renderDialogue();};host.append(b);});}
 async function select(id){
  if(state.busy)return;if(!moduleUnlocked(id)){notice(t('Finish the previous stage first.','Complete primero la etapa anterior.'),true);return;}
  stopVoice();state.moduleId=id;state.scene=0;state.quizPage=0;state.proofReview=null;state.questions=[];state.lab=null;state.path=[];state.node='start';
  $('quizFeedback').textContent='';$('labFeedback').textContent='';$('practiceStatus').textContent='';$('practiceResponse').value=latest(id,'sbc_am_roleplay_for_owner_review')?.response||'';$('caseArtifact').value=latest(id,'sbc_am_work_sample')?.response||'';
  renderNav();renderLesson();$('quizQuestions').replaceChildren();$('labFields').replaceChildren();controls();
  try{const [q,l]=await Promise.all([call(PREFIX+'/quiz/'+id+'?lang='+quizLanguage()),call(PREFIX+'/lab/'+id+'?lang='+quizLanguage())]);if(state.moduleId!==id)return;state.questions=q.questions;state.lab=l.lab;state.nodes=l.dialogue;renderQuestions();renderLab();notice(state.readOnly?t('View-only recovery mode. Scores and evidence cannot be saved.','Modo de recuperación: solo lectura. No se guardan evaluaciones.'):t('Training record connected. Use fictional information throughout.','Registro conectado. Use solo información ficticia.'));}catch(e){notice(e.message,true);}
 }
  function openNextProof(){const id=state.proofReview||(!sampled(state.moduleId)?'proofSample':!practiced(state.moduleId)?'proofRoleplay':'proofQuiz');for(const name of ['proofSample','proofRoleplay','proofQuiz']){$(name).open=name===id;$(name).hidden=!owner()&&name!==id;}$(id).scrollIntoView?.({block:'nearest'});}
  function showTab(tab){const mode=tab==='Lesson'?'Lesson':'Knowledge';state.tab=mode;$('panelLesson').hidden=mode!=='Lesson';$('proofPanel').hidden=mode!=='Knowledge';for(const name of ['Lesson','Knowledge']){const selected=name===mode;$('tab'+name).setAttribute('aria-selected',String(selected));$('tab'+name).tabIndex=selected?0:-1;}if(mode==='Knowledge'){window.SBC_AM_EXPERT_CLASSROOM?.stop($('academyExpertClassroom'));stopVoice();try{$('academyRecording').pause();$('academyAudioRecording').pause();}catch(_){}openNextProof();}renderGuidance();}
 async function finishIfReady(id){if(!knowledge(id)||!practiced(id)||!sampled(id))return;await call('/api/training/progress',{method:'POST',body:{courseId:COURSE,moduleId:id,status:'completed',evidence:'Academy 360: server-scored knowledge and structured fictional work sample passed, and an original practice case note was submitted. Owner observation and certification remain separate.'}});await loadData();renderNav();notice(t('Lesson evidence saved. Continue to the next lesson.','Evidencia guardada. Continúe con la siguiente lección.'));}
 async function submit(action){if(!writable())return;state.busy=true;controls();try{await action();}catch(e){notice(e.message,true);}finally{state.busy=false;renderNav();await refreshBudget().catch(()=>{});controls();}}
 $('quiz').onsubmit=e=>{e.preventDefault();const id=state.moduleId;submit(async()=>{const answers=state.questions.map(q=>Number(document.querySelector('input[name="quiz-'+q.id+'"]:checked')?.value??NaN));if(answers.some(n=>!Number.isInteger(n)))throw Error(t('Answer every question.','Responda todas las preguntas.'));const r=await call(PREFIX+'/quiz/'+id,{method:'POST',body:{answers,lang:quizLanguage()}});$('quizFeedback').className='feedback '+(r.passed?'good':'bad');$('quizFeedback').textContent=(r.passed?t('PASS','APROBADO'):t('RETRY','REPETIR'))+' · '+r.score+'%\n'+r.details.map((d,i)=>(i+1)+'. '+d.rationale).join('\n');await loadData();await finishIfReady(id);});};
 $('labForm').onsubmit=e=>{e.preventDefault();const id=state.moduleId;submit(async()=>{const decisions=Object.fromEntries(state.lab.fields.map(f=>[f.id,Number(document.querySelector('input[name="lab-'+f.id+'"]:checked')?.value??NaN)]));if(Object.values(decisions).some(n=>!Number.isInteger(n)))throw Error(t('Make every work-sample decision.','Responda cada decisión.'));const r=await call(PREFIX+'/lab/'+id,{method:'POST',body:{decisions,artifact:$('caseArtifact').value,lang:quizLanguage(),dialogue:state.path}});$('labFeedback').className='feedback '+(r.passed?'good':'bad');$('labFeedback').textContent=(r.passed?t('PASS','APROBADO'):t('RETRY','REPETIR'))+' · '+r.score+'%\n'+r.feedback.map(f=>(f.correct?'✓ ':'• ')+f.feedback).join('\n')+(r.dialogue?'\n'+t('Conversation: ','Conversación: ')+r.dialogue.score+'%\n'+r.dialogue.feedback.map(f=>f.message).join('\n'):'')+(r.critical.length?'\n'+t('Critical boundary failed.','Falla de límite crítico.'):'');await loadData();await finishIfReady(id);state.proofReview=r.passed?'proofSample':null;openNextProof();});};
 $('submitPractice').onclick=()=>{const id=state.moduleId;if($('practiceResponse').value.trim().length<20){$('practiceStatus').textContent=t('Write at least 20 characters of original fictional case notes before submitting.','Escriba al menos 20 caracteres originales de su caso ficticio antes de enviar.');return;}submit(async()=>{await call(PREFIX+'/roleplay/'+id,{method:'POST',body:{response:$('practiceResponse').value}});$('practiceStatus').textContent=t('Case note saved for owner review.','Nota guardada para la revisión del dueño.');await loadData();await finishIfReady(id);state.proofReview='proofRoleplay';openNextProof();});};
  for(const tab of ['Lesson','Knowledge']){$('tab'+tab).onclick=()=>showTab(tab);$('tab'+tab).onkeydown=e=>{const names=['Lesson','Knowledge'];if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const i=names.indexOf(state.tab),n=e.key==='Home'?0:e.key==='End'?1:(i+1)%2;showTab(names[n]);$('tab'+names[n]).focus();}};}
  $('goProve').onclick=()=>{showTab('Knowledge');$('proofPanel').scrollIntoView?.({block:'start',behavior:'smooth'});};$('dialogueReset').onclick=()=>{state.path=[];state.node='start';renderDialogue();};
 function nextLesson(){if(!owner()&&guidedDue()){openGuided();return;}const order=STAGES.flatMap(s=>s[1]),i=order.indexOf(state.moduleId),id=order[i+1];if(!owner()&&!complete(state.moduleId)){const next=nextMissingStep();showTab(next.tab);notice(next.message,true);return;}if(id&&unlocked(stage(id))){select(id).then(()=>{showTab('Lesson');$('lessonTitle').scrollIntoView?.({block:'start',behavior:'smooth'});});}else notice(t('Finish this stage or arrange owner capstone review.','Complete esta etapa o coordine la revisión del dueño.'));}
 $('nextLesson').onclick=nextLesson;$('previewNext').onclick=nextLesson;
 $('proofNext').onclick=()=>{if(owner()){nextLesson();return;}if(complete(state.moduleId))nextLesson();else followNext();};
 for(const id of ['caseArtifact','practiceResponse'])$(id).addEventListener('input',updateCounts);
 for(const id of ['proofSample','proofRoleplay','proofQuiz'])$(id).addEventListener('toggle',()=>{if($(id).open)for(const other of ['proofSample','proofRoleplay','proofQuiz'])if(other!==id)$(other).open=false;});
 function followNext(){if(owner()){nextLesson();return;}if(guidedDue()&&complete(state.moduleId)){openGuided();return;}if(state.tab==='Lesson'){showTab('Knowledge');$('proofPanel').scrollIntoView?.({block:'start',behavior:'smooth'});return;}const blocker=gradingBlocker();if(blocker){notice(blocker,true);$('clockInAcademy').focus();return;}const step=nextMissingStep();if(complete(state.moduleId)){nextLesson();return;}showTab(step.tab);$('proofPanel').scrollIntoView?.({block:'start',behavior:'smooth'});notice(step.message);}
 $('academyNextAction').onclick=followNext;
 $('labContinue').onclick=()=>{if(state.busy||!sampled(state.moduleId))return;state.proofReview=null;openNextProof();renderGuidance();};
 $('practiceContinue').onclick=()=>{if(state.busy||!practiced(state.moduleId))return;state.proofReview=null;openNextProof();renderGuidance();};
 $('classroomReference').onclick=()=>{const d=$('academyResourceLibrary');d.open=!d.open;if(d.open){d.scrollIntoView?.({block:'start',behavior:'smooth'});d.querySelector('summary')?.focus();}};
 $('academyResourceLibrary').addEventListener('toggle',()=>$('classroomReference').setAttribute('aria-expanded',String($('academyResourceLibrary').open)));
 function askTrainer(cert=false){const msg=cert?t('All lesson evidence is recorded. Ask your owner in Messaging 360 to schedule your observed capstone and certification review. Nothing has been sent automatically.','Solicite al dueño la revisión final en Mensajería 360. No se ha enviado nada automáticamente.'):t('Ask your trainer in Messaging 360.','Consulte a su entrenador en Mensajería 360.');$('classroomHelpStatus').textContent=msg;notice(msg);try{if(window.parent!==window&&window.parent.SBCConnect360?.open){window.parent.SBCConnect360.open();return;}}catch(_){}window.location.href='/sbc-account-manager-v1.html?classroomHelp=1';}
 $('classroomHelp').onclick=()=>askTrainer();$('requestOwnerCertification').onclick=()=>askTrainer(true);
 $('continueLesson').onclick=()=>{const id=STAGES.flatMap(s=>s[1]).find(id=>!complete(id));if(id&&id!==state.moduleId){select(id).then(()=>{showTab('Lesson');renderGuidance();});}else followNext();};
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
 const expertCopy={en:'Optional review material. Original English videos; playback and timing pending review. No certification credit. Watch the indicated 30 seconds, then explain how SBC would apply the skill ethically. Never mislead, pressure or promise guaranteed results.',es:'Material opcional. Vídeos originales en inglés; reproducción y tiempos pendientes de revisión. Sin crédito de certificación. Vea los 30 segundos indicados y explique cómo aplicar la habilidad con ética. Sin engaños, presión ni garantías de resultados.',fil:'Opsyonal na materyal. Orihinal na video sa English; kailangan pang suriin ang playback at oras. Hindi ito nagbibigay ng sertipikasyon. Panoorin ang tinukoy na 30 segundo at ipaliwanag kung paano gagamitin ng SBC ang kasanayan nang tapat. Huwag manlinlang, mamilit o mangako ng garantisadong resulta.'};
 function renderExpertStudy(){
  const lang=$('expertLanguage').value; $('expertNotice').textContent=expertCopy[lang]||expertCopy.en;
  const list=$('expertList');list.replaceChildren();if(!expertStudy)return;
  for(const c of expertStudy.clips){if(!/^[A-Za-z0-9_-]{11}$/.test(c.video)||!Number.isSafeInteger(c.start)||c.start<0||c.end-c.start!==30)continue;
   const li=document.createElement('li'),a=document.createElement('a');a.href='https://www.youtube.com/watch?v='+c.video+'&t='+c.start+'s';a.target='_blank';a.rel='noopener noreferrer';a.textContent=(c.title[lang]||c.title.en)+' — '+c.creator+' · '+c.start+'–'+c.end+'s';li.append(a);if(c.sbcPractice){const note=document.createElement('p');note.className='expert-practice';note.textContent=c.sbcPractice[lang]||c.sbcPractice.en;li.append(note);}list.append(li);
  }
 }
 $('expertLanguage').onchange=renderExpertStudy;
 $('expertLoad').onclick=async()=>{const b=$('expertLoad');b.disabled=true;expertStudy=null;renderExpertStudy();$('expertStatus').textContent='';try{const r=await call(PREFIX+'/window?expert=1');if(!Array.isArray(r.expertStudy?.clips))throw Error('EXPERT_CATALOG_UNAVAILABLE');expertStudy=r.expertStudy;renderExpertStudy();$('expertStatus').textContent=expertStudy.clips.length+' clips · review pending / revisión pendiente / kailangan pang suriin';}catch(e){$('expertStatus').textContent=e.message;}finally{b.disabled=false;}};
 $('budgetRefresh').onclick=()=>refreshBudget().catch(e=>notice(e.message,true));
 $('clockInAcademy').onclick=()=>{if(state.busy||state.readOnly||owner())return;state.busy=true;controls();(async()=>{try{const c=await call('/api/v9/time/status');if(c.open&&c.open.mode!=='training')throw Error(t('End your other official shift before training.','Termine el otro turno antes de capacitarse.'));if(!c.open)await call('/api/v9/time/clock',{method:'POST',body:{action:'in',mode:'training'}});await call(PREFIX+'/window/start',{method:'POST',body:{}});notice(t('Official training clock started.','Reloj oficial de capacitación iniciado.'));}catch(e){notice(e.message,true);}finally{state.busy=false;await refreshBudget().catch(()=>{});controls();}})();};
 $('clockOutAcademy').onclick=()=>{if(state.busy||state.readOnly||owner())return;state.busy=true;controls();(async()=>{try{await call('/api/v9/time/clock',{method:'POST',body:{action:'out'}});notice(t('Official clock-out recorded.','Salida registrada en el reloj oficial.'));}catch(e){notice(e.message,true);}finally{state.busy=false;await refreshBudget().catch(()=>{});controls();}})();};
 window.addEventListener('pagehide',stopVoice);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopVoice();});
 let poll;window.addEventListener('pagehide',()=>clearInterval(poll));
 (async()=>{try{await loadData();await refreshBudget();state.moduleId=order.find(id=>!complete(id))||order.at(-1);await select(state.moduleId);if(!owner()&&order.every(complete))showTab('Knowledge');poll=setInterval(()=>{if(!document.hidden&&!state.busy)refreshBudget().catch(()=>{});},30000);}catch(e){notice(e.message,true);controls();}})();
})();
