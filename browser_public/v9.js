/* SBC Business Command Center V9 — Workforce, Training, Calling, Website Demo & Operations */
(function(){
  const V9 = {};
  const esc9 = s => String(s ?? '').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const money9 = n => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(n||0));
  const name9 = c => c?.businessName || c?.business_name || c?.companyName || c?.company_name || c?.name || c?.contactName || c?.contact_name || c?.phone || 'Unnamed';
  const dt9 = s => s ? new Date(s).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : '—';
  const minutes9 = (a,b) => Math.max(0,Math.round((new Date(b)-new Date(a))/60000));
  function data(){return state.data||{training:[],trainingProgress:{},certification:{},timeEntries:[],websiteDemos:{},customers:[],callReports:[],users:[],compensation:{}}}
  function isOwner(){return state.me?.role==='owner'}
  function certFor(uid){const users=data().users||[];const u=users.find(x=>x.id===uid);return u?.certified||data().certification?.status==='Certified'}
  function activeTime(){return (data().timeEntries||[]).find(x=>x.userId===state.me?.id&&!x.clockOut)||null}
  function timeTotal(entries){return (entries||[]).reduce((sum,e)=>{const end=e.clockOut||new Date().toISOString();let mins=minutes9(e.clockIn,end);for(const b of (e.breaks||[])){if(b.start&&b.end)mins-=minutes9(b.start,b.end)}if(e.activeBreak?.start)mins-=minutes9(e.activeBreak.start,new Date().toISOString());return sum+Math.max(0,mins)},0)}
  async function reload(){state.data=await api('/api/v9/bootstrap');state.catalog=state.data.catalog||state.catalog;render();}

  function injectNav(){
    const nav=document.querySelector('.sidebar nav'); if(!nav)return;
    // V55.10.1: the canonical index.html owns the sidebar. Do not inject a second
    // workforce/operations menu at runtime; duplicate injection was making the
    // sidebar unnecessarily long and could create competing navigation bindings.
    const oldLead=nav.querySelector('[data-view="leadverification"]'); if(oldLead)oldLead.remove();
  }

  function shell(title,eyebrow,body){return `<div class="crm-toolbar"><div><strong>${title}</strong><span>${eyebrow}</span></div></div>${body}`}

  function onboarding(){
    const d=data(), caller=!isOwner(), o=d.onboarding||{}, roster=d.onboardingRoster||[];
    if(caller){
      const x=o||{}; const approved=x.status==='Approved';
      return shell('SBC Contractor Onboarding',approved?'Onboarding approved — all employee workflows are available.':'Onboarding workspace — training is available now; complete onboarding items when ready.',
      `<div class="grid stats section"><div class="stat"><div class="label">STATUS</div><div class="value" style="font-size:18px">${esc9(x.status||'Incomplete')}</div><div class="sub">Complete when ready</div></div><div class="stat"><div class="label">LOCATION</div><div class="value" style="font-size:18px">${esc9(x.country||'—')}</div><div class="sub">Remote work country</div></div><div class="stat"><div class="label">TAX FORM</div><div class="value" style="font-size:18px">${esc9(x.taxFormStatus||'Pending')}</div><div class="sub">Provide requested tax documentation</div></div><div class="stat"><div class="label">TRAINING</div><div class="value" style="font-size:18px">${d.user?.active===false?'UNAVAILABLE':'UNLOCKED'}</div><div class="sub">Available immediately</div></div></div>
      <div class="card section"><div class="card-head"><h2>Contractor Profile & Payment Setup</h2><span class="badge ${approved?'green':'orange'}">${approved?'APPROVED':'REQUIRED'}</span></div><div class="card-body"><div class="install-tip">🔒 Do not enter a full bank/card number here. Use a payment method and last 4 digits only. Sensitive payment credentials should stay with the payment provider.</div><form id="onboard9"><div class="form-grid"><label>Legal name *<input name="legalName" value="${esc9(x.legalName)}"></label><label>Preferred name<input name="preferredName" value="${esc9(x.preferredName)}"></label><label>Email *<input type="email" name="email" value="${esc9(x.email)}"></label><label>Phone *<input name="phone" value="${esc9(x.phone)}"></label><label>Street address *<input name="address" value="${esc9(x.address)}"></label><label>City *<input name="city" value="${esc9(x.city)}"></label><label>Region / Province<input name="region" value="${esc9(x.region)}"></label><label>Postal code<input name="postalCode" value="${esc9(x.postalCode)}"></label><label>Country *<input name="country" value="${esc9(x.country||'Philippines')}"></label><label>Time zone *<input name="timezone" value="${esc9(x.timezone)}" placeholder="Asia/Manila"></label><label>Remote work location *<input name="remoteLocation" value="${esc9(x.remoteLocation)}" placeholder="City / home office"></label><label>Payment method *<input name="paymentMethod" value="${esc9(x.paymentMethod)}" placeholder="Wise / PayPal / Payoneer / bank"></label><label>Payment account last 4<input name="paymentAccountLast4" value="${esc9(x.paymentAccountLast4)}" maxlength="4"></label><label>Tax form status<select name="taxFormStatus"><option ${x.taxFormStatus==='Pending'?'selected':''}>Pending</option><option ${x.taxFormStatus==='Received'?'selected':''}>Received</option><option ${x.taxFormStatus==='Reviewed'?'selected':''}>Reviewed</option></select></label><label>Government ID status<select name="governmentIdStatus"><option ${x.governmentIdStatus==='Pending'?'selected':''}>Pending</option><option ${x.governmentIdStatus==='Received'?'selected':''}>Received</option><option ${x.governmentIdStatus==='Reviewed'?'selected':''}>Reviewed</option></select></label></div><div class="card" style="margin-top:14px"><div class="card-body"><h3>Required acknowledgments</h3><label class="check-row"><input type="checkbox" name="contractorAgreementAccepted" ${x.contractorAgreementAccepted?'checked':''}> I have reviewed and accepted the SBC Independent Contractor Agreement.</label><label class="check-row"><input type="checkbox" name="confidentialityAccepted" ${x.confidentialityAccepted?'checked':''}> I agree to keep SBC/customer information confidential.</label><label class="check-row"><input type="checkbox" name="codeOfConductAccepted" ${x.codeOfConductAccepted?'checked':''}> I agree to the SBC Code of Conduct and caller rules.</label><label class="check-row"><input type="checkbox" name="remoteLocationConfirmed" ${x.remoteLocationConfirmed?'checked':''}> I confirm I will perform this work remotely from the country/location listed above.</label></div></div><label>Notes / questions<textarea name="notes">${esc9(x.notes||'')}</textarea></label><div class="actions"><button class="btn primary">Save Onboarding</button></div></form></div></div>`);
      $('#onboard9').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target),x=Object.fromEntries(fd.entries());for(const k of ['contractorAgreementAccepted','confidentialityAccepted','codeOfConductAccepted','remoteLocationConfirmed'])x[k]=fd.get(k)==='on';try{await api('/api/v9/onboarding/'+(state.me?.id||''),{method:'PUT',body:JSON.stringify(x)});await reload();toast('Onboarding saved');}catch(err){toast(err.message)}};
    }
    return shell('SBC Contractor Onboarding','Owner review queue for contractor profiles, agreements, tax documentation and remote-work confirmations.',`<div class="card section"><div class="card-head"><h2>Onboarding Roster</h2><span class="badge blue">Owner Only</span></div><div class="card-body">${roster.map(r=>{const x=r.onboarding||{};return `<div class="list-card"><div><strong>${esc9(r.user.name)}</strong><div class="meta">${esc9(r.user.username)} · ${esc9(x.country||'—')} · ${esc9(x.timezone||'—')}</div><div class="mini">${esc9(x.legalName||'Legal name missing')} · Tax ${esc9(x.taxFormStatus||'Pending')} · ID ${esc9(x.governmentIdStatus||'Pending')}</div></div><div class="actions" style="margin:0"><span class="badge ${x.status==='Approved'?'green':x.status==='Pending Owner Verification'?'orange':'purple'}">${esc9(x.status||'Not Started')}</span><button class="btn small primary" onclick="manageOnboarding9('${r.user.id}')">Review</button></div></div>`}).join('')||'<div class="empty">No callers yet.</div>'}</div></div>`);
  }
  async function saveOnboardingOwner9(uid,approved){try{await api('/api/v9/onboarding/'+uid,{method:'PUT',body:JSON.stringify({ownerVerified:approved})});await reload();toast(approved?'Onboarding approved':'Onboarding updated')}catch(e){toast(e.message)}}
  function manageOnboarding9(uid){const r=(data().onboardingRoster||[]).find(x=>x.user.id===uid),x=r?.onboarding||{};openModal('Review Contractor Onboarding — '+esc9(r?.user?.name),`<div class="list-card"><div><strong>${esc9(x.legalName||'Legal name missing')}</strong><div class="meta">${esc9(x.email||'')} · ${esc9(x.phone||'')}</div><div class="mini">${esc9(x.address||'')} ${esc9(x.city||'')} ${esc9(x.region||'')} ${esc9(x.postalCode||'')} · ${esc9(x.country||'')}</div></div><span class="badge ${x.status==='Approved'?'green':'orange'}">${esc9(x.status||'Not Started')}</span></div><div class="grid two" style="margin-top:14px"><div class="card"><div class="card-body"><strong>Remote / payment</strong><div class="mini">Location: ${esc9(x.remoteLocation||'—')}<br>Timezone: ${esc9(x.timezone||'—')}<br>Payment: ${esc9(x.paymentMethod||'—')} · ****${esc9(x.paymentAccountLast4||'')}</div></div></div><div class="card"><div class="card-body"><strong>Documentation</strong><div class="mini">Tax form: ${esc9(x.taxFormStatus||'Pending')}<br>Government ID: ${esc9(x.governmentIdStatus||'Pending')}<br>Agreement: ${x.contractorAgreementAccepted?'✓':'✗'} · Confidentiality: ${x.confidentialityAccepted?'✓':'✗'} · Code: ${x.codeOfConductAccepted?'✓':'✗'}</div></div></div></div><div class="install-tip" style="margin-top:14px">Review the signed agreement and supporting documents outside the CRM if needed. The CRM stores status/acknowledgment, not full banking credentials.</div><div class="actions"><button class="btn" onclick="closeModal()">Close</button><button class="btn primary" onclick="saveOnboardingOwner9('${uid}',true);closeModal()">Approve Onboarding</button><button class="btn" onclick="saveOnboardingOwner9('${uid}',false);closeModal()">Return for Completion</button></div>`)}

  function workforce(){
    const d=data(), users=(d.users||[]).filter(u=>u.role==='caller');
    const pending=(d.callReports||[]).filter(r=>r.status==='Pending');
    const certified=users.filter(u=>u.certified).length;
    const totalM=users.reduce((sum,u)=>sum+timeTotal((d.timeEntries||[]).filter(e=>e.userId===u.id)),0);
    const comp=d.compensation||{};
    return shell('SBC Workforce Center','Manage callers, certification, assignments, time, compensation and performance — without giving callers owner-level access.',
      `<div class="grid stats section"><div class="stat"><div class="label">CALLERS</div><div class="value">${users.length}</div><div class="sub">Individual accounts</div></div><div class="stat"><div class="label">CERTIFIED</div><div class="value">${certified}</div><div class="sub">Live calling unlocked</div></div><div class="stat"><div class="label">PENDING REPORTS</div><div class="value">${pending.length}</div><div class="sub">Owner review queue</div></div><div class="stat"><div class="label">TRACKED HOURS</div><div class="value">${(totalM/60).toFixed(1)}</div><div class="sub">Training + calling + work</div></div></div>
      <div class="card section"><div class="card-head"><h2>Caller Roster & Compensation</h2><div class="actions" style="margin:0"><button class="btn" onclick="state.view='onboarding';render()">🧾 Onboarding</button><button class="btn" onclick="state.view='payroll';render()">💰 Payroll</button><button class="btn primary" onclick="newCallerUser()">+ Add Caller</button></div></div><div class="card-body">${users.map(u=>{const p=d.trainingProgress?.[u.id]||{},done=(d.training||[]).filter(m=>p.modules?.[m.id]?.status==='completed').length,total=(d.training||[]).length,score=p.finalScore==null?'—':p.finalScore+'%',c=comp[u.id]||{payRate:5,bonusPerQualifiedAppointment:0,bonusPerSale:0,payPeriod:'Monthly'},pay=payroll9(u.id);return `<div class="list-card"><div style="min-width:0"><strong>${esc9(u.name)}</strong><div class="meta">${esc9(u.username)} · ${u.active?'Active':'Disabled'}${u.expiresAt?' · expires '+esc9(u.expiresAt):''}</div><div class="mini">Training ${done}/${total} · Final ${score} · ${u.certified?'CERTIFIED FOR LIVE CALLING':'NOT CERTIFIED'}</div><div class="mini"><strong>${money9(c.payRate)}/hr</strong> · ${money9(c.bonusPerQualifiedAppointment)} / qualified appointment · ${money9(c.bonusPerSale)} / sale · ${esc9(c.payPeriod)}</div><div class="mini">Current period: ${pay.hours.toFixed(1)}h · ${money9(pay.estimatedGrossPay)} estimated gross</div></div><div class="actions" style="margin:0;flex-wrap:wrap;justify-content:flex-end"><span class="badge ${u.certified?'green':'orange'}">${u.certified?'CERTIFIED':'TRAINING'}</span><button class="btn small" onclick="manageCaller9('${u.id}')">Manage</button><button class="btn small primary" onclick="compensation9('${u.id}')">💰 Pay</button></div></div>`}).join('')||'<div class="empty">No callers yet. Add the first caller when you are ready.</div>'}</div></div>
      <div class="grid two section"><div class="card"><div class="card-head"><h2>Payroll Snapshot</h2><span class="badge green">Owner Only</span></div><div class="card-body">${users.map(u=>{const p=payroll9(u.id);return `<div class="list-card"><div><strong>${esc9(u.name)}</strong><div class="meta">${esc9(p.period)} · starting ${esc9(p.periodStart)}</div><div class="mini">${p.hours.toFixed(1)} hrs · ${p.qualifiedAppointments} qualified appointments · ${p.sales} sales</div></div><strong>${money9(p.estimatedGrossPay)}</strong></div>`}).join('')||'<div class="empty">No caller payroll yet.</div>'}</div></div><div class="card"><div class="card-head"><h2>Workforce Rules</h2><span class="badge blue">Least privilege</span></div><div class="card-body"><ul class="feature-list"><li>Each caller gets an individual username and password.</li><li>Live calling stays locked until training is complete and the owner certifies the caller.</li><li>Callers can view assigned leads, call, capture requirements and submit reports.</li><li>Callers cannot change pricing, quotes, payments, imports, exports, settings or user accounts.</li><li>Time tracking records clock-in/out, breaks and work mode — not keystrokes, screenshots or invasive surveillance.</li><li>Compensation is owner-configured; payroll is an estimate for review, not an automatic payment.</li></ul></div></div></div>
      <div class="card section"><div class="card-head"><h2>Pending Call Reports</h2><span class="badge orange">${pending.length}</span></div><div class="card-body">${pending.slice(0,12).map(r=>`<div class="list-card"><div><strong>${esc9(r.customerName||((d.customers||[]).find(c=>c.id===r.customerId)?.businessName)||'Lead')}</strong><div class="meta">${esc9(r.callerName)} · ${dt9(r.createdAt)} · ${esc9(r.outcome||'No outcome')}</div><div class="mini">${esc9(r.requirements||r.need||r.notes||'No additional details')}</div></div><div class="actions" style="margin:0"><button class="btn small primary" onclick="approveCall9('${r.id}')">Approve</button></div></div>`).join('')||'<div class="empty">No reports waiting for review.</div>'}</div></div>`);
  }
  function payroll9(uid){const c=(data().compensation||{})[uid]||{payRate:5,bonusPerQualifiedAppointment:0,bonusPerSale:0,payPeriod:'Monthly'}, entries=(data().timeEntries||[]).filter(e=>e.userId===uid);const now=new Date(), day=(now.getDay()+6)%7,start=new Date(now.getFullYear(),now.getMonth(),now.getDate()-day);const period=entries.filter(e=>new Date(e.clockIn)>=start);const mins=timeTotal(period), reports=(data().callReports||[]).filter(r=>r.callerId===uid&&r.status==='Approved'&&new Date(r.createdAt)>=start),appts=reports.filter(r=>r.appointmentRequested||r.outcome==='Appointment Requested').length,sales=reports.filter(r=>['Closed Sale','Sale','Won'].includes(r.outcome)).length,base=mins/60*Number(c.payRate||0),bon=appts*Number(c.bonusPerQualifiedAppointment||0)+sales*Number(c.bonusPerSale||0);return {hours:mins/60,qualifiedAppointments:appts,sales,estimatedGrossPay:base+bon};}
  async function compensation9(id){const u=(data().users||[]).find(x=>x.id===id),c=(data().compensation||{})[id]||{payRate:5,bonusPerQualifiedAppointment:0,bonusPerSale:0,payPeriod:'Monthly',currency:'USD',effectiveFrom:new Date().toISOString().slice(0,10)},p=payroll9(id);openModal('Compensation — '+esc9(u?.name),`<div class="install-tip">💰 Owner-only pay setup. SBC calculates an estimated payout from approved work records; it does not send money.</div><form id="comp9"><div class="form-grid"><label>Hourly rate ($)<input type="number" step="0.01" min="0" name="payRate" value="${c.payRate}"></label><label>Qualified appointment bonus ($)<input type="number" step="0.01" min="0" name="bonusPerQualifiedAppointment" value="${c.bonusPerQualifiedAppointment}"></label><label>Closed sale bonus ($)<input type="number" step="0.01" min="0" name="bonusPerSale" value="${c.bonusPerSale}"></label><label>Pay period<select name="payPeriod"><option ${c.payPeriod==='Weekly'?'selected':''}>Weekly</option><option ${c.payPeriod==='Biweekly'?'selected':''}>Biweekly</option><option ${c.payPeriod==='Monthly'?'selected':''}>Monthly</option></select></label><label>Currency<input name="currency" value="${esc9(c.currency||'USD')}"></label><label>Effective from<input type="date" name="effectiveFrom" value="${esc9(c.effectiveFrom||'')}"></label></div><div class="card" style="margin-top:14px"><div class="card-body"><strong>Current period estimate</strong><div class="mini">${p.hours.toFixed(1)} hours · ${p.qualifiedAppointments} qualified appointments · ${p.sales} sales</div><div style="font-size:28px;font-weight:800;margin-top:6px">${money9(p.estimatedGrossPay)}</div></div></div><div class="actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn primary">Save Compensation</button></div></form>`);$('#comp9').onsubmit=async e=>{e.preventDefault();const x=Object.fromEntries(new FormData(e.target).entries());try{await api('/api/v9/compensation/'+id,{method:'PUT',body:JSON.stringify(x)});closeModal();await reload();toast('Compensation saved')}catch(e){toast(e.message)}}}

  function sbcPayrollCenterV9(){
    if(!isOwner())return shell('Payroll Center','OWNER ONLY','<p>Owner access required.</p>');
    const marker='sbcPayrollCanonical360';
    setTimeout(async()=>{
      const host=document.getElementById(marker);
      if(!host||state.view!=='payroll'||!isOwner())return;
      const put=s=>{if(host.isConnected&&state.view==='payroll'&&isOwner())host.innerHTML=s;};
      const moneyC=n=>Number.isSafeInteger(n)?money9(n/100):'Unverified';
      const month=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit'}).formatToParts(new Date());
      const key=month.find(x=>x.type==='year').value+'-'+month.find(x=>x.type==='month').value;
      try{
        const hr=await api('/api/hr/workspace');
        if(hr?.ok!==true||hr.readOnly!==true||!Array.isArray(hr.people))throw Error('Workforce record unavailable');
        let ledger=null;
        try{const r=await api('/api/hr/sales-compensation?month='+encodeURIComponent(key));if(r?.ok===true&&r.readOnly===true&&r.month===key&&r.paymentInitiated===false&&Array.isArray(r.people))ledger=r;}catch{}
        const person=new Map((ledger?.people||[]).map(p=>[String(p.managerId),p]));
        const rows=hr.people.map(p=>{const v=person.get(String(p.id));return '<div class="list-card"><div><strong>'+esc9(p.strName||p.username)+'</strong><p class="mini">'+esc9(String(p.role).replace(/_/g,' '))+' · '+(p.active?'Active':'Inactive')+' · Onboarding: '+esc9(p.onboardingStatus)+'</p><p>Recorded closed paid hours (all retained sessions): '+esc9(p.closedHours??'Review required')+' · Open sessions: '+esc9(p.openClockEntries??'Review required')+'</p><p>'+esc9((p.timeReview||[]).join(', ')||'Review attendance before approval')+'</p>'+(v?'<p>Commission: '+esc9(v.commissionStatus)+' · Approved base '+moneyC(v.baseApprovedCents)+' · Approved commission '+moneyC(v.commissionApprovedCents)+' · Recorded base paid '+moneyC(v.baseRecordedPaidCents)+'</p>':'<p>Canonical AM compensation not available or not applicable. Review actual agreement and earned time in HR.</p>')+'</div></div>';}).join('');
        put('<p>Active workforce: '+esc9(hr.totals?.active??'Unknown')+' · Onboarding review: '+esc9(hr.totals?.onboardingReview??'Unknown')+'</p><p>'+ (ledger?'AM ledger · '+esc9(key)+' · Approved unpaid base and commission '+moneyC(ledger.totals?.approvedUnpaidCents)+' · Externally recorded paid '+moneyC(ledger.totals?.recordedPaidCents):'No verified pay total. Compensation ledger unavailable.')+'</p><p>These are recorded amounts, not complete wages owed or proof of external payment. Hours include all retained sessions, not this month alone.</p>'+ (rows||'<p>No workforce records in this verified tenant view.</p>'));
      }catch(e){put('<p>Workforce or payroll data unavailable. No verified pay total; do not infer zero owed.</p>');}
    },0);
    return shell('Payroll Center','SBC PEOPLE OPERATIONS · AUTHORITATIVE RECORD REVIEW','<div class="card section"><div class="card-body"><p>Account Managers, Lead Researchers and other workforce roles use the tenant-scoped HR records. Legacy caller estimates are not payable amounts.</p><div class="actions"><a class="btn primary" href="/hr-department.html">Open HR attendance &amp; payroll</a><a class="btn" href="/sbc-sales-command.html">Open signed terms &amp; sales payroll</a></div><div id="'+marker+'" role="status">Loading canonical workforce and compensation records…</div></div></div>');
  }
  async function createPayrollRun9(uid){try{const r=await api('/api/v9/payroll/run',{method:'POST',body:JSON.stringify({userId:uid})});await reload();toast(`Payroll run created: ${money9(r.total)}`)}catch(e){toast(e.message)}}
  async function payrollStatus9(id,status){let paymentReference='';if(status==='Paid')paymentReference=prompt('Optional payment reference / confirmation number:','')||'';try{await api('/api/v9/payroll/run/'+id+'/status',{method:'POST',body:JSON.stringify({status,paymentReference})});await reload();toast(`Payroll marked ${status}`)}catch(e){toast(e.message)}}

  function training(){
  // V55.10.1: deterministic page-level Training navigation. Do not depend on a modal
  // for course/lesson access; mobile browsers and long courses can clip modal actions.
  if(state.trainingModule && state.trainingCourse){
    const m=(state.trainingCourse.modules||[]).find(x=>x.id===state.trainingModule);
    if(m){const x=(state.trainingCourseSummary?.modules||[]).find(z=>z.id===m.id)||{};return trainingModuleView(state.trainingCourse,m,x);}
    state.trainingModule=null;
  }
  if(state.trainingCourse)return trainingCourseView(state.trainingCourse,state.trainingCourseSummary||{});
  const bootTraining=state.data?.trainingCenter;
  if(bootTraining && typeof bootTraining==='object'){
    setTimeout(()=>loadTrainingCenterV2(),0);
    return renderTrainingV2({ok:true,mode:'employee',...bootTraining});
  }
  setTimeout(()=>loadTrainingCenterV2(),0);
  return shell('SBC Training Center','Training is initializing…',`<div class="card section"><div class="card-body"><div class="install-tip">🎓 Training is initializing from the current SBC workspace.</div><div class="mini" style="margin-top:8px">The rest of the Command Center remains available while Training initializes.</div></div></div>`);
}
function trainingCourseView(c,s){
  const modules=Array.isArray(c.modules)?c.modules:[],summary=s||{};
  const rows=modules.map((m,i)=>{
    const x=(summary.modules||[]).find(z=>z.id===m.id)||{},status=String(x.status||'not_started');
    const label=status==='completed'||status==='passed'?'✓ REVIEW LESSON':status==='in_progress'?'▶ CONTINUE LESSON':'▶ START LESSON';
    return `<article class="academy-lesson-card">
      <div class="academy-lesson-index">${String(i+1).padStart(2,'0')}</div>
      <div class="academy-lesson-main"><div class="academy-tag">MODULE ${i+1}</div><h4>${esc9(m.title)}</h4><p>${esc9(m.description||m.lesson?.objective||'Review this SBC training module.')}</p><div class="academy-course-meta"><span>⏱ ${m.minutes||0} minutes</span><span class="academy-status ${status==='completed'||status==='passed'?'ready':''}">${esc9(status.replace('_',' ').toUpperCase())}</span></div></div>
      <button type="button" class="academy-open-btn lesson" onclick="openTrainingModuleV2('${esc9(c.id)}','${esc9(m.id)}')">${label}</button>
    </article>`;
  }).join('');
  const pct=Number(summary.percent||0);
  return shell('Training Course',`${esc9(c.role||'all')} · ${modules.length} modules`,`
    <div class="academy-course-toolbar"><button type="button" class="btn" onclick="state.trainingCourse=null;state.trainingCourseSummary=null;state.trainingModule=null;render()">← Training Library</button><span>${pct}% complete</span></div>
    <section class="academy-course-header"><div><div class="academy-eyebrow">SBC ACADEMY COURSE</div><h2>${esc9(c.title)}</h2><p>${esc9(c.description||'Complete each module in order. You can review completed lessons at any time.')}</p></div><div class="academy-progress"><strong>${pct}%</strong><span>course progress</span><div><i style="width:${Math.max(0,Math.min(100,pct))}%"></i></div><small>${summary.completed||0}/${modules.length} modules complete</small></div></section>
    <section class="academy-section"><div class="academy-section-head"><div><h3>Course Lessons</h3><p>Choose a lesson below. Every button opens the lesson directly.</p></div><span>${modules.length} MODULES</span></div><div class="academy-lesson-list">${rows||'<div class="academy-empty">No modules are currently in this course.</div>'}</div></section>`);
}
function trainingModuleView(c,m,x){
  const qs=Array.isArray(m.assessment?.questions)&&m.assessment.questions.length?m.assessment.questions:[{id:'default',prompt:m.lesson?.knowledgeCheck?.prompt||'Explain the most important rule from this lesson.',answerType:'text'}];
  return shell('Training Lesson',`${esc9(c.title)} · ${esc9(m.title)}`,`<div class="academy9-lessonview" style="display:grid;grid-template-columns:minmax(0,1.45fr) minmax(280px,.75fr);gap:15px">
    <div>
      <div class="actions" style="margin-bottom:12px;gap:8px;flex-wrap:wrap"><button class="btn" onclick="state.trainingModule=null;render()">← Back to Course</button><button class="btn" onclick="state.trainingModule=null;state.trainingCourse=null;state.trainingCourseSummary=null;render()">Training Library</button></div>
      <div class="card section"><div class="card-head"><div><div class="academy-eyebrow">SBC ACADEMY · CONTROLLED LEARNING</div><h2>${esc9(m.title)}</h2><div class="mini">${m.minutes||0} minutes · ${esc9(String(x.status||'not_started').toUpperCase())}</div></div></div>
      <div class="card-body"><h3>1. Objective</h3><p>${esc9(m.lesson?.objective||m.description||'')}</p><h3>2. Learn</h3><ul>${(m.lesson?.learn||[]).map(t=>`<li>${esc9(t)}</li>`).join('')||'<li>Review the approved SBC procedure. Verify unclear information before acting.</li>'}</ul>
      <h3>3. Practice Lab</h3><div style="border:1px solid #6a5527;background:#111f22;border-radius:12px;padding:14px"><div style="font-weight:900;color:#f0c36a">🧪 SAFE SIMULATION LAB</div><p>${esc9(m.lesson?.practice?.prompt||'Demonstrate the skill in a controlled SBC training scenario.')}</p><pre style="background:#050b10;color:#b7e1c2;padding:12px;border-radius:8px;white-space:pre-wrap">$ sbc-academy lab --mode=isolated-simulation\n&gt; production access: DENIED\n&gt; training state: ISOLATED\n&gt; learning telemetry: ENABLED\n&gt; evaluator: SBC ACADEMY\n&gt; status: READY FOR TRAINEE EVIDENCE</pre></div>
      <label style="display:block;margin-top:12px"><strong>Practice evidence / notes</strong><textarea id="trainingEvidenceV2" rows="5" placeholder="Record what you practiced, what you observed, and what you verified.">${esc9(x.evidence||'')}</textarea></label>
      <div class="actions" style="margin-top:12px"><button class="btn" onclick="completeTrainingModuleV2('${esc9(c.id)}','${esc9(m.id)}')">✓ Mark Lesson Complete</button></div>
      </div></div>
    </div>
    <aside><div class="card section"><div class="card-head"><div><h3>4. Knowledge Check</h3><div class="mini">Passing standard: ${Number(m.assessment?.passingScore||80)}%. Attempts remain in training history.</div></div></div><div class="card-body">${qs.map((q,i)=>`<label style="display:block;margin-bottom:12px"><strong>${i+1}. ${esc9(q.prompt||'Answer the required question.')}</strong><textarea id="trainingQ${i}" rows="4" placeholder="Answer in your own words…"></textarea></label>`).join('')}<button class="btn primary" style="width:100%" onclick="submitTrainingAssessmentV2('${esc9(c.id)}','${esc9(m.id)}')">📝 SUBMIT KNOWLEDGE CHECK</button></div></div>
      <div class="card section"><div class="card-head"><h3>Learning Telemetry</h3></div><div class="card-body"><div class="grid three"><div class="stat"><div class="label">TIME</div><div class="value">${m.minutes||0}m</div><div class="sub">Estimated</div></div><div class="stat"><div class="label">ATTEMPTS</div><div class="value">${Number(x.attempts||0)}</div><div class="sub">Recorded</div></div><div class="stat"><div class="label">SCORE</div><div class="value">${x.score==null?'—':Number(x.score)+'%'}</div><div class="sub">Last result</div></div></div></div></div></aside>
  </div>`);
}

