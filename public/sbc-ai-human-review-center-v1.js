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
  const status=el('p','Checking review service…');status.className='sbc-hr-status';status.setAttribute('aria-live','polite');
  const actions=el('div');actions.className='sbc-hr-actions';const filter=el('select');filter.setAttribute('aria-label','Review queue status');[['pending','Pending'],['approved','Approved'],['rejected','Rejected'],['needs_information','Needs information'],['expired','Expired']].forEach(([value,label])=>{const option=el('option',label);option.value=value;filter.append(option);});const refresh=btn('Refresh queue',load);const plan=btn('Prepare automation items for review',planAutomation);actions.append(filter,refresh,plan);
  const list=el('div');list.setAttribute('aria-live','polite');panel.append(heading,intro,status,actions,list);home.prepend(panel);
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