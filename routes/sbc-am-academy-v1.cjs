'use strict';
const TRAINING=require('../enterprise/training-system-v2.js');
const ACADEMY=require('../enterprise/sbc-am-academy-v1.cjs');
const GATES=require('../enterprise/sbc-am-academy-gates-v1.cjs');
const BUDGET=require('../enterprise/sbc-am-training-budget-v1.cjs');
const PRACTICE=require('../enterprise/sbc-am-practice-v2.cjs');
const DIALOGUE=require('../enterprise/sbc-am-dialogue-v2.cjs');
const EXPERT_STUDY=Object.freeze({"optional":true,"playbackVerified":false,"clips":[{"id":"expert-01","creator":"Pavle","video":"GCChOuvd7Sg","start":293,"end":323,"title":{"en":"Target one industry","es":"Segmentación por industria","fil":"Pumili ng isang industriya"}},{"id":"expert-02","creator":"Kai Stone","video":"tU52nLIUz8Y","start":110,"end":140,"title":{"en":"Prepare a credible preview","es":"Prepara una muestra real","fil":"Maghanda ng totoong preview"}},{"id":"expert-03","creator":"Pavle","video":"GCChOuvd7Sg","start":95,"end":125,"title":{"en":"Avoid robotic pitches","es":"Evita el discurso robótico","fil":"Iwasan ang mekanikal na pagbebenta"}},{"id":"expert-04","creator":"Pavle","video":"GCChOuvd7Sg","start":127,"end":157,"title":{"en":"Pattern interruption, without deception","es":"Rompe el patrón sin engañar","fil":"Baguhin ang daloy nang walang panlilinlang"}},{"id":"expert-05","creator":"Kai Stone","video":"tU52nLIUz8Y","start":207,"end":237,"title":{"en":"Ask why, without judgment","es":"Pregunta sin juzgar","fil":"Magtanong nang walang panghuhusga"}},{"id":"expert-06","creator":"Pavle","video":"GCChOuvd7Sg","start":584,"end":614,"title":{"en":"Tonality and pacing","es":"Tono y ritmo","fil":"Tono at bilis ng pagsasalita"}},{"id":"expert-07","creator":"Pavle","video":"GCChOuvd7Sg","start":648,"end":678,"title":{"en":"Follow the conversation","es":"Sigue la conversación","fil":"Sundan ang daloy ng usapan"}},{"id":"expert-08","creator":"Pavle","video":"GCChOuvd7Sg","start":535,"end":565,"title":{"en":"Rapport before a pitch","es":"Conexión auténtica","fil":"Bumuo muna ng tiwala"}},{"id":"expert-09","creator":"Pavle","video":"GCChOuvd7Sg","start":312,"end":342,"title":{"en":"Sell the customer outcome","es":"Vende el resultado","fil":"Ipaliwanag ang pakinabang sa customer"}},{"id":"expert-10","creator":"Kai Stone","video":"tU52nLIUz8Y","start":369,"end":399,"title":{"en":"Make digital discovery tangible","es":"Haz tangible la búsqueda","fil":"Ipakita kung paano mahahanap ang negosyo online"}},{"id":"expert-11","creator":"Pavle","video":"GCChOuvd7Sg","start":494,"end":524,"title":{"en":"Keep the offer simple","es":"Simplifica la oferta","fil":"Panatilihing simple ang alok"}},{"id":"expert-12","creator":"Pavle","video":"6Neolinn5JY","start":1267,"end":1297,"title":{"en":"Respect an existing vendor","es":"Respeta al proveedor actual","fil":"Igalang ang kasalukuyang provider"}},{"id":"expert-13","creator":"Pavle","video":"6Neolinn5JY","start":1332,"end":1362,"title":{"en":"End a declined call cleanly","es":"Cierra bien una negativa","fil":"Tapusin nang maayos ang tinanggihang tawag"}},{"id":"expert-14","creator":"Pavle","video":"pO4JFFfJ1PU","start":81,"end":111,"title":{"en":"Recognize a customer who does not want growth","es":"Reconoce cuando no busca crecer","fil":"Kilalanin kung ayaw munang lumago ng customer"}},{"id":"expert-15","creator":"Pavle","video":"GCChOuvd7Sg","start":696,"end":726,"title":{"en":"Book during the conversation","es":"Agenda en la llamada","fil":"Mag-iskedyul habang nag-uusap"}},{"id":"expert-16","creator":"Kai Stone","video":"tU52nLIUz8Y","start":449,"end":479,"title":{"en":"Confirm the time zone","es":"Confirma zona horaria","fil":"Kumpirmahin ang time zone"}},{"id":"expert-17","creator":"Pavle","video":"GCChOuvd7Sg","start":760,"end":790,"title":{"en":"Make the meeting worth attending","es":"Una reunión con valor","fil":"Gawing kapaki-pakinabang ang meeting"}},{"id":"expert-18","creator":"Pavle","video":"GCChOuvd7Sg","start":920,"end":950,"title":{"en":"Follow up responsibly","es":"Seguimiento responsable","fil":"Mag-follow up nang responsable"}},{"id":"expert-19","creator":"Pavle","video":"GCChOuvd7Sg","start":853,"end":883,"title":{"en":"Plan meaningful reminders","es":"Recordatorios útiles","fil":"Magplano ng kapaki-pakinabang na paalala"}},{"id":"expert-20","creator":"Pavle","video":"pO4JFFfJ1PU","start":129,"end":159,"title":{"en":"Adapt to the owner’s schedule","es":"Adapta el horario","fil":"Iangkop ang oras sa iskedyul ng may-ari"}},{"id":"expert-21","creator":"Kai Stone","video":"VdYcvH5mxts","start":113,"end":143,"title":{"en":"Start with shared understanding","es":"Comprensión compartida","fil":"Magsimula sa magkaparehong pag-unawa"}},{"id":"expert-22","creator":"Kai Stone","video":"VdYcvH5mxts","start":254,"end":284,"title":{"en":"Listen for pain","es":"Escucha el problema","fil":"Makinig sa suliranin"}},{"id":"expert-23","creator":"Kai Stone","video":"VdYcvH5mxts","start":334,"end":364,"title":{"en":"Rebuild trust after a bad vendor","es":"Recupera la confianza","fil":"Ibalik ang tiwala matapos ang masamang karanasan"}},{"id":"expert-24","creator":"Kai Stone","video":"VdYcvH5mxts","start":397,"end":427,"title":{"en":"Check the customer’s online presence","es":"Verifica presencia digital","fil":"Suriin ang online presence ng customer"}},{"id":"expert-25","creator":"Kai Stone","video":"3LaBm5rpqTc","start":188,"end":218,"title":{"en":"Focus discovery on the stated problem","es":"Enfoca el problema declarado","fil":"Ituon ang tanong sa inilahad na problema"}},{"id":"expert-26","creator":"Kai Stone","video":"3LaBm5rpqTc","start":374,"end":404,"title":{"en":"Recover from an awkward silence","es":"Recupera un silencio incómodo","fil":"Ipagpatuloy nang maayos ang usapan matapos ang katahimikan"}},{"id":"expert-27","creator":"Kai Stone","video":"cttk5Hpq_N0","start":256,"end":286,"title":{"en":"Do not replace a good website unnecessarily","es":"No reemplaces una buena web","fil":"Huwag palitan ang magandang website kung hindi kailangan"}},{"id":"expert-28","creator":"Kai Stone","video":"cttk5Hpq_N0","start":341,"end":371,"title":{"en":"Let customers identify improvements","es":"El cliente identifica mejoras","fil":"Hayaang tukuyin ng customer ang nais na pagbabago"}},{"id":"expert-29","creator":"Kai Stone","video":"GIh3xhQn0DI","start":455,"end":485,"title":{"en":"Visualize their future site","es":"Visualiza su futura web","fil":"Ipakita ang posibleng website"}},{"id":"expert-30","creator":"Kai Stone","video":"tU52nLIUz8Y","start":77,"end":107,"title":{"en":"Use templates as starting points","es":"Plantillas como inicio","fil":"Gamitin ang template bilang panimula"}},{"id":"expert-31","creator":"Kai Stone","video":"3LaBm5rpqTc","start":755,"end":785,"title":{"en":"Demonstrate a concrete improvement","es":"Demuestra una mejora concreta","fil":"I-demo ang isang tiyak na pagpapabuti"}},{"id":"expert-32","creator":"Kai Stone","video":"GIh3xhQn0DI","start":1024,"end":1054,"title":{"en":"Explain ownership and cancellation","es":"Propiedad y cancelación","fil":"Ipaliwanag ang pagmamay-ari at pagkansela"}},{"id":"expert-33","creator":"Kai Stone","video":"cttk5Hpq_N0","start":398,"end":428,"title":{"en":"Recommend the right tier","es":"Recomienda el nivel adecuado","fil":"Irekomenda ang angkop na package"}},{"id":"expert-34","creator":"Kai Stone","video":"GIh3xhQn0DI","start":740,"end":770,"title":{"en":"Set honest expectations","es":"Expectativas honestas","fil":"Magtakda ng makatotohanang inaasahan"}},{"id":"expert-35","creator":"Kai Stone","video":"tU52nLIUz8Y","start":320,"end":350,"title":{"en":"Address skepticism with examples","es":"Escepticismo con ejemplos","fil":"Sagutin ang pag-aalinlangan gamit ang halimbawa"}},{"id":"expert-36","creator":"Kai Stone","video":"VdYcvH5mxts","start":461,"end":491,"title":{"en":"Explain next steps without assuming consent","es":"Siguientes pasos sin asumir permiso","fil":"Ipaliwanag ang susunod na hakbang nang hindi ipinapalagay ang pahintulot"}},{"id":"expert-37","creator":"Kai Stone","video":"GIh3xhQn0DI","start":930,"end":960,"title":{"en":"Handle send me an email","es":"Envíame un correo","fil":"Tumugon sa hiling na mag-email"}},{"id":"expert-38","creator":"Kai Stone","video":"GIh3xhQn0DI","start":1329,"end":1359,"title":{"en":"Secure payment and next step","es":"Pago seguro","fil":"Ligtas na pagbabayad at susunod na hakbang"}},{"id":"expert-39","creator":"Kai Stone","video":"VdYcvH5mxts","start":218,"end":248,"title":{"en":"Make space for customer questions","es":"Deja espacio para preguntas","fil":"Magbigay ng oras para sa tanong ng customer"}},{"id":"expert-40","creator":"Kai Stone","video":"GIh3xhQn0DI","start":819,"end":849,"title":{"en":"Offer relevant add-ons","es":"Complementos pertinentes","fil":"Mag-alok ng kapaki-pakinabang na karagdagang serbisyo"}},{"id":"expert-41","creator":"Kai Stone","video":"GIh3xhQn0DI","start":1420,"end":1450,"title":{"en":"Handoff after payment","es":"Entrega tras el pago","fil":"Maayos na handoff pagkatapos ng bayad"}},{"id":"expert-42","creator":"Kai Stone","video":"cttk5Hpq_N0","start":461,"end":491,"title":{"en":"Build a sustainable service relationship","es":"Relación sostenible","fil":"Bumuo ng pangmatagalang ugnayan sa customer"}},{"id":"expert-43","creator":"Kai Stone","video":"cttk5Hpq_N0","start":425,"end":455,"title":{"en":"Build the foundation first","es":"Construye los fundamentos","fil":"Unahin ang matibay na pundasyon"}},{"id":"expert-44","creator":"Pavle","video":"pO4JFFfJ1PU","start":1728,"end":1758,"title":{"en":"Accurate disposition prevents unwanted follow-up","es":"Registra resultados con exactitud","fil":"Itala nang tama ang resulta upang maiwasan ang hindi gustong follow-up"}},{"id":"expert-45","creator":"Pavle","video":"6Neolinn5JY","start":1320,"end":1350,"title":{"en":"Capstone: rejection and reset","es":"Práctica final: negativa","fil":"Panghuling pagsasanay: pagtanggi at muling paghahanda"}},{"id":"expert-46","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":65,"end":95,"title":{"en":"Customer-first recommendations","es":"Recomendaciones centradas en el cliente","fil":"Unahin ang pangangailangan ng customer"}},{"id":"expert-47","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":114,"end":144,"title":{"en":"Remove unnecessary services","es":"Elimina servicios innecesarios","fil":"Alisin ang hindi kailangang serbisyo"}},{"id":"expert-48","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":226,"end":256,"title":{"en":"Show the customer’s future workflow","es":"Muestra el flujo de trabajo futuro","fil":"Ipakita ang magiging proseso"}},{"id":"expert-49","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":322,"end":352,"title":{"en":"Budget prioritization","es":"Prioriza según el presupuesto","fil":"Unahin ayon sa budget"}},{"id":"expert-50","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":401,"end":431,"title":{"en":"Practice through repetition","es":"Practica mediante repetición","fil":"Magsanay nang paulit-ulit"}},{"id":"expert-51","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":431,"end":461,"title":{"en":"Trusted advisor for web services","es":"Asesor de confianza en servicios web","fil":"Mapagkakatiwalaang tagapayo sa website"}},{"id":"expert-52","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":181,"end":211,"title":{"en":"Qualified market research","es":"Investigación de mercado calificada","fil":"Kwalipikadong pagsasaliksik ng merkado"}},{"id":"expert-53","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":425,"end":455,"title":{"en":"Research before designing","es":"Investiga antes de diseñar","fil":"Magsaliksik bago magdisenyo"}},{"id":"expert-54","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":567,"end":597,"title":{"en":"Personalized sample-based outreach","es":"Contacto personalizado con muestra","fil":"Personal na paglapit gamit ang sample"}},{"id":"expert-55","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":1049,"end":1079,"title":{"en":"Storyboard and consistency","es":"Guion visual y coherencia","fil":"Storyboard at pagkakapare-pareho"}},{"id":"expert-56","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":1295,"end":1325,"title":{"en":"Manage revision risk","es":"Gestiona el riesgo de revisiones","fil":"Pamahalaan ang panganib ng rebisyon"}},{"id":"expert-57","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":1562,"end":1592,"title":{"en":"Understand true production economics","es":"Comprende los costes reales","fil":"Unawain ang tunay na gastos sa produksyon"}}]});
const PREFIX='/api/sbc/academy-am/v1';
const clone=v=>JSON.parse(JSON.stringify(v));
function fail(code,status=422){throw Object.assign(Error(code),{status});}
function error(res,e){const code=String(e?.message||'ACADEMY_ERROR').slice(0,120);return res.status(e?.status||(/RECOVERY|WRITER|READ_ONLY/.test(code)?423:400)).json({ok:false,error:code});}
function register(app,{auth,getDb,tenantForRead,writer,isReadOnly,save,getProfile}={}){
 if(!app||[auth,getDb,tenantForRead,writer,isReadOnly,save].some(f=>typeof f!=='function'))throw Error('ACADEMY_ROUTE_DEPENDENCIES_REQUIRED');
 // Serialize writes; detached training state prevents a failed save granting access.
 function context(req,write=false){
  const user=req.user,db=getDb(),tenant=Number(tenantForRead(req));
  if(!user||user.active===false||!['owner','account_manager'].includes(user.role))fail('ACADEMY_ROLE_DENIED',403);
  if(!Number.isSafeInteger(tenant)||tenant<1)fail('TENANT_CONTEXT_REQUIRED',403);
  if(user.tenantId!=null&&Number(user.tenantId)!==tenant)fail('ACADEMY_TENANT_DENIED',403);
  if(!db||!Array.isArray(db.users))fail('ACADEMY_DB_UNAVAILABLE',503);
  if(!db.users.some(u=>String(u.id)===String(user.id)&&u.active!==false&&u.role===user.role&&Number(u.tenantId??tenant)===tenant))fail('ACADEMY_SESSION_NOT_FOUND',403);
  if(write){if(isReadOnly())fail('ACADEMY_RECOVERY_READ_ONLY',423);writer();}
  const work={...db,settings:{...db.settings,trainingCenterV2:db.settings?.trainingCenterV2?clone(db.settings.trainingCenterV2):undefined}};
  const s=TRAINING.ensureState(work),course=TRAINING.findCourse(s,ACADEMY.COURSE_ID);
  if(!course||!TRAINING.userCanSeeCourse(user,course))fail('ACADEMY_COURSE_UNAVAILABLE',403);
  return {s,course,user,db,work,tenant};
 }
 function target(ctx,id){const u=ctx.db.users.find(u=>String(u.id)===String(id)&&Number(u.tenantId??ctx.tenant)===ctx.tenant&&u.role==='account_manager');if(!u)fail('ACADEMY_EMPLOYEE_NOT_FOUND',404);ctx.subjectId=u.id;return u;}
 function owner(ctx){if(ctx.user.role!=='owner')fail('ACADEMY_OWNER_ONLY',403);}
 // Optional server adapter. Existing runtime stays on the stricter bilingual path
 // until all clearance consumers and the owner interface are upgraded together.
 async function verifiedProfile(ctx,u,revision){
  if(typeof getProfile!=='function')return undefined;
  const binding=GATES.profileBinding(await getProfile(ctx.tenant,String(u.id)),u);
  if(!binding)fail('ACADEMY_WORKSTATION_PROFILE_REQUIRED',409);
  if(!Number.isSafeInteger(revision)||revision!==binding.revision)fail('ACADEMY_PROFILE_REVISION_MISMATCH',409);
  return binding;
 }
 async function readProfile(ctx,u){
  if(typeof getProfile!=='function')return undefined;
  try{return GATES.profileBinding(await getProfile(ctx.tenant,String(u.id)),u);}catch(_){return null;}
 }
 function learner(ctx,id){
  if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);
  if(!TRAINING.findModule(ctx.s,ACADEMY.COURSE_ID,id))fail('ACADEMY_LESSON_UNKNOWN',404);
  if(!GATES.canEnter(ctx.s,ctx.user.id,id))fail('ACADEMY_PREVIOUS_STAGE_REQUIRED',423);
  BUDGET.permit(ctx.s,ctx.db,ctx.user.id);
 }
 function attempt(ctx,id,payload){return new TRAINING.TrainingSessionController(ctx.work,()=>{}).submitAttempt(ctx.user.id,ACADEMY.COURSE_ID,id,payload);}
 async function persist(ctx){
  const previous=ctx.db.settings?.trainingCenterV2;
  const subject=ctx.subjectId||ctx.user.id;GATES.beginPendingWrite(ctx.db,subject);
  ctx.db.settings=ctx.db.settings||{};ctx.s.updatedAt=new Date().toISOString();ctx.db.settings.trainingCenterV2=ctx.s;
  try{await save()}catch(e){if(ctx.db.settings.trainingCenterV2===ctx.s)ctx.db.settings.trainingCenterV2=previous;throw Object.assign(Error('ACADEMY_SAVE_NOT_CONFIRMED'),{status:503});}
  finally{GATES.endPendingWrite(ctx.db,subject);}
 }
 function get(path,fn){app.get(PREFIX+path,auth,async(req,res)=>{try{res.setHeader('Cache-Control','no-store');return res.json({ok:true,...await fn(context(req),req)});}catch(e){return error(res,e)}});}
 function post(path,fn){app.post(PREFIX+path,auth,async(req,res)=>{
  const run=TRAINING.withWriteLock(getDb(),async()=>{const ctx=context(req,true),result=await fn(ctx,req);await persist(ctx);return result;});
  try{res.setHeader('Cache-Control','no-store');return res.json({ok:true,...await run});}catch(e){return error(res,e)}
 });}
 const budget=(ctx,id=ctx.user.id)=>BUDGET.asOf(ctx.s,ctx.db,id);
 get('/window',async (ctx,req)=>{
  const base={...budget(ctx),readOnly:isReadOnly(),payrollAuthority:'SBC official employee time clock',wagesNotCapped:true};
  if(req.query?.expert==='1'){if(ctx.user.role==='account_manager')BUDGET.permit(ctx.s,ctx.db,ctx.user.id);return {...base,expertStudy:EXPERT_STUDY};}
  if(ctx.user.role!=='account_manager'||typeof getProfile!=='function')return base;
  const u=target(ctx,ctx.user.id),profile=await readProfile(ctx,u);
  return {...base,academyProfile:profile,clearance:GATES.hasClearance(ctx.db.settings?.trainingCenterV2,ctx.db,u.id,profile)===true};
 });
 post('/window/start',ctx=>{if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);const r=BUDGET.start(ctx.s,ctx.db,ctx.user.id);if(r.created)TRAINING.recordEvent(ctx.s,{type:'am_training_shift_started',userId:ctx.user.id,courseId:ACADEMY.COURSE_ID,actorId:ctx.user.id});return {...budget(ctx),created:r.created};});
 get('/owner/readiness/:userId',async(ctx,req)=>{owner(ctx);const u=target(ctx,req.params.userId),profile=await readProfile(ctx,u);return {userId:String(u.id),readiness:GATES.readiness(ctx.s,ctx.db,u.id,profile),budget:budget(ctx,u.id),...(profile!==undefined?{profile}: {})};});
 get('/owner/roster',async(ctx,req)=>{
  owner(ctx);
  const users=ctx.db.users.filter(u=>u.role==='account_manager'&&Number(u.tenantId??ctx.tenant)===ctx.tenant);
  const learners=[];
  for(const u of users){
   const profile=await readProfile(ctx,u);
   learners.push({id:String(u.id),name:u.name||u.username||String(u.id),active:u.active!==false,
   readiness:GATES.readiness(ctx.s,ctx.db,u.id,profile),clearance:GATES.hasClearance(ctx.db.settings?.trainingCenterV2,ctx.db,u.id,profile),budget:budget(ctx,u.id),
   ...(profile!==undefined?{profile,rubric:profile?PRACTICE.rubric(req.query?.lang,profile.tier):[]}:{}),
   attempts:ctx.s.attempts.filter(a=>String(a.userId)===String(u.id)&&a.courseId===ACADEMY.COURSE_ID).slice(-150).reverse(),
   latestSamples:GATES.MODULES.map(id=>GATES.latestAttempt(ctx.s,u.id,id,'sbc_am_work_sample')).filter(Boolean),
   capstone:GATES.latestAttempt(ctx.s,u.id,'am-12','sbc_am_roleplay_for_owner_review'),
   certifications:ctx.s.certifications.filter(c=>String(c.userId)===String(u.id)&&c.courseId===ACADEMY.COURSE_ID),
   reviews:ctx.s.reviews.filter(r=>String(r.userId)===String(u.id)).slice(-20).reverse()});
  }
  return {readOnly:isReadOnly(),rubric:PRACTICE.rubric(req.query?.lang),learners};
 });
 post('/owner/override/:userId',(ctx,req)=>{
  owner(ctx);const u=target(ctx,req.params.userId);
  BUDGET.extend(ctx.s,ctx.db,u.id,{ownerId:ctx.user.id,reason:req.body?.reason,minutes:req.body?.minutes,shifts:req.body?.shifts});
  TRAINING.recordEvent(ctx.s,{type:'am_training_owner_extension',userId:u.id,actorId:ctx.user.id,minutes:req.body.minutes,shifts:req.body.shifts});
  return {ownerAuthorized:true,budget:budget(ctx,u.id)};
 });
 get('/quiz/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId,questions=ACADEMY.publicQuestions(id,req.query?.lang);
  if(!questions)fail('ACADEMY_LESSON_UNKNOWN',404);
  if(ctx.user.role!=='owner'&&!GATES.canEnter(ctx.s,ctx.user.id,id))fail('ACADEMY_PREVIOUS_STAGE_REQUIRED',423);
  return {courseId:ACADEMY.COURSE_ID,moduleId:id,passScore:85,questions,serverGraded:true,certificationOwnerOnly:true};
 });
 post('/quiz/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId;learner(ctx,id);const result=ACADEMY.grade(id,req.body?.answers,req.body?.lang);
  const a=attempt(ctx,id,{type:'sbc_am_objective',answers:req.body.answers,score:result.score,passed:result.passed,response:'Server-graded '+ACADEMY.VERSION});a.lang=PRACTICE.language(req.body?.lang);
  return {attemptId:a.id,serverGraded:true,...result,certified:false,automaticOutreach:false};
 });
 get('/lab/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId,lab=PRACTICE.publicLab(id,req.query?.lang);if(!lab)fail('ACADEMY_LAB_UNKNOWN',404);
  if(ctx.user.role!=='owner'&&!GATES.canEnter(ctx.s,ctx.user.id,id))fail('ACADEMY_PREVIOUS_STAGE_REQUIRED',423);
  return {lab,dialogue:DIALOGUE.nodes(PRACTICE.language(req.query?.lang))};
 });
 post('/lab/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId;learner(ctx,id);const result=PRACTICE.gradeLab(id,req.body);
  if(['am-08','am-12'].includes(id)){const dialogue=DIALOGUE.grade(req.body?.dialogue,req.body?.lang);result.dialogue=dialogue;result.passed=result.passed&&dialogue.passed;result.critical=[...result.critical,...dialogue.critical];}
  const a=attempt(ctx,id,{type:'sbc_am_work_sample',response:result.artifact,score:result.score,passed:result.passed});
  a.workSample=result;return {attemptId:a.id,...result,certified:false};
 });
 post('/roleplay/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId;learner(ctx,id);const response=PRACTICE.validateText(req.body?.response);
  const a=attempt(ctx,id,{type:'sbc_am_roleplay_for_owner_review',response,score:null,passed:null});a.academyVersion=PRACTICE.VERSION;
  return {submitted:true,attemptId:a.id,review:'OWNER_REVIEW_REQUIRED',certified:false,liveCallsAuthorized:false};
 });
 post('/owner/review/:attemptId',async(ctx,req)=>{
  owner(ctx);const a=ctx.s.attempts.find(a=>String(a.id)===String(req.params.attemptId)&&a.courseId===ACADEMY.COURSE_ID);if(!a)fail('ACADEMY_ATTEMPT_NOT_FOUND',404);
  const u=target(ctx,a.userId);
  if(a.moduleId!=='am-12'||a.type!=='sbc_am_roleplay_for_owner_review')fail('ACADEMY_CAPSTONE_REVIEW_ONLY',403);
  const latest=GATES.latestAttempt(ctx.s,a.userId,'am-12','sbc_am_roleplay_for_owner_review');
  if(latest?.id!==a.id)fail('ACADEMY_LATEST_CAPSTONE_REQUIRED',409);
  const profile=await verifiedProfile(ctx,u,req.body?.expectedRevision);
  const result=PRACTICE.gradeRubric(req.body,profile?.tier),now=new Date().toISOString();
  if(profile)result.tierBinding=profile;
  a.academyRubric={...result,reviewId:TRAINING.uid('rubric'),reviewedAt:now,reviewedBy:ctx.user.id};a.score=result.score;a.passed=result.passed;a.status=result.passed?'passed':'failed';a.reviewedAt=now;a.reviewedBy=ctx.user.id;a.reviewNotes=result.notes;
  ctx.s.reviews.push({id:TRAINING.uid('review'),userId:a.userId,attemptId:a.id,status:result.passed?'Passed':'Failed',score:result.score,notes:result.notes,reviewedAt:now,reviewedBy:ctx.user.id,rubric:a.academyRubric});
  TRAINING.recordEvent(ctx.s,{type:'am_capstone_rubric_review',userId:a.userId,actorId:ctx.user.id,attemptId:a.id,score:result.score,passed:result.passed});
  return {review:result,readiness:GATES.readiness(ctx.s,ctx.db,a.userId,profile)};
 });
 post('/owner/certification/:userId',async(ctx,req)=>{
  owner(ctx);const u=target(ctx,req.params.userId),status=req.body?.status;
  if(!['Certified','Revoked'].includes(status))fail('ACADEMY_CERTIFICATION_STATUS_INVALID');
  const reason=PRACTICE.validateText(req.body?.reason,20,1500);
  const profile=status==='Certified'?await verifiedProfile(ctx,u,req.body?.expectedRevision):undefined;
  const capstone=GATES.latestAttempt(ctx.s,u.id,'am-12','sbc_am_roleplay_for_owner_review');
  if(status==='Certified'&&(!GATES.readiness(ctx.s,ctx.db,u.id,profile).ready||(profile&&!GATES.sameBinding(profile,capstone?.academyRubric?.tierBinding))))fail('ACADEMY_READINESS_INCOMPLETE',409);
  const cert=TRAINING.certify(ctx.work,()=>{},ctx.user,u.id,{status,reason,courseId:ACADEMY.COURSE_ID});cert.academyVersion=PRACTICE.VERSION;cert.capstoneAttemptId=capstone?.id||null;cert.capstoneReviewId=capstone?.academyRubric?.reviewId||null;
  if(profile)cert.tierBinding=profile;
  return {certification:cert,clearance:GATES.hasClearance(ctx.s,ctx.db,u.id,profile)};
 });
 return {courseId:ACADEMY.COURSE_ID,role:'account_manager',externals:false,ownerCertificationRequired:true};
}
module.exports={register};