async function loadTrainingCenterV2(){
  const content=document.getElementById('content'); if(!content||state.view!=='training')return;
  if(trainingLoadPromiseV2){try{await trainingLoadPromiseV2;}catch{}return;}
  trainingLoadPromiseV2=(async()=>{
    try{
      // V55.10.1: cap the secondary Training request. If it stalls, keep the
      // already-rendered bootstrap Training Center instead of showing Loading forever.
      const r=await Promise.race([
        api('/api/training',{timeoutMs:8000}),
        new Promise((_,reject)=>setTimeout(()=>reject(new Error('Training admin sync timed out; using current workspace data.')),8500))
      ]);
      if(state.view!=='training')return;
      state.data=state.data||{}; state.data.trainingCenter=r;
      const recoveryNotice=r.recoveryRequired?'<div class="install-tip" role="status"><strong>RECOVERY LOCK ACTIVE — READ ONLY.</strong> Training courses can be viewed. Progress, assessments, assignments and certifications are paused until authoritative MySQL recovery is verified.</div>':'';
      content.innerHTML=recoveryNotice+renderTrainingV2(r);
      wireTrainingV2();
    }catch(e){
      if(state.view!=='training')return;
      // If bootstrap already supplied Training data, leave that screen intact.
      // Only show an error when there is genuinely no Training payload at all.
      if(state.data?.trainingCenter){
        try{wireTrainingV2();}catch{}
        console.warn('[SBC TRAINING] secondary admin sync unavailable; bootstrap Training remains active:',e?.message||e);
        return;
      }
      content.innerHTML=shell('SBC Training Center','Training system needs attention',`<div class="card section"><div class="card-body"><div class="install-tip">Training Center could not initialize: ${esc9(e.message||e)}</div><div class="mini" style="margin-top:8px">Your other Command Center areas are unaffected.</div><div class="actions" style="margin-top:14px"><button class="btn primary" onclick="loadTrainingCenterV2()">↻ Retry Training</button></div></div></div>`);
    } finally { trainingLoadPromiseV2=null; }
  })();
  await trainingLoadPromiseV2;
}
function renderTrainingV2(r){
  if(r.mode==='admin')return renderTrainingAdminV2(r);
  const assigned=r.assigned||[],available=r.available||[],progress=r.progress||[],attempts=r.attempts||[],certs=r.certifications||[];
  const passed=progress.filter(x=>x.status==='passed').length,failed=progress.filter(x=>x.status==='failed').length;
  const done=progress.filter(x=>['completed','passed'].includes(x.status)).length;
  const total=assigned.reduce((n,x)=>n+(x.course?.modules||[]).length,0),pct=total?Math.round(done/total*100):0;
  const courses=[...assigned.map(x=>({course:x.course,summary:x.summary,assigned:true})),...available.map(c=>({course:c,summary:null,assigned:false}))];
  return shell('SBC Training Center','SBC Academy · Learn → Practice → Complete → Review',`
    ${['owner','account_manager'].includes(state.me?.role)?'<div class="notice"><a class="btn primary" href="/sbc-am-academy.html">🎓 Open Account Manager Academy 360 · 8-hour fast track</a>'+(state.me?.role==='owner'?' <a class="btn" href="/sbc-am-academy-owner.html">Owner review desk</a>':'')+' · Owner-reviewed skills certification</div>':''}

    <div class="academy-head">
      <div><div class="academy-eyebrow">SBC ACADEMY</div><h2>Training Center</h2><p>Formal training workspace for learning, practice, assessment and completion.</p></div>
      <div class="academy-progress"><strong>${pct}%</strong><span>overall progress</span><div><i style="width:${pct}%"></i></div><small>${done}/${total||0} assigned modules complete</small></div>
    </div>
    <div class="academy-stats">
      <div><span>COURSES</span><b>${courses.length}</b></div>
      <div><span>PASSED</span><b>${passed}</b></div>
      <div><span>FAILED</span><b>${failed}</b></div>
      <div><span>CERTIFICATIONS</span><b>${certs.filter(x=>x.status==='Certified').length}</b></div>
    </div>
    <div class="academy-toolbar">
      <input id="academyCourseSearch" type="search" placeholder="Search training courses…" aria-label="Search training courses" oninput="filterAcademyCourses()">
      <button type="button" class="btn" onclick="document.getElementById('academyCourseSearch').value='';filterAcademyCourses()">Clear</button>
    </div>
    <section class="academy-section">
      <div class="academy-section-head"><div><h3>Training Library</h3><p>Select a course and use <strong>OPEN COURSE</strong> to begin.</p></div><span>${courses.length} COURSES</span></div>
      <div id="academyCourseGrid" class="academy-course-grid">
        ${courses.map((x,i)=>academyCourseCard(x.course,x.summary,x.assigned,i)).join('')||'<div class="academy-empty">No training courses are available for your role.</div>'}
      </div>
    </section>
    <section class="academy-history">
      <div><strong>Training History</strong><span>${attempts.length} assessment attempts retained</span></div>
      <div class="actions"><button class="btn primary" onclick="trainingMyHistoryV2()">View History</button><button class="btn" onclick="openSbcAI('Review my SBC training progress and tell me what I should study next based only on my current training records.')">🤖 Ask Kim</button></div>
    </section>`);
}
function academyCourseCard(c,summary,assigned,index){
  const s=summary||{percent:0,completed:0,passed:0,failed:0};
  const modules=Number(c?.modules?.length||c?.moduleCount||0);
  const status=String(c?.status||'published');
  return `<article class="academy-course-card" data-course-search="${esc9(`${c?.title||''} ${c?.role||''} ${c?.description||''}`.toLowerCase())}">
    <div class="academy-course-top"><div class="academy-course-number">${index+1}</div><div><div class="academy-tag">${esc9(String(c?.role||'all').toUpperCase())}</div><h4>${esc9(c?.title||'Training Course')}</h4></div><span class="academy-status ${status==='published'?'ready':''}">${esc9(status.toUpperCase())}</span></div>
    <p>${esc9(c?.description||'SBC Academy course')}</p>
    <div class="academy-course-meta"><span>📚 ${modules} modules</span><span>⏱ ${modules*10||0} min</span><span>✓ ${s.completed||0} complete</span><span>Progress ${s.percent||0}%</span></div>
    <div class="academy-progress-line"><i style="width:${Math.max(0,Math.min(100,Number(s.percent)||0))}%"></i></div>
    <button type="button" class="academy-open-btn" onclick="openTrainingCourseV2('${esc9(c?.id)}')">📖 OPEN COURSE</button>
  </article>`;
}
function filterAcademyCourses(){
  const q=(document.getElementById('academyCourseSearch')?.value||'').trim().toLowerCase();
  document.querySelectorAll('#academyCourseGrid .academy-course-card').forEach(card=>card.style.display=(!q||String(card.dataset.courseSearch||'').includes(q))?'':'none');
}
function renderTrainingAdminV2(r){
  const d=r.dashboard||{},lib=r.library||{},m=d.metrics||{},employees=d.employees||[];
  const courses=(lib.courses||r.courses||[]).length?(lib.courses||r.courses||[]):[...(r.assigned||[]).map(x=>x.course),...(r.available||[])];
  return shell('SBC Training Center','SBC Academy · Owner / Manager Training Administration',`
    <div class="academy-head admin">
      <div><div class="academy-eyebrow">SBC ACADEMY · ADMINISTRATION</div><h2>Training Center</h2><p>Manage the SBC course catalog, open training, review progress and monitor employee completion.</p></div>
      <div class="academy-admin-summary"><strong>${courses.length}</strong><span>published / available courses</span><small>${m.failedAttempts||0} failed attempts · ${employees.length} employees tracked</small></div>
    </div>
    <div class="academy-toolbar">
      <input id="academyCourseSearch" type="search" placeholder="Search course title, role or description…" aria-label="Search training courses" oninput="filterAcademyCourses()">
      <button type="button" class="btn" onclick="document.getElementById('academyCourseSearch').value='';filterAcademyCourses()">Clear</button>
      <button type="button" class="btn primary" onclick="createTrainingCourseV2()">＋ New Course</button>
    </div>
    <section class="academy-section">
      <div class="academy-section-head"><div><h3>Training Library</h3><p>Every course has a dedicated <strong>OPEN COURSE</strong> control. Open it to see its modules and launch lessons.</p></div><span>${courses.length} COURSES</span></div>
      <div id="academyCourseGrid" class="academy-course-grid">
        ${courses.map((c,i)=>academyCourseCard(c,null,false,i)).join('')||'<div class="academy-empty">No courses are available.</div>'}
      </div>
    </section>
    <section class="academy-section">
      <div class="academy-section-head"><div><h3>Employee Training Oversight</h3><p>Review employee progress, attempts and completion history.</p></div><span>${employees.length} EMPLOYEES</span></div>
      <div class="academy-employee-grid">${employees.map(u=>`<div class="academy-employee"><div><strong>${esc9(u.name||u.username)}</strong><div>${esc9(u.role)} · ${u.active?'Active':'Inactive'}</div><small>${u.percent}% overall · ${u.completedModules}/${u.requiredModules} modules · ${u.passed} passed · ${u.failed} failed · ${u.attempts} attempts</small></div><button type="button" class="btn small primary" onclick="trainingEmployeeHistoryV2('${esc9(u.userId)}')">Manage</button></div>`).join('')||'<div class="academy-empty">No employee training records yet.</div>'}</div>
    </section>
    <section class="academy-section">
      <div class="academy-section-head"><div><h3>Recent Training Activity</h3><p>Audit history remains available.</p></div><span>AUDIT</span></div>
      <div class="academy-activity">${(d.recentEvents||[]).slice(0,20).map(e=>`<div><strong>${esc9(e.type||'training_event')}</strong><span>${esc9(e.at||'')} · ${esc9(e.userId||'')}</span><small>${esc9(e.courseId||'')} ${e.moduleId?'· '+esc9(e.moduleId):''} ${e.status?'· '+esc9(e.status):''}</small></div>`).join('')||'<div class="academy-empty">No training activity recorded.</div>'}</div>
    </section>`);
}
async function openTrainingCourseV2(id){
  try{if(typeof window.sbcTrainingTelemetry==='function')await window.sbcTrainingTelemetry('opened',id,null);
    const r=await api('/api/training/courses/'+encodeURIComponent(id),{timeoutMs:30000});
    const c=r.course;
    if(!c||!Array.isArray(c.modules))throw new Error('Training course data was not returned correctly.');
    state.trainingCourse=c;state.trainingCourseSummary=r.summary||{};state.trainingModule=null;state.view='training';closeModal();render();
  }catch(e){toast(e?.message||'The training course could not be opened.');}
}
async function openTrainingModuleV2(courseId,moduleId){
  try{if(typeof window.sbcTrainingTelemetry==='function')await window.sbcTrainingTelemetry('started',courseId,moduleId);
    const r=await api('/api/training/courses/'+encodeURIComponent(courseId),{timeoutMs:30000});
    const c=r.course,m=(c?.modules||[]).find(x=>x.id===moduleId);
    if(!c||!m)throw new Error('Training lesson was not found.');
    state.trainingCourse=c;state.trainingCourseSummary=r.summary||{};state.trainingModule=moduleId;state.view='training';closeModal();render();
  }catch(e){toast(e?.message||'The training lesson could not be opened.');}
}
async function addTrainingModuleV2(courseId){openModal('＋ Add Training Module',`<form id="newTrainingModuleV2"><label>Module title<input name="title" required></label><label>Minutes<input type="number" name="minutes" value="15" min="1"></label><label>Description<textarea name="description" rows="4"></textarea></label><label>Objective<textarea name="objective" rows="3"></textarea></label><div class="actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn primary">Create Draft Module</button></div></form>`);document.getElementById('newTrainingModuleV2').onsubmit=async e=>{e.preventDefault();const x=Object.fromEntries(new FormData(e.target));x.lesson={objective:x.objective||x.description,learn:[],practice:{prompt:'Demonstrate the skill.',evidence:'Record evidence.'},knowledgeCheck:{prompt:'Explain the rule.',passingRule:'Accurate and specific.'}};delete x.objective;try{await api('/api/training/courses/'+encodeURIComponent(courseId)+'/modules',{method:'POST',body:JSON.stringify(x)});closeModal();await reload();toast('Draft module created.');}catch(err){toast(err.message)}}}
function wireTrainingV2(){
  document.querySelectorAll('.training-open-course').forEach(btn=>{
    if(btn.dataset.trainingWired==='1')return;
    btn.dataset.trainingWired='1';
    btn.addEventListener('click',()=>{
      const id=btn.getAttribute('data-course-id');
      if(id) openTrainingCourseV2(id);
    });
  });
}
function leadverification(){
  const d=data(),rows=(d.customers||[]).map(c=>{const q=(c.leadTemperature||((c.businessName&&c.phone&&c.contactName)?'Hot':(c.businessName&&c.phone?'Warm':'Cold')));const vs=c.verificationStatus||'Needs Verification';return {...c,leadTemperature:q,verificationStatus:vs}}).filter(c=>!['Customer','Lost'].includes(c.status));
  const visible=state.me?.role==='lead_researcher'?rows.filter(c=>c.verificationStatus!=='Sales Ready'||c.assignedTo===state.me?.id):rows;
  const users=(d.users||[]).filter(u=>['lead_researcher','caller'].includes(u.role)&&u.active!==false);
  const hot=visible.filter(x=>x.leadTemperature==='Hot').length,warm=visible.filter(x=>x.leadTemperature==='Warm').length,cold=visible.filter(x=>x.leadTemperature==='Cold').length,needs=visible.filter(x=>['Needs Verification','Owner Review'].includes(x.verificationStatus)).length,ready=visible.filter(x=>x.verificationStatus==='Sales Ready').length;
  const enriched=visible.filter(x=>x.leadResearch?.status==='ENRICHED').length;
  return shell('Lead Verification & Research Center','Research existing leads, recover missing public business information, then run the SBC verification gate. Public-source research never claims mailbox ownership or human identity.',`<div class="grid stats section"><div class="stat"><div class="label">NEEDS VERIFICATION</div><div class="value">${needs}</div><div class="sub">Research / owner review</div></div><div class="stat"><div class="label">ENRICHED</div><div class="value">${enriched}</div><div class="sub">Public-source research completed</div></div><div class="stat"><div class="label">HOT / WARM</div><div class="value">${hot+warm}</div><div class="sub">Research candidates</div></div><div class="stat"><div class="label">SALES READY</div><div class="value">${ready}</div><div class="sub">Passed SBC verification</div></div></div><div id="leadAssistStatus" class="card section"><div class="card-head"><div><h2>🧠 SBC Lead Assist</h2><div class="mini">Lorna still finds and submits the leads. SBC automatically researches, cross-checks and flags them so she spends her time on the leads that need human judgment.</div></div><span class="badge blue">HUMAN + SYSTEM</span></div><div class="card-body"><div class="grid stats"><div class="stat"><div class="label">SYSTEM QUEUE</div><div class="value" id="leadAssistQueued">…</div><div class="sub">Waiting for automatic research</div></div><div class="stat"><div class="label">AUTO VERIFIED</div><div class="value" id="leadAssistAuto">…</div><div class="sub">Evidence passed automatically</div></div><div class="stat"><div class="label">HUMAN REVIEW</div><div class="value" id="leadAssistHuman">…</div><div class="sub">Needs Lorna/owner confirmation</div></div><div class="stat"><div class="label">MISSING DATA</div><div class="value" id="leadAssistMissing">…</div><div class="sub">Email / phone / website gaps</div></div></div><div class="mini" id="leadAssistProviders">Checking available research providers…</div></div></div><div class="card section"><div class="card-head"><div><h2>🔎 Existing Lead Research Queue</h2><div class="mini">SBC will use the lead's public website and common public business pages to look for email, phone, social links, address and other business evidence. It will not invent missing data.</div></div><div class="actions"><button class="btn primary" onclick="enrichLeadBatch10()">⚡ RESEARCH NEXT 10</button><button class="btn" onclick="runLeadAssist5()">🧠 SYSTEM DOUBLE-CHECK 5</button><button class="btn" onclick="openSbcAI('Review the existing lead research queue. Tell me which leads are missing email, website, contact, phone or other important business information.')">🤖 Ask Kim</button></div></div><div class="card-body">${visible.slice(0,250).map(c=>{const missing=[];if(!c.businessName)missing.push('Business name');if(!c.contactName)missing.push('Contact');if(!c.email)missing.push('Email');if(!c.phone)missing.push('Phone');if(!c.website)missing.push('Website');if(!c.address&&!c.city)missing.push('Address');const lr=c.leadResearch||{};return `<div class="list-card"><div style="min-width:0;flex:1"><strong>${esc9(c.businessName||'Unnamed lead')}</strong><div class="meta">${esc9(c.contactName||'No named contact')} · ${esc9(c.phone||'No phone')} · ${esc9(c.email||'No email')}</div><div class="mini">${esc9(c.website||'No website')} · ${esc9(c.city||'')} ${esc9(c.region||c.state||'')} ${esc9(c.zip||'')}</div><div class="mini">${missing.length?'Missing: '+esc9(missing.join(', ')):'Core fields present'} · ${lr.status==='ENRICHED'?`Research checked ${esc9(new Date(lr.checkedAt).toLocaleString())}`:'Not researched yet'}</div></div><div class="actions" style="flex-wrap:wrap;justify-content:flex-end"><span class="badge ${c.leadTemperature==='Hot'?'green':c.leadTemperature==='Warm'?'orange':'purple'}">${c.leadTemperature}</span><span class="badge ${c.verificationStatus==='Sales Ready'?'green':c.verificationStatus==='Owner Review'?'orange':'blue'}">${esc9(c.verificationStatus)}</span><button class="btn small primary" onclick="enrichLeadOne('${esc9(c.id)}')">🔎 Research</button><button class="btn small" onclick="openLeadVerification('${esc9(c.id)}')">Review</button></div></div>`}).join('')||'<div class="empty">No leads in this verification queue.</div>'}</div></div>`);
}
async function loadLeadAssistSummary(){try{const r=await api('/api/lead-assist/summary');const c=r.counts||{},p=r.providers||{};const set=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v};set('leadAssistQueued',c.queued??0);set('leadAssistAuto',c.autoVerified??0);set('leadAssistHuman',c.humanReview??0);set('leadAssistMissing',c.needsInfo??0);const el=document.getElementById('leadAssistProviders');if(el){const names=[['Google Places',p.GOOGLE_MAPS_API_KEY],['Hunter',p.HUNTER_API_KEY],['Apollo',p.APOLLO_API_KEY],['Twilio Lookup',p.TWILIO_ACCOUNT_SID&&p.TWILIO_AUTH_TOKEN]].map(x=>`${x[0]} ${x[1]?'● READY':'○ optional'}`);el.textContent='Research waterfall: '+names.join(' · ')+' · Public website research is always on.'}}catch(e){}}
async function runLeadAssist5(){try{toast('SBC is double-checking 5 leads…');const r=await api('/api/lead-assist/run',{method:'POST',body:JSON.stringify({limit:5})});await reload();await loadLeadAssistSummary();toast(`System double-check complete · ${r.processed||0} reviewed`);if((r.results||[]).length)openModal('🧠 Lead Assist Results',`<div class="card-body">${r.results.map(x=>`<div class="list-card"><div><strong>${esc9(x.businessName||x.customerId)}</strong><div class="meta">${esc9(x.leadAssist?.status||x.status||'Reviewed')} · ${esc9(x.verification?.status||'Needs Verification')}</div></div><span class="badge ${x.verification?.passed?'green':'orange'}">${x.verification?.passed?'SALES READY':'REVIEW'}</span></div>`).join('')}</div><div class="actions"><button class="btn primary" onclick="closeModal()">Done</button></div>`)}catch(e){toast('Lead Assist failed: '+e.message)}}
async function enrichLeadOne(id){try{toast('Researching lead…');const r=await api('/api/lead-intelligence/enrich/'+encodeURIComponent(id),{method:'POST',body:'{}'});closeModal();await reload();const e=r.enrichment||{};openModal('🔎 Lead Research Results',`<div class="grid stats"><div class="stat"><div class="label">EMAILS FOUND</div><div class="value">${(e.emails||[]).length}</div></div><div class="stat"><div class="label">PHONES FOUND</div><div class="value">${(e.phones||[]).length}</div></div><div class="stat"><div class="label">SOCIALS</div><div class="value">${(e.socials||[]).length}</div></div><div class="stat"><div class="label">PAGES CHECKED</div><div class="value">${(e.pages||[]).length}</div></div></div><div class="card-body"><p><strong>Saved to CRM:</strong> ${esc9(r.customer?.email||'No email found')} · ${esc9(r.customer?.phone||'No phone found')}</p><p><strong>Website:</strong> ${esc9(r.customer?.website||'No website found')}</p><p><strong>Address:</strong> ${esc9(r.customer?.address||e.addresses?.[0]||'No public address found')}</p><p><strong>Social links:</strong> ${(e.socials||[]).map(x=>`<div class="mini">${esc9(x)}</div>`).join('')||'None found'}</p><p><strong>Verification:</strong> ${esc9(r.customer?.verificationStatus||'Needs Verification')}</p><div class="mini">Public-source evidence only. An email/domain MX check does not prove mailbox ownership.</div></div><div class="actions"><button class="btn" onclick="closeModal()">Close</button></div>`)}catch(e){toast('Research failed: '+e.message)}}
async function enrichLeadBatch10(){try{toast('Researching the next 10 leads…');const r=await api('/api/lead-intelligence/enrich-batch',{method:'POST',body:JSON.stringify({limit:10})});await reload();await loadLeadAssistSummary();toast(`Research complete · ${r.processed||0} leads updated`);if((r.processed||0)>0)openModal('⚡ Lead Research Batch Complete',`<div class="card-body"><strong>${r.processed}</strong> existing leads researched and saved.<br><br>The system also ran the SBC verification gate after enrichment. Leads without enough evidence remain in <strong>Needs Verification</strong> and are not sent through Revenue PLAY.</div><div class="actions"><button class="btn primary" onclick="closeModal()">Done</button></div>`)}catch(e){toast('Batch research failed: '+e.message)}}
function openLeadVerification(id){const c=(data().customers||[]).find(x=>x.id===id);if(!c)return;const users=(data().users||[]).filter(u=>['lead_researcher','caller'].includes(u.role)&&u.active!==false);const lr=c.leadResearch||{};openModal('Lead Verification — '+esc9(c.businessName||'Unnamed'),`<form id="leadVerifyForm"><div class="form-grid"><label>Business name<input name="businessName" value="${esc9(c.businessName||'')}"></label><label>Contact / decision maker<input name="contactName" value="${esc9(c.contactName||'')}"></label><label>Phone<input name="phone" value="${esc9(c.phone||'')}"></label><label>Email<input name="email" value="${esc9(c.email||'')}"></label><label>Website<input name="website" value="${esc9(c.website||'')}"></label><label>Address<input name="address" value="${esc9(c.address||'')}"></label><label>City<input name="city" value="${esc9(c.city||'')}"></label><label>State/Region<input name="region" value="${esc9(c.region||c.state||'')}"></label><label>Postal code<input name="zip" value="${esc9(c.zip||'')}"></label><label>Industry<input name="industry" value="${esc9(c.industry||'')}"></label><label>Verification source<input name="verificationSource" value="${esc9(c.verificationSource||c.source||'')}"></label></div><div class="mini" style="margin:8px 0">${lr.status==='ENRICHED'?`Research evidence: ${(lr.sourceUrls||[]).length} public pages checked · ${(lr.emails||[]).length} emails · ${(lr.phones||[]).length} phones · ${(lr.socials||[]).length} social links.`:'This lead has not been publicly researched yet.'}</div><div class="actions"><button type="button" class="btn primary" onclick="enrichLeadOne('${esc9(c.id)}')">🔎 Research This Lead</button></div><label>Status<select name="verificationStatus"><option ${c.verificationStatus==='Needs Verification'?'selected':''}>Needs Verification</option><option ${c.verificationStatus==='Verified'?'selected':''}>Verified</option><option ${c.verificationStatus==='Owner Review'?'selected':''}>Owner Review</option><option ${c.verificationStatus==='Sales Ready'?'selected':''}>Sales Ready</option></select></label><label>Notes<textarea name="notes">${esc9(c.notes||'')}</textarea></label>${['owner','manager'].includes(state.me?.role)?`<label>Assign to<select name="assignedTo"><option value="">Unassigned</option>${users.map(u=>`<option value="${esc9(u.id)}" ${c.assignedTo===u.id?'selected':''}>${esc9(u.name)} — ${esc9(roleNameFor(u.role))}</option>`).join('')}</select></label>`:'<div class="install-tip">Researchers can verify and submit. Owner/manager controls reassignment to Sales.</div>'}<div class="actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn primary">Save Verification</button></div></form>`);document.getElementById('leadVerifyForm').onsubmit=async e=>{e.preventDefault();const x=Object.fromEntries(new FormData(e.target).entries());try{await api('/api/v9/lead-verification/'+id,{method:'POST',body:JSON.stringify(x)});closeModal();await reload();toast('Lead verification saved');}catch(err){toast(err.message)}}}
// Override render9 to expose the new verification view while preserving every existing page.
const _render9_base=()=>{ if(typeof window.sbcPrimaryRender==='function') return window.sbcPrimaryRender(); };
function renderV9(){
  injectNav();document.body.classList.toggle('customer-mode',state.view==='presentation');
  const names={dashboard:['COMMAND CENTER','Dashboard'],workforce:['WORKFORCE','Workforce'],onboarding:['WORKFORCE','Onboarding'],leadverification:['LEAD GENERATION','Lead Verification'],payroll:['WORKFORCE','Payroll Center'],training:['TRAINING','SBC Academy'],timeclock:['WORKFORCE','Time Clock'],callcenter:['SALES ENABLEMENT','Call Center'],customers:['RELATIONSHIP MANAGEMENT','Leads & Customers'],crm:['SALES OPERATIONS','Sales CRM'],leadimport:['LEAD GENERATION','Lead Import'],quotes:['SALES OPERATIONS','Quotes'],payments:['MONEY MOVEMENT','Payments'],orders:['FULFILLMENT','Print Orders'],renewals:['RECURRING REVENUE','Renewals'],followups:['NEXT ACTIONS','Follow-ups'],catalog:['PRICING','Price Book'],reports:['BUSINESS INTELLIGENCE','Reports'],presentation:['CUSTOMER MODE','Client Presentation'],communications:['COMMUNICATIONS','Email & SMS'],calendar:['SCHEDULING','Calendar'],tasks:['NEXT ACTIONS','Task Center'],settings:['CONTROL PANEL','Settings'],users:['SECURITY','Users & Security']};
  if(state.me?.role==='caller'&&(state.view==='workforce'||state.view==='payroll'||state.view==='users'))state.view='onboarding';
  const f={dashboard:dashboard9,workforce,onboarding,leadverification, payroll:sbcPayrollCenterV9,training,timeclock,callcenter:callcenter9,customers:customers9,crm,leadimport,quotes,payments,orders,renewals,followups,catalog,reports,presentation,communications,calendar,tasks,settings,users}[state.view];
  if(!f){_render9_base();return}
  const n=names[state.view]||names.dashboard;$('#viewEyebrow').textContent=n[0];$('#viewTitle').textContent=n[1];$('#content').innerHTML=f();$$('.nav-item[data-view]').forEach(x=>{x.classList.toggle('active',x.dataset.view===state.view);x.style.display=(x.dataset.view==='workforce'||x.dataset.view==='users')&&!isOwner()?'none':''});if(state.me?.role==='caller'){const allowed=['onboarding','training','timeclock','callcenter','customers'];$$('.nav-item[data-view]').forEach(x=>{if(!allowed.includes(x.dataset.view))x.style.display='none'})}$$('.nav-item[data-view="leadverification"]').forEach(x=>x.style.display='none')
  const ls=$('#v9LeadSearch');if(ls)ls.oninput=()=>{$('#v9LeadRows').innerHTML=(data().customers||[]).filter(c=>(name9(c)+' '+(c.phone||'')+' '+(c.industry||'')+' '+(c.websiteStatus||'')).toLowerCase().includes(ls.value.toLowerCase())).map(c=>leadCard9(c,true)).join('')||'<div class="empty">No matching leads.</div>'};
}
// Non-intrusive Kim operational alert overlay. It only appears for concrete rule-based urgent conditions.
let kimAttentionTimer=null,kimDismissed={},kimAttentionInFlight=false;
async function pollKimAttention(){if(document.visibilityState==='hidden'||!window.state?.me||kimAttentionInFlight)return;kimAttentionInFlight=true;try{const r=await api('/api/ai/attention',{timeoutMs:8000});const a=(r.alerts||[]).find(x=>x.level==='urgent'&&!kimDismissed[x.id]);if(!a)return;const old=document.getElementById('kimUrgentOverlay');if(old)return;document.body.insertAdjacentHTML('beforeend',`<div id="kimUrgentOverlay" class="kim-urgent-overlay"><div class="kim-urgent-card"><div class="eyebrow">🤖 KIM · URGENT OPERATIONAL MESSAGE</div><h2>${esc9(a.title)}</h2><p>${esc9(a.message)}</p><div class="actions"><button class="btn" onclick="kimDismissUrgent('${a.id}')">Dismiss</button><button class="btn primary" onclick="kimTakeUrgent('${a.id}','${a.view||'dashboard'}')">${esc9(a.action||'Open Now')}</button></div></div></div>`);}catch(e){}finally{kimAttentionInFlight=false}}
function kimDismissUrgent(id){kimDismissed[id]=true;document.getElementById('kimUrgentOverlay')?.remove()}
function kimTakeUrgent(id,view){kimDismissed[id]=true;document.getElementById('kimUrgentOverlay')?.remove();state.view=view;render()}
window.addEventListener('DOMContentLoaded',()=>{setTimeout(loadLeadAssistSummary,1200);clearInterval(kimAttentionTimer);kimAttentionTimer=setInterval(pollKimAttention,30000);setTimeout(pollKimAttention,5000);});
// V55.12.1: expose only legacy Training functions that actually exist in this bundle.
window.renderV9=renderV9; window.workforce=workforce; window.onboardingView=onboarding; window.sbcPayrollCenterV9=sbcPayrollCenterV9;window.payrollCenter=sbcPayrollCenterV9; window.trainingV2View=training; if(window.state?.view==='training' && typeof window.render==='function') setTimeout(()=>window.render(),0); window.injectV9Nav=injectNav;window.leadverification=leadverification;window.openLeadVerification=openLeadVerification;window.kimDismissUrgent=kimDismissUrgent;window.kimTakeUrgent=kimTakeUrgent;window.loadTrainingCenterV2=loadTrainingCenterV2;window.openTrainingCourseV2=openTrainingCourseV2;window.openTrainingModuleV2=openTrainingModuleV2;
if(typeof completeTrainingModuleV2!=='undefined')window.completeTrainingModuleV2=completeTrainingModuleV2;
if(typeof submitTrainingAssessmentV2!=='undefined')window.submitTrainingAssessmentV2=submitTrainingAssessmentV2;
if(typeof trainingMyHistoryV2!=='undefined')window.trainingMyHistoryV2=trainingMyHistoryV2;
if(typeof trainingEmployeeHistoryV2!=='undefined')window.trainingEmployeeHistoryV2=trainingEmployeeHistoryV2;
if(typeof reviewTrainingAttemptV2!=='undefined')window.reviewTrainingAttemptV2=reviewTrainingAttemptV2;
if(typeof createTrainingCourseV2!=='undefined')window.createTrainingCourseV2=createTrainingCourseV2;
if(typeof archiveTrainingCourseV2!=='undefined')window.archiveTrainingCourseV2=archiveTrainingCourseV2;
if(typeof newTrainingVersionV2!=='undefined')window.newTrainingVersionV2=newTrainingVersionV2;
if(typeof viewTrainingCourseAdminV2!=='undefined')window.viewTrainingCourseAdminV2=viewTrainingCourseAdminV2;
window.addTrainingModuleV2=addTrainingModuleV2;
})();

// SBC_V6639_PUBLISHED_READ_POLL_GUARD
