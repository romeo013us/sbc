'use strict';
(()=>{
 const $=id=>document.getElementById(id),status=$('status');
 let ready=false,readOnly=true,taskBusy=false,clockBusy=false,clockKnown=false,clockOpen=false,owner=false,mutationBusy=false;
 const deadline=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'});
 async function api(url,body){
  const opt={credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
  if(body!==undefined){opt.method='POST';opt.headers['Content-Type']='application/json';opt.body=JSON.stringify(body)}
  const r=await fetch(url,opt),v=await r.json();if(!r.ok||!v||typeof v!=='object'||v.ok===false)throw Error(v?.error||'Request failed');return v;
 }
 function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
 function due(t){const n=Date.parse(t.dueAt||'');return Number.isFinite(n)?n:Infinity}
 async function tasks(){
  if(!ready||taskBusy||mutationBusy)return;taskBusy=true;$('refresh').disabled=true;
  const host=$('tasks');$('count').textContent='Refreshing assigned work…';
  try{
   const v=await api('/api/production-workstation/lifecycle');if(!ready)return;
   if(v.ok!==true||!Array.isArray(v.tasks)||!Number.isSafeInteger(v.total)||v.total<0||v.tasks.length!==Math.min(v.total,100)||v.tasks.some(t=>!t||typeof t.id!=='string'||!t.id.trim())||new Set(v.tasks.map(t=>t.id)).size!==v.tasks.length)throw Error('Unconfirmed assignment response');
   readOnly=v.readOnly!==false;clockControls();const closed=t=>['Completed','Cancelled','Canceled'].includes(t.status);const rows=v.tasks.slice().sort((a,b)=>Number(closed(a))-Number(closed(b))||(due(a)-due(b))||a.id.localeCompare(b.id));
   const cards=rows.map((t,i)=>{
    const card=document.createElement('article');card.className='task';
    const time=due(t),when=Number.isFinite(time)?(time<Date.now()?'Overdue: ':'Due: ')+deadline.format(time)+' ET':'No confirmed deadline';
    card.append(node('h3',(i===0&&!closed(t)?'Next assignment · ':'')+(t.title||'Assignment')),node('p',[t.type,t.priority,t.phase,when].filter(Boolean).join(' · ')),node('p',t.notes||'No instructions supplied.'));
    if(owner)card.append(node('p','Assigned employee: '+t.assignedTo));if(t.customerLinked)card.append(node('p',t.orderId?'Linked customer order: '+t.orderId:'Awaiting owner verification of captured customer order.'));
    const history=document.createElement('details');history.append(node('summary','Evidence history · '+(t.events||[]).length+' recorded actions'));
    for(const e of t.events||[])history.append(node('p',[e.action,e.at,e.actorId,e.note,e.reference].filter(Boolean).join(' · ')));
    card.append(history);
    if(t.followupTaskId)card.append(node('p','Customer satisfaction & growth review task: '+t.followupTaskId));
    const artifactPanel=document.createElement('details'),artifactList=document.createElement('div'),artifactStatus=node('p','Open to load private proof files.');
    artifactStatus.setAttribute('role','status');
    artifactPanel.append(node('summary','Private proof files'),artifactStatus,artifactList);
    const endpoint='/api/production-workstation/lifecycle/'+encodeURIComponent(t.id)+'/artifacts';
    const proofInputs=[];
    async function loadFiles(){
     if(!ready)return;
     artifactStatus.textContent='Checking stored files…';
     try{
      const result=await api(endpoint);if(result.ok!==true||!Array.isArray(result.artifacts))throw Error('Unconfirmed files');
      const files=result.artifacts;
      artifactList.replaceChildren(...files.map(f=>{
       const row=document.createElement('p'),link=node('a',f.name+' · '+Math.ceil(f.size/1024)+' KB');
       link.href=endpoint+'/'+encodeURIComponent(f.sha);link.download=f.name;
       row.append(link);
       if(proofInputs.length&&!readOnly){const use=node('button','Use for proof');use.type='button';use.onclick=()=>{proofInputs.forEach(input=>{input.value=f.reference;});artifactStatus.textContent='Stored file selected. Add review notes and submit proof.';};row.append(use);}
       return row;
      }));
      artifactStatus.textContent=files.length+' stored file(s). Download only; no malware scan or automatic QA is implied.';
     }catch(e){artifactList.replaceChildren();artifactStatus.textContent='Private proof files unavailable: '+e.message;}
    }
    artifactPanel.addEventListener('toggle',()=>{if(artifactPanel.open)void loadFiles();});
    if(!owner&&!readOnly&&['IN_PRODUCTION','REVISION_REQUIRED'].includes(t.phase)){
     const upload=document.createElement('form'),label=node('label','Upload PDF, PNG or JPEG (maximum 2 MB; 8 files per assignment)'),file=document.createElement('input'),button=node('button','Save private file');
     file.type='file';file.accept='.pdf,.png,.jpg,.jpeg';file.required=true;label.append(file);button.type='submit';upload.append(label,button);artifactPanel.append(upload);
     upload.onsubmit=async e=>{
      e.preventDefault();if(!ready||readOnly||mutationBusy||taskBusy)return;
      const f=file.files?.[0];if(!f||f.size>2*1024*1024){artifactStatus.textContent='Choose a file no larger than 2 MB.';return;}
      mutationBusy=true;button.disabled=true;$('refresh').disabled=true;
      try{
       const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('File could not be read'));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(f);});
       const mime=f.type||(/\.pdf$/i.test(f.name)?'application/pdf':/\.png$/i.test(f.name)?'image/png':'image/jpeg');
       const result=await api(endpoint,{name:f.name,mime,base64});
       if(result.ok!==true||!result.artifact?.reference)throw Error('Upload not confirmed');
       proofInputs.forEach(input=>{input.value=result.artifact.reference;});file.value='';await loadFiles();
      }catch(err){artifactStatus.textContent='File not confirmed: '+err.message;}
      finally{mutationBusy=false;button.disabled=readOnly;$('refresh').disabled=!ready;}
     };
    }
    card.append(artifactPanel);
    for(const a of t.actions||[]){
     const form=document.createElement('form'),label=node('label','Notes for '+a.action.replaceAll('_',' ')),notes=document.createElement('textarea'),ref=document.createElement('input'),refLabel=node('label',a.action==='link_order'?'Existing paid customer order ID':'Evidence reference (existing file, checklist, approval or receipt ID; no secret links)'),button=node('button',a.action.replaceAll('_',' '));
     notes.required=true;notes.minLength=12;notes.maxLength=1500;notes.rows=2;label.append(notes);ref.required=a.referenceRequired;ref.maxLength=250;refLabel.append(ref);if(a.action==='submit_proof')proofInputs.push(ref);
     button.type='submit';button.disabled=readOnly;form.append(label,refLabel,button);
     let pending=null;
     form.onsubmit=async ev=>{
      ev.preventDefault();if(mutationBusy||taskBusy||readOnly||!ready)return;
      const data={action:a.action,expectedRevision:t.revision,note:notes.value.trim(),reference:ref.value.trim()};
      const fingerprint=JSON.stringify(data);
      if(!pending||pending.fingerprint!==fingerprint)pending={fingerprint,requestId:crypto.randomUUID().replaceAll('-','')};
      mutationBusy=true;button.disabled=true;$('refresh').disabled=true;
      try{const v=await api('/api/production-workstation/lifecycle/'+encodeURIComponent(t.id),{...data,requestId:pending.requestId});if(v.ok!==true)throw Error('Unconfirmed action');status.textContent='Action saved and confirmed.';}
      catch(e){status.textContent='Action not confirmed: '+e.message+' · Reloading authoritative record.';}
      finally{mutationBusy=false;await tasks();}
     };
     card.append(form);
    }
    return card;
   });
   host.replaceChildren(...(cards.length?cards:[node('p','No open assignments confirmed.')]));
   $('count').textContent=v.total+' assignments and retained lifecycle records'+(v.total>rows.length?' (first '+rows.length+' shown)':'')+' · Earliest deadline first';
  }catch(e){if(ready){host.replaceChildren();$('count').textContent='Assignments unavailable: '+e.message;}}
  finally{taskBusy=false;$('refresh').disabled=!ready;}
 }
 function clockControls(){ $('in').disabled=owner||!ready||readOnly||clockBusy||!clockKnown||clockOpen;$('out').disabled=owner||!ready||readOnly||clockBusy||!clockKnown||!clockOpen; }
 async function clock(){
  try{
   const v=await api('/api/v9/time/status');if(!ready)return null;
   if(!Object.hasOwn(v,'open')||(v.open!==null&&(!v.open||typeof v.open!=='object'||typeof v.open.id!=='string'||!v.open.id||!Number.isFinite(Date.parse(v.open.clockIn))||v.open.clockOut)))throw Error('Unconfirmed clock status');
   clockOpen=v.open!==null;clockKnown=true;$('clock').textContent=clockOpen?'Clocked in':'Clocked out';return clockOpen;
  }catch(e){clockKnown=false;if(ready)$('clock').textContent='Clock status unavailable: '+e.message;return null;}
  finally{clockControls();}
 }
 async function clockAction(action){
  if(owner||!ready||readOnly||clockBusy||!clockKnown||!['in','out'].includes(action)||(action==='in')===clockOpen)return;
  clockBusy=true;clockControls();status.textContent='Checking time-clock action…';let accepted=false;
  try{await api('/api/v9/time/clock',{action,mode:'production'});accepted=true;}catch(_){/* Unknown write outcome; read authoritative clock state before offering retry. */}
  const observed=await clock();
  if(ready)status.textContent=accepted&&observed===(action==='in')?'Confirmed '+(action==='in'?'clock-in.':'clock-out.'):'Clock action not confirmed. '+(observed===null?'Refresh the workstation before retrying.':observed?'Current state: clocked in.':'Current state: clocked out.');
  clockBusy=false;clockControls();
 }
 $('refresh').onclick=tasks;$('in').onclick=()=>clockAction('in');$('out').onclick=()=>clockAction('out');clockControls();
 $('logout').onclick=async()=>{const b=$('logout');if(b.disabled)return;b.disabled=true;try{const result=await api('/api/logout',{});if(result.ok!==true||result.signedOut!==true)throw Error('Sign-out not confirmed');ready=false;clockKnown=false;clockControls();$('tasks').replaceChildren();$('desk').hidden=true;location.replace('/')}catch(e){b.disabled=false;status.textContent='Sign-out not confirmed. Please retry.'}};
 (async()=>{try{const me=await api('/api/me');if(!me.authenticated||!['fulfillment','owner'].includes(me.user?.role)||me.user?.active===false)throw Error('Production staff access required');try{globalThis.SBCWorkforceTheme?.attach(me.user.role,me.user.id);}catch(_){/* Optional visual preference must never block operational access. */}ready=true;owner=me.user.role==='owner';$('clockSection').hidden=owner;$('ownerBack').hidden=!owner;readOnly=Boolean(me.readOnly);$('identity').textContent=me.user.name+' · Production & Fulfillment';$('desk').hidden=false;$('logout').hidden=false;status.textContent=readOnly?'Read-only session: time-clock changes unavailable.':'Verified production employee session.';await Promise.all([tasks(),owner?Promise.resolve():clock()])}catch(e){status.textContent=e.message;$('access').hidden=false}})();
})();
