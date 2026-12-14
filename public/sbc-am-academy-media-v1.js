'use strict';
/* SBC Academy 360: label synthetic training simulations truthfully until authenticated employee screen recordings are verified. */
(()=>{
 const allowed=new Set(['am-01','am-02','am-03','am-04','am-05','am-06','am-07','am-08','am-09','am-10','am-11','am-12']);
 const $=id=>document.getElementById(id),root='/academy-media/academy360/';
 let generation=0,mode='video',captionOn=true,spanish=false,available={video:false,audio:false,photos:0};
 const tr=(es,en,spanish)=>es?spanish:en;
 const video=$('academyRecording'),audio=$('academyAudioRecording');
 const checkpoints=[["The SBC Standard","A prospect asks for a guaranteed number of new customers. What do you say?","Explain the service and its limits; never guarantee sales.","Promise the number to get a commitment.","El estándar SBC","Un cliente pide un número garantizado de clientes. ¿Qué haces?","Explico el servicio y sus límites sin garantizar ventas.","Prometo ventas para cerrar."],["Fantastic 4","Which is the internal tool for account records, permissions and handoffs?","Command Center; verify offers on the appropriate public site.","Use the reseller checkout as the internal CRM.","Fantastic 4","¿Dónde gestionas cuentas, permisos y entregas internas?","Command Center; verifico las ofertas en el sitio adecuado.","Uso la tienda como CRM."],["Account 360","A customer asks you to follow up next Tuesday. What do you do?","Record the agreed next action and follow-up date in their account.","Rely on memory and call whenever convenient.","Account 360","El cliente pide seguimiento el martes. ¿Qué haces?","Registro la fecha y el próximo paso acordado.","Confío en mi memoria."],["Research and permission","A prospect asks not to receive calls. What is the next step?","Respect the request and record the opt-out.","Try again using another number.","Investigación y permiso","El prospecto pide no recibir llamadas. ¿Qué haces?","Respeto su solicitud y registro la exclusión.","Llamo desde otro número."],["Discovery","What should happen before a recommendation?","Ask relevant questions about needs, current setup and goals.","Pitch the highest-priced package immediately.","Descubrimiento","¿Qué haces antes de recomendar?","Pregunto sobre necesidades, situación y objetivos.","Ofrezco de inmediato el paquete más caro."],["Product and pricing","A customer asks if SSL is included. What is the right response?","Check the exact package, current price, terms and exclusions.","Assume it is included in every package.","Producto y precio","¿SSL está incluido? ¿Qué haces?","Verifico paquete, precio, condiciones y exclusiones.","Supongo que siempre está incluido."],["Website demonstrations","How should you present a concept website?","Identify it as a concept, explain scope and verify approval.","Tell the prospect it is already their completed website.","Demostraciones","¿Cómo presentas un sitio conceptual?","Aclaro que es un concepto y verifico alcance y aprobación.","Digo que es su sitio terminado."],["Objections","The prospect says the price is too high. What is your response?","Ask what matters most and clarify value without pressure.","Invent a discount or pressure them to buy.","Objeciones","El precio parece alto. ¿Qué haces?","Aclaro necesidades y valor sin presión.","Invento un descuento."],["Follow-up","The prospect is interested but not ready. What next?","Agree on a suitable follow-up, record it and respect preferences.","Call every day until they buy.","Seguimiento","Hay interés, pero no está listo. ¿Qué haces?","Acuerdo seguimiento, lo registro y respeto preferencias.","Llamo cada día hasta vender."],["Payments and fulfillment","The customer says payment was sent. How do you proceed?","Verify authorized payment evidence before a fulfillment commitment.","Mark it paid based only on their statement.","Pagos y entrega","El cliente dice que pagó. ¿Qué haces?","Verifico evidencia autorizada antes de comprometer entrega.","Marco pagado solo por su palabra."],["Customer retention","A renewal is approaching. What is your role?","Review the account, confirm terms and support the customer.","Assume they will renew without reviewing their needs.","Retención","Se acerca una renovación. ¿Qué haces?","Reviso la cuenta, confirmo condiciones y apoyo al cliente.","Supongo que renovará."],["Capstone","What authorizes independent customer-facing work?","Complete official assessments and obtain owner certification.","Finish the practice video and start calling automatically.","Evaluación final","¿Qué autoriza trabajar con clientes?","Completo las evaluaciones y obtengo certificación del dueño.","Termino el video y comienzo a llamar."]];
 let checkpointShown=false,checkpointDone=false,checkpointLesson=null;
 // Learner-local playback preferences contain no answers or official progress.
 let bookmark=null,coachKey=null;
 const coachCompleted=new Set(),restoring=new Set();
 function read(key){try{return key?window.localStorage.getItem(key):null;}catch(_){return null;}}
 function write(key,value){
  if(!key)return;
  try{if(value===null)window.localStorage.removeItem(key);else window.localStorage.setItem(key,String(value));}catch(_){}
 }
 function positionKey(node){return bookmark&&bookmark+':'+(node===video?'video':'audio');}
 function remember(node){
  if(!bookmark||node.hidden||restoring.has(node)||!node.getAttribute('src')||!Number.isFinite(node.duration)||node.duration<=0)return;
  if(node.ended)write(positionKey(node),null);
  else if(Number.isFinite(node.currentTime)&&node.currentTime>=0&&node.currentTime<node.duration)
   write(positionKey(node),JSON.stringify({duration:node.duration,time:node.currentTime}));
 }
 function restore(node){
  if(!restoring.has(node)||node.hidden||!node.getAttribute('src')||!Number.isFinite(node.duration)||node.duration<=0)return;
  restoring.delete(node);
  try{
   const saved=JSON.parse(read(positionKey(node)));
   if(saved?.duration===node.duration&&Number.isFinite(saved.time)&&saved.time>0&&saved.time<node.duration)node.currentTime=saved.time;
  }catch(_){}
 }
 function finishCoach(){
  checkpointDone=true;coachCompleted.add(coachKey);
  if(bookmark)write(bookmark+':coach','done');
  const node=mediaNow();if(node)remember(node);
 }
 window.addEventListener('pagehide',()=>{for(const node of [video,audio])remember(node);});
 function coachReset(id,es){
  const panel=$('academyTrainerCheckpoint');if(!panel)return;
  const current=generation;
  panel.replaceChildren();checkpointShown=false;checkpointLesson=id;checkpointDone=coachCompleted.has(coachKey)||(bookmark&&read(bookmark+':coach')==='done');
  const q=checkpoints[Number(id.slice(3))-1];panel.hidden=true;if(!q||checkpointDone)return;
  const make=(tag,str)=>{const node=document.createElement(tag);node.textContent=str;return node;};
  const offset=es?4:0;
  const heading=make('h3',(es?'Pausa intencional del entrenador · ':'Intentional trainer pause · ')+q[offset]);const prompt=make('p',q[offset+1]);
  const status=make('p',es?'La reproducción está en pausa para una práctica opcional; no otorga certificación.':'Playback paused for optional practice — no certification credit.');status.setAttribute('role','status');
  panel.append(heading,prompt);
  const first=make('button',q[offset+2]),second=make('button',q[offset+3]);first.type=second.type='button';first.dataset.coachChoice='0';second.dataset.coachChoice='1';
  const resume=make('button',es?'Continuar lección':'Resume lesson');resume.type='button';
  async function resumePlayback(){
   if(current!==generation||checkpointLesson!==id)return;
   const node=mediaNow();if(!node||node.hidden)return;
   try{await node.play();if(current===generation&&checkpointLesson===id&&node===mediaNow())panel.hidden=true;}
   catch(_){if(current===generation&&checkpointLesson===id&&node===mediaNow()){panel.hidden=false;status.textContent=es?'No se pudo reanudar automáticamente. Pulsa Continuar lección.':'Automatic playback could not resume. Select Resume lesson to retry.';}}
  }
  first.onclick=()=>{if(current!==generation||checkpointLesson!==id)return;finishCoach();status.textContent=es?'Correcto. Continuando la lección.':'Correct. Resuming the lesson.';return resumePlayback();};
  second.onclick=()=>{if(current!==generation||checkpointLesson!==id||checkpointDone)return;status.textContent=es?'Intenta otra vez. Revisa la lección: '+q[offset+2]:'Try again. Review the lesson: '+q[offset+2];};
  resume.onclick=()=>{if(current!==generation||checkpointLesson!==id)return;finishCoach();return resumePlayback();};
  panel.append(first,second,status,resume);
 }
 function pauseForCoach(node){
  if(!checkpointLesson||checkpointShown||checkpointDone||node!==mediaNow()||node.hidden||node.paused||!Number.isFinite(node.duration)||node.duration<10||node.currentTime<node.duration/2)return;
  checkpointShown=true;try{node.pause();}catch(_){}
  const panel=$('academyTrainerCheckpoint');
  if(panel){panel.hidden=false;panel.querySelector('button')?.focus({preventScroll:true});}
 }

 function clearMedia(node){
  if(!node)return;
  try{node.pause();}catch(_){}
  node.removeAttribute('src');
  node.querySelectorAll('track').forEach(e=>e.remove());
  try{node.load();}catch(_){}
  node.hidden=true;
 }
 async function exists(url,mimes){
  const r=await fetch(url,{method:'HEAD',credentials:'same-origin',redirect:'error',cache:'no-store'});
  const mime=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  return r.ok&&mimes.includes(mime);
 }
 function mediaNow(){return mode==='video'?video:mode==='audio'?audio:null;}
 function pauseInactive(){
  for(const node of [video,audio])if(node!==mediaNow())try{node.pause();}catch(_){}
 }
 function refreshControls(){
  const fallback=!available.video&&!available.audio;
  $('clearNarration').hidden=!fallback;
  for(const id of ['playScene','pauseVoice'])$(id).hidden=!fallback;
  $('voiceRate').closest('label').hidden=!fallback;
  $('academyModeVideo').disabled=!available.video;
  $('academyModeAudio').disabled=!available.audio;
  const active=mediaNow(),ok=mode==='video'?available.video:mode==='audio'?available.audio:false;
  $('academyAvControls').hidden=!ok;
  $('academyVideoCaptions').hidden=mode!=='video'||!video.querySelector('track');
  $('academyVideoFullscreen').hidden=mode!=='video';
  $('academyVideoCaptions').setAttribute('aria-pressed',String(captionOn));
  $('academyVideoCaptions').textContent=captionOn?'CC On':'CC Off';
  $('academyMediaPlay').textContent=active&&!active.paused?'❚❚ Pause':'▶ Play';
 }
 function show(next){
  if(!['video','audio','photos'].includes(next))return;
  mode=next;
  for(const name of ['video','audio','photos']){
   $('academy'+name[0].toUpperCase()+name.slice(1)+'Pane').hidden=name!==mode;
   $('academyMode'+name[0].toUpperCase()+name.slice(1)).setAttribute('aria-pressed',String(name===mode));
  }
  pauseInactive();refreshControls();
 }
 async function findRecording(id,lang,type,extensions,mimes){
  for(const extension of extensions){
   const url=root+id+'-'+lang+(type==='audio'?'-audio':'')+'.'+extension;
   let ok=false;try{ok=await exists(url,mimes);}catch(_){}
   if(ok)return url;
  }
  return null;
 }
 function makePhoto(url,index,id,es){
  const figure=document.createElement('figure'),image=document.createElement('img'),caption=document.createElement('figcaption'),open=document.createElement('button');
  image.src=url;image.loading='lazy';image.decoding='async';
  image.alt=tr(es,'Simulated SBC training image '+index+' for '+id+' using fictional records','Imagen simulada de capacitación SBC '+index+' para '+id+' con datos ficticios');
  caption.textContent=tr(es,'Simulated training scene '+index+' · fictional account','Escena simulada de capacitación '+index+' · cuenta ficticia');
  open.type='button';open.className='academy-photo-open';open.setAttribute('aria-label',tr(es,'Enlarge screenshot '+index,'Ampliar captura '+index));
  open.append(image);figure.append(open,caption);
  open.addEventListener('click',()=>{
   $('academyEnlargedPhoto').src=url;$('academyEnlargedPhoto').alt=image.alt;$('academyPhotoDescription').textContent=caption.textContent;
   const dialog=$('academyPhotoDialog');
   if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
  });
  return figure;
 }
 async function render(id,language,learnerScope=null){
  for(const node of [video,audio])remember(node);
  restoring.clear();
  const ticket=++generation,es=language==='es',lang=es?'es':'en';
  bookmark=allowed.has(id)&&learnerScope?learnerScope+':media:'+id+':'+lang:null;
  coachKey=bookmark||'session:'+id+':'+lang;
  spanish=es;coachReset(allowed.has(id)?id:'am-00',es);
  clearMedia(video);clearMedia(audio);available={video:false,audio:false,photos:0};refreshControls();
  $('academyPhotoGallery').replaceChildren();
  if(!allowed.has(id)){$('academyVideoStatus').textContent=tr(es,'Lesson media unavailable.','Medios no disponibles.');show('video');return;}
  $('academyVideoStatus').textContent=tr(es,'Checking simulated lesson video…','Buscando video simulado de la lección…');
  $('academyAudioStatus').textContent=tr(es,'Checking original instructor audio…','Buscando audio original del instructor…');
  $('academyPhotosStatus').textContent=tr(es,'Checking illustrated simulation images…','Buscando imágenes ilustradas de simulación…');
  $('academyVideoNotes').textContent=tr(es,'Use the timeline to scrub, pause, replay, rewind or fast-forward. Video and audio never replace assessed practice.','Use la línea de tiempo para avanzar, pausar, repetir y retroceder. Los videos y audios no sustituyen la práctica evaluada.');
  const videos=await findRecording(id,lang,'video',['webm','mp4'],['video/webm','video/mp4']);
  if(ticket!==generation)return;
  if(videos){
   if(bookmark)restoring.add(video);video.src=videos;video.hidden=false;available.video=true;
   // Caption files are optional. Do not claim captions exist without checking their MIME.
   const vtt=root+id+'-'+lang+'.vtt';
   let captions=false;try{captions=await exists(vtt,['text/vtt']);}catch(_){}
   if(ticket!==generation)return;
   if(captions){
    const t=document.createElement('track');t.kind='captions';t.label=es?'Español':'English';t.srclang=lang;t.src=vtt;t.default=true;video.append(t);
    try{t.track.mode=captionOn?'showing':'disabled';}catch(_){}
   }
   $('academyVideoStatus').textContent=tr(es,'Simulated SBC training video using fictional accounts. Authentic signed-in employee screen recording is still pending.'+(captions?' Captions available.':' Captions not yet approved.'),'Video simulado de capacitación SBC con cuentas ficticias. La grabación auténtica de una sesión de empleado sigue pendiente.'+(captions?' Subtítulos disponibles.':' Subtítulos pendientes.'));
  }else $('academyVideoStatus').textContent=tr(es,'Screen recording not published yet. Use the narrated illustrated workflow below.','Aún no se ha publicado el video real. Use la guía ilustrada narrada de abajo.');
  const sound=await findRecording(id,lang,'audio',['webm','mp3','m4a'],['audio/webm','audio/mpeg','audio/mp4']);
  if(ticket!==generation)return;
  if(sound){
   if(bookmark)restoring.add(audio);audio.src=sound;audio.hidden=false;available.audio=true;
   $('academyAudioStatus').textContent=tr(es,'Automatically generated lesson narration ready. Listen, pause and change the speed.','Narración generada automáticamente. Escuche, pause y cambie la velocidad.');
  }else $('academyAudioStatus').textContent=tr(es,'Recorded audio not published yet. Use ▶ Narrate below for spoken instruction in your language.','El audio grabado aún no está publicado. Use ▶ Narrar abajo para escuchar la guía en su idioma.');
  const gallery=$('academyPhotoGallery');
  const images=await Promise.all([1,2,3,4].map(async index=>{
   const number=String(index).padStart(2,'0');
   for(const [ext,mime] of [['webp','image/webp'],['png','image/png'],['jpg','image/jpeg']]){
    if(ticket!==generation)return null;
    const url=root+id+'-'+lang+'-'+number+'.'+ext;
    try{if(await exists(url,[mime]))return {url,index};}catch(_){}
   }
   return null;
  }));
  if(ticket!==generation)return;
  for(const image of images.filter(Boolean)){
   gallery.append(makePhoto(image.url,image.index,id,es));available.photos++;
  }
  $('academyPhotosStatus').textContent=available.photos?
   tr(es,available.photos+' simulated training images with fictional records; not authenticated employee screenshots. Tap to enlarge.',available.photos+' imágenes simuladas de capacitación con datos ficticios; no son capturas auténticas de empleados. Toque para ampliar.'):
   tr(es,'Actual workstation screenshots are not yet published. The four illustrated step-by-step scenes remain available below.','Aún no hay capturas reales publicadas. Las cuatro escenas ilustradas paso a paso siguen disponibles abajo.');
  show(available.video?'video':available.audio?'audio':'photos');
 }
 for(const [name,id] of [['video','academyModeVideo'],['audio','academyModeAudio'],['photos','academyModePhotos']]){
  $(id).addEventListener('click',()=>show(name));
 }
 $('academyMediaPlay').addEventListener('click',()=>{
  const node=mediaNow();if(!node||node.hidden)return;
  if(node.paused){
   const ticket=generation;
   Promise.resolve(node.play()).catch(()=>{
    if(ticket!==generation||node!==mediaNow())return;
    $('academyVideoNotes').textContent=tr(spanish,'Playback interrupted. Press Play to retry or use the written lesson.','Reproducción interrumpida. Pulse Reproducir o use la lección escrita.');
    refreshControls();
   });
  }else node.pause();
  refreshControls();
 });
 for(const [id,seconds] of [['academyMediaRewind',-10],['academyMediaForward',10]]){
  $(id).addEventListener('click',()=>{
   const node=mediaNow();if(!node||node.hidden)return;
   const end=Number.isFinite(node.duration)?node.duration:Number.POSITIVE_INFINITY;
   const now=Number.isFinite(node.currentTime)?node.currentTime:0;
   node.currentTime=Math.max(0,Math.min(end,now+seconds));
  });
 }
 $('academyMediaSpeed').addEventListener('change',()=>{
  const speed=Number($('academyMediaSpeed').value);
  if(![.75,1,1.25,1.5,2].includes(speed))return;
  video.playbackRate=speed;audio.playbackRate=speed;
 });
 $('academyVideoCaptions').addEventListener('click',()=>{
  captionOn=!captionOn;
  for(const track of video.textTracks||[])try{track.mode=captionOn?'showing':'disabled';}catch(_){}
  refreshControls();
 });
 $('academyVideoFullscreen').addEventListener('click',()=>{if(!video.hidden)Promise.resolve(video.requestFullscreen?.()).catch(()=>{});});
 $('academyClosePhoto').addEventListener('click',()=>{
  const d=$('academyPhotoDialog');
  if(typeof d.close==='function')d.close();else d.removeAttribute('open');
 });
 for(const node of [video,audio]){
  node.addEventListener('play',()=>{pauseInactive();refreshControls();});
  node.addEventListener('loadedmetadata',()=>restore(node));
  node.addEventListener('durationchange',()=>restore(node));
  node.addEventListener('timeupdate',()=>{remember(node);pauseForCoach(node);});
  node.addEventListener('pause',()=>remember(node));
  node.addEventListener('pause',refreshControls);
  node.addEventListener('ended',()=>{if(node.ended&&!node.hidden)write(positionKey(node),null);refreshControls();});
  node.addEventListener('error',()=>{
   const selected=node===video?'video':'audio';
   if(!available[selected]||!node.getAttribute('src'))return;
   available[selected]=false;
   if(selected==='video')$('academyVideoStatus').textContent=tr(spanish,'The video failed to play. Choose available audio or the illustrated lesson.','No se pudo reproducir el video. Elija el audio disponible o la lección ilustrada.');
   else $('academyAudioStatus').textContent=tr(spanish,'Audio unavailable. Choose available video or the narrated illustration.','Audio no disponible. Elija el video disponible o la guía ilustrada con narración.');
   clearMedia(node);
   if(mode===selected)show(available.video?'video':available.audio?'audio':'photos');
   else refreshControls();
  });
 }
 window.SBC_ACADEMY_VIDEO=Object.freeze({render,show,lessonIds:[...allowed]});
})();