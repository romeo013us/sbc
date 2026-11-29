'use strict';
(()=>{
 const $=id=>document.getElementById(id),status=$('status');
 let ready=false,readOnly=true,taskBusy=false,clockBusy=false,clockKnown=false,clockOpen=false;
 const deadline=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'});
 async function api(url,body){
  const opt={credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
  if(body!==undefined){opt.method='POST';opt.headers['Content-Type']='application/json';opt.body=JSON.stringify(body)}
  const r=await fetch(url,opt),v=await r.json();if(!r.ok||!v||typeof v!=='object'||v.ok===false)throw Error(v?.error||'Request failed');return v;
 }
 function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
 function due(t){const n=Date.parse(t.dueAt||'');return Number.isFinite(n)?n:Infinity}
 async function tasks(){
  if(!ready||taskBusy)return;taskBusy=true;$('refresh').disabled=true;
  const host=$('tasks');$('count').textContent='Refreshing assigned work…';
  try{
   const v=await api('/api/production-workstation/tasks');if(!ready)return;
   if(v.ok!==true||!Array.isArray(v.tasks)||!Number.isSafeInteger(v.total)||v.total<0||v.tasks.length!==Math.min(v.total,100)||v.tasks.some(t=>!t||typeof t.id!=='string'||!t.id.trim())||new Set(v.tasks.map(t=>t.id)).size!==v.tasks.length)throw Error('Unconfirmed assignment response');
   const rows=v.tasks.slice().sort((a,b)=>(due(a)-due(b))||a.id.localeCompare(b.id));
   const cards=rows.map((t,i)=>{
    const card=document.createElement('article');card.className='task';
    const time=due(t),when=Number.isFinite(time)?(time<Date.now()?'Overdue: ':'Due: ')+deadline.format(time)+' ET':'No confirmed deadline';
    card.append(node('h3',(i===0?'Next assignment · ':'')+(t.title||'Assignment')),node('p',[t.type,t.priority,t.status,when].filter(Boolean).join(' · ')),node('p',t.notes||'No instructions supplied.'));return card;
   });
   host.replaceChildren(...(cards.length?cards:[node('p','No open assignments confirmed.')]));
   $('count').textContent=v.total+' open assignments'+(v.total>rows.length?' (first '+rows.length+' shown)':'')+' · Earliest deadline first';
  }catch(e){if(ready){host.replaceChildren();$('count').textContent='Assignments unavailable: '+e.message;}}
  finally{taskBusy=false;$('refresh').disabled=!ready;}
 }
 function clockControls(){ $('in').disabled=!ready||readOnly||clockBusy||!clockKnown||clockOpen;$('out').disabled=!ready||readOnly||clockBusy||!clockKnown||!clockOpen; }
 async function clock(){
  try{
   const v=await api('/api/v9/time/status');if(!ready)return null;
   if(!Object.hasOwn(v,'open')||(v.open!==null&&(!v.open||typeof v.open!=='object'||typeof v.open.id!=='string'||!v.open.id||!Number.isFinite(Date.parse(v.open.clockIn))||v.open.clockOut)))throw Error('Unconfirmed clock status');
   clockOpen=v.open!==null;clockKnown=true;$('clock').textContent=clockOpen?'Clocked in':'Clocked out';return clockOpen;
  }catch(e){clockKnown=false;if(ready)$('clock').textContent='Clock status unavailable: '+e.message;return null;}
  finally{clockControls();}
 }
 async function clockAction(action){
  if(!ready||readOnly||clockBusy||!clockKnown||!['in','out'].includes(action)||(action==='in')===clockOpen)return;
  clockBusy=true;clockControls();status.textContent='Checking time-clock action…';let accepted=false;
  try{await api('/api/v9/time/clock',{action,mode:'production'});accepted=true;}catch(_){/* Unknown write outcome; read authoritative clock state before offering retry. */}
  const observed=await clock();
  if(ready)status.textContent=accepted&&observed===(action==='in')?'Confirmed '+(action==='in'?'clock-in.':'clock-out.'):'Clock action not confirmed. '+(observed===null?'Refresh the workstation before retrying.':observed?'Current state: clocked in.':'Current state: clocked out.');
  clockBusy=false;clockControls();
 }
 $('refresh').onclick=tasks;$('in').onclick=()=>clockAction('in');$('out').onclick=()=>clockAction('out');clockControls();
 $('logout').onclick=async()=>{const b=$('logout');if(b.disabled)return;b.disabled=true;try{const result=await api('/api/logout',{});if(result.ok!==true||result.signedOut!==true)throw Error('Sign-out not confirmed');ready=false;clockKnown=false;clockControls();$('tasks').replaceChildren();$('desk').hidden=true;location.replace('/')}catch(e){b.disabled=false;status.textContent='Sign-out not confirmed. Please retry.'}};
 (async()=>{try{const me=await api('/api/me');if(!me.authenticated||me.user?.role!=='fulfillment'||me.user?.active===false)throw Error('Production staff access required');ready=true;readOnly=Boolean(me.readOnly);$('identity').textContent=me.user.name+' · Production & Fulfillment';$('desk').hidden=false;$('logout').hidden=false;status.textContent=readOnly?'Read-only session: time-clock changes unavailable.':'Verified production employee session.';await Promise.all([tasks(),clock()])}catch(e){status.textContent=e.message;$('access').hidden=false}})();
})();
