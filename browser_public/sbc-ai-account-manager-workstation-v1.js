'use strict';
(function(){
 const PANEL_ID='sbc-ai-account-manager-workstation-v1';
 function element(tag,text){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;}
 function button(label){const node=element('button',label);node.type='button';node.className='btn small';return node;}
 function makeId(){return 'sbc-conv-'+(window.crypto?.randomUUID?window.crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12));}
 async function request(url,options={}){
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(options.headers||{})},...options});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.code||data.error||'Request failed ('+response.status+')');
  return data;
 }
 function mount(){
  const actor=window.state?.me;
  if(actor?.role!=='owner')return;
  const host=document.getElementById('sbc-owner-daily-home');
  if(!host||document.getElementById(PANEL_ID))return;
  const panel=element('section');panel.id=PANEL_ID;panel.style.cssText='margin:18px 0;padding:20px;border:1px solid #31506e;border-radius:14px;background:linear-gradient(145deg,#101d2b,#17283a);color:#f5f8fc;box-shadow:0 12px 32px rgba(0,0,0,.18)';
  const heading=element('h2','SBC AI Account Manager · Conversation Workstation');heading.style.cssText='margin:0 0 6px;font-size:20px;color:#fff';
  const intro=element('p','Test a real consultative conversation against verified CRM context. One Account Manager coordinates the 30 specialists on demand.');intro.style.cssText='margin:0 0 12px;color:#c6d3e0';
  const status=element('p','Checking model, spend-ledger and conversation-memory readiness…');status.setAttribute('role','status');status.style.cssText='padding:10px 12px;border-radius:8px;background:#0b1520;color:#f7c66b';
  const controls=element('div');controls.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin:14px 0';
  function field(labelText,input){const wrap=element('label');wrap.style.cssText='display:flex;flex-direction:column;gap:5px;color:#dce7f1;font-size:13px';wrap.append(element('span',labelText),input);return wrap;}
  function input(placeholder){const n=element('input');n.type='text';n.placeholder=placeholder;n.autocomplete='off';n.style.cssText='width:100%;box-sizing:border-box;padding:10px;border:1px solid #526b82;border-radius:8px;background:#0b1520;color:#fff';return n;}
  const customer=input('Verified CRM customer ID');customer.maxLength=100;
  const conversation=input('Conversation ID');conversation.maxLength=120;conversation.value=makeId();
  const language=element('select');language.style.cssText='padding:10px;border:1px solid #526b82;border-radius:8px;background:#0b1520;color:#fff';for(const [value,label] of [['en','English'],['es','Español']]){const option=element('option',label);option.value=value;language.append(option);}
  controls.append(field('CRM customer ID',customer),field('Conversation ID · keep this to resume',conversation),field('Response language',language));
  const toolbar=element('div');toolbar.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 14px';
  const load=button('Load conversation history'),fresh=button('New conversation ID'),copy=button('Copy conversation ID');
  toolbar.append(load,fresh,copy);
  const transcript=element('div');transcript.setAttribute('aria-live','polite');transcript.style.cssText='display:flex;flex-direction:column;gap:9px;max-height:420px;overflow:auto;padding:12px;border:1px solid #344b61;border-radius:10px;background:#0b1520;min-height:90px';
  transcript.append(element('p','Conversation messages will appear here. No customer messages are sent from this workstation.'));
  const composer=element('div');composer.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;margin-top:12px';
  const message=element('textarea');message.rows=3;message.maxLength=4000;message.placeholder='Ask a useful discovery question, explain a solution, or respond to an objection…';message.style.cssText='width:100%;box-sizing:border-box;padding:12px;border:1px solid #526b82;border-radius:8px;background:#0b1520;color:#fff;resize:vertical';
  const send=button('Generate AI response');send.style.cssText='align-self:stretch;min-width:160px;background:#d86c27;color:#fff;border:0;font-weight:700';
  composer.append(message,send);
  const result=element('div');result.style.cssText='margin-top:10px;color:#c6d3e0;font-size:13px';
  const safety=element('p','Owner-only test mode · Every model turn requires your confirmation and is charged to the shared $100 weekly ceiling. AI output is a draft only; no calls, texts, emails, checkout, payments or fulfillment are executed.');safety.style.cssText='margin:12px 0 0;color:#aebfd0;font-size:12px;line-height:1.5';
  panel.append(heading,intro,status,controls,toolbar,transcript,composer,result,safety);
  host.prepend(panel);
  let ready=false,busy=false;
  function lock(reason){ready=false;status.textContent=reason;status.style.background='#33291a';status.style.color='#ffd18a';load.disabled=true;send.disabled=true;}
  function renderMessages(items){
   transcript.replaceChildren();
   if(!items.length){transcript.append(element('p','No saved messages in this conversation yet.'));return;}
   for(const item of items){
    const card=element('article');card.style.cssText='padding:10px 12px;border-radius:8px;max-width:94%;background:'+(item.role==='assistant'?'#1b344a':'#26313d')+';align-self:'+(item.role==='assistant'?'flex-start':'flex-end');
    const label=element('strong',item.role==='assistant'?'SBC AI Account Manager':'You');label.style.cssText='display:block;margin-bottom:5px;color:'+(item.role==='assistant'?'#8fc8ff':'#ffd09b');
    const body=element('p',item.content||'');body.style.cssText='margin:0;white-space:pre-wrap;overflow-wrap:anywhere;color:#f5f8fc';
    card.append(label,body);if(item.createdAt){const time=element('small',String(item.createdAt));time.style.cssText='display:block;margin-top:6px;color:#aebfd0';card.append(time);}transcript.append(card);
   }
   transcript.scrollTop=transcript.scrollHeight;
  }
  async function checkReady(){
   lock('Checking readiness…');
   try{
    const data=await request('/api/ai/account-manager/status');
    if(data.enabled!==true){lock('AI conversation is locked: '+(data.reason||'provider execution is not enabled')+'. No model call was made.');return;}
    if(data.conversationMemory!==true){lock('Persistent conversation storage is not verified. Apply and verify the conversation schema before using multi-turn mode.');return;}
    if(data.spendLedger!==true){lock('Shared AI spend ledger is not ready. No model call was made.');return;}
    ready=true;status.textContent='READY · '+(data.selectedModel||'Approved model')+' · Persistent memory verified · Shared spend ledger active';status.style.background='#123b2b';status.style.color='#a8f0c6';load.disabled=false;send.disabled=false;
   }catch(error){lock('Readiness unavailable: '+error.message+'. No model call was made.');}
  }
  async function loadHistory(){
   if(!ready||busy)return;
   if(!customer.value.trim()||!conversation.value.trim()){result.textContent='Enter both the CRM customer ID and conversation ID.';return;}
   busy=true;load.disabled=true;send.disabled=true;result.textContent='Loading verified customer conversation…';
   try{
    const q=new URLSearchParams({customerId:customer.value.trim(),conversationId:conversation.value.trim(),limit:'40'});
    const data=await request('/api/ai/account-manager/conversation-history?'+q.toString());
    renderMessages(data.messages||[]);result.textContent='Loaded '+(data.messages||[]).length+' saved message(s) for '+data.customerId+'.';
   }catch(error){result.textContent='History not loaded: '+error.message+'. No conversation was changed.';}
   finally{busy=false;load.disabled=!ready;send.disabled=!ready;}
  }
  load.addEventListener('click',loadHistory);
  fresh.addEventListener('click',()=>{if(busy)return;conversation.value=makeId();transcript.replaceChildren(element('p','New conversation ID created. Load history to verify that it has no saved messages.'));result.textContent='A new conversation ID was created; the previous conversation remains saved.';});
  copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(conversation.value);result.textContent='Conversation ID copied.';}catch(_){result.textContent='Copy is unavailable in this browser. Select the conversation ID field to copy it.';}});
  send.addEventListener('click',async()=>{
   if(!ready||busy||window.state?.me?.role!=='owner')return;
   const text=message.value.trim(),customerId=customer.value.trim(),conversationId=conversation.value.trim();
   if(!customerId||!conversationId||!text){result.textContent='Enter a CRM customer ID, conversation ID and message.';return;}
   if(!window.confirm('Generate one AI conversation response using the approved provider and shared spend ledger? This may incur model charges under the $100 weekly cap. The response stays in this owner workstation; no customer message is sent.'))return;
   busy=true;send.disabled=true;load.disabled=true;result.textContent='Generating a grounded response…';
   try{
    const data=await request('/api/ai/account-manager/conversation-turn',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({approveModelExecution:true,customerId,conversationId,message:text,preferredLanguage:language.value})});
    message.value='';
    busy=false;
    await loadHistory();
    const plan=data.specialistPlan?.steps?.map(step=>step.specialistId).join(' → ');
    result.textContent=(data.responseGuard?.accepted===false?'Safe fallback used. ':'Response generated. ')+(plan?'Specialists: '+plan+'. ':'')+'Conversation memory: '+(data.conversationMemory||'unknown')+'. No customer message is sent; delivery authorized: '+String(data.deliveryAuthorized===true)+'.';
   }catch(error){result.textContent='AI response was not confirmed: '+error.message+'. Check conversation history before retrying; no customer message was sent.';}
   finally{busy=false;load.disabled=!ready;send.disabled=!ready;}
  });
  checkReady();
 }
 let scheduled=false;
 function queue(){if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;mount();});}
 function ready(){mount();if(window.MutationObserver)new MutationObserver(queue).observe(document.documentElement,{childList:true,subtree:true});window.addEventListener('sbc:state-updated',queue);}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();