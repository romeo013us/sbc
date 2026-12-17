'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const criteria=[['independentClosing','Independent closing ability',25],['coldCalling','Cold calling',20],['objectionHandling','Objection handling',15],['spokenCommunication','Spoken communication',10],['customerDiscovery','Customer discovery',10],['accountOwnership','Account ownership',5],['technicalAptitude','Technical aptitude',5],['professionalism','Professionalism',5],['reliability','Reliability',5]];
 const grid=$('hiringScores');
 if(!grid)return;
 for(const [key,title,max] of criteria){
  const label=document.createElement('label');
  label.textContent=title+' (0–'+max+')';
  const input=document.createElement('input');input.id='score_'+key;input.type='number';input.min='0';input.max=String(max);input.step='1';input.required=true;input.value='0';
  label.append(input);grid.append(label);
 }
 const api=async(path,body)=>{
  const r=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});
  const v=await r.json().catch(()=>({}));
  if(!r.ok||!v.ok)throw Error(v.code||'Request failed');
  return v.result;
 };
 const output=(id,message,bad)=>{const el=$(id);el.textContent=message;el.classList.toggle('error',Boolean(bad));};
 $('hiringForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const scores=Object.fromEntries(criteria.map(([key])=>[key,Number($('score_'+key).value)]));
  const evidence=Object.fromEntries(['referenceVerified','salesEvidenceVerified','englishLive','spanishLive','closingSimulationPassed'].map(k=>[k,$('evidence_'+k).checked]));
  try{
   const r=await api('/api/owner/sales-command/hiring/evaluate',{tier:$('hiringTier').value,scores,evidence});
   output('hiringResult',r.score+'/100 · Target '+r.minimumScore+' · '+(r.scoreThresholdMet?'Score target met':'Score below target')+' · '+(r.missing.length?'Missing: '+r.missing.join(', '):'Required evidence recorded')+' · Owner review required.',false);
  }catch(err){output('hiringResult','Evaluation unavailable: '+err.message,true)}
 });
 const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
 // Validate the entire aggregate before showing any numeric comparison.
 function revenueIntelligenceValid(d){
  const n=x=>Number.isSafeInteger(x)&&x>=0,nullable=x=>x===null||n(x),date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
  if(!d||d.version!=='1'||!['CLASSIFIED','PARTIAL','NO_RECORDS'].includes(d.coverage)||d.timezone!=='America/New_York'||!Number.isFinite(Date.parse(d.observedAt))||d.automaticActions!==false||d.executionAllowed!==false||d.settlementCents!==null||d.netProfitCents!==null||d.conversionRate!==null||d.customerAcquisitionCostCents!==null)return false;
  const c=d.census,keys=['recordedCaptures','qaOrDemo','reversed','legacy','unverified','conflicts'];
  if(!c||!n(c.totalOrders)||keys.some(k=>!n(c[k]))||keys.reduce((sum,k)=>sum+c[k],0)!==c.totalOrders)return false;
  const periods=[d.current,d.previous];
  if(periods.some(p=>!p||p.days!==30||!date(p.start)||!date(p.endExclusive)||Date.parse(p.endExclusive)-Date.parse(p.start)!==30*86400000||!nullable(p.orders)||!nullable(p.capturedCents)||(p.orders===null)!==(p.capturedCents===null))||d.previous.endExclusive!==d.current.start||!d.today||d.today.businessDay!==d.current.endExclusive||!nullable(d.today.orders)||!nullable(d.today.capturedCents)||(d.today.orders===null)!==(d.today.capturedCents===null)||(d.current.capturedCents===null)!==(d.previous.capturedCents===null)||(d.current.capturedCents===null)!==(d.today.capturedCents===null))return false;
  const captureRows=rows=>Array.isArray(rows)&&rows.length<=30&&rows.every(r=>r&&typeof r.label==='string'&&r.label.length<=80&&n(r.orders)&&n(r.capturedCents))&&new Set(rows.map(r=>r.label)).size===rows.length;
  if(![d.products,d.industries,d.sources].every(rows=>captureRows(rows)&&rows.reduce((a,r)=>a+r.orders,0)===(d.current.orders??0)&&rows.reduce((a,r)=>a+r.capturedCents,0)===(d.current.capturedCents??0)))return false;
  if(d.current.orders!==null&&d.current.orders+d.previous.orders+d.today.orders>c.recordedCaptures)return false;
  if(d.changeCents!==(d.current.capturedCents===null?null:d.current.capturedCents-d.previous.capturedCents)||d.changePercent!==(d.current.capturedCents!==null&&d.previous.capturedCents>0?Math.round((d.current.capturedCents-d.previous.capturedCents)/d.previous.capturedCents*1000)/10:null))return false;
  const a=d.activity,activityKeys=['CONNECTED','NO_ANSWER','FOLLOW_UP_REQUESTED','BAD_NUMBER','DO_NOT_CONTACT','OTHER'];
  if(!a||!['UNAVAILABLE','PARTIAL','RECORDED'].includes(a.status))return false;
  if(a.status==='UNAVAILABLE')return a.recordedOutcomes===null&&a.outcomes===null&&Array.isArray(a.industries)&&a.industries.length===0;
  return n(a.recordedOutcomes)&&n(a.unverifiedRows)&&n(a.duplicateRows)&&a.outcomes&&activityKeys.every(k=>n(a.outcomes[k]))&&activityKeys.reduce((v,k)=>v+a.outcomes[k],0)===a.recordedOutcomes&&Array.isArray(a.industries)&&a.industries.length<=30&&a.industries.every(r=>r&&typeof r.label==='string'&&r.label.length<=80&&n(r.recordedOutcomes)&&n(r.connected)&&n(r.followUpRequested)&&r.connected+r.followUpRequested<=r.recordedOutcomes)&&new Set(a.industries.map(r=>r.label)).size===a.industries.length&&a.industries.reduce((v,r)=>v+r.recordedOutcomes,0)===a.recordedOutcomes&&a.industries.reduce((v,r)=>v+r.connected,0)===a.outcomes.CONNECTED&&a.industries.reduce((v,r)=>v+r.followUpRequested,0)===a.outcomes.FOLLOW_UP_REQUESTED;
 }
 function clearRevenueIntelligence(message){
  for(const id of ['revenueIntelligenceCards','revenueIntelligenceIndustry','revenueIntelligenceDetailRows'])$(id)?.replaceChildren();
  if($('revenueIntelligenceStatus'))$('revenueIntelligenceStatus').textContent=message;
 }
 function renderRevenueIntelligence(d){
  clearRevenueIntelligence('Recorded revenue intelligence unavailable; missing evidence is not zero.');
  const cards=$('revenueIntelligenceCards'),industry=$('revenueIntelligenceIndustry'),detail=$('revenueIntelligenceDetailRows'),status=$('revenueIntelligenceStatus');
  if(!cards||!industry||!detail||!status||!revenueIntelligenceValid(d))return false;
  const amount=v=>v===null?'Unavailable':money(v),count=v=>v===null?'Unavailable':String(v);
  const card=(label,value)=>{const box=document.createElement('article'),heading=document.createElement('span'),metric=document.createElement('strong');box.className='kpi';heading.textContent=label;metric.textContent=value;box.append(heading,metric);cards.append(box);};
  card('Last 30 completed Miami days',amount(d.current.capturedCents)+' · '+count(d.current.orders)+' recorded orders');
  card('Previous 30 completed days',amount(d.previous.capturedCents)+' · '+count(d.previous.orders)+' recorded orders');
  card('Change in recorded captures',d.changeCents===null?'Unavailable':money(d.changeCents)+(d.changePercent===null?' · no prior nonzero baseline':' · '+(d.changePercent>0?'+':'')+d.changePercent+'%'));
  if(d.activity.status!=='UNAVAILABLE')card('Recorded call outcomes',String(d.activity.recordedOutcomes)+' · '+d.activity.outcomes.CONNECTED+' connected · '+d.activity.outcomes.FOLLOW_UP_REQUESTED+' follow-up requested');
  else card('Recorded call outcomes','Unavailable');
  status.textContent=d.current.start+' through '+d.current.endExclusive+' (end excluded) · '+(d.coverage==='PARTIAL'?'Partial reconciliation; captured subset only.':d.coverage==='NO_RECORDS'?'No order records; capture totals unavailable.':'Classified current CRM order snapshot; capture evidence only.')+' Not independent settlement, net profit or a verified conversion funnel.';
  const table=(host,title,headers,rows,empty)=>{const h=document.createElement('h4');h.textContent=title;host.append(h);if(!rows.length){const p=document.createElement('p');p.textContent=empty;host.append(p);return;}const t=document.createElement('table'),head=document.createElement('thead'),tr=document.createElement('tr'),body=document.createElement('tbody');for(const name of headers){const th=document.createElement('th');th.scope='col';th.textContent=name;tr.append(th);}head.append(tr);t.append(head);for(const values of rows){const row=document.createElement('tr');for(const v of values){const td=document.createElement('td');td.textContent=String(v);row.append(td);}body.append(row);}t.append(body);host.append(t);};
  const captures=rows=>rows.map(r=>[r.label,String(r.orders),money(r.capturedCents)]);
  const activityByIndustry=new Map(d.activity.industries.map(r=>[r.label,r]));
  const capturedByIndustry=new Map(d.industries.map(r=>[r.label,r]));
  const labels=[...new Set([...capturedByIndustry.keys(),...activityByIndustry.keys()])];
  table(industry,'Recorded capture & sales activity by current CRM industry',['Industry','Captured orders','Recorded captures','Call outcomes','Follow-up requested'],labels.map(label=>{const c=capturedByIndustry.get(label),a=activityByIndustry.get(label);return [label,d.current.orders===null?'Unavailable':String(c?.orders??0),d.current.capturedCents===null?'Unavailable':money(c?.capturedCents??0),d.activity.status==='UNAVAILABLE'?'Unavailable':String(a?.recordedOutcomes??0),d.activity.status==='UNAVAILABLE'?'Unavailable':String(a?.followUpRequested??0)];}),'No scoped industry evidence in this window.');
  table(detail,'Captured orders by recorded product family',['Product family','Orders','Recorded captures'],captures(d.products),'No classified product captures in this window.');
  table(detail,'Captured orders by current CRM source',['Recorded source','Orders','Recorded captures'],captures(d.sources),'No classified source captures in this window.');
  if(d.activity.status!=='UNAVAILABLE')table(detail,'Recorded call outcomes (not verified dials)',['Outcome','Records'],Object.entries(d.activity.outcomes).map(([k,v])=>[k.toLowerCase().replaceAll('_',' '),String(v)]),'No recorded dispositions.');
  const q=document.createElement('p');q.textContent='All-time scoped order classification: '+d.census.recordedCaptures+' recorded captures · '+d.census.unverified+' unverified · '+d.census.conflicts+' conflicts · '+d.census.legacy+' legacy · '+d.census.qaOrDemo+' QA/demo · '+d.census.reversed+' reversed. '+(d.activity.status==='PARTIAL'?'Call evidence is partial: '+d.activity.unverifiedRows+' unverified records and '+d.activity.duplicateRows+' duplicate rows held. ':'')+'Industry/source reflect current recorded CRM fields; call dispositions and captures are independent populations, not conversion rates. No verified CAC, margin or net profit inferred.';detail.append(q);
  return true;
 }
 let commercialEpoch=0;
 async function loadCommercial(){
  const seq=++commercialEpoch,rows=$('commercialRows'),status=$('commercialStatus');
  rows.replaceChildren();status.textContent='Reading daily operating snapshot…';clearRevenueIntelligence('Checking owner capture evidence…');
  $('commercialLifecycleRows')?.replaceChildren();if($('commercialLifecycleStatus'))$('commercialLifecycleStatus').textContent='Awaiting current daily snapshot…';
  try{
   const response=await fetch('/api/owner/sales-command/commercial-execution',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json();
   if(seq!==commercialEpoch)return;
   if(!response.ok||data.ok!==true||data.readOnly!==true||data.result?.automaticOutreach!==false)throw Error(data.code||'Snapshot unavailable');
   const r=data.result,lead=r.leads,w=r.workforce,v=r.revenue;
   const add=(label,value)=>{const tr=document.createElement('tr'),th=document.createElement('th'),td=document.createElement('td');th.scope='row';th.textContent=label;td.textContent=value;tr.append(th,td);rows.append(tr);};
   const intelligenceReady=renderRevenueIntelligence(data.revenueIntelligence),today=intelligenceReady?data.revenueIntelligence.today:null;
   add('Revenue',today?.capturedCents!=null?money(today.capturedCents)+' recorded today · '+money(Math.max(0,v.dailyTargetCents-today.capturedCents))+' remaining to '+money(v.dailyTargetCents)+' target · '+today.orders+' capture records (not settlement)':'Reconciled capture evidence unavailable · daily target '+money(v.dailyTargetCents));
   add('Customer acquisition',lead.unassignedPool+' qualified unassigned records (not confirmed untouched) · '+lead.assignedToActiveManagers+' assigned to active AM accounts · '+lead.dueFollowUps+' due callbacks · '+(lead.coverageWithoutReplenishmentDays===null?'No modeled demand':lead.coverageWithoutReplenishmentDays+' days without replenishment'));
   add('Logged sales activity',r.activity?r.activity.attempts+' attempts · '+r.activity.conversations+' conversations · '+r.activity.quotes+' quotes · '+r.activity.appointments+' appointments (recorded events only)':'Activity evidence unavailable');
   add('Hiring and expansion',w.activeManagers+' active AM accounts · '+w.launchManagerGap+' gap to initial two · '+w.activeResearchers+' researcher accounts · '+w.recommendedResearchers+' recommended at 1:2 · review signed terms and reserve before hiring');
   add('System reliability',(data.recoveryRequired===true?'Recovery hold':data.recoveryRequired===false?'Recovery not required by runtime':'Recovery state unavailable')+' · '+(data.writerReady===true?'Writer reports ready':data.writerReady===false?'Writer not ready':'Writer state unavailable')+' · authenticated live acceptance still required');
   add('Customer delivery',r.fulfillment.capturedOrdersWithoutRecordedDelivery+' captured orders without recorded delivery stage · independently verify delivery evidence; customer satisfaction unavailable');
   add('Recurring revenue','Not verified in this snapshot. Review active subscriptions and renewal evidence separately; do not treat one-time sales as MRR.');
   add('Profitability','Review hiring economics, actual costs and signed compensation; no inferred net profit.');
   status.textContent=r.date+' Miami · '+r.caveat;
   void loadLifecyclePriorities(seq);
  }catch(e){if(seq===commercialEpoch){rows.replaceChildren();clearRevenueIntelligence('Recorded revenue intelligence unavailable; missing evidence is not zero.');status.textContent='Commercial snapshot unavailable: '+e.message+'; missing data is not zero.';if($('commercialLifecycleStatus'))$('commercialLifecycleStatus').textContent='Revenue action evidence unavailable.';}}
 }
 async function loadLifecyclePriorities(seq){
  const host=$('commercialLifecycleRows'),status=$('commercialLifecycleStatus');if(!host||!status)return;
  host.replaceChildren();status.textContent='Reading scoped revenue priorities…';
  try{
   const response=await fetch('/api/sbc/sales/actions/today?limit=1',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const d=await response.json().catch(()=>({}));
   if(seq!==commercialEpoch)return;
   const c=d.counts,metrics=[['paymentReviews','Payment reviews'],['inboundReviews','Inbound requests'],['dueCallbacks','Due callbacks'],['qualifiedReview','Qualified next action'],['meetingPrep','Meeting preparation'],['meetingReviews','Meeting reviews'],['checkoutRecovery','Checkout reviews'],['quoteRecovery','Quote reviews'],['renewalReview','Renewal reviews'],['retentionReview','Customer aftercare reviews'],['newResearchLeads','Research opportunities']];
   if(!response.ok||d.ok!==true||d.safety?.automaticOutreach!==false||d.safety?.paidTransactions!==false||!Number.isSafeInteger(d.total)||d.total<0||!Number.isFinite(Date.parse(d.generatedAt))||!c||metrics.some(([key])=>!Number.isSafeInteger(c[key])||c[key]<0)||metrics.reduce((a,[key])=>a+c[key],0)!==d.total)throw Error('INCOMPLETE_REVENUE_ACTION_EVIDENCE');
   for(const [key,title] of metrics){
    const box=document.createElement('article'),label=document.createElement('span'),value=document.createElement('strong');
    box.className='kpi';label.textContent=title;value.textContent=String(c[key]);box.append(label,value);host.append(box);
   }
   status.textContent=d.total+' active account review priorities · '+new Date(d.generatedAt).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET. No contact or payment authorized.';
  }catch{if(seq===commercialEpoch){host.replaceChildren();status.textContent='Revenue action evidence unavailable or incomplete; refresh to retry. Missing values are not zero.';}}
 }
 if($('commercialRefresh')){$('commercialRefresh').addEventListener('click',loadCommercial);void loadCommercial();}
 const cents=id=>{const raw=$(id).value;if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw))throw Error('Invalid amount: '+id);return Math.round(Number(raw)*100)};
 let capacityEpoch=0;
 const invalidate=()=>{capacityEpoch++;$('capacityResult').textContent='Inputs changed; calculate a new scenario.';};
 $('capacityForm').addEventListener('input',invalidate);$('forecastForm').addEventListener('input',invalidate);
 $('capacityForm').addEventListener('submit',async e=>{
  e.preventDefault();const seq=++capacityEpoch;
  output('capacityResult','Calculating planning scenario…',false);
  try{
   const n=id=>{if($(id).value.trim()==='')throw Error('Required: '+id);return Number($(id).value);};
   const r=await api('/api/owner/sales-command/hiring/capacity',{standardManagers:n('forecastStandard'),seniorManagers:n('forecastSenior'),researchers:n('capacityResearchers'),fulfillment:n('capacityFulfillment'),availableLeads:n('capacityLeads'),leadsPerManagerDay:n('capacityDemand'),researchLeadsPerDay:n('capacitySupply'),qualifiedYieldBps:Math.round(n('capacityYield')*100),weeklyResearchCostCents:cents('capacityResearchCost'),weeklyFulfillmentCostCents:cents('capacityFulfillmentCost'),monthlyRevenueCents:cents('forecastRevenue'),productGrossMarginBps:Math.round(n('forecastMargin')*100),fixedOverheadCents:cents('forecastOverhead')});
   if(seq!==capacityEpoch)return;
   if(r.simulationOnly!==true||r.automaticHiring!==false)throw Error('Unverified scenario');
   output('capacityResult','Researchers recommended: '+r.recommendedResearchers+' · Gap: '+r.researcherGap+' · New qualified leads/day: '+r.dailySupply+' · Demand/day: '+r.dailyDemand+' · Runway: '+(r.runwayDays===null?'No modeled depletion':r.runwayDays+' selling days')+' · '+r.alert+' · Leads after 40 days: '+r.leadsAfter40Days+' · Shortfall: '+r.shortfall40Days+' · Weekly base payroll: '+money(r.weeklyBasePayrollCents)+' · Monthly fixed cost: '+money(r.monthlyFixedCents)+' · Conservative break-even monthly revenue: '+(r.breakEvenMonthlyRevenueCents===null?'Unavailable':money(r.breakEvenMonthlyRevenueCents))+' · Forecast contribution: '+money(r.economics.estimatedOperatingContributionCents)+'. Reviewed inputs only; alerts are scenario-based, not live inventory or hiring clearance.',false);
  }catch(err){if(seq===capacityEpoch)output('capacityResult','Scenario unavailable: '+err.message,true);}
 });
 $('forecastForm').addEventListener('submit',async e=>{
  e.preventDefault();
  try{
   const body={monthlyRevenueCents:cents('forecastRevenue'),productGrossMarginBps:Math.round(Number($('forecastMargin').value)*100),
    standardManagers:Number($('forecastStandard').value),seniorManagers:Number($('forecastSenior').value),
    hoursPerWeek:Number($('forecastHours').value),fixedOverheadCents:cents('forecastOverhead')};
   const r=await api('/api/owner/sales-command/hiring/forecast',body);
   if(r.compensationPolicy!=='V2_PROPOSED_SIGNED_TERMS'||r.isForecast!==true||r.paymentInitiated!==false)throw Error('V2 forecast policy unavailable');
   output('forecastResult','Revenue '+money(r.monthlyRevenueCents)+' · Product gross profit '+money(r.monthlyGrossProfitCents)+' · Base pay '+money(r.monthlyBasePayCents)+' · Commission '+money(r.monthlyCommissionCents)+' · Other overhead '+money(r.fixedOverheadCents)+' · Estimated operating contribution '+money(r.estimatedOperatingContributionCents)+'. V2 proposed signed terms; equal revenue allocation; not actual net profit.',false);
  }catch(err){output('forecastResult','Forecast unavailable: '+err.message,true)}
 });
})();