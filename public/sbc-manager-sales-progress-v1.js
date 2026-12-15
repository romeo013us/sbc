'use strict';
/* Manager's own sales progress only. No vendor cost details or payment actions. */
(()=>{
 const root=document.getElementById('sbcSalesProgress');if(!root)return;
 const status=document.getElementById('sbcSalesProgressStatus');
 const money=v=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(v||0)/100);
 const month=()=>{const p=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',timeZone:'America/New_York'}).formatToParts(new Date());
  return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value;};
 const translations={
  en:{collected:'My collected sales',goal:'My monthly quota',progress:'Quota progress',commission:'Commission estimate',
   status:'Commission is conditional on reaching the monthly target, closing the month, and owner approval.',
   unavailable:'Sales progress is not enabled yet. Contact the owner.',
   noTerms:'Signed compensation terms not recorded for this month.'},
  es:{collected:'Mis ventas cobradas',goal:'Mi meta mensual',progress:'Progreso de meta',commission:'Comisión estimada',
   status:'La comisión requiere alcanzar la meta mensual, cerrar el mes y recibir la aprobación del propietario.',
   unavailable:'El progreso de ventas aún no está disponible. Comuníquese con el propietario.',
   noTerms:'No se registraron términos firmados para este mes.'}
 };
 let current=null;
 const profileNode=document.getElementById('sbcMyWorkstationProfile');
 let profile=null,profileRead=0,profileStatus='loading';
 const trialNode=document.getElementById('sbcMyTrialProgress');let trialRead=0;
 async function loadTrial(){
  if(!trialNode)return;const seq=++trialRead;trialNode.textContent='Checking your enrolled trial…';
  try{
   const response=await fetch('/api/sbc/sales/workforce/trial/me',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json();if(!response.ok||data.ok!==true)throw Error('UNAVAILABLE');
   if(seq!==trialRead)return;const t=data.trial,r=t?.review;
   const d=r?.day10Review,labels={BELOW_MINIMUM:'below 50% retention floor',FINAL_WARNING:'final warning range',CONDITIONAL:'conditional retention range',MEETS:'meets target',EXCEEDS:'exceeds target',EXCEPTIONAL:'exceptional'};
   const newPolicy=t?.tier==='standard'&&t?.startDate>='2026-12-07';
   const checkpoint=newPolicy?' · After training and clearance: 10 full selling days. First 5: $500 collected; next 5: $500; total $1,000 minimum. Third selling week: $750. Verified selling-day evidence and owner review required; signed pay terms separate.':d&&d.band!=='LEGACY_REVIEW'?' · Day 10 benchmark: '+(d.band==='PENDING'?'pending; target '+money(d.targetCents)+'; minimum '+money(d.minimumCents):money(d.collectedCents)+' / '+money(d.targetCents)+'; '+(labels[d.band]||'review required')+'; owner evidence review required'):'';

   trialNode.textContent=!t?'No paid trial enrollment recorded.':(newPolicy?('Paid trial enrollment · '+t.startDate+' · '+t.stage+(r?' · Recorded receipts '+money(r.revenueCents)+' (not a verified selling-day assessment).':'')+checkpoint):('Paid trial · '+t.startDate+' to '+t.endDate+' · '+t.stage+' · Day 5: '+t.checkpoints.day5+' · Day 10: '+t.checkpoints.day10+' · Day 15: '+t.checkpoints.day15+(r?' · Recorded sales '+money(r.revenueCents)+' / '+money(r.targetCents)+' · '+r.newPayingCustomers+' new customers. Results provisional; ledger completeness not verified.':' · No completed trial days yet.')+checkpoint));
   const clocks=t?.sellingDayAssessment?.shiftEvidence;
   if(newPolicy)trialNode.textContent+=clocks?' Full shifts for owner review · '+clocks.reviewDates.length+'. Selling days still need confirmation.':' Clock or clearance evidence unavailable.';
  }catch{if(seq===trialRead)trialNode.textContent='Paid trial data unavailable. Owner: check database readiness and enrollment.';}
 }

 const awardNode=document.getElementById('sbcMyAwards');let awardRead=0;
 async function loadAwards(){
  if(!awardNode)return;const seq=++awardRead;
  const heading=document.createElement('h3');heading.textContent='My achievements';
  const status=document.createElement('p');status.textContent='Checking your achievement history…';
  awardNode.replaceChildren(heading,status);
  try{
   const r=await fetch('/api/sbc/sales/workforce/awards/me',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const d=await r.json();if(!r.ok||d.ok!==true||!Array.isArray(d.awards))throw Error('UNAVAILABLE');
   if(seq!==awardRead)return;
   const labels={RISING_STAR:'Rising Star',CERTIFIED_CLOSER:'Certified Closer',REVENUE_CHAMPION:'Revenue Champion',ELITE:'Elite Account Manager',PRESIDENTS_CLUB:"President’s Club"};
   awardNode.replaceChildren(heading);
   if(!d.awards.length){status.textContent='No achievements recorded yet.';awardNode.append(status);}
   else for(const a of d.awards){const item=document.createElement('p');item.textContent=(labels[a.code]||a.code)+' · '+(a.periodKey==='LIFETIME'?'Milestone':a.periodKey);awardNode.append(item);}
  }catch{if(seq===awardRead){status.textContent='Achievement data unavailable. Owner: check workforce database readiness.';awardNode.replaceChildren(heading,status);}}
 }
 const academyNode=document.getElementById('sbcMyAcademyReadiness');let academyRead=0;
 async function loadAcademy(){
  if(!academyNode)return;const seq=++academyRead;
  try{const r=await fetch('/api/sbc/sales/workforce/academy/me',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const d=await r.json();if(!r.ok||d.ok!==true)throw Error('UNAVAILABLE');if(seq!==academyRead)return;
   const a=d.academy;academyNode.textContent='Academy 360 · '+a.completedModules+'/'+a.totalModules+' modules · '+(a.certified?'Certified':a.productionClearance?.active?'Owner-authorized sales · certification pending':'Certification pending')+' · '+a.trainingMinutes+' / '+a.approvedMinutes+' training minutes'+((a.trainingAllowanceReviewRequired??a.ownerReviewRequired)?' · Training allowance review required':'')+' · '+(a.salesClearanceActive===true?'Sales clearance active':'Sales clearance not confirmed')+'. Training budget does not cap earned pay.';
  }catch{if(seq===academyRead)academyNode.textContent='Academy readiness unavailable.';}
 }
 function renderProfile(){
  if(!profileNode)return;
  const es=document.documentElement.lang==='es';
  if(!profile?.tier){profileNode.textContent=profileStatus==='loading'?(es?'Verificando perfil…':'Checking workstation profile…'):profileStatus==='unavailable'?(es?'Datos del perfil no disponibles. Consulte al propietario.':'Workstation profile data unavailable. Owner: check workforce database readiness.'):(es?'Perfil de puesto sin verificar. Consulte al propietario.':'Workstation tier not verified. Ask the owner to configure your profile.');return;}
  const label=profile.tier==='senior'?(es?'Gerente de cuentas sénior':'Senior Account Manager'):(es?'Gerente de cuentas estándar':'Standard Account Manager');
  profileNode.textContent=label+' · '+(es?'Mínimo semanal: ':'Weekly revenue minimum: ')+money(profile.weeklyQuotaCents)+' · '+(es?'Compensación y permisos por separado.':'Signed compensation and calling permissions are separate.');
 }
 async function loadProfile(){
  if(!profileNode)return;const seq=++profileRead;profile=null;profileStatus='loading';renderProfile();
  try{const response=await fetch('/api/sbc/sales/workstation/me',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json();if(!response.ok||data.ok!==true)throw Error('UNAVAILABLE');
   if(seq===profileRead){profile=data.profile;profileStatus='loaded';renderProfile();}
  }catch{if(seq===profileRead){profile=null;profileStatus='unavailable';renderProfile();}}
 }

 function card(label,value){
  const art=document.createElement('article');art.className='panel';
  const title=document.createElement('h3'),amount=document.createElement('p');
  title.textContent=label;amount.textContent=value;amount.style.fontSize='clamp(20px,3vw,30px)';amount.style.fontWeight='800';
  art.append(title,amount);return art;
 }
 function render(){
  renderProfile();
  const t=translations[document.documentElement.lang==='es'?'es':'en'];
  root.replaceChildren();
  if(!current){status.textContent=t.unavailable;return;}
  root.style.display='grid';root.style.gridTemplateColumns='repeat(auto-fit,minmax(180px,1fr))';root.style.gap='12px';
  for(const args of [[t.collected,money(current.revenueCents)],[t.goal,current.termsConfigured?money(current.quotaCents):'—'],
   [t.progress,current.termsConfigured?current.goalAttainmentPercent+'%':'—'],[t.commission,current.termsConfigured||current.lockedStatement?money(current.lockedStatement?.commissionCents??current.commissionCents):'—']])
   root.append(card(...args));
  const p=current.earningsProgress,es=document.documentElement.lang==='es';
  if(p){
   root.append(card(es?'Ventas de esta semana':'Collected this week',money(p.weekRevenueCents)));
   root.append(card(es?'Mínimo semanal (sin límite de ventas)':'Weekly minimum (not a cap)',p.weekMinimumCents===null?(es?'Sin confirmar':'Not confirmed'):money(p.weekMinimumCents)));
   root.append(card(es?'Ventas de los últimos 30 días':'Trailing 30-day collected sales',money(p.rollingRevenueCents)));
   if(p.goals){
    const g=p.goals,band={BELOW_MINIMUM:es?'Por debajo del mínimo':'Below minimum',MINIMUM_MET:es?'Mínimo alcanzado; sigue vendiendo':'Minimum met — keep selling',GROWTH:es?'Meta de crecimiento alcanzada':'Growth goal met',EXCEPTIONAL:es?'Rendimiento excepcional':'Exceptional performance'};
    root.append(card(es?'Meta semanal de crecimiento':'Weekly growth goal',money(g.growthCents)));
    root.append(card(es?'Meta semanal excepcional':'Exceptional weekly goal',money(g.exceptionalCents)));
    root.append(card(es?'Progreso del mínimo':'Minimum attainment',g.attainmentPercent+'%'));
    root.append(card(es?'Falta para la meta de crecimiento':'Remaining to growth goal',money(g.remainingGrowthCents)));
    root.append(card(es?'Nivel de rendimiento':'Performance level',band[g.band]||'—'));
   }
  }
  const terms=current.termsConfigured===true?current.signedTerms:null;
  const termsHeading=document.createElement('h2');termsHeading.textContent=es?'Compensación firmada 360':'Signed Compensation 360';termsHeading.style.gridColumn='1 / -1';root.append(termsHeading);
  if(terms&&terms.commissionBasis==='ELIGIBLE_GROSS_PROFIT'){
   root.append(card(es?'Tarifa por hora firmada':'Recorded hourly rate',money(terms.hourlyCents)));
   root.append(card(es?'Tasa de comisión':'Recorded commission rate',(terms.commissionBps/100)+'%'));
   root.append(card(es?'Base de comisión':'Commission basis',es?'Beneficio bruto elegible':'Eligible gross profit'));
   root.append(card(es?'Retención de comisión':'Commission protection hold',terms.holdDays===null?(es?'Ver acuerdo':'Check agreement'):terms.holdDays+' days'));
   root.append(card(es?'Ciclo de pago de comisión':'Commission payout cycle',es?'Mes calendario':'Calendar month'));
  }else{
   const n=document.createElement('p');n.style.gridColumn='1 / -1';n.textContent=es?'No hay términos confirmados para este mes. Consulte al propietario; no se cambia el pago ganado.':'No verified signed terms summary for this month. Ask the owner to reconcile the agreement. Missing terms do not cancel earned pay.';root.append(n);
  }
  const pi=current.performanceIntelligence;
  if(pi){
   const heading=document.createElement('h2');heading.textContent='Performance Intelligence 360';heading.style.gridColumn='1 / -1';root.append(heading);
   const note=document.createElement('p');note.style.gridColumn='1 / -1';note.textContent='Recorded ledger only. Overall score withheld until all eight evidence categories are verified.';root.append(note);
   root.append(card('Verified scorecard coverage',String(pi.scorecard.coveragePoints)+' / 100'));
   root.append(card('Weekly remaining recorded target',pi.weekly?.remainingCents==null?'Not confirmed':money(pi.weekly.remainingCents)));
   for(const [key,v] of Object.entries(pi.scorecard.categories))root.append(card(key.replace(/([A-Z])/g,' $1')+' · '+v.weight+' points',v.points==null?'Evidence required':String(v.points)));
   const training=document.createElement('details');training.style.gridColumn='1 / -1';const summary=document.createElement('summary');summary.textContent='Coaching playbook · match training to KPI gaps';training.append(summary);
   for(const item of pi.coaching||[]){const p=document.createElement('p');p.textContent=item.trigger+' — '+item.training+'. '+item.action;training.append(p);}root.append(training);
  }
  const ch=current.champions;
  if(ch&&ch.coachingOnly===true){
   const heading=document.createElement('h2');heading.textContent='Sales Champions 360';heading.style.gridColumn='1 / -1';root.append(heading);
   const note=document.createElement('p');note.style.gridColumn='1 / -1';note.textContent=es?'Compite contra tus metas y récords personales. Ventas registradas; premios monetarios no activados.':'Beat your own records and climb the company achievement ladder. Recorded sales may be incomplete. Cash bonus program not active.';root.append(note);
   root.append(card(es?'Nivel de esta semana':'Weekly champion level',ch.level|| (es?'Por alcanzar':'Chase Bronze')));
   root.append(card(es?'Siguiente nivel':'Next achievement',ch.nextLevel?ch.nextLevel+' · '+money(ch.remainingCents)+(es?' restantes':' to go'):'Legend — keep growing'));
   root.append(card(es?'Mejor semana completada':'Personal best completed week',ch.bestCompletedWeekCents===null?'—':money(ch.bestCompletedWeekCents)));
   root.append(card(es?'Mejor día registrado':'Personal best recorded day',ch.bestRecordedDayCents===null?'—':money(ch.bestRecordedDayCents)));
   const meter=document.createElement('progress');meter.setAttribute('aria-label',es?'Progreso hacia el siguiente nivel':'Progress toward next achievement');meter.max=Math.max(1,ch.weekRevenueCents+ch.remainingCents);meter.value=ch.weekRevenueCents;meter.style.width='100%';meter.style.gridColumn='1 / -1';root.append(meter);
  }
  const locked=current.lockedStatement,states={DRAFT:es?'Pendiente de aprobación':'Pending owner approval',APPROVED:es?'Aprobada; pago no registrado':'Approved; payment not recorded',PAID:es?'Pago externo registrado':'External payment recorded'};
  if(locked&&states[locked.status])root.append(card(states[locked.status],money(locked.commissionCents)));
  if(current.commissionHold)root.append(card(es?'Fecha de pago de comisión separada':'Separate commission payday',current.commissionHold.payday));
  status.textContent=(current.termsConfigured?t.status:t.noTerms)+' '+(locked?.status||current.commissionStatus)+(current.commissionHold?(current.commissionHold.holdElapsed?' · Payday date reached; reconciliation and approval required.':' · Commission protection hold active; regular payroll is separate.'):'')
   +(p?(es?' · Las ventas registradas pueden estar incompletas. Los últimos 30 días son informativos; el pago conserva el ciclo mensual firmado. Las metas de crecimiento y rendimiento excepcional son orientativas, no requisitos adicionales de comisión. Las comisiones elegibles no tienen límite.':' · Recorded sales may be incomplete. The 30-day view is informational; payout retains the signed calendar-month cycle. Growth and exceptional goals are coaching benchmarks, not additional commission gates. Eligible commissions are uncapped.'):'');
 }
 async function load(){
  try{
   const response=await fetch('/api/sbc/sales/compensation/me?month='+encodeURIComponent(month()),{
    credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const json=await response.json();if(!response.ok||json.ok!==true)throw Error('UNAVAILABLE');
   current=json;render();
  }catch{current=null;render();}
 }
 document.getElementById('sbcSalesProgressRefresh').addEventListener('click',()=>{void load();void loadProfile();void loadTrial();void loadAwards();void loadAcademy();});
 document.getElementById('refresh')?.addEventListener('click',()=>{void loadProfile();void loadTrial();void loadAwards();void loadAcademy();});
 for(const id of ['lang-en','lang-es'])document.getElementById(id)?.addEventListener('click',()=>setTimeout(render,0));
 load();void loadProfile();void loadTrial();void loadAwards();void loadAcademy();
})();