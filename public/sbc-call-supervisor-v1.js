'use strict';
(()=>{
 const panel=document.getElementById('sbcSupervisor360'),status=document.getElementById('sbcSupervisorStatus'),rows=document.getElementById('sbcSupervisorRows'),button=document.getElementById('sbcSupervisorRefresh');
 if(!panel||!status||!rows||!button)return;
 let busy=false;
 function clear(message){rows.replaceChildren();status.textContent=message}
 function date(value){if(!value)return '—';const n=Date.parse(value);return Number.isFinite(n)?new Date(n).toLocaleString('en-US',{timeZone:'America/New_York'}):'—'}
 async function refresh(){
  if(busy||!panel.open||document.hidden)return;busy=true;button.disabled=true;
  try{
   const response=await fetch('/api/v6606/crm/call-command/supervisor',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error('not available');const data=await response.json();
   if(data.ok!==true||!Array.isArray(data.calls))throw Error('not confirmed');
   if(!panel.open||document.hidden)return;
   rows.replaceChildren();
   for(const call of data.calls){const row=document.createElement('tr');for(const value of [call.manager,call.state,date(call.startedAt),date(call.verifiedAt)]){const cell=document.createElement('td');cell.textContent=String(value??'—');row.append(cell)}rows.append(row)}
   status.textContent=(data.calls.length?'Recent SBC browser call attempts shown.':'No recent active candidates found.')+' '+(data.coverageComplete?'Provider checks complete for the bounded candidate set.':'Coverage incomplete; do not assume no calls.')+' Checked '+date(data.checkedAt)+' ET. Audio supervision unavailable.';
  }catch{clear('Current call status unavailable. No live connection or absence of calls can be confirmed.')}
  finally{busy=false;button.disabled=false}
 }
 panel.addEventListener('toggle',()=>{if(panel.open)void refresh();else clear('Open to check current provider evidence.')});
 button.addEventListener('click',refresh);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear('Status cleared while hidden.');else void refresh()});
 setInterval(refresh,20000);
})();