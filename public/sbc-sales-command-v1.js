'use strict';
/* Owner Sales Command: no provider credentials, no unapproved transfers, no HTML injection. */
(()=>{
 const $=id=>document.getElementById(id);
 const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(c||0)/100);
 const monthNow=()=>{
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit'}).formatToParts(new Date());
  return parts.find(x=>x.type==='year').value+'-'+parts.find(x=>x.type==='month').value;
 };
 const api=async(path,method='GET',body)=>{
  const resp=await fetch(path,{method,credentials:'same-origin',cache:'no-store',
   headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const payload=await resp.json().catch(()=>({}));
  if(!resp.ok||payload.ok!==true)throw Error(String(payload.code||'SERVER_REQUEST_FAILED')+' · HTTP '+resp.status);
  return payload;
 };
 const notice=(value,bad=false)=>{$('notice').textContent=value;$('notice').classList.toggle('error',bad)};
 const make=(tag,value,className)=>{
  const e=document.createElement(tag);
  if(value!==undefined)e.textContent=String(value);
  if(className)e.className=className;
  return e;
 };
 const cents=(id)=>{
  const raw=$ (id).value.trim();
  if(!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(raw))throw Error('ENTER_VALID_DOLLAR_COST_'+id.toUpperCase());
  return Math.round(Number(raw)*100);
 };
 let managers=[],candidates=[];
 // Sales Command writes remain locked until server-side readiness verifies
 // all required tables and confirms the primary MySQL writer is available.
 function setActionButtons(enabled){
  for(const id of ['termsForm','creditForm']){
   const form=$(id);if(!form)continue;
   for(const button of form.querySelectorAll('button[type="submit"]'))button.disabled=!enabled;
  }
  for(const id of ['closeMonth','approveMonth','paidMonth']){
   const button=$(id);if(button)button.disabled=!enabled;
  }
 }

 function options(id,rows,format){
  const el=$(id),prev=el.value;
  el.replaceChildren();
  for(const row of rows){
   const opt=make('option',format(row));opt.value=String(row.managerId??row.orderId??'');el.append(opt);
  }
  if([...el.options].some(o=>o.value===prev))el.value=prev;
 }
 function cards(rows){
  $('kpis').replaceChildren();
  for(const [label,amount,note] of rows){
   const box=make('article',undefined,'kpi');
   box.append(make('span',label),make('strong',amount===null?'Unavailable':money(amount)),make('small',note));
   $('kpis').append(box);
  }
 }
 function table(data){
  $('managers').replaceChildren();
  if(!data.length){
   const tr=make('tr'),td=make('td','No account managers configured in this tenant.');
   td.colSpan=7;tr.append(td);$('managers').append(tr);return;
  }
  for(const r of data){
   const tr=make('tr');
   const cells=[
    r.name+(r.active?'':' · inactive'),
    r.termsTier||'Agreement needed',
    money(r.revenueCents)+(r.earningsProgress?' · Week '+money(r.earningsProgress.weekRevenueCents)+' · Last 30 days '+money(r.earningsProgress.rollingRevenueCents):''),
    money(r.quotaCents)+(r.earningsProgress?.weekMinimumCents!=null?' · Weekly minimum '+money(r.earningsProgress.weekMinimumCents)+' (not a cap)' +(r.earningsProgress.goals?' · Growth '+money(r.earningsProgress.goals.growthCents)+' · Exceptional '+money(r.earningsProgress.goals.exceptionalCents):''):''),
    money(r.profitCents),
    money(r.lockedStatement?.commissionCents??r.commissionCents),
    (r.lockedStatement?.status||r.commissionStatus)+(r.commissionHold?' · Separate commission payday '+r.commissionHold.payday+(r.commissionHold.holdElapsed?' · Date reached; reconciliation required':' · Holding'):'')
   ];
   for(const c of cells)tr.append(make('td',c));
   $('managers').append(tr);
  }
 }
 function profitCoverageCards(p){
  const unavailable=[['Matched contribution',null,'Cost coverage unavailable; company net profit not established']];
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  if(!p||!['partial','matched_snapshot'].includes(p.status)||p.executionAllowed!==false||p.netProfitCents!==null||!valid(p.capturedOrders)||!valid(p.matchedOrders)||!valid(p.unmatchedOrders)||!valid(p.capturedCents)||!valid(p.matchedCapturedCents)||!valid(p.unmatchedCapturedCents)||!valid(p.conflictingCreditRows)||p.matchedOrders+p.unmatchedOrders!==p.capturedOrders||p.matchedCapturedCents+p.unmatchedCapturedCents!==p.capturedCents||!(p.matchedOrders?Number.isSafeInteger(p.matchedContributionCents):p.matchedContributionCents===null))return unavailable;
  return [
   ['Reconciled gross captures',p.capturedCents,p.capturedOrders+' orders · Miami calendar month · company snapshot'],
   ['Matched contribution',p.matchedContributionCents,p.matchedOrders+' matched orders · before base payroll, commissions and overhead'],
   ['Unmatched capture value',p.unmatchedCapturedCents,p.unmatchedOrders+' orders without matched cost evidence · '+p.conflictingCreditRows+' conflicting credit rows'],
   ['Company net profit',null,'Incomplete expense and settlement evidence; not inferred from contribution']
  ];
 }
 async function refresh(){
  const month=$('month').value;
  if(!/^\d{4}-\d{2}$/.test(month))throw Error('SELECT_A_REPORTING_MONTH');
  setActionButtons(false);
  $('cyclePreviewRun').disabled=true;resetCyclePreview();
  resetProfile();$('trialEnrollSave').disabled=true;$('trialEnrollReview').disabled=true;$('recognitionRun').disabled=true;resetRecognition();
  notice('Checking Sales Command database readiness…');
  try{const s=await api('/api/owner/sales-command/workforce/readiness');
   $('workforceLaunchSchema').textContent=(s.schemaReady&&s.writeReady?'Workforce schema and writer available.':'Workforce readiness blocked: '+(s.missingTables||[]).join(', ')+(s.writeReady?'':' · writer unavailable'))+' · Live acceptance unverified.';
  }catch(e){$('workforceLaunchSchema').textContent='Workforce schema check unavailable: '+e.message;}
  const readiness=await api('/api/owner/sales-command/readiness');
  if(!readiness.ready){
   $('kpis').replaceChildren();$('managers').replaceChildren();
   managers=[];candidates=[];
   const reason=readiness.nextAction==='REVIEW_AND_APPLY_STAGING_MIGRATION'
    ?'REVIEW_AND_APPLY_STAGING_MIGRATION: required tables are missing ('+
      (readiness.missingTables||[]).join(', ')+'). Apply only to backed-up writable staging MySQL first.'
    :'RESOLVE_MYSQL_RECOVERY_HOLD: staging writer unavailable; no commission actions are enabled.';
   throw Error(reason);
  }
  notice('Loading tenant-scoped financial records…');
  const [summary,paid]=await Promise.all([
   api('/api/owner/sales-command/overview?month='+encodeURIComponent(month)),
   api('/api/owner/sales-command/eligible-orders')
  ]);
  managers=summary.managers||[];candidates=paid.candidates||[];
  cards([
   ['Credited collected sales',summary.teamRevenueCents,'Owner-reconciled captured payments'],
   ['Monthly team target',summary.teamMonthlyTargetCents,'$600 per selling day · team'],
   ['Owner-attested gross profit',summary.teamGrossProfitCents,'Before base payroll and overhead'],
   ['Calculated commission liability',summary.commissionLiabilityCents,'Not a payment confirmation'],
   ...profitCoverageCards(summary.profitCoverage)
  ]);
  table(managers);
  const old=document.getElementById('sbcPerformanceIntelligenceOwner');if(old)old.remove();
  const panel=make('section');panel.id='sbcPerformanceIntelligenceOwner';panel.className='panel';
  panel.append(make('h2','Performance Intelligence 360'),make('p','Recorded financial evidence and coaching coverage. Missing evidence is not a zero score. No automatic employment or pay decisions.'));
  for(const m of managers){const pi=m.performanceIntelligence;if(!pi)continue;
   const row=make('details');row.append(make('summary',m.name+' · '+(pi.scorecard.score==null?'Score pending evidence':pi.scorecard.score+' / 100')+' · '+pi.scorecard.coveragePoints+' / 100 evidence coverage'));
   row.append(make('p','Recorded weekly remaining target: '+(pi.weekly?.remainingCents==null?'Not confirmed':money(pi.weekly.remainingCents))));
   row.append(make('p','Recorded month gross profit: '+(pi.recordedProfitCents==null?'Unavailable':money(pi.recordedProfitCents))+' · ledger completeness not verified'));
   for(const [key,v] of Object.entries(pi.scorecard.categories))row.append(make('p',key.replace(/([A-Z])/g,' $1')+' ('+v.weight+' points): '+(v.points==null?'Evidence required':v.points)));
   for(const item of pi.coaching||[])row.append(make('p',item.trigger+' — '+item.training+'. '+item.action));panel.append(row);
  }
  $('kpis').after(panel);

  for(const id of ['termsManager','creditManager','actionManager','workforceManager'])
   options(id,managers,r=>r.name+' · '+r.managerId);
  options('workstationManager',managers.filter(r=>r.active),r=>r.name+' · '+r.managerId);
  void loadProfile();
  options('trialPayrollManager',managers,r=>r.name+(r.active?'':' · inactive')+' · '+r.managerId);
  resetPayrollPreview();
  const active=managers.filter(r=>r.active);
  options('recognitionManager',active,r=>r.name+' · '+r.managerId);
  options('cyclePreviewManager',active,r=>r.name+' · '+r.managerId);$('cyclePreviewRun').disabled=!active.length;resetCyclePreview();
  $('recognitionRun').disabled=!active.length;
  options('trialEnrollFirst',active,r=>r.name+' · '+r.managerId);
  options('trialEnrollSecond',[{managerId:'',name:'None'},...active],r=>r.name);
  $('trialEnrollSave').disabled=!active.length;$('trialEnrollReview').disabled=!active.length;
  options('creditOrder',candidates,r=>r.orderId+' · '+money(r.grossCents));
  setActionButtons(true);
  notice('Loaded '+managers.length+' manager(s), '+candidates.length+
   ' eligible uncategorized paid order(s). No changes made. All figures remain subject to evidence review.');
 }
 let cyclePreviewEpoch=0;
 function resetCyclePreview(){
  cyclePreviewEpoch++;$('cyclePreviewLines').replaceChildren();$('cyclePreviewResult').textContent='Select a manager, proposed tier and start date. Preview only; no payment or contract change.';
 }
 for(const id of ['cyclePreviewManager','cyclePreviewTier','cyclePreviewStart','cyclePreviewExclusions'])$(id).addEventListener('input',resetCyclePreview);
 $('cyclePreviewForm').addEventListener('submit',async e=>{
  e.preventDefault();const seq=++cyclePreviewEpoch,out=$('cyclePreviewResult');
  const b={managerId:$('cyclePreviewManager').value,tier:$('cyclePreviewTier').value,startDay:$('cyclePreviewStart').value,excludedDays:$('cyclePreviewExclusions').value.split(',').map(x=>x.trim()).filter(Boolean)};
  $('cyclePreviewLines').replaceChildren();out.textContent='Reading reconciled credits for proposed cycle…';
  try{const d=await api('/api/owner/sales-command/cycle-preview','POST',b),r=d.result;
   if(seq!==cyclePreviewEpoch)return;
   if(!r||r.simulationOnly!==true||r.payableCommissionCents!==null||r.paymentInitiated!==false)throw Error('UNEXPECTED_PREVIEW');
   out.textContent=r.startDay+' through '+r.endDay+' · '+r.sellingDays+' proposed selling days · '+r.remainingSellingDays+' remaining (today included in elapsed days) · Minimum '+money(r.minimumCents)+' · Growth '+money(r.growthCents)+' · Exceptional '+money(r.exceptionalCents)+' · Recorded net sales '+money(r.revenueCents)+' · Remaining minimum '+money(r.remainingMinimumCents)+' · Conditional commission '+money(r.conditionalCommissionCents)+' · '+(r.minimumMet?'Minimum met':'Minimum not met')+' · '+(r.cycleEnded?'Cycle ended':'Cycle not ended')+'. Simulation only: signed terms, fulfillment and ledger completeness not verified; payable amount unavailable.';
   const lines=$('cyclePreviewLines'),totals=r.reviewTotals;
   if(!totals||!Array.isArray(r.lines)||r.lines.some(l=>l.payableCommissionCents!==null))throw Error('UNEXPECTED_RECONCILIATION_PREVIEW');
   lines.append(make('p','Conditional estimates only: recorded delivery '+money(totals.recordedDeliveryCents)+' · fulfillment pending '+money(totals.pendingFulfillmentCents)+' · reconciliation hold '+money(totals.reconciliationHoldCents)+'. Nothing is payable or approved.'));
   if(r.lines.length){
    const table=make('table'),head=make('thead'),header=make('tr'),body=make('tbody');
    for(const label of ['Order','Net collected','Conditional estimate','Evidence review'])header.append(make('th',label));
    head.append(header);table.append(head,body);
    const labels={RECORDED_DELIVERY_REVIEW_REQUIRED:'Recorded delivery; final review required',FULFILLMENT_PENDING:'Fulfillment pending',RECONCILIATION_HOLD:'Reconciliation hold'};
    for(const l of r.lines){const row=make('tr');for(const value of [l.orderId,money(l.revenueCents),money(l.conditionalCommissionCents),labels[l.reviewStatus]||'Review required'])row.append(make('td',value));body.append(row);}
    lines.append(table);
   }
  }catch(err){if(seq===cyclePreviewEpoch){$('cyclePreviewLines').replaceChildren();out.textContent='Preview unavailable: '+err.message;}}
 });
 const safeRun=async(action,message)=>{
  try{await action();notice(message);await refresh()}catch(e){notice('Action not completed: '+e.message,true)}
 };
 const ask=message=>window.confirm(message);
 let profileSnapshot=null,profileRequest=0;
 const funnelKeys=['attempts','conversations','opportunities','quotes','wins'];
 const funnelBox=make('details');funnelBox.id='sbcKpiFunnelReview';
 funnelBox.append(make('summary','KPI coaching · verified cohort review'),make('p','Enter nested counts from the same prospect cohort for comparable completed periods. Wins are collected sales. Do not combine unrelated event totals. Owner review is advisory; no assignment or score is saved.'));
 const funnelFields={};
 for(const period of ['before','after']){
  const group=make('fieldset');group.append(make('legend',period==='before'?'Baseline cohort':'Follow-up cohort (optional)'));
  const inputs={};for(const key of funnelKeys){const label=make('label',key+' '),input=make('input');input.type='number';input.min='0';input.max='1000000';input.step='1';input.autocomplete='off';label.append(input);group.append(label);inputs[key]=input;}
  const label=make('label',' I reviewed this cohort and its source evidence. '),check=make('input');check.type='checkbox';label.prepend(check);group.append(label);funnelBox.append(group);funnelFields[period]={inputs,check};
 }
 $('coachingResult').before(funnelBox);
 function resetFunnel(){for(const {inputs,check} of Object.values(funnelFields)){check.checked=false;for(const input of Object.values(inputs))input.value='';}}
 function funnelInput(period){const f=funnelFields[period];if(!f.check.checked)return null;const counts={};for(const key of funnelKeys){const v=f.inputs[key].value;if(v.trim()===''||!f.inputs[key].checkValidity())throw Error('Enter all five valid cohort counts');counts[key]=Number(v);}return {counts,ownerReviewed:true};}
 function funnelPayload(){const before=funnelInput('before'),after=funnelInput('after');return {...(before?{funnel:before}:{}),...(before&&after?{comparison:{before,after}}:{})};}
 const lessonNames={'am-04':'Research Trust & Outreach Safety','am-05':'Discovery Mastery','am-06':'Product & Price Intelligence','am-07':'Instant Sites Demonstration','am-08':'Objection Lab','am-09':'Follow-Up Engine','am-10':'Quotes & Fulfillment','am-12':'Final Field Simulation'};
 function showFunnel(out,d){if(d.funnel){for(const s of d.funnel.stages)out.append(make('p',s.key+': '+(s.ratePercent===null?'Unavailable':s.ratePercent+'%')+' / '+s.targetPercent+'% target · '+s.status.replaceAll('_',' ')+' · sample '+s.denominator));for(const item of d.funnel.recommendations)out.append(make('p','Recommended Academy review: '+item.moduleIds.map(id=>lessonNames[id]||id).join(', ')+'. '+item.action));}if(d.comparison){for(const s of d.comparison.stages)out.append(make('p',s.key+' change: '+(s.changePoints===null?'Insufficient comparable evidence':s.changePoints+' percentage points')));out.append(make('p','Before/after comparison is not proof of training causation.'));}}

 function resetProfile(){resetFunnel();profileRequest++;profileSnapshot=null;$('workstationSave').disabled=true;$('promotionReview').disabled=true;$('coachingReview').disabled=true;$('coachingLedger').checked=false;$('coachingResult').textContent='Load an employee for coaching review.';for(const id of ['workstationBilingual','promotionLedger','promotionTrial','promotionQuality','promotionReliability'])$(id).checked=false;$('promotionAgreement').value='';$('promotionStatus').textContent='Load and review employee evidence.';$('workstationAcademy').textContent='Academy readiness not loaded.';}
 async function loadProfile(){
  resetProfile();const seq=profileRequest,managerId=$('workstationManager').value,status=$('workstationStatus');
  if(!managerId){status.textContent='Choose an active Account Manager first.';return;}
  status.textContent='Loading current profile…';
  try{const data=await api('/api/owner/sales-command/workstation/profile?managerId='+encodeURIComponent(managerId));
   if(seq!==profileRequest||managerId!==$('workstationManager').value)return;
   profileSnapshot={managerId,revision:data.profile.revision};$('workstationTier').value=data.profile.tier||'standard';
   status.textContent=data.profile.tier?'Current profile: '+data.profile.tier+' · revision '+data.profile.revision:'No profile configured. Select a tier and confirm.';
   $('workstationSave').disabled=false;
   $('promotionReview').disabled=false;$('coachingReview').disabled=false;
   try{
    const a=await api('/api/owner/sales-command/workforce/academy?managerId='+encodeURIComponent(managerId));
    if(seq===profileRequest){const r=a.academy;$('workstationAcademy').textContent='Academy: '+r.completedModules+'/'+r.totalModules+' modules · '+(r.certified?'Certified':'Not certified')+' · '+r.trainingMinutes+' training minutes'+((r.trainingAllowanceReviewRequired??r.ownerReviewRequired)?' · Training allowance review required':'')+' · '+(r.salesClearanceActive===true?'Sales clearance active':'Sales clearance not confirmed');}
   }catch(err){if(seq===profileRequest)$('workstationAcademy').textContent='Academy readiness unavailable: '+err.message;}

  }catch(e){if(seq===profileRequest)status.textContent='Profile unavailable: '+e.message+' · Check the approved workstation schema and owner access.';}
 }
 $('workstationManager').addEventListener('change',loadProfile);
 $('workstationLoad').addEventListener('click',loadProfile);
 $('coachingReview').addEventListener('click',async()=>{
  const snap=profileSnapshot,seq=profileRequest,out=$('coachingResult');if(!snap)return;
  const btn=$('coachingReview');btn.disabled=true;
  try{const d=await api('/api/owner/sales-command/workforce/coaching-review','POST',{managerId:snap.managerId,ledgerReviewed:$('coachingLedger').checked,...funnelPayload()});
   if(seq!==profileRequest)return;
   const labels={REVIEW_PAID_TRAINING:'Review paid training allowance and support',COMPLETE_ACADEMY_AND_PRACTICE:'Complete Academy and practice',CONFIRM_TRIAL_ENROLLMENT:'Confirm trial enrollment',PREPARE_ASSIGNED_LEADS_AND_TOOLS:'Prepare assigned leads and tools',WAIT_FOR_COMPLETED_REPORTING_DAY:'Wait for a completed reporting day',RECONCILE_SALES_EVIDENCE:'Reconcile sales evidence',REVIEW_LEAD_AND_TOOL_ACCESS:'Check lead quality, assignment and tool access',PRACTICE_DISCOVERY_AND_CLOSING:'Coach discovery and closing skills',REVIEW_RETENTION_AND_FOLLOW_UP_QUALITY:'Review retention and follow-up quality',OWNER_DAY10_RETENTION_REVIEW:'Mandatory day-10 retention review: verify signed policy, payment evidence and fair selling opportunity',OWNER_TRIAL_REVIEW:'Complete owner trial review'};
   out.textContent=(d.coaching.actions.map(x=>labels[x]||x).join(' · ')||'No current coaching action suggested.')+'. Rule-based suggestions; owner review required.';
   showFunnel(out,d);
  }catch(err){if(seq===profileRequest)out.textContent='Coaching review unavailable: '+err.message;}
  finally{if(seq===profileRequest)btn.disabled=false;}
 });
 function promotionInputs(){
  return {ledgerReviewed:$('promotionLedger').checked,trialAccepted:$('promotionTrial').checked,qualityPassed:$('promotionQuality').checked,reliabilityPassed:$('promotionReliability').checked,bilingualEvidenceConfirmed:$('workstationBilingual').checked,agreementReference:$('promotionAgreement').value.trim(),promotionConfirm:'OWNER_APPROVED_EARNED_SENIOR'};
 }
 $('promotionReview').addEventListener('click',async()=>{
  const snapshot=profileSnapshot,seq=profileRequest,out=$('promotionStatus');if(!snapshot)return;
  const button=$('promotionReview');button.disabled=true;
  try{const d=await api('/api/owner/sales-command/workforce/senior-review','POST',{managerId:snapshot.managerId,...promotionInputs()});if(seq!==profileRequest)return;
   const r=d.review;out.textContent=(r.eligible?'Eligible for owner review.':'Not yet eligible: '+r.missing.join(', '))+ ' · Completed weeks '+r.startDate+' to '+r.endDate+' · '+r.weeklyRevenueCents.map(money).join(' / ')+'. Proposed criteria; no promotion or pay change.';
  }catch(err){if(seq===profileRequest)out.textContent='Senior review unavailable: '+err.message;}
  finally{if(seq===profileRequest)button.disabled=false;}
 });
 $('workstationProfileForm').addEventListener('submit',async e=>{
  e.preventDefault();const snapshot=profileSnapshot,tier=$('workstationTier').value,status=$('workstationStatus');
  if(!snapshot||snapshot.managerId!==$('workstationManager').value)return;
  const bilingual=$('workstationBilingual').checked;
  if(tier==='senior'&&!bilingual){status.textContent='Confirm live English and Spanish proficiency before assigning Senior.';return;}
  const promotion=promotionInputs();
  if(tier==='senior'&&(!promotion.ledgerReviewed||!promotion.trialAccepted||!promotion.qualityPassed||!promotion.reliabilityPassed||promotion.agreementReference.length<12)){status.textContent='Complete Senior evidence review and enter the signed agreement reference.';return;}
  if(!ask('Assign this workspace profile? Senior requires current evidence. This does not change compensation or calling permissions.'))return;
  resetProfile();const seq=profileRequest;
  try{await api('/api/owner/sales-command/workstation/profile','POST',{managerId:snapshot.managerId,tier,expectedRevision:snapshot.revision,...promotion,bilingualEvidenceConfirmed:bilingual,confirm:'OWNER_CONFIRMED_WORKSTATION_TIER'});
   if(seq===profileRequest){await loadProfile();if(profileSnapshot?.managerId===snapshot.managerId)status.textContent='Profile saved and reloaded. Signed compensation and calling permissions are unchanged.';}
  }catch(err){if(seq===profileRequest)status.textContent='Profile not saved: '+err.message+'. Reload before retrying.';}
 });

 $('trialPlanForm').addEventListener('submit',async event=>{
  event.preventDefault();const result=$('trialPlanResult');result.textContent='Calculating scheduled trial costs…';
  try{const tiers=[$('trialPlanFirst').value,$('trialPlanSecond').value].filter(Boolean);
   const r=await api('/api/owner/sales-command/workforce/trial-plan','POST',{startDate:$('trialPlanStart').value,tiers,reserveCents:cents('trialPlanReserve')});
   const p=r.plan;
   result.textContent=p.workdays+' scheduled working days · planned base pay '+money(p.plannedBaseCents)+' · reserve shortfall '+money(p.reserveShortfallCents)+' · Day 5: '+p.checkpoints.day5+' · Day 10: '+p.checkpoints.day10+' · Day 15: '+p.checkpoints.day15+' · Final: '+p.endDate+'. '+p.limitations;
  }catch(e){result.textContent='Trial plan unavailable: '+e.message;}
 });
 function enrollmentInputs(){
  const second=$('trialEnrollSecond').value,secondTier=$('trialPlanSecond').value;
  if(Boolean(second)!==Boolean(secondTier))throw Error('Select matching second candidate and tier in the planner.');
  const members=[{managerId:$('trialEnrollFirst').value,tier:$('trialPlanFirst').value,agreementReference:$('trialAgreementFirst').value.trim()}];
  if(second)members.push({managerId:second,tier:secondTier,agreementReference:$('trialAgreementSecond').value.trim()});
  return {startDate:$('trialPlanStart').value,reserveCents:cents('trialPlanReserve'),members,signedTermsConfirmed:$('trialSigned').checked,payScheduleReviewed:$('trialPay').checked,fairOpportunityConfirmed:$('trialFair').checked,confirm:'OWNER_CONFIRMED_PAID_TRIAL'};
 }
 $('trialEnrollForm').addEventListener('submit',async e=>{
  e.preventDefault();const button=$('trialEnrollSave'),status=$('trialEnrollStatus');if(button.disabled)return;
  try{
   const body=enrollmentInputs();
   if(!ask('Record the signed paid trial for '+body.members.length+' manager(s)? All earned pay remains due; no funds move.'))return;
   button.disabled=true;
   const r=await api('/api/owner/sales-command/workforce/enroll','POST',body);
   status.textContent='Enrollment recorded · '+r.startDate+' to '+r.endDate+' · '+r.memberCount+' manager(s). No payment initiated.';
   $('trialAgreementFirst').value='';$('trialAgreementSecond').value='';$('trialSigned').checked=false;$('trialPay').checked=false;$('trialFair').checked=false;
  }catch(err){status.textContent='Enrollment not recorded: '+err.message;}
  finally{button.disabled=false;}
 });
 $('trialEnrollReview').addEventListener('click',async()=>{
  const id=$('trialEnrollFirst').value,status=$('trialEnrollStatus');
  try{const d=await api('/api/owner/sales-command/workforce/enrollment?managerId='+encodeURIComponent(id));if(id!==$('trialEnrollFirst').value)return;
   const t=d.trial,r=t?.review;
   status.textContent=!t?'No enrolled trial for this manager.':t.tier+' · '+t.stage+' · '+t.startDate+' to '+t.endDate+(r?' · Recorded collected sales '+money(r.revenueCents)+' / '+money(r.targetCents)+' · '+r.newPayingCustomers+' new customers. Ledger completeness not verified; grade withheld.':' · No completed trial days yet.');
  }catch(err){if(id===$('trialEnrollFirst').value)status.textContent='Enrollment review unavailable: '+err.message;}
 });
 $('payScheduleForm').addEventListener('submit',async e=>{
  e.preventDefault();const out=$('payScheduleResult'),button=e.submitter;
  if(button?.disabled)return;if(button)button.disabled=true;out.textContent='Checking reviewed schedule…';
  try{
   const d=await api('/api/owner/sales-command/workforce/pay-schedule','POST',{startDate:$('payScheduleStart').value,firstPayday:$('payScheduleFirst').value,agreementReference:$('payScheduleAgreement').value.trim(),scheduleReviewed:$('payScheduleReviewed').checked});
   out.replaceChildren();
   for(const p of d.schedule.periods){out.append(make('p',p.startDate+' – '+p.endDate+' · planned payday '+p.payday+(p.finalPartialPeriod?' · final partial period; check final-pay rules':'')));}
   out.append(make('p','No payment initiated. '+d.schedule.limitations));
  }catch(err){out.textContent='Calendar unavailable: '+err.message;}
  finally{if(button)button.disabled=false;}
 });
 let payrollEpoch=0,payrollSnapshot=null,clockImport=null;
 function resetPayrollPreview(){
  payrollEpoch++;payrollSnapshot=null;clockImport=null;$('basePayrollApprove').disabled=true;
  $('trialClockEvidence').replaceChildren();$('trialClockImport').disabled=false;
  for(const id of ['trialPayrollHoursReviewed','trialPayrollRateReviewed','basePayrollOtherReviewed','basePayrollLegacyChecked'])$(id).checked=false;
  $('basePayrollEvidence').value='';$('basePayrollRecords').replaceChildren();$('trialPayrollResult').textContent='Confirm the selected manager, completed period and actual minutes.';
 }
 for(const id of ['trialPayrollManager','trialPayrollPeriod','trialPayrollTraining','trialPayrollOther'])$(id).addEventListener('change',resetPayrollPreview);
 function payrollInput(){
  const parse=id=>{const raw=$(id).value;if(!/^\d+$/.test(raw))throw Error('ENTER_WHOLE_PAYABLE_MINUTES');return Number(raw);};
  const managerId=$('trialPayrollManager').value;if(!managerId)throw Error('SELECT_ENROLLED_MANAGER');
  return {managerId,periodIndex:Number($('trialPayrollPeriod').value),trainingMinutes:parse('trialPayrollTraining'),otherPaidMinutes:parse('trialPayrollOther'),hoursReviewed:$('trialPayrollHoursReviewed').checked,signedRateConfirmed:$('trialPayrollRateReviewed').checked,...(clockImport?{minutesSource:'V9_CLOCK_IMPORT',clockEvidenceHash:clockImport.evidenceHash}:{})};
 }
 $('trialClockImport').addEventListener('click',async()=>{
  const managerId=$('trialPayrollManager').value,periodIndex=$('trialPayrollPeriod').value;
  resetPayrollPreview();$('trialPayrollTraining').value='';$('trialPayrollOther').value='';const seq=payrollEpoch,button=$('trialClockImport'),out=$('trialClockEvidence');button.disabled=true;
  try{
   if(!managerId)throw Error('SELECT_ENROLLED_MANAGER');
   const d=await api('/api/owner/sales-command/workforce/clock-reconciliation?managerId='+encodeURIComponent(managerId)+'&periodIndex='+encodeURIComponent(periodIndex));
   if(seq!==payrollEpoch)return;const e=d.evidence;
   if(!e||!Array.isArray(e.shifts)||!Array.isArray(e.issues))throw Error('CLOCK_EVIDENCE_UNAVAILABLE');
   out.append(make('p',e.status+' · '+e.periodStart+' to '+e.periodEnd+' · '+e.shiftCount+' recorded shifts. Review all actual work, adjustments and other obligations.'));
   for(const issue of e.issues)out.append(make('p',issue.reason+(issue.shiftId?' · '+issue.shiftId:'')));
   if(e.issuesTruncated||e.shiftsTruncated)out.append(make('p','Evidence list truncated; review full time records.'));
   for(const s of e.shifts)out.append(make('p',s.clockIn+' – '+s.clockOut+' · '+s.mode+' · '+s.paidMinutes+' paid minutes (including '+s.paidMealMinutes+' paid meal minutes)'));
   if(e.status!=='READY_FOR_OWNER_REVIEW'){out.append(make('p','No automatic minutes imported. Reconcile the official clock and corrections manually; missing evidence does not establish zero pay.'));return;}
   $('trialPayrollTraining').value=String(e.trainingMinutes);$('trialPayrollOther').value=String(e.otherPaidMinutes);clockImport=e;
   out.append(make('p','Imported '+e.totalPaidMinutes+' recorded paid minutes, including separate callback shifts. Check for missing work and signed rate before previewing. No pay approved.'));
  }catch(err){if(seq===payrollEpoch)out.textContent='Clock reconciliation unavailable: '+err.message;}
  finally{if(seq===payrollEpoch)button.disabled=false;}
 });
 $('trialPayrollForm').addEventListener('submit',async e=>{
  e.preventDefault();const out=$('trialPayrollResult'),seq=++payrollEpoch;payrollSnapshot=null;$('basePayrollApprove').disabled=true;
  try{
   const body=payrollInput(),d=await api('/api/owner/sales-command/workforce/payroll-preview','POST',body);
   if(seq!==payrollEpoch)return;const p=d.payroll;payrollSnapshot={body,p};$('basePayrollApprove').disabled=false;
   out.textContent=p.tier+' · '+p.periodStart+' to '+p.periodEnd+' · '+p.totalPaidMinutes+' paid minutes · Straight-time base pay '+money(p.basePayCents)+'. No payment initiated. '+p.limitations;
  }catch(err){if(seq===payrollEpoch)out.textContent='Payroll preview unavailable: '+err.message;}
 });
 $('basePayrollApprove').addEventListener('click',async()=>{
  const seq=payrollEpoch,out=$('trialPayrollResult'),button=$('basePayrollApprove');if(!payrollSnapshot||button.disabled)return;
  try{
   const b=payrollInput();if(JSON.stringify(b)!==JSON.stringify(payrollSnapshot.body))throw Error('PREVIEW_CHANGED');
   if(!$('basePayrollOtherReviewed').checked||!$('basePayrollLegacyChecked').checked||$('basePayrollEvidence').value.trim().length<12)throw Error('COMPLETE_PAYROLL_REVIEW_AND_EVIDENCE');
   if(!ask('Approve straight-time base pay '+money(payrollSnapshot.p.basePayCents)+' for the selected period? This does not send money.'))return;
   button.disabled=true;
   const d=await api('/api/owner/sales-command/workforce/base-payroll/approve','POST',{...b,otherObligationsReviewed:true,legacyPayrollChecked:true,evidenceReference:$('basePayrollEvidence').value.trim(),confirm:'OWNER_APPROVED_STRAIGHT_TIME_BASE'});
   if(seq===payrollEpoch){payrollSnapshot=null;out.textContent='Approved base pay '+money(d.payroll.basePayCents)+'. No payment initiated.';await loadBasePayroll();}
  }catch(err){if(seq===payrollEpoch){out.textContent='Approval unavailable: '+err.message;button.disabled=!payrollSnapshot;}}
 });
 async function loadBasePayroll(){
  const managerId=$('trialPayrollManager').value,seq=payrollEpoch,out=$('basePayrollRecords');out.replaceChildren();
  if(!managerId)return;
  try{
   const d=await api('/api/owner/sales-command/workforce/base-payroll?managerId='+encodeURIComponent(managerId));
   if(seq!==payrollEpoch)return;
   if(!d.records.length){out.append(make('p','No approved base-pay records.'));return;}
   for(const record of d.records){
    const row=make('div');row.append(make('p',record.periodStart+' to '+record.periodEnd+' · '+money(record.basePayCents)+' · '+record.status));
    if(record.status==='APPROVED'&&record.basePayCents>0){
     const ref=make('input');ref.type='text';ref.maxLength=180;ref.setAttribute('aria-label','Already-sent external payment reference for '+record.periodStart);
     const label=make('label','External payment reference');label.append(ref);
     const btn=make('button','Record already-sent base pay');btn.type='button';
     btn.addEventListener('click',async()=>{
      if(seq!==payrollEpoch||btn.disabled)return;
      if(ref.value.trim().length<12){row.append(make('p','Enter the actual external payment reference.'));return;}
      if(!ask('Confirm '+money(record.basePayCents)+' was ALREADY sent externally for this exact period. No money will move.'))return;
      btn.disabled=true;
      try{await api('/api/owner/sales-command/workforce/base-payroll/record-paid','POST',{managerId,periodIndex:record.periodIndex,amountCents:record.basePayCents,paymentReference:ref.value.trim(),confirm:'OWNER_RECORD_ALREADY_SENT_BASE_PAY'});if(seq===payrollEpoch)await loadBasePayroll();}
      catch(err){if(seq===payrollEpoch){btn.disabled=false;row.append(make('p','Record unavailable: '+err.message));}}
     });row.append(label,btn);
    }
    out.append(row);
   }
  }catch(err){if(seq===payrollEpoch)out.append(make('p','Payroll records unavailable: '+err.message));}
 }
 $('basePayrollLoad').addEventListener('click',loadBasePayroll);
 let recognitionEpoch=0;
 function resetRecognition(){
  recognitionEpoch++;$('recognitionAwardActions').replaceChildren();for(const id of ['recognitionLedger','recognitionQualityReviewed','recognitionQualityPassed'])$(id).checked=false;
  $('recognitionResult').textContent='Review the selected periods and manager before attesting evidence.';
 }
 for(const id of ['recognitionManager','recognitionWeek','month'])$(id).addEventListener('change',resetRecognition);
 for(const id of ['recognitionLedger','recognitionQualityReviewed','recognitionQualityPassed'])$(id).addEventListener('change',()=>{recognitionEpoch++;$('recognitionAwardActions').replaceChildren();$('recognitionResult').textContent='Evidence changed. Review eligibility again.';});
 $('recognitionForm').addEventListener('submit',async e=>{
  e.preventDefault();const out=$('recognitionResult'),button=$('recognitionRun');if(button.disabled)return;
  const seq=++recognitionEpoch,managerId=$('recognitionManager').value,month=$('month').value,weekStart=$('recognitionWeek').value;
  button.disabled=true;$('recognitionAwardActions').replaceChildren();out.textContent='Reading reconciled sales and signed terms…';
  try{
   const d=await api('/api/owner/sales-command/workforce/recognition','POST',{managerId,month,weekStart,ledgerComplete:$('recognitionLedger').checked,qualityReviewed:$('recognitionQualityReviewed').checked,qualityPassed:$('recognitionQualityPassed').checked});
   if(seq!==recognitionEpoch)return;
   const names={RISING_STAR:'Rising Star',CERTIFIED_CLOSER:'Certified Closer',REVENUE_CHAMPION:'Revenue Champion',ELITE:'Elite Account Manager',PRESIDENTS_CLUB:"President’s Club"};
   const awards=d.result.eligibleForOwnerReview.map(x=>names[x]||x);
   const actions=$('recognitionAwardActions');
   const evidence={managerId,month,weekStart,ledgerComplete:$('recognitionLedger').checked,qualityReviewed:$('recognitionQualityReviewed').checked,qualityPassed:$('recognitionQualityPassed').checked};
   for(const awardCode of d.result.eligibleForOwnerReview){
    const grant=make('button','Record '+(names[awardCode]||awardCode));grant.type='button';
    grant.addEventListener('click',async()=>{
     if(seq!==recognitionEpoch||grant.disabled)return;
     if(!evidence.ledgerComplete||!evidence.qualityReviewed||!evidence.qualityPassed)return;
     if(!ask('Record this nonfinancial achievement for the selected employee? A closed statement and current evidence will be rechecked.'))return;
     grant.disabled=true;
     try{
      await api('/api/owner/sales-command/workforce/awards','POST',{...evidence,awardCode,confirm:'OWNER_CONFIRMED_NONFINANCIAL_AWARD'});
      if(seq===recognitionEpoch){grant.textContent='Recorded: '+(names[awardCode]||awardCode);out.append(make('p','Achievement recorded. No pay or promotion change.'));}
     }catch(err){if(seq===recognitionEpoch){grant.disabled=false;out.append(make('p','Award not recorded: '+err.message));}}
    });
    actions.append(grant);
   }

   out.replaceChildren(make('p','Recorded sales: week '+money(d.weeklyRevenueCents)+' · month '+money(d.monthlyRevenueCents)),make('p',awards.length?'Eligible for owner review: '+awards.join(' · '):'No eligible achievements on the submitted evidence.'),make('p','No award granted. Owner attestations are not independent verification. No compensation or promotion change.'));
  }catch(err){if(seq===recognitionEpoch)out.textContent='Recognition review unavailable: '+err.message;}
  finally{if(seq===recognitionEpoch)button.disabled=!managers.some(r=>r.active);else if(button.disabled&&managers.some(r=>r.active))button.disabled=false;}
 });
 async function workforcePolicy(){
  const r=await api('/api/owner/sales-command/workforce/policy'),p=r.policy;
  const line=t=>money(t.hourlyCents)+'/hr · at least '+money(t.weeklyQuotaCents)+'/week · '+(t.commissionBps/100)+'% eligible gross profit · Spanish '+t.spanish;
  $('workforcePolicy').textContent='Proposed new agreements: Standard '+line(p.standard)+'; Senior '+line(p.senior)+'. Biweekly base pay; payout lag pending compliance review. Existing signed terms unchanged; new V2 terms require exact monthly quota and rate confirmation.';
 }
 $('workforceReview').addEventListener('submit',async e=>{
  e.preventDefault();const result=$('workforceResult');result.textContent='Reading reconciled sales ledger…';
  try{
   const params=new URLSearchParams({managerId:$('workforceManager').value,tier:$('workforceTier').value,startDate:$('workforceStart').value,throughDate:$('workforceThrough').value});
   const data=await api('/api/owner/sales-command/workforce/review?'+params),r=data.review;
   if(r.ramp){result.textContent='Recorded receipts '+money(r.revenueCents)+'. Standard AM: 10 full selling days after training and clearance; $500 in first 5 and $500 in next 5; $1,000 total minimum; third selling week $750. Legacy calendar review is not a verified selling-day assessment. Obtain actual selling-day evidence and review with owner; no automatic retention or payroll decision.';
    const clocks=data.sellingDayAssessment?.shiftEvidence;
    result.textContent+=clocks?' Clock dates recorded · '+clocks.recordedDates+'. Full calling shifts for review · '+(clocks.reviewDates.join(', ')||'none')+'. Confirm access, training, outages, leave and reconciled receipts.':' Clock or clearance evidence unavailable.';
    return;}
   result.textContent='Collected '+money(r.revenueCents)+' / '+money(r.targetCents)+' · Grade '+(r.grade??'not graded')+' · '+r.newPayingCustomers+' new paying customers · Day 10 milestone: '+r.twoCustomerMilestone+'. Ledger completeness not verified; review lead quality and signed terms. No payroll or personnel action.';
   const d=r.day10Review;
   if(d&&d.band!=='LEGACY_REVIEW'&&!r.ramp){
    const labels={BELOW_MINIMUM:'below 50% retention floor',FINAL_WARNING:'final warning range',CONDITIONAL:'conditional retention range',MEETS:'meets target',EXCEEDS:'exceeds target',EXCEPTIONAL:'exceptional'};
    result.textContent+=' Day-10 benchmark (provisional): '+(d.band==='PENDING'?'pending; target '+money(d.targetCents)+'; minimum '+money(d.minimumCents):money(d.collectedCents)+' / '+money(d.targetCents)+' through '+d.throughDate+'; '+(labels[d.band]||'review required')+'. Confirm actual scheduled opportunity and signed policy before retention decision.');
   }
  }catch(err){result.textContent='Review unavailable: '+err.message;}
 });
 workforcePolicy().catch(e=>{$('workforcePolicy').textContent='Proposed policy unavailable: '+e.message;});
 $('month').value=monthNow();
 setActionButtons(false);
 $('refresh').addEventListener('click',()=>safeRun(refresh,'Report loaded.'));
 $('termsForm').addEventListener('submit',event=>{
  event.preventDefault();
  safeRun(async()=>{
   const tier=$('tier').value,terms={standard_hold_v1:{confirmMonthlyQuotaCents:216700,confirmCommissionBps:900,confirmHoldDays:30,confirmSeparateMonthlyPayout:true},senior_hold_v1:{confirmMonthlyQuotaCents:433300,confirmCommissionBps:1200,confirmHoldDays:30,confirmSeparateMonthlyPayout:true},standard_v2:{confirmMonthlyQuotaCents:216700,confirmCommissionBps:900},senior_v2:{confirmMonthlyQuotaCents:433300,confirmCommissionBps:1200}}[tier];
   if(!ask('Confirm the actual signed agreement for this contractor and month: '+$('tier').selectedOptions[0].textContent+'. This policy calculates commission on eligible GROSS PROFIT after the fixed monthly collected-sales quota, NOT a percentage of all collected sales. If the signed agreement differs, cancel and reconcile it; never substitute this policy. Confirm?'))return;
   await api('/api/owner/sales-command/terms','POST',{
    managerId:$('termsManager').value,month:$('month').value,tier,...(terms||{}),
    agreementReference:$('agreementRef').value.trim(),confirm:'SIGNED_AGREEMENT_CONFIRMED'
   });
  },'Monthly terms recorded for owner review.');
 });
 async function attestCloser(){
  const actualCloser=$('actualCloser').value,closureEvidence=$('closureEvidence').value.trim();
  if(!actualCloser||closureEvidence.length<12)throw Error('Select actual closer and enter at least 12 characters of evidence.');
  const data=await api('/api/owner/sales-command/closure-attribution','POST',{orderId:$('creditOrder').value,managerId:$('creditManager').value,actualCloser,closureEvidence,confirm:'OWNER_ATTESTED_ACTUAL_CLOSER'});
  if(data.durable!==true||data.commissionAwarded!==false)throw Error('SALE_CLOSER_NOT_CONFIRMED');
  return actualCloser;
 }
 $('recordCloser').addEventListener('click',()=>safeRun(async()=>{if(!ask('Record the actual closer only? No commission or payroll payment is created.'))return;await attestCloser();},'Actual closer recorded. No commission awarded.'));
 $('creditForm').addEventListener('submit',event=>{
  event.preventDefault();
  safeRun(async()=>{
   if(!ask('Verify Square capture, credited account ownership, vendor invoices, delivery labor and payment fees before recording?'))return;
   const actualCloser=await attestCloser();
   let closerTerms={};
   if(actualCloser!=='MANAGER_CLOSED'){
    if(!ask('The owner or both parties closed this order. Only proceed if the actual signed commission terms explicitly support this manager credit. Otherwise cancel; closer attribution is saved without awarding credit. Confirm signed terms reviewed?'))throw Error('Closer attribution recorded; commission credit not created.');
    const evidence=window.prompt('Enter the signed agreement reference and clause supporting this manager credit (12–500 characters).','')?.trim();if(!evidence||evidence.length<12||evidence.length>500)throw Error('Closer attribution saved; signed terms evidence is required before manager credit.');closerTerms={closerTermsConfirmation:'SIGNED_TERMS_SUPPORT_MANAGER_CREDIT',closerTermsEvidence:evidence};
   }
   await api('/api/owner/sales-command/credits','POST',{
    orderId:$('creditOrder').value,managerId:$('creditManager').value,source:$('saleSource').value,
    directCostCents:cents('directCost'),laborCents:cents('laborCost'),
    processingCents:cents('processingCost'),refundCents:0,
    costEvidence:$('costEvidence').value.trim(),...closerTerms,confirm:'OWNER_VERIFIED_CAPTURE_AND_COSTS'
   });
  },'Paid order reconciled.');
 });
 $('closeMonth').addEventListener('click',()=>safeRun(async()=>{
  if(!ask('Close this finished month? Draft statement values lock after close.'))return;
  await api('/api/owner/sales-command/statements/close','POST',{
   managerId:$('actionManager').value,month:$('month').value,confirm:'CLOSE_MONTH_FOR_OWNER_REVIEW'
  });
 },'Month statement closed in DRAFT.'));
 const action=kind=>'/api/owner/sales-command/statements/'+encodeURIComponent($('actionManager').value)+'/'+encodeURIComponent($('month').value)+'/'+kind;
 $('approveMonth').addEventListener('click',()=>safeRun(async()=>{
  if(!ask('Approve the locked commission statement? Confirm current provider refund/chargeback status was checked and reconciled. No money will be sent.'))return;
  await api(action('approve'),'POST',{confirm:'APPROVE_COMMISSION_STATEMENT',confirmProviderDisputesReviewed:true});
 },'Commission statement approved. No money sent.'));
 $('paidMonth').addEventListener('click',()=>safeRun(async()=>{
  const paymentReference=$('paymentRef').value.trim();
  if(paymentReference.length<8)throw Error('Enter the external payment reference after a real transfer.');
  if(!ask('Have you ALREADY sent the separate commission payment using your provider, after reviewing current refund/chargeback status? This only records your confirmation.'))return;
  await api(action('paid'),'POST',{confirm:'RECORD_ALREADY_SENT_PAYMENT',paymentReference,confirmProviderDisputesReviewed:true});
 },'External payment reference recorded; SBC did not send money.'));
 refresh().catch(e=>notice('Unable to load Sales Command: '+e.message,true));
})();
