'use strict';
/* Owner-only, read-only Revenue Engine runtime status. No activation or write actions. */
(()=>{
 const $=id=>document.getElementById(id);
 const button=$('sbcRevenueEngineRefresh');
 const status=$('sbcRevenueEngineStatus');
 const cards=$('sbcRevenueEngineCards');
 const blockers=$('sbcRevenueEngineBlockers');
 if(!button||!status||!cards||!blockers)return;
 const count=value=>Number.isFinite(Number(value))?String(Number(value)):'—';
 const date=value=>value?String(value):'Not recorded';
 const card=(label,value,note)=>{
  const box=document.createElement('article');
  box.className='kpi';
  const title=document.createElement('span');title.textContent=label;
  const metric=document.createElement('strong');metric.textContent=String(value??'—');
  const detail=document.createElement('small');detail.textContent=note||'';
  box.append(title,metric,detail);cards.append(box);
 };
 const label=value=>String(value||'unknown').replaceAll('_',' ');
 const diagnostics=runtime=>'Last blocked: '+(runtime?.lastBlockedReason?label(runtime.lastBlockedReason):'none recorded')+' · Last error: '+(runtime?.lastErrorCode?label(runtime.lastErrorCode):'none recorded');
 async function refresh(){
  button.disabled=true;status.textContent='Checking Revenue Engine runtime…';cards.replaceChildren();blockers.replaceChildren();
  try{
   const response=await fetch('/api/sbc/revenue-engine/readiness',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||data.ok!==true||data.readOnly!==true)throw Error(response.status===403?'Owner access required.':'Runtime readiness unavailable.');
   const autopilot=data.checks?.revenueAutopilot||{};
   const reconciliation=data.checks?.paidOrderReconciliation||{};
   const outbound=data.checks?.outboundDispatch||{};
   const checkout=data.checks?.officeBoxSubscriptionCheckout||{};
   const officebox=data.checks?.officeBoxRevenueEvidence||{};
   const campaigns=data.checks?.organicCampaigns||{};
   card('Revenue Autopilot',label(autopilot.status),'Configured: '+Boolean(autopilot.configured)+' · '+label(autopilot.execution)+' · worker leader: '+Boolean(autopilot.runtime?.workerLeader)+' · last cycle: '+date(autopilot.runtime?.lastCycleAt)+' · '+diagnostics(autopilot.runtime));
   card('Paid-order reconciliation',label(reconciliation.status),'Configured: '+Boolean(reconciliation.configured)+' · '+label(reconciliation.execution)+' · worker leader: '+Boolean(reconciliation.runtime?.workerLeader)+' · last cycle: '+date(reconciliation.runtime?.lastCycleAt)+' · '+diagnostics(reconciliation.runtime));
   card('Outbound dispatch',label(outbound.status),outbound.note||'Execution is not independently verified.');
   card('Office Box checkout',label(checkout.status),checkout.note||'Square monthly checkout readiness; execution not verified.');
   card('Office Box revenue evidence',officebox.routeRegistered?'route registered':'route not registered',officebox.coverage||'Revenue evidence scope unavailable.');
   card('Organic campaigns',campaigns.routeRegistered?'route registered':'route not registered',campaigns.note||'Publishing is not verified.');
   const list=Array.isArray(data.blockers)?data.blockers:[];
   if(list.length){for(const item of list){const li=document.createElement('li');li.textContent=label(item);blockers.append(li);}}
   else{const li=document.createElement('li');li.textContent='No global blockers reported by this snapshot.';blockers.append(li);}
   status.textContent='Snapshot updated '+date(data.generatedAt)+' · runtime role: '+label(data.runtimeRole)+' · autonomy paused: '+Boolean(data.paused)+'.';
   if(data.productionActivationPerformed!==false)status.textContent+=' Activation state is not certified.';
  }catch(error){
   status.textContent='Unable to load Revenue Engine status: '+error.message;
   const li=document.createElement('li');li.textContent='Readiness unavailable; do not assume any worker is active.';blockers.append(li);
  }finally{button.disabled=false;}
 }
 button.addEventListener('click',refresh);
})();
