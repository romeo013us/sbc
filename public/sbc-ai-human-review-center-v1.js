'use strict';
(function(){
 const ROOT_ID='sbc-ai-human-review-center';
 const esc=(value)=>String(value??'');
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const btn=(label,handler)=>{const node=el('button',label);node.type='button';node.className='btn small';node.addEventListener('click',handler);return node;};
 const styles=()=>{if(document.getElementById('sbc-ai-human-review-styles'))return;const s=el('style');s.id='sbc-ai-human-review-styles';s.textContent='#'+ROOT_ID+'{margin:16px 0;padding:16px;border:1px solid #31536b;border-radius:14px;background:linear-gradient(135deg,#101f2e,#172d40);color:#f3f7fb}#'+ROOT_ID+' h2{margin:0 0 6px;font-size:19px}#'+ROOT_ID+' p{margin:6px 0;color:#c8d6e2}#'+ROOT_ID+' .sbc-hr-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}#'+ROOT_ID+' .sbc-hr-item{padding:12px;margin:10px 0;border:1px solid #38546a;border-radius:10px;background:#0d1925}#'+ROOT_ID+' .sbc-hr-item strong{color:#fff}#'+ROOT_ID+' .sbc-hr-meta{font-size:12px;color:#a9bfd0}#'+ROOT_ID+' button:disabled{opacity:.55;cursor:wait}#'+ROOT_ID+' [data-risk=critical],#'+ROOT_ID+' [data-risk=high]{border-color:#b56b42}#'+ROOT_ID+' .sbc-hr-status{min-height:22px}';document.head.appendChild(s);};
 async function request(url,options={}){const response=await fetch(url,{credentials:'same-origin',cache:'no-store',...options});let data={};try{data=await response.json();}catch{}if(!response.ok||data.ok!==true)throw Error(/^[A-Z0-9_]+$/.test(data.code||data.error||'')?(data.code||data.error):'REQUEST_FAILED');return data;}
 function mount(){
  if(window.state?.me?.role!=='owner'||window.state?.view!=='dashboard')return;
  const home=document.querySelector('#sbc-owner-daily-home');if(!home||document.getElementById(ROOT_ID))return;
  styles();const panel=el('section');panel.id=ROOT_ID;panel.setAttribute('aria-label','AI Human Review Center');
  const heading=el('h2','AI Human Review Center');const intro=el('p','Review AI recommendations before any separately controlled customer or business action. Approval does not execute calls, payments, checkout, or fulfillment.');
  const status=el('p','Checking review service…');status.className='sbc-hr-status';status.setAttribute('aria-live','polite');const aiReadiness=el('p','Checking AI recommendation readiness…');aiReadiness.className='sbc-hr-status';aiReadiness.setAttribute('aria-live','polite');
  const actions=el('div');actions.className='sbc-hr-actions';const filter=el('select');filter.setAttribute('aria-label','Review queue status');[['pending','Pending'],['approved','Approved'],['rejected','Rejected'],['needs_information','Needs information'],['expired','Expired']].forEach(([value,label])=>{const option=el('option',label);option.value=value;filter.append(option);});const refresh=btn('Refresh queue',load);const plan=btn('Prepare automation items for review',planAutomation);actions.append(filter,refresh,plan);
  const list=el('div');list.setAttribute('aria-live','polite');
  const discovery=el('section');discovery.className='sbc-hr-item';discovery.append(el('strong','Verified customer discovery'));
  discovery.append(el('p','Load a customer’s existing CRM inquiries, review the recorded wording, and explicitly confirm which business needs the customer stated. Only verified inquiries can be used.'));
  const customerInput=el('input');customerInput.type='text';customerInput.maxLength=100;customerInput.placeholder='CRM customer ID';customerInput.setAttribute('aria-label','CRM customer ID');
  const preferredLanguageSelect=el('select');preferredLanguageSelect.setAttribute('aria-label','Recommendation language');[['en','English'],['es','Español']].forEach(([value,label])=>{const option=el('option',label);option.value=value;preferredLanguageSelect.append(option);});const inquiryLoad=btn('Load CRM inquiries',loadInquiries);const inquiryStatus=el('p','No customer loaded.');inquiryStatus.setAttribute('aria-live','polite');
  const inquiryList=el('div');const needsList=el('div');const previewOutput=el('div');const previewButton=btn('Generate no-cost 30-specialist preview',runSpecialistPreview);previewButton.disabled=true;const aiRecommendationButton=btn('Generate AI-enriched recommendation',runAiRecommendation);aiRecommendationButton.disabled=true;const previewActions=el('div');previewActions.className='sbc-hr-actions';previewActions.append(previewButton,aiRecommendationButton);
  const discoveryActions=el('div');discoveryActions.className='sbc-hr-actions';discoveryActions.append(customerInput,preferredLanguageSelect,inquiryLoad);
  discovery.append(discoveryActions,inquiryStatus,inquiryList,el('strong','Currently confirmed needs'),needsList,previewActions,previewOutput);
  panel.append(heading,intro,status,aiReadiness,actions,discovery,list);home.prepend(panel);
  let discoveryBusy=false,activeNeedsCustomerId=null,pendingRecommendationKey=null;
  customerInput.addEventListener('input',()=>{activeNeedsCustomerId=null;pendingRecommendationKey=null;previewButton.disabled=true;aiRecommendationButton.disabled=true;previewOutput.replaceChildren();inquiryStatus.textContent='Customer changed. Reload CRM inquiries and active needs before generating a recommendation.';});
  const needCatalog=[
   ['single_page_web_presence','One-page website / web presence'],
   ['multi_page_web_presence','Multi-page website'],
   ['google_business_profile_visibility','Google Business Profile visibility'],
   ['custom_workflow_or_integration','Custom workflow or integration'],
   ['social_profile_setup','Social profile setup']
  ];
  const newId=()=>window.crypto?.randomUUID?window.crypto.randomUUID():'need-'+Date.now()+'-'+Math.random().toString(36).slice(2,10);
  async function loadInquiries(){
   if(discoveryBusy)return;const customerId=customerInput.value.trim();if(!customerId){inquiryStatus.textContent='Enter a CRM customer ID first.';return;}
   discoveryBusy=true;inquiryLoad.disabled=true;inquiryStatus.textContent='Loading verified CRM inquiries…';inquiryList.replaceChildren();needsList.replaceChildren();
   try{
    const data=await request('/api/ai/account-manager/customer-inquiries?customerId='+encodeURIComponent(customerId));
    inquiryStatus.textContent=(data.businessName||'Customer '+customerId)+' · '+data.inquiries.length+' CRM inquiry record(s). Review each inquiry before confirming needs.';
    if(!data.inquiries.length)inquiryList.append(el('p','No CRM inquiries are available for this customer.'));
    for(const inquiry of data.inquiries){
     const card=el('article');card.className='sbc-hr-item';card.append(el('strong','Inquiry '+esc(inquiry.id)),el('p','Service: '+esc(inquiry.serviceSlug||'Not recorded')+' · Intent: '+esc(inquiry.intent||'Not recorded')+' · Status: '+esc(inquiry.status||'Not recorded')),el('p',esc(inquiry.message||'No inquiry text available.')));
     if(inquiry.contactVerified!==true){card.append(el('p','Not eligible: CRM inquiry contact verification is missing.'));inquiryList.append(card);continue;}
     const picks=el('div');picks.className='sbc-hr-actions';const selected=[];
     for(const [code,label] of needCatalog){const wrap=el('label');const check=el('input');check.type='checkbox';check.value=code;check.addEventListener('change',()=>{if(check.checked)selected.push(code);else{const at=selected.indexOf(code);if(at>=0)selected.splice(at,1);}});wrap.append(check,document.createTextNode(' '+label));picks.append(wrap);}
     const confirm=btn('Confirm selected customer needs',async()=>{
      if(!selected.length){inquiryStatus.textContent='Select at least one need that the inquiry explicitly supports.';return;}
      if(!window.confirm('Confirm that this CRM inquiry supports the selected customer need(s)?'))return;
      confirm.disabled=true;
      try{await request('/api/ai/account-manager/confirm-customer-needs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customerId,inquiryId:inquiry.id,needCodes:[...selected],idempotencyKey:newId()})});inquiryStatus.textContent='Customer need confirmation recorded. Refreshing active needs…';await loadNeeds(customerId);}
      catch(error){inquiryStatus.textContent='Confirmation not recorded: '+error.message+'.';}
      finally{confirm.disabled=false;}
     });
     card.append(picks,confirm);inquiryList.append(card);
    }
    await loadNeeds(customerId);
   }catch(error){inquiryStatus.textContent='CRM inquiry lookup unavailable: '+error.message+'. No change was made.';}
   finally{discoveryBusy=false;inquiryLoad.disabled=false;}
  }
  async function loadNeeds(customerId){
   activeNeedsCustomerId=null;previewButton.disabled=true;aiRecommendationButton.disabled=true;needsList.replaceChildren();
   try{const data=await request('/api/ai/account-manager/customer-needs?customerId='+encodeURIComponent(customerId));
    if(!data.items?.length){needsList.append(el('p','No active owner-confirmed needs.'));return;}activeNeedsCustomerId=customerId;previewButton.disabled=false;aiRecommendationButton.disabled=false;
    for(const item of data.items){const row=el('div');row.className='sbc-hr-item';row.append(el('p',esc(item.needCode)+' · Evidence: '+esc(item.evidenceSummary)),el('p','CRM source: '+esc(item.sourceRef)+' · Confirmed: '+esc(item.confirmedAt||'Not recorded')));
     row.append(btn('Revoke confirmation',async()=>{
      const reason=window.prompt('Why should this customer need confirmation be revoked?');if(!reason?.trim())return;
      if(!window.confirm('Record an auditable revocation?'))return;
      try{await request('/api/ai/account-manager/revoke-customer-needs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customerId,sourceRef:item.sourceRef,reason:reason.trim(),needCodes:[item.needCode],idempotencyKey:newId()})});await loadNeeds(customerId);inquiryStatus.textContent='Need confirmation revoked. The specialist engine will no longer treat it as active.';}
      catch(error){inquiryStatus.textContent='Revocation not recorded: '+error.message+'.';}
     }));needsList.append(row);
    }
   }catch(error){previewButton.disabled=true;aiRecommendationButton.disabled=true;needsList.append(el('p','Active need records unavailable: '+error.message+'.'));}
  }
  async function runAiRecommendation(){
   if(window.state?.me?.role!=='owner'||aiRecommendationButton.disabled||discoveryBusy)return;
   const customerId=customerInput.value.trim();if(!customerId||activeNeedsCustomerId!==customerId)return;
   const approved=window.confirm('Authorize ONE AI-enriched specialist recommendation for this customer? This may incur model-provider charges. All usage must pass through the shared spend ledger and the $100 weekly total cap; the system must stop if budget or ledger checks fail. No customer message, phone call, checkout, payment, or fulfillment will be executed. Continue?');
   if(!approved)return;
   aiRecommendationButton.disabled=true;previewOutput.replaceChildren(el('p','Generating AI-enriched recommendation. Provider use is subject to the shared weekly spend ledger and owner execution gate…'));
   try{
    const result=await request('/api/ai/account-manager/specialist-recommendation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customerId,taskType:'solution_consulting',preferredLanguage:preferredLanguageSelect.value,approveModelExecution:true,idempotencyKey:(pendingRecommendationKey||(pendingRecommendationKey=newId()))})});
    const details=el('article');details.className='sbc-hr-item';
    details.append(el('strong','AI recommendation submitted for human review'));
    details.append(el('p','Status: '+esc(result.status||'Submitted')+' · Review ID: '+esc(result.reviewId||'Pending confirmation')));
    details.append(el('p','Model: '+esc(result.model||'Not reported')+' · Provider: '+esc(result.provider||'Not reported')));
    if(result.usage)details.append(el('p','Usage: '+esc(result.usage.inputTokens??result.usage.input_tokens??'—')+' input tokens · '+esc(result.usage.outputTokens??result.usage.output_tokens??'—')+' output tokens'));
    details.append(el('p','Human approval is still required. No customer contact, checkout, payment, fulfillment, or other external action was executed.'));
    previewOutput.replaceChildren(details);pendingRecommendationKey=null;status.textContent='AI recommendation submitted. Refreshing the pending human-review queue…';filter.value='pending';selectedStatus='pending';await load();
   }catch(error){previewOutput.replaceChildren(el('p','AI recommendation was not confirmed: '+error.message+'. Check the spend ledger and service readiness before retrying.'));}
   finally{aiRecommendationButton.disabled=activeNeedsCustomerId!==customerInput.value.trim();}
  }
  async function runSpecialistPreview(){
   if(window.state?.me?.role!=='owner'||previewButton.disabled)return;
   const customerId=customerInput.value.trim();if(!customerId||activeNeedsCustomerId!==customerId)return;
   previewButton.disabled=true;previewOutput.replaceChildren(el('p','Building evidence-backed preview. No paid model call or customer action will occur…'));
   try{
    const result=await request('/api/ai/account-manager/specialist-preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customerId,taskType:'solution_consulting',preferredLanguage:preferredLanguageSelect.value})});
    const preview=result.preview;const card=el('article');card.className='sbc-hr-item';
    card.append(el('strong','No-cost specialist diagnosis preview'));
    card.append(el('p','Confirmed needs: '+(preview.confirmedNeeds.join(', ')||'None')));
    card.append(el('p','Solution-fit status: '+preview.solutionFit.status+' · '+preview.solutionFit.reason));
    for(const offer of preview.solutionFit.recommendations||[])card.append(el('p',offer.name+' · '+offer.price+' · '+offer.rationale));
    card.append(el('p','Specialist sequence: '+preview.specialistPlan.steps.map(step=>step.specialistId+' ('+step.state+')').join(' → ')));
    card.append(el('p','Missing context: '+([...new Set(preview.specialistPlan.steps.flatMap(step=>step.missingInputs))].join(', ')||'None listed')));
    card.append(el('p','Paid model used: No · Spend: $0 · Human review created: No · External actions: Disabled'));
    const details=el('details');details.append(el('summary','Inspect evidence and full specialist plan'));const body=el('pre');body.textContent=JSON.stringify({evidence:preview.evidence,specialistPlan:preview.specialistPlan},null,2);body.style.whiteSpace='pre-wrap';body.style.overflowWrap='anywhere';details.append(body);card.append(details);
    previewOutput.replaceChildren(card);
   }catch(error){previewOutput.replaceChildren(el('p','Specialist preview unavailable: '+error.message+'. No paid model or external action was run.'));}
   finally{previewButton.disabled=activeNeedsCustomerId!==customerInput.value.trim();}
  }
  let busy=false,selectedStatus='pending';filter.addEventListener('change',()=>{selectedStatus=filter.value;load();});
  async function load(){if(busy||!panel.isConnected)return;busy=true;refresh.disabled=true;plan.disabled=true;filter.disabled=true;status.textContent='Loading owner review queue…';list.replaceChildren();
   try{const state=await request('/api/ai/human-review/status');if(!state.enabled){status.textContent='Review storage is not activated. Database migration and schema verification are still required.';return;}
    try{const ai=await request('/api/ai/account-manager/status');const recommendation=ai.specialistRecommendations||{};aiReadiness.textContent=recommendation.enabled?'AI enrichment ready · '+esc(recommendation.model||'approved model')+' · Shared weekly spend cap: $100.':'AI enrichment locked · '+esc(recommendation.reason||ai.reason||'service not ready')+' · Shared weekly spend cap: $100.';}catch(_){aiReadiness.textContent='AI enrichment readiness unavailable. Paid model execution remains gated.';}
    const data=await request('/api/ai/human-review/items?status='+encodeURIComponent(selectedStatus)+'&limit=100');status.textContent=data.count+' '+selectedStatus.replace('_',' ')+' item(s) · Owner review only';
    if(!data.items?.length){list.append(el('p','No '+selectedStatus.replace('_',' ')+' AI recommendations.'));return;}
    for(const item of data.items){const card=el('article');card.className='sbc-hr-item';card.dataset.risk=esc(item.risk);
     card.append(el('strong',esc(item.title||'AI recommendation')),el('p',esc(item.recommendation)),el('p',esc(item.rationale)),el('p','Risk: '+esc(item.risk)+' · Stage: '+esc(item.taskType)+' · Customer: '+esc(item.customerId)),el('p','Source: '+esc(item.sourceRef||'Not supplied')),el('p','Created: '+esc(item.createdAt||'Not supplied')),el('p','Missing information: '+((item.missingInformation||[]).join('; ')||'None listed')));
     if(item.proposedPlan&&Object.keys(item.proposedPlan).length){const planDetails=el('details');planDetails.append(el('summary','Proposed specialist plan'));const planBody=el('pre');planBody.textContent=JSON.stringify(item.proposedPlan,null,2);planBody.style.whiteSpace='pre-wrap';planBody.style.overflowWrap='anywhere';planDetails.append(planBody);card.append(planDetails);}
     if(Array.isArray(item.evidence)&&item.evidence.length){const evidence=el('details');const summary=el('summary','Evidence ('+item.evidence.length+')');const body=el('pre');body.textContent=JSON.stringify(item.evidence,null,2);body.style.whiteSpace='pre-wrap';evidence.append(summary,body);card.append(evidence);}
     if(item.status==='pending'){const controls=el('div');controls.className='sbc-hr-actions';
      controls.append(btn('Approve recommendation',()=>decide(item,'approved')),btn('Reject',()=>decide(item,'rejected')),btn('Request information',()=>decide(item,'needs_information')));card.append(controls);
     }else{card.append(el('p','Decision: '+esc(item.status)+' · '+esc(item.decidedAt||'Timestamp unavailable')),el('p','Decision note: '+esc(item.decisionNote||'No note recorded')));}
     list.append(card);
    }
   }catch(error){status.textContent='Review queue unavailable: '+error.message+'. No action was taken.';}
   finally{busy=false;refresh.disabled=false;plan.disabled=selectedStatus!=='pending';filter.disabled=false;}
  }
  async function decide(item,decision){if(window.state?.me?.role!=='owner')return;let note='';if(decision!=='approved'){note=window.prompt(decision==='rejected'?'Why are you rejecting this recommendation?':'What information is needed?')||'';if(!note.trim())return;}
   if(!window.confirm(decision==='approved'?'Approve this recommendation for the next separately authorized step? This will not execute it.':'Record this human review decision?'))return;
   try{await request('/api/ai/human-review/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reviewId:item.id,customerId:item.customerId,decision,note})});status.textContent='Decision recorded. No downstream action was executed.';await load();}
   catch(error){status.textContent='Decision not confirmed: '+error.message+'. Refresh the queue before retrying.';}
  }
  async function planAutomation(){if(window.state?.me?.role!=='owner'||busy||selectedStatus!=='pending')return;plan.disabled=true;status.textContent='Preparing bounded automation recommendations…';try{const result=await request('/api/ai/human-review/automation/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({limit:10})});status.textContent='Automation planning complete: '+result.queued+' queued for review, '+result.held+' held. No actions executed.';await load();}catch(error){status.textContent='Automation planning unavailable: '+error.message+'. No actions were executed.';}finally{plan.disabled=false;}}
  load();
 }
 let scheduled=false;function queue(){if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;mount();});}
 function ready(){mount();if(window.MutationObserver)new MutationObserver(queue).observe(document.documentElement,{childList:true,subtree:true});window.addEventListener('sbc:state-updated',queue);}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();+offer.price+' · '+offer.rationale));
    card.append(el('p','Specialist sequence: '+preview.specialistPlan.steps.map(step=>step.specialistId+' ('+step.state+')').join(' → ')));
    card.append(el('p','Missing context: '+[...new Set(preview.specialistPlan.steps.flatMap(step=>step.missingInputs))].join(', ')||'None listed'));
    card.append(el('p','Paid model used: No · Spend: $0 · Human review created: No · External actions: Disabled'));
    const details=el('details');details.append(el('summary','Inspect evidence and full specialist plan'));const body=el('pre');body.textContent=JSON.stringify({evidence:preview.evidence,specialistPlan:preview.specialistPlan},null,2);body.style.whiteSpace='pre-wrap';body.style.overflowWrap='anywhere';details.append(body);card.append(details);
    previewOutput.replaceChildren(card);
   }catch(error){previewOutput.replaceChildren(el('p','Specialist preview unavailable: '+error.message+'. No paid model or external action was run.'));}
   finally{previewButton.disabled=false;}
  }
  let busy=false,selectedStatus='pending';filter.addEventListener('change',()=>{selectedStatus=filter.value;load();});
  async function load(){if(busy||!panel.isConnected)return;busy=true;refresh.disabled=true;plan.disabled=true;filter.disabled=true;status.textContent='Loading owner review queue…';list.replaceChildren();
   try{const state=await request('/api/ai/human-review/status');if(!state.enabled){status.textContent='Review storage is not activated. Database migration and schema verification are still required.';return;}
    const data=await request('/api/ai/human-review/items?status='+encodeURIComponent(selectedStatus)+'&limit=100');status.textContent=data.count+' '+selectedStatus.replace('_',' ')+' item(s) · Owner review only';
    if(!data.items?.length){list.append(el('p','No '+selectedStatus.replace('_',' ')+' AI recommendations.'));return;}
    for(const item of data.items){const card=el('article');card.className='sbc-hr-item';card.dataset.risk=esc(item.risk);
     card.append(el('strong',esc(item.title||'AI recommendation')),el('p',esc(item.recommendation)),el('p',esc(item.rationale)),el('p','Risk: '+esc(item.risk)+' · Stage: '+esc(item.taskType)+' · Customer: '+esc(item.customerId)),el('p','Source: '+esc(item.sourceRef||'Not supplied')),el('p','Created: '+esc(item.createdAt||'Not supplied')),el('p','Missing information: '+((item.missingInformation||[]).join('; ')||'None listed')));
     if(item.proposedPlan&&Object.keys(item.proposedPlan).length){const planDetails=el('details');planDetails.append(el('summary','Proposed specialist plan'));const planBody=el('pre');planBody.textContent=JSON.stringify(item.proposedPlan,null,2);planBody.style.whiteSpace='pre-wrap';planBody.style.overflowWrap='anywhere';planDetails.append(planBody);card.append(planDetails);}
     if(Array.isArray(item.evidence)&&item.evidence.length){const evidence=el('details');const summary=el('summary','Evidence ('+item.evidence.length+')');const body=el('pre');body.textContent=JSON.stringify(item.evidence,null,2);body.style.whiteSpace='pre-wrap';evidence.append(summary,body);card.append(evidence);}
     if(item.status==='pending'){const controls=el('div');controls.className='sbc-hr-actions';
      controls.append(btn('Approve recommendation',()=>decide(item,'approved')),btn('Reject',()=>decide(item,'rejected')),btn('Request information',()=>decide(item,'needs_information')));card.append(controls);
     }else{card.append(el('p','Decision: '+esc(item.status)+' · '+esc(item.decidedAt||'Timestamp unavailable')),el('p','Decision note: '+esc(item.decisionNote||'No note recorded')));}
     list.append(card);
    }
   }catch(error){status.textContent='Review queue unavailable: '+error.message+'. No action was taken.';}
   finally{busy=false;refresh.disabled=false;plan.disabled=selectedStatus!=='pending';filter.disabled=false;}
  }
  async function decide(item,decision){if(window.state?.me?.role!=='owner')return;let note='';if(decision!=='approved'){note=window.prompt(decision==='rejected'?'Why are you rejecting this recommendation?':'What information is needed?')||'';if(!note.trim())return;}
   if(!window.confirm(decision==='approved'?'Approve this recommendation for the next separately authorized step? This will not execute it.':'Record this human review decision?'))return;
   try{await request('/api/ai/human-review/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reviewId:item.id,customerId:item.customerId,decision,note})});status.textContent='Decision recorded. No downstream action was executed.';await load();}
   catch(error){status.textContent='Decision not confirmed: '+error.message+'. Refresh the queue before retrying.';}
  }
  async function planAutomation(){if(window.state?.me?.role!=='owner'||busy||selectedStatus!=='pending')return;plan.disabled=true;status.textContent='Preparing bounded automation recommendations…';try{const result=await request('/api/ai/human-review/automation/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({limit:10})});status.textContent='Automation planning complete: '+result.queued+' queued for review, '+result.held+' held. No actions executed.';await load();}catch(error){status.textContent='Automation planning unavailable: '+error.message+'. No actions were executed.';}finally{plan.disabled=false;}}
  load();
 }
 let scheduled=false;function queue(){if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;mount();});}
 function ready(){mount();if(window.MutationObserver)new MutationObserver(queue).observe(document.documentElement,{childList:true,subtree:true});window.addEventListener('sbc:state-updated',queue);}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();