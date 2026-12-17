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
 let commercialEpoch=0;
 async function loadCommercial(){
  const seq=++commercialEpoch,rows=$('commercialRows'),status=$('commercialStatus');
  rows.replaceChildren();status.textContent='Reading daily operating snapshot…';
  $('commercialLifecycleRows')?.replaceChildren();if($('commercialLifecycleStatus'))$('commercialLifecycleStatus').textContent='Awaiting current daily snapshot…';
  try{
   const response=await fetch('/api/owner/sales-command/commercial-execution',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json();
   if(seq!==commercialEpoch)return;
   if(!response.ok||data.ok!==true||data.readOnly!==true||data.result?.automaticOutreach!==false)throw Error(data.code||'Snapshot unavailable');
   const r=data.result,lead=r.leads,w=r.workforce,v=r.revenue;
   const add=(label,value)=>{const tr=document.createElement('tr'),th=document.createElement('th'),td=document.createElement('td');th.scope='row';th.textContent=label;td.textContent=value;tr.append(th,td);rows.append(tr);};
   add('Revenue',money(v.todayCents)+' recorded today · '+money(v.dailyGapCents)+' remaining to '+money(v.dailyTargetCents)+' target · '+v.paidToday+' captured orders');
   add('Customer acquisition',lead.unassignedPool+' qualified unassigned records (not confirmed untouched) · '+lead.assignedToActiveManagers+' assigned to active AM accounts · '+lead.dueFollowUps+' due callbacks · '+(lead.coverageWithoutReplenishmentDays===null?'No modeled demand':lead.coverageWithoutReplenishmentDays+' days without replenishment'));
   add('Logged sales activity',r.activity?r.activity.attempts+' attempts · '+r.activity.conversations+' conversations · '+r.activity.quotes+' quotes · '+r.activity.appointments+' appointments (recorded events only)':'Activity evidence unavailable');
   add('Hiring and expansion',w.activeManagers+' active AM accounts · '+w.launchManagerGap+' gap to initial two · '+w.activeResearchers+' researcher accounts · '+w.recommendedResearchers+' recommended at 1:2 · review signed terms and reserve before hiring');
   add('System reliability',(data.recoveryRequired===true?'Recovery hold':data.recoveryRequired===false?'Recovery not required by runtime':'Recovery state unavailable')+' · '+(data.writerReady===true?'Writer reports ready':data.writerReady===false?'Writer not ready':'Writer state unavailable')+' · authenticated live acceptance still required');
   add('Customer delivery',r.fulfillment.capturedOrdersWithoutRecordedDelivery+' captured orders without recorded delivery stage · independently verify delivery evidence; customer satisfaction unavailable');
   add('Recurring revenue','Not verified in this snapshot. Review active subscriptions and renewal evidence separately; do not treat one-time sales as MRR.');
   add('Profitability','Review hiring economics, actual costs and signed compensation; no inferred net profit.');
   status.textContent=r.date+' Miami · '+r.caveat;
   void loadLifecyclePriorities(seq);
  }catch(e){if(seq===commercialEpoch){rows.replaceChildren();status.textContent='Commercial snapshot unavailable: '+e.message+'; missing data is not zero.';if($('commercialLifecycleStatus'))$('commercialLifecycleStatus').textContent='Revenue action evidence unavailable.';}}
 }
 async function loadLifecyclePriorities(seq){
  const host=$('commercialLifecycleRows'),status=$('commercialLifecycleStatus');if(!host||!status)return;
  host.replaceChildren();status.textContent='Reading scoped revenue priorities…';
  try{
   const response=await fetch('/api/sbc/sales/actions/today?limit=1',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const d=await response.json().catch(()=>({}));
   if(seq!==commercialEpoch)return;
   const c=d.counts,metrics=[['paymentReviews','Payment reviews'],['inboundReviews','Inbound requests'],['dueCallbacks','Due callbacks'],['qualifiedReview','Qualified next action'],['meetingPrep','Meeting preparation'],['meetingReviews','Meeting reviews'],['checkoutRecovery','Checkout reviews'],['quoteRecovery','Quote reviews'],['renewalReview','Renewal reviews'],['newResearchLeads','Research opportunities']];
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