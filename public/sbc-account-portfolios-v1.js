/* SBC Account Portfolios — owner workflows, no extra CRM or subscriptions. */
(function(){
'use strict';
if(window.SBC_ACCOUNT_PORTFOLIOS&&window.SBC_ACCOUNT_PORTFOLIOS!==window.__SBC_ACCOUNT_PORTFOLIOS_LAZY__)return;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function owner(){return window.state?.me?.role==='owner'}
const root='/api/v6606/crm/account-portfolios';
async function request(endpoint,options){
 const r=await fetch(root+endpoint,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json'},...options});
 const j=await r.json().catch(()=>({}));
 if(!r.ok||j.ok!==true)throw Error(j.code||'SBC did not verify the portfolio change.');
 return j;
}
function formatBatchReceipt(result,managerId,amount){
 if(result?.ok!==true||result.durable!==true||String(result.managerId)!==String(managerId)||result.requested!==amount||!Number.isInteger(result.assigned)||result.assigned<0||result.assigned>amount||result.shortfall!==amount-result.assigned||!Array.isArray(result.accountIds)||result.accountIds.length!==result.assigned||new Set(result.accountIds).size!==result.assigned)throw Error('ASSIGNMENT_RECEIPT_UNCONFIRMED');
 const labels={PHONE_MISSING:'Missing phone',PHONE_INVALID:'Invalid phone',PHONE_CONFLICT:'Phone mismatch',SPANISH_QUEUE:'Spanish callback queue',LANGUAGE_UNCONFIRMED:'Language not confirmed',LANGUAGE_REVIEW:'Language review',RESEARCH_UNVERIFIED:'Research not verified',CONTACT_RESTRICTED:'Contact restricted',CRM_RECONCILIATION_REQUIRED:'CRM reconciliation required',ALREADY_WORKED_TODAY:'Already worked today',FUTURE_FOLLOWUP:'Future follow-up',PHONE_RESEARCH_REQUIRED:'Phone research required',INTERACTION_EVIDENCE_UNREADABLE:'Interaction evidence unreadable',RELATIONSHIP_REVIEW:'Relationship review',ROUTING_HOLD:'Routing hold'};
 const holds=Object.entries(result.holds||{}).filter(([,v])=>Number.isSafeInteger(v)&&v>0).sort((a,b)=>b[1]-a[1]).map(([k,v])=>(labels[k]||k)+': '+v);
 if(result.ownershipOnly===true){
  if(!Number.isInteger(result.salesReady)||!Number.isInteger(result.reviewRequired)||result.salesReady<0||result.reviewRequired<0||result.salesReady+result.reviewRequired!==result.assigned||Object.values(result.reviewBreakdown||{}).reduce((n,v)=>n+v,0)!==result.reviewRequired)throw Error('OWNERSHIP_RECEIPT_UNCONFIRMED');
  const review=Object.entries(result.reviewBreakdown||{}).filter(([,v])=>Number.isInteger(v)&&v>0).map(([k,v])=>(labels[k]||k)+': '+v);
  return result.assigned+' of '+amount+' assigned to '+String(result.managerName||managerId)+'. '+result.salesReady+' sales-ready; '+result.reviewRequired+' owned for research, language or follow-up'+(review.length?' ('+review.join('; ')+')':'')+'. '+(result.shortfall?result.shortfall+' unfilled: insufficient active unassigned prospects'+(holds.length?' (protected records: '+holds.join('; ')+')':'')+'.':'Full requested portfolio assigned.');
 }
 return result.assigned+' of '+amount+' assigned to '+String(result.managerName||managerId)+'. '+(result.shortfall?result.shortfall+' unfilled. '+(holds.length?'Eligibility holds: '+holds.join('; ')+'. ':'')+'No held account was assigned.':'All requested accounts assigned and confirmed.');
}
function status(msg){
 const x=document.getElementById('sbcPortfolioStatus');
 if(x)x.textContent=String(msg);
}
async function refreshSummary(){
 const host=document.getElementById('sbcPortfolioSummary');
 if(!host)return;
 try{
  const result=await request('/summary');
  const rows=result.managers||[];
  host.innerHTML='<h4>Live CRM portfolio snapshot · '+Number(result.total||0)+' accounts</h4>'+
   '<p><strong>'+Number(result.unassigned||0)+' unassigned</strong> · Assigned customers stay with their manager after their first purchase.</p>'+
   '<div class="table-wrap"><table class="table"><thead><tr><th>Account manager</th><th>Assigned</th><th>Customers</th><th>Prospects</th><th>Overdue</th></tr></thead><tbody>'+
   rows.map(r=>'<tr><td>'+esc(r.name||r.id)+'</td><td>'+Number(r.accounts||0)+'</td><td>'+Number(r.customers||0)+'</td><td>'+Number(r.prospects||0)+'</td><td>'+Number(r.overdue||0)+'</td></tr>').join('')+
   '</tbody></table></div>';
 }catch(e){host.textContent='Portfolio report unavailable: '+String(e.message||e);}
}
function allocationPanel(plan){
 if(plan?.policyVersion!=='SBC_ALLOCATION_V1'||plan.executionAllowed!==false)return '<p>Allocation evidence unavailable.</p>';
 const labels={PHONE_MISSING:'Missing phone',PHONE_INVALID:'Invalid number',PHONE_CONFLICT:'Phone mismatch',SPANISH_QUEUE:'Spanish-language workflow',LANGUAGE_UNCONFIRMED:'Language not confirmed',CONTACT_RESTRICTED:'Contact restrictions or routing hold',CRM_RECONCILIATION_REQUIRED:'CRM evidence requires reconciliation',RESEARCH_UNVERIFIED:'Research unverified',EXISTING_CUSTOMER_REVIEW:'Existing customer · relationship review'};
 const managers=Array.isArray(plan.managers)?plan.managers:[];
 const c=plan.coverage;
 const summary=c?'<p>'+esc(c.active)+' active CRM accounts · '+esc(c.assigned)+' assigned · '+esc(c.unassigned)+' unassigned · '+esc(c.held)+' held from allocation</p>'+
  '<p>Assigned phones · '+esc(c.assignedPhoneAligned)+' match · '+esc(c.assignedPhoneMissing)+' missing · '+esc(c.assignedPhoneInvalid)+' invalid · '+esc(c.assignedPhoneConflict)+' conflicting · '+esc(c.assignedCacheUnresolved)+' records need review. Matching records still require call authorization.</p>':'';
 return summary+'<p><strong>'+esc(plan.totalProposed)+'</strong> suggested accounts of '+esc(plan.totalEligible)+' eligible · '+esc(plan.status==='no_active_managers'?'No active Account Managers':'Owner review required')+'</p>'+
 '<div class="table-wrap"><table class="table"><thead><tr><th>Manager</th><th>Current</th><th>Overdue</th><th>Suggested</th><th>Projected</th></tr></thead><tbody>'+managers.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+esc(m.currentAccounts)+'</td><td>'+esc(m.overdue)+'</td><td>'+esc(m.accountIds?.length||0)+'</td><td>'+esc(m.projectedAccounts)+'</td></tr>').join('')+'</tbody></table></div>'+
 managers.filter(m=>m.accountIds?.length).map(m=>'<details><summary>'+esc(m.name)+' · proposed CRM IDs</summary><p>'+m.accountIds.map(esc).join(' · ')+'</p></details>').join('')+
 '<h4>Excluded from this plan</h4>'+Object.entries(plan.holds||{}).map(([k,v])=>'<p>'+esc(labels[k]||'Owner review')+' · '+esc(v)+'</p>').join('')+
 '<p>'+esc(plan.limitation)+'</p><p>No assignments have been saved. Use the existing owner-controlled assignment process after reviewing the evidence.</p>';
}
function phoneRepairCandidates(p,customers,uid,tenant){
 if(!Number.isSafeInteger(Number(tenant))||Number(tenant)<1||!uid||p?.readOnly!==true||p.callingAuthorized!==false||p.managerId!==uid||!Array.isArray(p.accounts)||p.accounts.length!==p.total||!Array.isArray(customers)||new Set(p.accounts.map(a=>String(a.id))).size!==p.accounts.length)return [];
 const result=[];
 for(const a of p.accounts){
  if(a.status!=='SQL_PHONE_MISSING')continue;
  const rows=customers.filter(c=>String(c.id)===String(a.id)&&Number(c.tenantId??c.tenant_id)===Number(tenant)&&!(c.tenantId!=null&&c.tenant_id!=null&&Number(c.tenantId)!==Number(c.tenant_id)));
  if(rows.length!==1)continue;
  const c=rows[0];if(String(c.assignedTo??c.assigned_to??'')!==uid||c.doNotContact===true||c.doNotCall===true||c.salesSuppressed===true||c.isSuppressed===true||c.optedOut===true||c.smsOptOut===true||c.sbcSmsOptOut===true||c._recoveryProjection||c.test===true||c.isTestRecord===true||!['lead','prospect','contacted','qualified','new','customer'].includes(String(c.status||'').trim().toLowerCase()))continue;
  let phone=String(c.phone??'').trim().replace(/[().\s-]/g,'');if(/^\d{10}$/.test(phone))phone='+1'+phone;else if(/^1\d{10}$/.test(phone))phone='+'+phone;
  if(!/^\+[1-9]\d{7,14}$/.test(phone))continue;
  result.push({id:String(a.id),name:String(c.businessName||c.id),phone});
 }
 return result;
}
function phoneRepairPanel(candidates){
 if(!candidates.length)return '<p>No locally matching repair candidates. Review the source records before changing any phone fields.</p>';
 return '<form id="sbcPhoneRepairForm" style="border-top:1px solid #aebdcc;padding-top:14px;margin-top:14px"><h4>Restore a missing database phone</h4><p>Review the original business contact source independently. These candidates are not verified phone numbers. Conflicts, restrictions and stale records are rejected by the server.</p><label>Account and proposed phone<select name="customerId" required><option value="">Choose an account</option>'+candidates.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+' · '+esc(c.phone)+'</option>').join('')+'</select></label><label>Source confirmation<textarea name="evidence" rows="3" minlength="24" maxlength="1200" required placeholder="Record the original source and how you confirmed the number."></textarea></label><label><input type="checkbox" name="approve" required> I confirmed the current business contact source and authorize restoration of the blank CRM field only.</label><p>No call, message or calling authorization is created. Approval is processed only when automation is enabled; expires after 24 hours.</p><button class="btn primary" type="submit">Queue confirmed repair</button><p role="status" aria-live="polite" id="sbcPhoneRepairStatus"></p></form>';
}
function bindPhoneRepair(candidates,uid,actor,tenant,parityButton){
 const form=document.getElementById('sbcPhoneRepairForm'),message=document.getElementById('sbcPhoneRepairStatus');
 if(!form||!message)return;
 let pending=null;
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const active=()=>owner()&&String(window.state.me.id||'')===actor&&Number(window.state.me.tenantId??window.state.me.tenant_id)===Number(tenant)&&form.isConnected&&String(document.getElementById('sbcParityManager')?.value||'')===uid;
  const b=form.querySelector('button[type=submit]');
  if(!active()||!b||b.disabled)return;
  const data=new FormData(form),candidate=candidates.find(c=>c.id===String(data.get('customerId')||'')),evidence=String(data.get('evidence')||'').trim();
  if(!candidate||evidence.length<24||evidence.length>1200||data.get('approve')!=='on'){message.textContent='Select an account, document the source and confirm the restoration.';return;}
  if(typeof window.crypto?.randomUUID!=='function'){message.textContent='Secure request identity unavailable. No changes made.';return;}
  const body={customerId:candidate.id,managerId:uid,expectedPhone:candidate.phone,evidence,approve:true};
  const signature=JSON.stringify(body);
  if(pending&&pending.signature!==signature){message.textContent='The previous request may be unresolved. Re-run the comparison before submitting a changed request.';return;}
  if(!pending)pending={signature,requestId:window.crypto.randomUUID()};
  b.disabled=true;message.textContent='Saving the confirmed repair approval…';
  try{
   const response=await fetch('/api/owner/autonomy360/crm/repair-queue',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({...body,requestId:pending.requestId})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok||result.ok!==true||result.stored!==true||result.callingAuthorized!==false||result.phoneVerified!==false||!['QUEUED','VERIFIED','HELD'].includes(result.status)||result.restored!==(result.status==='VERIFIED')||! /^[a-f0-9]{64}$/.test(result.id||''))throw Error(result.error||'PHONE_REPAIR_UNVERIFIED');
   if(!active())return;
   pending=null;message.textContent=result.status==='VERIFIED'?'Previously verified repair. Calling authorization unchanged.':result.status==='HELD'?'Approval held. Review queue history before any new attempt.':'Approval stored, not yet restored. '+(result.automationEnabled?'The native supervisor will process it.':'Automation is paused; processing requires Automation ON.')+' Approvals expire after 24 hours. Use queue history to verify the outcome.';
   b.textContent='Approval recorded — refresh comparison';b.disabled=true;
   return;
  }catch(e){if(form.isConnected)message.textContent='Repair not confirmed: '+String(e.message||e)+'. Retry the same request or re-run comparison; do not assume the database is unchanged.';}
  finally{if(form.isConnected&&pending)b.disabled=false;}
 });
}
function dailyCoachingPanel(data,requestedDate,people){
 if(data?.ok!==true||data.date!==requestedDate||data.timeZone!=='UTC'||data.source!=='SIGNED_TWILIO_AND_MYSQL'||!Array.isArray(data.managers))throw Error('COACHING_EVIDENCE_UNCONFIRMED');
 const keys=['attempts','connected','completed','busy','noAnswer','failed','canceled','pending','knownDurationSeconds','durationKnownCount'];
 const seen=new Set();
 for(const row of data.managers){
  if(!row||typeof row.actorId!=='string'||!row.actorId||seen.has(row.actorId)||keys.some(k=>!Number.isSafeInteger(row[k])||row[k]<0)||row.connected>row.attempts||row.completed+row.pending!==row.attempts||row.durationKnownCount>row.attempts||row.busy+row.noAnswer+row.failed+row.canceled>row.completed)throw Error('COACHING_EVIDENCE_INCONSISTENT');
  seen.add(row.actorId);
 }
 const rows=data.managers.slice().sort((a,b)=>b.attempts-a.attempts||a.actorId.localeCompare(b.actorId));
 const managerName=id=>{const m=people.filter(p=>String(p.id)===id);return m.length===1?(m[0].name||m[0].username||id):id;};
 const pct=(n,d)=>d?Math.round(n*100/d)+'%':'—';
 const duration=(n,d)=>d?Math.round(n/d)+' s':'Unknown';
 const totals=Object.fromEntries(keys.map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]));
 if(Object.values(totals).some(n=>!Number.isSafeInteger(n)))throw Error('COACHING_EVIDENCE_INCONSISTENT');
 const prompts=[];
 if(totals.pending)prompts.push('Review pending calls before interpreting final outcomes.');
 if(totals.failed)prompts.push('Inspect provider-reported failures and headset or service readiness; do not count technical failures as employee rejection.');
 if(totals.noAnswer||totals.busy)prompts.push('Review callback timing and whether follow-ups were documented; an unanswered call is not a failed sale.');
 if(totals.connected)prompts.push('Ask the manager what discovery questions worked, what the business needed, and which next step was agreed.');
 if(!prompts.length)prompts.push('Review the next work session when provider evidence becomes available.');
 return '<p><strong>'+esc(requestedDate)+' · UTC reporting day</strong> · Signed provider evidence and stored call attempts only.</p>'+
  '<p><strong>'+totals.attempts+'</strong> attempts · <strong>'+totals.connected+'</strong> connected · <strong>'+pct(totals.connected,totals.attempts)+'</strong> observed connection rate · <strong>'+totals.pending+'</strong> pending</p>'+
  (rows.length?'<div class="table-wrap"><table class="table"><thead><tr><th>Manager / actor</th><th>Attempts</th><th>Connected</th><th>Connection rate</th><th>Completed</th><th>No answer</th><th>Busy</th><th>Provider failure</th><th>Canceled</th><th>Pending</th><th>Mean reported duration</th><th>Duration evidence</th></tr></thead><tbody>'+
   rows.map(r=>'<tr><td>'+esc(managerName(r.actorId))+'</td><td>'+r.attempts+'</td><td>'+r.connected+'</td><td>'+pct(r.connected,r.attempts)+'</td><td>'+r.completed+'</td><td>'+r.noAnswer+'</td><td>'+r.busy+'</td><td>'+r.failed+'</td><td>'+r.canceled+'</td><td>'+r.pending+'</td><td>'+duration(r.knownDurationSeconds,r.durationKnownCount)+'</td><td>'+r.durationKnownCount+' of '+r.attempts+'</td></tr>').join('')+'</tbody></table></div>':'<p>No qualifying call attempts recorded for this UTC day.</p>')+
  '<h4>Coaching discussion</h4><ul>'+prompts.map(p=>'<li>'+esc(p)+'</li>').join('')+'</ul>'+
  '<p class="mini">Duration averages include only attempts with reported duration; missing duration is unknown. Pending calls can change. Connection rate is not a conversion rate, and completed does not identify who ended the call. No audio recording, quality score, sales total or employee pay determination is inferred from these records.</p>';
}
function bindDailyCoaching(people){
 const btn=document.getElementById('sbcDailyCoachingRun'),date=document.getElementById('sbcDailyCoachingDate'),host=document.getElementById('sbcDailyCoachingResult');
 if(!btn||!date||!host)return;
 let epoch=0;
 date.value=new Date().toISOString().slice(0,10);
 date.addEventListener('change',()=>{epoch++;btn.disabled=false;host.textContent='Reporting date changed. Run review for the selected UTC day.';});
 btn.addEventListener('click',async()=>{
  if(!owner()||btn.disabled)return;
  const day=String(date.value||''),parsed=new Date(day+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==day){host.textContent='Choose a valid UTC date.';return;}
  const seq=++epoch,actor=String(window.state.me.id||''),tenant=String(window.state.me.tenantId??window.state.me.tenant_id??'');
  const current=()=>seq===epoch&&host.isConnected&&owner()&&String(window.state.me.id||'')===actor&&String(window.state.me.tenantId??window.state.me.tenant_id??'')===tenant&&date.value===day;
  btn.disabled=true;host.textContent='Reading stored provider call evidence…';
  try{
   const response=await fetch('/api/v6606/crm/call-command/owner/daily-review?date='+encodeURIComponent(day),{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json().catch(()=>({}));
   if(!current())return;
   if(!response.ok)throw Error(data.code||'CALL_REVIEW_UNAVAILABLE');
   host.innerHTML=dailyCoachingPanel(data,day,people);
  }catch(e){if(current())host.textContent='Daily review unavailable: '+String(e.message||e)+'. This does not mean zero calls.';}
  finally{if(current())btn.disabled=false;}
 });
}
function bindEmployeeFeedback(){
 const host=document.getElementById('sbcOwnerFeedbackItems'),button=document.getElementById('sbcOwnerFeedbackRefresh'),status=document.getElementById('sbcOwnerFeedbackStatus');
 if(!host||!button||!status)return;
 let items=[],busy=false;
 const actor=String(window.state.me.id||''),tenant=String(window.state.me.tenantId??window.state.me.tenant_id??'');
 const current=()=>owner()&&host.isConnected&&String(window.state.me.id||'')===actor&&String(window.state.me.tenantId??window.state.me.tenant_id??'')===tenant;
 const labels={SUBMITTED:'Submitted',IN_REVIEW:'In review',AWAITING_VERIFICATION:'Awaiting employee verification',VERIFIED:'Verified by employee'};
 async function api(url,body){
  const res=await fetch(url,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const d=await res.json().catch(()=>({}));if(!res.ok||d.ok!==true)throw Error(d.error||'Feedback unavailable.');return d;
 }
 async function refresh(){
  const data=await api('/api/owner/workforce/feedback');if(!current())return;
  if(!Array.isArray(data.items)||!Number.isSafeInteger(data.total))throw Error('Feedback list unverified.');
  items=data.items;
  status.textContent=data.total+' recorded reports'+(data.truncated?' · showing most recent 100':'')+(data.readOnly?' · read-only':'');
  host.innerHTML=items.length?items.map(t=>'<article style="border-top:1px solid currentColor;padding:12px 0"><h4>'+esc(t.title)+'</h4><p>'+esc(t.employeeName)+' · '+esc(t.category)+' · <strong>'+esc(labels[t.status]||t.status)+'</strong></p><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(t.detail)+'</p><p>Updated '+esc(t.updatedAt)+'</p><details><summary>Review history</summary>'+ (Array.isArray(t.history)?t.history:[]).map(h=>'<p>'+esc(h.at)+' · '+esc(h.action)+' · '+esc(h.note||'')+'</p>').join('')+'</details>'+
   (!data.readOnly&&['SUBMITTED','IN_REVIEW'].includes(t.status)?'<button class="btn" type="button" data-owner-feedback="'+(t.status==='SUBMITTED'?'review':'resolve')+'" data-id="'+esc(t.id)+'">'+(t.status==='SUBMITTED'?'Start review':'Send fix for employee verification')+'</button>':'')+'</article>').join(''):'<p>No feedback reports recorded.</p>';
 }
 async function run(fn){if(busy||!current())return;busy=true;button.disabled=true;try{await fn();}catch(e){if(current())status.textContent=String(e.message||e)+'. Refresh to verify current state.';}finally{busy=false;if(current())button.disabled=false;}}
 button.addEventListener('click',()=>void run(refresh));
 host.addEventListener('click',e=>{
  const b=e.target.closest('[data-owner-feedback]');if(!b||!current()||busy)return;
  const t=items.find(x=>x.id===b.dataset.id),action=b.dataset.ownerFeedback;
  if(!t||!['review','resolve'].includes(action))return;
  const note=window.prompt(action==='resolve'?'Describe the fix, deployment evidence and how the employee should test it.':'Review note (optional)','');
  if(note===null||(action==='resolve'&&!note.trim()))return;
  void run(async()=>{const d=await api('/api/owner/workforce/feedback/'+encodeURIComponent(t.id)+'/action',{action,revision:t.revision,note});if(d.durable!==true)throw Error('Review not confirmed');await refresh();});
 });
 // Feedback is loaded on demand to keep assignment responsive.
}
function bindDailyManagerReport(){
 const host=document.getElementById('sbcAmDailyReportResults'),date=document.getElementById('sbcAmDailyReportDate'),btn=document.getElementById('sbcAmDailyReportRefresh');if(!host||!date||!btn)return;
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
 const p=Object.fromEntries(fmt.formatToParts(new Date()).map(x=>[x.type,x.value]));date.value=p.year+'-'+p.month+'-'+p.day;date.max=date.value;
 let seq=0;
 const minutes=x=>Number.isSafeInteger(x)&&x>=0?String(Math.floor(x/60))+'h '+String(x%60)+'m':'Not verified';
 async function refresh(){
  if(!owner())return;const n=++seq,day=date.value,actor=window.state.me,tenant=String(actor.tenantId??actor.tenant_id??'');
  const current=()=>seq===n&&host.isConnected&&window.state?.me===actor&&owner()&&String(actor.tenantId??actor.tenant_id??'')===tenant&&date.value===day;
  btn.disabled=true;host.textContent='Generating business-day report from recorded evidence…';
  try{
   const response=await fetch('/api/v6606/crm/call-command/owner/daily-report?date='+encodeURIComponent(day),{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const d=await response.json().catch(()=>({}));
   if(!current())return;
   if(!response.ok||d.ok!==true||d.date!==day||d.timeZone!=='America/New_York'||d.source!=='MYSQL_SIGNED_CALLS_AND_MANUAL_ACTIVITY_V9_SHIFTS'||!Array.isArray(d.managers)||d.readOnly!==true||d.payrollAuthorized!==false)throw Error(d.code||'REPORT_UNVERIFIED');
   const count=n=>Number.isSafeInteger(n)&&n>=0?esc(n):'Unknown';
   host.innerHTML='<p><strong>'+esc(day)+' · Miami business day</strong> · Updated '+esc(d.asOf)+'</p>'+
    '<div class="table-wrap"><table class="table"><thead><tr><th>Account manager</th><th>Call attempts / connected / pending</th><th>Manual outcomes</th><th>Follow-ups</th><th>Bad numbers / DNC</th><th>Paid / work / lunch</th><th>Shift review</th><th>Collected sales</th></tr></thead><tbody>'+
    d.managers.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+count(m.calls?.attempts)+' / '+count(m.calls?.connected)+' / '+count(m.calls?.pending)+'</td><td>'+count(m.manual?.total)+'</td><td>'+count(m.manual?.followUps)+'</td><td>'+count(m.manual?.badNumbers)+' / '+count(m.manual?.doNotContact)+'</td><td>'+minutes(m.shift?.paidMinutes)+' / '+minutes(m.shift?.workMinutes)+' / '+minutes(m.shift?.mealMinutes)+'</td><td>'+esc(m.shift?.status||'Unknown')+' '+esc((m.shift?.flags||[]).join(', '))+'</td><td>Reconciliation required</td></tr>').join('')+
    '</tbody></table></div><p>Call attempts and manual outcomes overlap and must never be added together as total calls. Provider failures and no answers are not sales rejections.</p><p>Historical or non-active actor evidence outside this roster: '+count(d.historicalCallEvents)+' calls, '+count(d.historicalManualEvents)+' manual entries. No automatic payroll, revenue credit, personnel action, or email delivery.</p>';
   const wi=d.workforce;
   if(wi?.schema==='SBC_AM_WORKFORCE_INTELLIGENCE_V1'&&wi.date===day&&wi.readOnly===true&&wi.personnelActionAuthorized===false&&Array.isArray(wi.managers)&&Array.isArray(wi.researchers)){
    const names=new Map(d.managers.map(m=>[m.id,m.name]));
    host.insertAdjacentHTML('beforeend','<h4>Workforce Performance Intelligence 360</h4><p>Activity evidence for human coaching. No employee ranking, attendance verdict or compensation decision.</p>'+
      '<div class="table-wrap"><table class="table"><thead><tr><th>Account manager</th><th>Recorded provider attempts</th><th>Connected</th><th>Connection rate</th><th>Provider failures</th><th>Manual entries</th></tr></thead><tbody>'+
      wi.managers.map(m=>'<tr><td>'+esc(names.get(m.managerId)||m.managerId)+'</td><td>'+count(m.providerAttempts)+'</td><td>'+count(m.connected)+'</td><td>'+(Number.isFinite(m.connectionRatePct)?esc(m.connectionRatePct)+'%':'Not verified')+'</td><td>'+count(m.providerFailures)+'</td><td>'+count(m.manualRecords)+'</td></tr>').join('')+'</tbody></table></div>'+
      '<h4>Research activity</h4><p>'+esc(wi.researchEvidence)+' · Research-complete submissions are not proof of sales-ready inventory. Targets apply to scheduled working days only.</p>'+
      '<div class="table-wrap"><table class="table"><thead><tr><th>Researcher</th><th>Saved submissions</th><th>Research complete</th><th>Daily target</th><th>Sales ready</th></tr></thead><tbody>'+
      wi.researchers.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+count(r.savedSubmissions)+'</td><td>'+count(r.completeSubmissions)+'</td><td>'+count(r.target)+' / '+count(r.stretchTarget)+'</td><td>Not verified</td></tr>').join('')+'</tbody></table></div><p>Verified individual sales and productivity scores are not included. Review supply, system failures and scheduled hours before coaching.</p>');
   }else host.insertAdjacentHTML('beforeend','<p>Workforce intelligence unavailable.</p>');
   const ex=d.exceptions;
   if(ex?.schema==='SBC_AM_EMPLOYEE_EXCEPTIONS_V1'&&ex.date===day&&ex.readOnly===true&&ex.personnelActionAuthorized===false&&Array.isArray(ex.managers)){
    const names=new Map(d.managers.map(m=>[m.id,m.name]));
    host.insertAdjacentHTML('beforeend','<h4>Employee Exception Review 360</h4><p>'+count(ex.exceptionCount)+' review items. Missing evidence is not an employee fault. Historical days cannot show historical lead inventory or pipeline without a saved snapshot.</p>'+
     '<div class="table-wrap"><table class="table"><thead><tr><th>Account manager</th><th>Review items</th><th>Pipeline / inventory evidence</th><th>Sales evidence</th></tr></thead><tbody>'+
     ex.managers.map(m=>'<tr><td>'+esc(names.get(m.managerId)||m.managerId)+'</td><td>'+((m.exceptions||[]).map(e=>'<p><strong>'+esc(e.category)+'</strong> · '+esc(e.detail)+'</p>').join('')||'No review items from available evidence')+'</td><td>'+esc(m.pipelineStatus)+' / '+esc(m.inventoryStatus)+'</td><td>'+esc(m.salesStatus)+'</td></tr>').join('')+'</tbody></table></div>');
   }else host.insertAdjacentHTML('beforeend','<p>Employee exception evidence unavailable.</p>');
  }catch(e){if(current())host.textContent='Report unavailable: '+String(e.message||e)+'. Missing evidence is not zero activity.';}finally{if(current())btn.disabled=false;}
 }
 date.addEventListener('change',refresh);btn.addEventListener('click',refresh);
}
function bindRecordingQa(people){
 const host=document.getElementById('sbcQaReviewHost'),btn=document.getElementById('sbcQaReviewRefresh');if(!host||!btn)return;
 const fields=[['rapport','Rapport'],['discovery','Discovery'],['listening','Listening'],['solution','Solution fit'],['pricing','Pricing accuracy'],['nextStep','Next step']];
 let seq=0,busy=false;
 const name=id=>people.find(p=>String(p.id)===id)?.name||id;
 async function refresh(){
  if(!owner()||busy)return;const actor=window.state.me,n=++seq,current=()=>host.isConnected&&window.state?.me===actor&&owner()&&n===seq;
  busy=true;btn.disabled=true;host.textContent='Loading consent attestations and debrief reviews…';
  try{
   const res=await fetch('/api/v6606/crm/call-command/owner/qa',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const d=await res.json().catch(()=>({}));if(!current())return;
   if(!res.ok||d.ok!==true||d.recordingEnabled!==false||d.audioAvailable!==false||!Array.isArray(d.items))throw Error(d.code||'QA_EVIDENCE_UNAVAILABLE');
   host.innerHTML='<p>Recording is disabled. Consent is manager-reported, not independently verified. Reviews are based only on human debriefs, not audio.</p>'+
    (d.truncated?'<p>Showing the latest 200 attempt records only.</p>':'')+
    (d.items.length?d.items.map(m=>'<article style="border:1px solid currentColor;padding:12px;margin:8px 0;border-radius:8px"><strong>'+esc(name(m.actorId))+'</strong> · '+esc(m.createdAt)+' · '+esc(m.status)+'<p>Consent: '+esc(m.consent?.state||'NOT DOCUMENTED')+' · Audio unavailable</p>'+
    (m.review?'<p>Human debrief score: '+esc(m.review.score)+'/100 · '+esc(m.review.note)+'</p>':m.status==='COMPLETED'?'<details><summary>Review conversation debrief</summary><form data-qa-attempt="'+esc(m.attemptId)+'">'+fields.map(([k,label])=>'<label>'+esc(label)+'<select name="'+k+'" required><option value="">Select</option><option value="0">Needs work</option><option value="1">Developing</option><option value="2">Meets standard</option></select></label>').join('')+'<label>Coaching notes<textarea name="note" required maxlength="1000" placeholder="Document a human conversation debrief. Do not include sensitive customer details."></textarea></label><button class="btn" type="submit">Save debrief review</button><p role="status" data-qa-result></p></form></details>':'')+'</article>').join(''):'<p>No qualifying QA records returned.</p>');
  }catch(e){if(current())host.textContent='QA unavailable: '+String(e.message||e);}
  finally{busy=false;if(current())btn.disabled=false;}
 }
 host.addEventListener('submit',async e=>{
  const form=e.target.closest('form[data-qa-attempt]');if(!form)return;e.preventDefault();if(!owner()||busy)return;
  const actor=window.state.me,target=form.querySelector('[data-qa-result]'),button=form.querySelector('button[type=submit]'),f=new FormData(form);
  const raw=fields.map(([k])=>[k,String(f.get(k)||'')]);if(raw.some(([,v])=>!['0','1','2'].includes(v)))return;
  const body={basis:'DEBRIEF',scores:Object.fromEntries(raw.map(([k,v])=>[k,Number(v)])),note:String(f.get('note')||'').trim()};
  if(!body.note)return;busy=true;button.disabled=true;btn.disabled=true;
  try{
   const id=String(form.dataset.qaAttempt);if(!/^ccv3_[a-f0-9]{32}$/.test(id))throw Error('INVALID_ATTEMPT');
   const res=await fetch('/api/v6606/crm/call-command/qa/'+encodeURIComponent(id)+'/review',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body)});
   const d=await res.json().catch(()=>({}));if(window.state?.me!==actor||!form.isConnected)return;
   if(!res.ok||d.durable!==true||d.result?.audioReviewed!==false)throw Error(d.code||'QA_SAVE_UNCONFIRMED');
   target.textContent='Review saved.';busy=false;await refresh();
  }catch(err){if(form.isConnected&&window.state?.me===actor)target.textContent='Review not confirmed: '+err.message+'. Refresh before retrying.';}
  finally{busy=false;if(form.isConnected&&window.state?.me===actor){button.disabled=false;btn.disabled=false;}}
 });
 btn.addEventListener('click',refresh);
}
function bindOwnerFollowup360(){
 const host=document.getElementById('sbcOwnerFollowup360Results'),btn=document.getElementById('sbcOwnerFollowup360Refresh');if(!host||!btn)return;
 let seq=0,schedules=[],delegateCandidates=[];
 async function refresh(){
  if(!owner())return;const n=++seq,actor=window.state.me,current=()=>seq===n&&host.isConnected&&window.state?.me===actor&&owner();
  schedules=[];btn.disabled=true;host.textContent='Reading tenant CRM follow-up commitments…';
  try{
   const r=await request('/followup-queue'),d=r.data;if(!current())return;
   if(d?.schema!=='SBC_AM_FOLLOWUP_V1'||d.readOnly!==true||d.contactAuthorized!==false||!Array.isArray(d.managers)||!Array.isArray(d.items)||!Array.isArray(d.held)||!Array.isArray(d.unscheduledQuotes)||!d.counts)throw Error('FOLLOWUP_EVIDENCE_UNVERIFIED');
   const cols=['overdue','dueToday','upcoming','held','quoteStageUnscheduled'],name=id=>d.managers.find(m=>m.managerId===id)?.name||id;
   const overdue=d.items.filter(a=>a.priority==='overdue');
   const coverage=d.items.filter(a=>a.callbackCoverage?.commitmentId&&(a.callbackCoverage.status!=='STANDARD_SHIFT'||(a.callbackCoverage.workState&&a.callbackCoverage.workState!=='NONE')));
   const button=(a,action,label)=>'<button type="button" class="btn small" data-callback-owner="'+action+'" data-id="'+esc(a.id)+'" data-commitment="'+esc(a.callbackCoverage.commitmentId)+'" data-due="'+esc(a.dueDate)+'">'+label+'</button>';
   const review=Array.isArray(d.callbackWorkReview)?d.callbackWorkReview:[],unlinked=d.unlinkedCallbackWorkReview;
   schedules=Array.isArray(d.schedules)?d.schedules:[];delegateCandidates=d.managers;
   const tomorrow=new Date(Date.parse(d.today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
   const scheduleText=s=>s?['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].filter((_,i)=>s.days.includes(i)).join(', ')+' '+s.start+'–'+s.end+' ET'+(s.breakStart?' · protected '+s.breakStart+'–'+s.breakEnd:''):'Unknown';
   host.innerHTML='<p><strong>'+esc(d.today)+' · Miami business date</strong> · Current commitments only; no automatic outbound activity.</p>'+
    '<div class="table-wrap"><table class="table"><thead><tr><th>Account manager</th><th>Overdue</th><th>Due today</th><th>Upcoming</th><th>Held</th><th>Quote-stage unscheduled</th></tr></thead><tbody>'+d.managers.map(m=>'<tr><td>'+esc(m.name)+'</td>'+cols.map(k=>'<td>'+esc(m[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
    '<h4>Callback alerts · owner exceptions</h4><p>Current CRM snapshot; unresolved does not prove a missed call. No outbound messages.</p>'+(Array.isArray(d.callbackNotifications?.items)?(d.callbackNotifications.items.length?d.callbackNotifications.items.map(n=>'<p><strong>'+esc(n.businessName)+'</strong> · '+esc(n.date+' '+(n.time||'Time unconfirmed'))+' ET · '+esc(n.message)+' <small>· '+(n.backgroundRecorded===true?'Background receipt recorded':n.backgroundRecorded===false?'Current alert; no background receipt yet':'Background receipt unavailable')+'</small></p>').join(''):'<p>No active owner callback alerts in this snapshot.</p>')+(d.callbackNotifications.truncated?'<p>Showing first 100 alerts.</p>':''):'<p>Alert evidence unavailable.</p>')+
    '<h4>Individual callback schedules</h4><p>Future effective dates only. Scheduling guidance; signed compensation and actual time-clock rules are unchanged.</p>'+(Array.isArray(d.schedules)?d.schedules.map(s=>'<details><summary>'+esc(name(s.managerId))+' · '+esc(scheduleText(s.current))+'</summary><p>Current: '+esc(s.current.source)+'</p>'+s.future.map(f=>'<p>'+esc(f.effectiveDate)+' · '+esc(scheduleText(f))+' · revision '+esc(f.revision)+'</p>').join('')+'<form data-callback-roster="'+esc(s.managerId)+'"><label>Effective date <input name="effectiveDate" type="date" min="'+esc(tomorrow)+'" value="'+esc(tomorrow)+'" required></label><fieldset><legend>Working days</legend>'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,i)=>'<label><input type="checkbox" name="days" value="'+i+'" '+(s.current.days.includes(i)?'checked':'')+'> '+day+'</label>').join(' ')+'</fieldset>'+[['start','Shift start'],['end','Shift end'],['breakStart','Protected break start'],['breakEnd','Protected break end']].map(([key,label])=>'<label>'+label+' ET <input type="time" name="'+key+'" value="'+esc(s.current[key])+'" '+(['start','end'].includes(key)?'required':'')+'></label>').join(' ')+'<button type="submit" class="btn small">Save future schedule</button></form></details>').join(''):'<p>Schedule evidence unavailable.</p>')+
    '<h4>Callback coverage & extra working time</h4><p>Approve a requested session or explicitly accept the callback yourself. No commission or payroll is automatically awarded.</p>'+ (coverage.length?coverage.map(a=>{const w=a.callbackCoverage.workState||'NONE';return '<p><strong>'+esc(a.businessName)+'</strong> · '+esc(name(a.managerId))+' · '+esc(a.dueDate)+' '+esc(a.callbackBrief?.time||'')+' ET'+(a.callbackBrief?.customerTimeZone?' · customer local '+esc(a.callbackBrief.customerLocalDate+' '+a.callbackBrief.customerLocalTime+' '+a.callbackBrief.customerTimeZone):' · customer zone unconfirmed')+' · '+esc(w)+' '+(w==='REQUESTED'?button(a,'approve','Approve extra time')+button(a,'decline','Decline'):w==='APPROVED'?button(a,'decline','Revoke unused approval'):'')+(['NONE','REQUESTED','APPROVED','DECLINED'].includes(w)&&['COVERAGE_REQUIRED','OWNER_ASSISTANCE_REQUESTED'].includes(a.callbackCoverage.status)?button(a,'accept_owner','Accept owner callback'):'')+(w==='OWNER_ACCEPTED'?button(a,'complete','Mark owner callback resolved'):'')+(['NONE','REQUESTED','DECLINED','DELEGATE_DECLINED','DELEGATE_REVOKED'].includes(w)&&['COVERAGE_REQUIRED','OWNER_ASSISTANCE_REQUESTED'].includes(a.callbackCoverage.status)?'<select aria-label="Delegate manager" data-delegate-select="'+esc(a.id)+'"><option value="">Select another manager</option>'+d.managers.filter(m=>m.managerId!==a.managerId).map(m=>'<option value="'+esc(m.managerId)+'">'+esc(m.name)+'</option>').join('')+'</select>'+button(a,'offer_delegate','Offer callback'):'')+(['DELEGATE_OFFERED','DELEGATE_ACCEPTED'].includes(w)?' · '+esc(name(a.callbackCoverage.work?.delegateId))+button(a,'revoke_delegate','Revoke delegation'):'')+'</p>';}).join(''):'<p>No uncovered timed commitments in this view.</p>')+
    '<h4>Linked actual time-clock sessions · payroll review</h4><p>Deduplicated by shift ID. Include in existing reviewed payroll once; no automatic transfer. Recent account notes are not the entire payroll ledger.</p>'+(review.length?review.map(w=>'<p>'+esc(name(w.managerId))+' · '+esc(w.clockIn||'Unverified start')+' – '+esc(w.clockOut||'Open / unavailable')+' · '+esc(w.paidMinutes??'Unverified')+' paid minutes · '+esc(w.status)+' · '+esc(w.accounts.length)+' callback(s)</p>').join(''):'<p>No linked sessions in returned account notes.</p>')+
    '<h4>Unlinked after-hours clock records · last 30 days</h4><p>Recorded shifts starting outside the standard workday are shown even when no approval or callback link exists. They are not proof of callback activity. Review all actual work for payroll; never add the same shift twice.</p>'+(Array.isArray(unlinked?.items)?(unlinked.items.length?unlinked.items.map(w=>'<p>'+esc(name(w.managerId))+' · '+esc(w.clockIn)+' – '+esc(w.clockOut||'Open')+' · '+esc(w.paidMinutes??'Unverified')+' paid minutes · '+esc(w.status)+' · '+esc(w.shiftId)+'</p>').join(''):'<p>No unlinked sessions in the returned 30-day review.</p>')+'<p>Evidence status: '+esc(unlinked.status)+(unlinked.truncated?' · truncated':'')+' · '+esc(unlinked.issues?.length||0)+' scope/time issues. Not a full payroll statement.</p>':'<p>Clock evidence unavailable; do not infer zero hours.</p>')+
    '<h4>Overdue · owner review</h4>'+(overdue.length?overdue.slice(0,100).map(a=>'<p>'+esc(a.businessName)+' · '+esc(name(a.managerId))+' · '+esc(a.dueDate)+'</p>').join(''):'<p>No overdue eligible commitments in the returned active portfolios.</p>')+
    (overdue.length>100?'<p>Showing first 100 overdue accounts, oldest first.</p>':'')+
    '<details><summary>Held commitments · '+esc(d.counts.held)+'</summary>'+d.held.slice(0,100).map(a=>'<p>'+esc(a.businessName)+' · '+esc(name(a.managerId))+' · '+esc(a.reason)+'</p>').join('')+'</details>'+
    '<details><summary>Quote-stage accounts lacking a date · '+esc(d.counts.quoteStageUnscheduled)+'</summary><p>CRM stage is not proof of an outstanding quote. Review the actual quote before scheduling a commitment.</p>'+d.unscheduledQuotes.slice(0,100).map(a=>'<p>'+esc(a.businessName)+' · '+esc(name(a.managerId))+'</p>').join('')+'</details>'+
    '<p>Outside active AM portfolios: '+esc(d.outsideActivePortfolio)+' dated or quote-stage accounts require separate owner review. Completed follow-ups are audited in account history; this panel does not infer historical completion totals.</p>';
  }catch(e){if(current())host.textContent='Follow-up review unavailable: '+String(e.message||e)+'. Missing evidence is not zero work.';}
  finally{if(current())btn.disabled=false;}
 }
 host.addEventListener('submit',async e=>{const form=e.target.closest('form[data-callback-roster]');if(!form)return;e.preventDefault();if(!owner()||btn.disabled)return;
  const snapshot=schedules.find(s=>s.managerId===form.dataset.callbackRoster);if(!snapshot)return;
  const data=new FormData(form),effectiveDate=String(data.get('effectiveDate')),revision=snapshot.future.find(f=>f.effectiveDate===effectiveDate)?.revision||0;
  if(!window.confirm((revision?'Revise the existing future schedule for this date? ':'Save future callback schedule? ')+'This does not change pay, signed terms or actual clock records.'))return;
  const submit=form.querySelector('button[type=submit]'),actor=window.state.me;submit.disabled=true;
  try{const result=await request('/callback-schedule',{method:'POST',body:JSON.stringify({managerId:snapshot.managerId,effectiveDate,expectedRevision:revision,days:data.getAll('days').map(Number),start:String(data.get('start')),end:String(data.get('end')),breakStart:String(data.get('breakStart')),breakEnd:String(data.get('breakEnd')),confirm:'OWNER_CONFIRMED_CALLBACK_SCHEDULE'})});if(result.durable!==true)throw Error('CALLBACK_ROSTER_SAVE_UNCONFIRMED');if(window.state?.me===actor)await refresh();}catch(err){if(window.state?.me===actor)window.alert('Schedule not confirmed: '+err.message);}finally{submit.disabled=false;}
 });
 host.addEventListener('click',async e=>{
  const b=e.target.closest('button[data-callback-owner]');if(!b||!owner()||btn.disabled)return;const actor=window.state.me,action=b.dataset.callbackOwner;
  let body={action,commitmentId:b.dataset.commitment},endpoint='/'+encodeURIComponent(b.dataset.id)+'/callback-coverage';
  if(action==='complete'){const note=window.prompt('Describe the actual completed callback. This does not assign a sale or commission.','');if(!note?.trim())return;endpoint='/'+encodeURIComponent(b.dataset.id)+'/follow-up-complete';body={expectedDate:b.dataset.due,note:note.trim(),expectedCommitmentId:b.dataset.commitment};}
  else if(action==='offer_delegate'){const select=[...host.querySelectorAll('[data-delegate-select]')].find(x=>x.dataset.delegateSelect===b.dataset.id);if(!select?.value||!delegateCandidates.some(x=>x.managerId===select.value))return;body.delegateId=select.value;if(!window.confirm('Offer only this callback to the selected manager? Account ownership and sales credit remain unchanged.'))return;}
  else if(action==='revoke_delegate'){if(!window.confirm('Revoke this callback delegation? Arrange replacement coverage.'))return;}
  else if(!window.confirm(action==='approve'?'Approve additional paid working time for this callback?':action==='accept_owner'?'Accept responsibility for personally completing this callback?':'Decline the extra-time request? Arrange alternative coverage.'))return;
  b.disabled=true;try{const r=await request(endpoint,{method:'POST',body:JSON.stringify(body)});if(r.durable!==true)throw Error('CALLBACK_SAVE_UNCONFIRMED');if(window.state?.me===actor)await refresh();}catch(err){if(window.state?.me===actor)window.alert('Callback update not confirmed: '+err.message);}finally{b.disabled=false;}
 });
 btn.addEventListener('click',refresh);
 // Follow-up review is loaded on demand.
}
function bindProductionReadiness360(){
 const host=document.getElementById('sbcProductionReadinessResults'),btn=document.getElementById('sbcProductionReadinessRun');if(!host||!btn)return;
 let seq=0;
 async function run(){
  if(!owner()||btn.disabled)return;const n=++seq,actor=window.state.me,current=()=>seq===n&&host.isConnected&&window.state?.me===actor&&owner();
  btn.disabled=true;host.textContent='Collecting current owner-only readiness evidence…';
  try{
   const checks=await Promise.allSettled([
    fetch('/api/v6606/crm/call-command/owner/production-readiness',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}}).then(async r=>{const d=await r.json();if(!r.ok||d.ok!==true)throw Error(d.code||'READINESS_UNAVAILABLE');return d.data;}),
    request('/launch-readiness')
   ]);
   if(!current())return;
   const d=checks[0].status==='fulfilled'?checks[0].value:null,a=checks[1].status==='fulfilled'?checks[1].value:null;
   if(d?.schema!=='SBC_AM_PRODUCTION_READINESS_V1'||d.readOnly!==true||d.writes!==0||d.productionReady!==false||d.score!==null||!Array.isArray(d.managers)||!Array.isArray(d.checks))throw Error('READINESS_EVIDENCE_UNVERIFIED');
   const labels={writer:'Writer / recovery',automation:'Automation control',phone:'Phone infrastructure',followups:'Follow-up engine',recording:'Audio recording',revenue:'Sales reconciliation',release:'Deployment certification'};
   const ownership=a?.readOnly===true&&a.writes===0&&a.audit?.schema==='SBC_ACCOUNT_MANAGER_LAUNCH_READINESS_V6'?a.audit:null;
   host.innerHTML='<p><strong>'+esc(d.status)+' · No production certification</strong> · '+esc(d.observedAt)+'</p><p>Read-only evidence. A configured system or past completed call is not a live acceptance test. No numerical score is issued without verification.</p>'+
    '<div class="table-wrap"><table class="table"><thead><tr><th>Subsystem</th><th>Status</th><th>Evidence / next action</th></tr></thead><tbody>'+d.checks.map(c=>'<tr><td>'+esc(labels[c.id]||c.id)+'</td><td>'+esc(c.status)+'</td><td>'+esc(c.detail)+'</td></tr>').join('')+'<tr><td>CRM / Social ownership</td><td>'+esc(ownership?.status||'UNVERIFIED')+'</td><td>'+esc(ownership?.recommendation||'Ownership audit unavailable; rerun independently.')+'</td></tr></tbody></table></div>'+
    '<h4>Account Manager readiness</h4><div class="table-wrap"><table class="table"><thead><tr><th>Manager</th><th>Academy</th><th>Accounts / recorded phones</th><th>Calling (7 days)</th><th>Timekeeping (7 days)</th><th>Refill policy</th></tr></thead><tbody>'+d.managers.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+esc(m.academy)+'</td><td>'+esc(m.assigned)+' / '+esc(m.phonesRecorded)+'</td><td>'+esc(m.calling)+' · '+esc(m.recentConnected)+' connected</td><td>'+esc(m.timekeeping)+'</td><td>'+esc(m.refill)+'</td></tr>').join('')+'</tbody></table></div>'+
    '<p>Unassigned: '+esc(d.accounts?.unassigned)+' · Other owners: '+esc(d.accounts?.otherOwner)+'. Review existing owner tools for CRM discrepancies, daily reports, actual follow-up outcomes and deployment receipts. No calling, recording, payroll, permission or customer record changes.</p>';
  }catch(e){if(current())host.textContent='Readiness audit unavailable: '+String(e.message||e)+'. No production approval or score issued.';}
  finally{if(current())btn.disabled=false;}
 }
 btn.addEventListener('click',run);
}
function open(accountId){
 if(!owner())return;
 const db=window.state?.data||{},people=(db.users||[]).filter(u=>u.active!==false&&u.role==='account_manager');
 const account=(db.customers||[]).find(c=>String(c.id)===String(accountId))||null;
 const id=account?String(account.id):'',prior=String(account?.assignedTo||account?.assigned_to||'');
 const options=people.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name||p.username||p.id)+'</option>').join('');
 const html='<section id="sbcPortfolioDialog" style="max-width:950px;padding:12px 4px">'+
  '<h2>SBC Account Manager Portfolios</h2>'+
  '<p>Account Manager first: all new assignments go to active Account Managers. Historical caller assignments remain intact until an owner-authorized transfer. No prior CRM history is removed.</p>'+
  '<div id="sbcPortfolioSummary" role="status">Loading authoritative portfolio counts…</div><section style="padding:14px;border:1px solid currentColor;border-radius:12px;margin:16px 0"><h3>Lead Batch Lifecycle</h3><p>Review requests for new batches and return verified worked or Spanish leads to master inventory. Customers, callbacks and open commitments are retained.</p><button type="button" class="btn" id="sbcBatchRequestsRefresh">Refresh requests</button><div id="sbcBatchRequests" role="status">Loading requests…</div><label>Return worked leads for<select id="sbcBatchReleaseManager"><option value="">Select manager</option>'+options+'</select></label><button type="button" class="btn" id="sbcBatchReleasePreview">Preview eligible returns</button><div id="sbcBatchReleaseResult" role="status"></div></section>'+
  '<form id="sbcPortfolioBatch" style="padding:15px;border:1px solid #d7e1ea;border-radius:12px;margin:18px 0">'+
   '<h3>Smart Lead Assignment</h3>'+
   '<label>Account manager<select name="managerId" required><option value="">Select account manager</option>'+options+'</select></label>'+
   '<label>Assignment type<select name="purpose" required><option value="portfolio" selected>Assign full portfolio (prioritize ready)</option><option value="sales">Smart targeted prospects</option><option value="strict_sales">Sales-ready only (strict)</option><option value="relationships">Existing customers only</option></select></label>'+
   '<label>Number of unassigned accounts<input type="number" name="amount" min="1" max="100" value="50" required></label>'+
   '<fieldset style="border:1px solid #aebdcc;border-radius:10px;padding:12px;margin:12px 0"><legend>Targeted sales batch</legend><label><input type="checkbox" name="smartEnabled" checked> Use smart filters</label><div id="sbcSmartFilters" class="form-grid"><label>Industry<input name="industry" maxlength="120" value="Construction" placeholder="Any industry"></label><label>State (US)<input name="targetState" maxlength="40" value="Texas" placeholder="Any state"></label><label>Contact language<select name="language"><option value="english_preferred">English preferred (unknown = ownership review)</option><option value="english_confirmed">English confirmed only</option></select></label><label>Prioritize<select name="priority"><option value="identified_need">Identified business need</option><option value="oldest">Oldest CRM records</option><option value="standard">Standard order</option></select></label><label><input type="checkbox" name="excludeWorked" checked> Exclude previously worked leads</label><label><input type="checkbox" name="requireValidNumber" checked> Require valid number</label></div><button class="btn" id="sbcSmartPreview" type="button">Preview live database</button><div id="sbcSmartResults" role="status" aria-live="polite">Select a manager and preview the matching CRM accounts. No assignment has been made.</div></fieldset><p class="mini">Smart filters intentionally narrow a batch. Select full portfolio (or turn smart filters off) to assign active unowned prospects regardless of phone, language, research or prior activity. Ready records first; follow-up status is recorded separately. Existing ownership and contact suppression are preserved.</p>'+
   '<button class="btn primary" type="submit">Assign & Keep Account Ownership</button><p id="sbcPortfolioBatchStatus" role="status" aria-live="polite">Select a manager and assign eligible unowned prospects.</p></form>'+
  '<section aria-label="Website payment options" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Business payment checkout</h3><p>Create a signed four- or six-payment agreement for an eligible product or service, verify Square payment links, and control final delivery.</p><a class="btn primary" href="/sbc-six-payment-owner.html">Open agreements and checkout</a><h4>Website pricing preview</h4><p>Compare the published website price before approving a customer agreement.</p><div class="form-grid"><label>Package<select id="sbcWebsitePaymentPackage"><option value="starter">Business Starter ($199)</option><option value="website-custom">Business Custom ($499)</option><option value="website-advanced">Business Advanced ($799)</option><option value="website-growth">Business Growth ($999)</option><option value="quickstart">Business Visibility ($99)</option></select></label><label>Number of fixed payments<select id="sbcWebsitePaymentMonths"><option value="4" selected>4 months (standard)</option><option value="6">6 months (extended)</option></select></label></div><button type="button" class="btn" id="sbcWebsitePaymentPreview">Compare payment choices</button><div id="sbcWebsitePaymentResults" role="status" aria-live="polite">Select Compare payment choices.</div></section>'+
  '<section aria-label="Recurring Revenue and Retention 360" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Recurring Revenue &amp; Retention 360</h3><p>Renewal schedules and recorded Office Box checkout evidence. No automatic billing or outreach.</p><button id="sbcRetentionRefresh" class="btn" type="button">Refresh renewal review</button><div id="sbcRetentionResults" role="status" aria-live="polite">Select Refresh renewal review to load.</div></section>'+
  '<section aria-label="Research-to-Sales Supply 360" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Research-to-Sales Supply 360</h3><p>One shared qualified inventory forecast across active managers. Research and phone repairs are separate. No automatic assignments.</p><button id="sbcResearchSupplyRefresh" class="btn" type="button">Refresh research demand</button><div id="sbcResearchSupplyResults" role="status" aria-live="polite">Select Refresh research demand to load.</div></section>'+
  '<section aria-label="Production Readiness 360" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Production Readiness 360 · Phase 10</h3><p>One owner audit for runtime, workforce, phone, ownership and follow-up evidence. No unverified production certification.</p><button id="sbcProductionReadinessRun" class="btn primary" type="button">Run consolidated readiness audit</button><div id="sbcProductionReadinessResults" role="status" aria-live="polite">Not yet checked.</div></section>'+
  '<section aria-label="Follow-up Engine 360" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Follow-up Engine 360 · Owner oversight</h3><button id="sbcOwnerFollowup360Refresh" class="btn" type="button">Refresh follow-up review</button><div id="sbcOwnerFollowup360Results" role="status" aria-live="polite">Select Refresh follow-up review to load.</div></section>'+
  '<section aria-label="Employee Feedback 360" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Employee Feedback 360</h3><p>Review employee suggestions and friction. A fix remains awaiting verification until the reporting employee confirms it. No automated payroll or performance score.</p><button id="sbcOwnerFeedbackRefresh" class="btn" type="button">Refresh feedback</button><p id="sbcOwnerFeedbackStatus" role="status" aria-live="polite">Select Refresh feedback to load.</p><div id="sbcOwnerFeedbackItems"></div></section>'+
  '<section aria-label="Daily Account Manager Report" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Daily Account Manager Report 360</h3><p>Generated on demand to keep account assignments responsive. Select a Miami business day to review recorded calls, outcomes and paid time. Revenue is not inferred.</p><label>Business date (Miami)<input type="date" id="sbcAmDailyReportDate"></label><button type="button" class="btn" id="sbcAmDailyReportRefresh">Refresh daily report</button><div id="sbcAmDailyReportResults" role="status" aria-live="polite">Select Refresh daily report to load.</div></section>'+
  '<section aria-label="Call Recording and Quality Assurance" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Call Recording &amp; Quality Assurance 360</h3><p>Consent evidence and human coaching. Audio recording and playback are disabled.</p><button type="button" class="btn" id="sbcQaReviewRefresh">Load QA records</button><div id="sbcQaReviewHost" role="status">No QA records loaded.</div></section>'+
  '<section aria-label="Daily call performance and coaching" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Call Evidence &amp; Coaching 360</h3><p>Review factual call activity and coach the relationship, not the script. Owner-only, read-only, no paid AI.</p><label>Reporting date (UTC)<input type="date" id="sbcDailyCoachingDate"></label><button id="sbcDailyCoachingRun" type="button" class="btn">Run daily call review</button><div id="sbcDailyCoachingResult" role="status" aria-live="polite">No review loaded. Select a date and run review.</div></section>'+

  '<section aria-label="Account Manager launch audit" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0;background:transparent;color:inherit">'+
   '<h3>Account Manager Launch Readiness · V6</h3>'+
   '<p>Compare assigned CRM accounts with independent Account/Social ownership. This read-only check never creates, transfers, or exposes a customer account.</p>'+
   '<button id="sbcManagerReadinessRun" type="button" class="btn">Run Account Manager Readiness Audit</button>'+
   '<p id="sbcManagerReadinessStatus" role="status" aria-live="polite">Not yet checked. Social permissions remain separately controlled.</p>'+
   '<div id="sbcManagerReadinessResults"></div>'+
  '</section>'+

  '<section aria-label="Workstation Integrity 360" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Workstation Integrity 360</h3><p>Compare an employee\'s assigned database records with the owner CRM application data. Comparison is read-only. Confirmed blank fields may be restored separately; no calling permissions are granted.</p><label>Account manager<select id="sbcParityManager">'+options+'</select></label><button id="sbcParityRun" type="button" class="btn">Compare owner vs. employee CRM</button><button id="sbcCallSystemCheck" type="button" class="btn">Check phone service</button><div id="sbcCallSystemResults" role="status" aria-live="polite">Phone service not checked.</div><button id="sbcCallProviderSetup" type="button" class="btn" disabled>Configure phone service</button><div id="sbcCallProviderResult" role="status" aria-live="polite">Check phone service first. No calls are placed during setup.</div><div id="sbcParityResults" role="status" aria-live="polite">Not checked.</div><h4>Account manager launch readiness</h4><button id="sbcManagerLaunchReview" class="btn" type="button">Check certification &amp; compensation</button><div id="sbcManagerLaunchResult" role="status" aria-live="polite">Select a manager first.</div><button id="sbcManagerResearchReview" class="btn" type="button">Review missing-phone research</button><div id="sbcManagerResearchResult" role="status" aria-live="polite">No research review loaded.</div><button id="sbcPhoneQueueHistory" class="btn" type="button">Refresh repair queue history</button><div id="sbcPhoneQueueResults" role="status" aria-live="polite">Queue not loaded.</div></section>'+ 
  '<section aria-label="Intelligent allocation preview" style="border:1px solid #aebdcc;border-radius:12px;padding:16px;margin:16px 0"><h3>Intelligent allocation preview</h3><p>Review verified unowned opportunities and relative workload. Spanish callbacks stay in their dedicated workflow.</p><label>Maximum suggestions<input id="sbcAllocationLimit" type="number" min="1" max="100" value="25"></label><button id="sbcAllocationPreview" type="button" class="btn">Prepare allocation plan</button><div id="sbcAllocationResults" aria-live="polite">No preview prepared.</div></section>'+
  (id?'<form id="sbcPortfolioTransfer" style="padding:15px;border:1px solid #d7e1ea;border-radius:12px">'+
   '<h3>Transfer the current business account</h3>'+
   '<p><strong>'+esc(account.businessName||account.contactName||id)+'</strong> · Current manager: '+esc(people.find(u=>String(u.id)===prior)?.name||prior||'Unassigned')+'</p>'+
   (prior?'<label>New account manager<select name="managerId" required>'+options+'</select></label>'+
    '<label>Reason for reassignment<textarea name="reason" minlength="12" maxlength="500" rows="3" placeholder="Document the transition and any customer handoff" required></textarea></label>'+
    '<button class="btn" type="submit">Transfer Account & Preserve History</button>':'<p class="mini">This account is not assigned. Use batch assignment for unassigned accounts.</p>')+
   '</form>':'')+
  (id?'<form id="sbcPortfolioFollowUp" style="padding:15px;border:1px solid #d7e1ea;border-radius:12px;margin:18px 0">'+
   '<h3>Next relationship review</h3>'+
   '<p>Record a service check-in or renewal review for the existing account. This saves a CRM date, not an automatic call, text or email.</p>'+
   '<label>Next follow-up<input name="dueDate" type="date" required value="'+esc(String(account.followUp||account.followUpAt||'').slice(0,10))+'"></label>'+
   '<label>Reason / agreed next step<textarea name="purpose" rows="3" minlength="12" maxlength="500" required placeholder="Example: Check website launch and discuss ongoing maintenance"></textarea></label>'+
   '<button class="btn primary" type="submit">Save Account Follow-up</button></form>':'')+
  '<p id="sbcPortfolioStatus" role="status" aria-live="polite" style="margin-top:16px">Ready. No portfolio changes have been made.</p></section>';
 if(typeof window.openModal!=='function')return;
 window.openModal('Account Manager Portfolios',html);
 bindEmployeeFeedback();
 bindDailyCoaching(people);
 bindRecordingQa(people);
 bindDailyManagerReport();
 bindOwnerFollowup360();
 bindProductionReadiness360();
 const supplyButton=document.getElementById('sbcResearchSupplyRefresh'),supplyResults=document.getElementById('sbcResearchSupplyResults');
 async function loadSupply(){
  if(!owner()||!supplyButton||!supplyResults||supplyButton.disabled)return;
  const actor=window.state.me,tenant=String(actor.tenantId??actor.tenant_id??'');
  const current=()=>supplyResults.isConnected&&owner()&&window.state.me===actor&&String(actor.tenantId??actor.tenant_id??'')===tenant;
  supplyButton.disabled=true;supplyResults.textContent='Reconciling current lead inventory and research demand…';
  try{
   const r=await request('/research-supply'),d=r.data;
   if(!current())return;
   if(d?.schema!=='SBC_AM_RESEARCH_SUPPLY_V1'||d.readOnly!==true||d.assignmentAuthorized!==false||d.tasksCreated!==0||!Array.isArray(d.managers))throw Error('SUPPLY_EVIDENCE_UNVERIFIED');
   const names=new Map(people.map(p=>[String(p.id),p.name]));
   supplyResults.innerHTML='<p><strong>'+esc(d.newQualifiedLeadGap)+' additional qualified leads needed</strong> · '+esc(d.eligibleUnassigned)+' eligible unassigned · '+esc(d.coveredByInventory)+' demand covered · '+esc(d.capacityBlocked)+' blocked by portfolio capacity.</p>'+
    '<p>At '+esc(d.researchDailyTarget)+' leads per research day: '+esc(d.researchTargetDays)+' target days of additional research (illustrative, not a deadline).</p>'+
    '<div class="table-wrap"><table class="table"><thead><tr><th>Manager</th><th>Usable leads</th><th>Refill demand</th><th>Capacity blocked</th></tr></thead><tbody>'+d.managers.map(m=>'<tr><td>'+esc(names.get(m.managerId)||m.managerId)+'</td><td>'+esc(m.usable)+'</td><td>'+esc(m.requested)+'</td><td>'+esc(m.capacityBlocked)+'</td></tr>').join('')+'</tbody></table></div>'+
    '<p>Phone research backlog: '+(d.phoneRepair?esc(d.phoneRepair.eligible)+' eligible · '+esc(d.phoneRepair.covered)+' prior tasks · '+esc(d.phoneRepair.held)+' held':'Unverified')+'. Use the existing phone research assignment and lead allocation controls after review. No task or contact authorization has been created.</p>';
  }catch(e){if(current())supplyResults.textContent='Research supply unavailable: '+String(e.message||e)+'. Missing evidence is not zero demand.';}
  finally{if(current())supplyButton.disabled=false;}
 }
 supplyButton?.addEventListener('click',loadSupply);
 const retentionButton=document.getElementById('sbcRetentionRefresh'),retentionResults=document.getElementById('sbcRetentionResults');
 async function loadRetention(){
  if(!owner()||!retentionButton||!retentionResults||retentionButton.disabled)return;
  const actor=window.state.me,tenant=String(actor.tenantId??actor.tenant_id??'');
  const current=()=>retentionResults.isConnected&&owner()&&window.state.me===actor&&String(actor.tenantId??actor.tenant_id??'')===tenant;
  retentionButton.disabled=true;
  try{
   const res=await fetch('/api/owner/sales-command/recurring-retention',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const d=await res.json().catch(()=>({})),v=d.result;
   if(!current())return;
   if(!res.ok||d.ok!==true||v?.schema!=='SBC_AM_RECURRING_RETENTION_V1'||v.readOnly!==true||v.paymentAuthorized!==false||v.providerVerified!==false||v.verifiedMrrCents!==null||!Array.isArray(v.renewals?.items))throw Error('RETENTION_EVIDENCE_UNVERIFIED');
   const r=v.renewals,b=v.officeBox,money=n=>Number.isSafeInteger(n)&&n>=0?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100):'Unverified';
   retentionResults.innerHTML='<p><strong>'+esc(r.overdue)+' overdue renewals · '+esc(r.dueWithin7)+' due within 7 days · '+esc(r.dueWithin30)+' due within 30 days</strong></p>'+
    '<p>Scheduled overdue amount: '+esc(money(r.overdueCents))+' · Scheduled next 30 days: '+esc(money(r.dueWithin30Cents))+' · '+esc(r.held)+' held for review · '+esc(r.pricingReview??0)+' need pricing confirmation. A total stays unverified when a price is missing.</p>'+
    '<p>Office Box: '+esc(b.checkoutPending)+' recorded pending checkouts · '+esc(b.review)+' require billing review. Verified MRR, ARR, active and past-due subscriptions: unavailable without provider-period evidence.</p>'+
    '<div class="table-wrap"><table class="table"><thead><tr><th>Account</th><th>Service</th><th>Due (Miami)</th><th>Scheduled amount</th><th>Review</th></tr></thead><tbody>'+r.items.map(i=>'<tr><td>'+esc(i.customerName)+'</td><td>'+esc(i.service)+'</td><td>'+esc(i.dueDate)+'</td><td>'+esc(money(i.amountCents))+'</td><td>'+esc(i.status)+'</td></tr>').join('')+'</tbody></table></div>'+
    (r.itemsTruncated?'<p>Showing the first 100 due or overdue records.</p>':'')+'<p>No payments, entitlements, tasks or customer messages have been created.</p>';
  }catch(e){if(current())retentionResults.textContent='Retention review unavailable. Missing evidence is not zero recurring revenue.';}
  finally{if(current())retentionButton.disabled=false;}
 }
 retentionButton?.addEventListener('click',loadRetention);


 const allocationButton=document.getElementById('sbcAllocationPreview'),allocationResults=document.getElementById('sbcAllocationResults');
 allocationButton?.addEventListener('click',async()=>{
  if(!owner()||!allocationResults||allocationButton.disabled)return;
  const limit=Number(document.getElementById('sbcAllocationLimit')?.value),actor=String(window.state.me.id||'');
  if(!Number.isInteger(limit)||limit<1||limit>100){allocationResults.textContent='Choose 1–100 suggestions.';return;}
  allocationButton.disabled=true;allocationResults.textContent='Reading current account ownership and research evidence…';
  try{
   const r=await request('/allocation-preview?limit='+encodeURIComponent(limit));
   if(!owner()||String(window.state.me.id||'')!==actor||!allocationResults.isConnected)return;
   if(r.readOnly!==true||r.plan?.executionAllowed!==false)throw Error('ALLOCATION_RECEIPT_NOT_VERIFIED');
   allocationResults.innerHTML=allocationPanel(r.plan);
   const review=r.plan.languageReview;
   if(!review||review.callingAuthorized!==false||!Number.isInteger(review.total)||!Array.isArray(review.items)||review.items.length>100||review.items.some(i=>i.language!=='unknown'||typeof i.id!=='string'||!/^[a-f0-9]{64}$/.test(i.revision)))return;
   allocationResults.insertAdjacentHTML('beforeend','<section><h4>Review language evidence</h4><p>'+esc(review.total)+' records eligible for language review. Showing up to 100. Confirm English only when the business directly confirms it or explicitly publishes it as a contact language. An English website, business name or address is not proof. This does not authorize calling or assignment.</p><div id="sbcLanguageReviewStatus" role="status"></div><form id="sbcLanguageReviewForm">'+review.items.map(i=>'<fieldset style="margin:10px 0"><legend>'+esc(i.businessName)+'</legend><p>'+esc(i.phoneAligned?'Phone matches CRM':'Phone needs reconciliation')+' · '+esc(i.researchVerified?'Research verified':'Research review required')+'</p><label><input type="checkbox" name="reviewId" value="'+esc(i.id)+'"> Confirm documented English contact language</label><label>Evidence type<select name="kind"><option value="">Select evidence</option><option value="DIRECT_CONFIRMATION">Direct confirmation by business</option><option value="EXPLICIT_BUSINESS_STATEMENT">Explicit public business contact-language statement</option></select></label><label>Evidence note<textarea name="note" rows="2" maxlength="500" placeholder="Exact statement, who confirmed it, and date"></textarea></label><label>Source URL (required for published statement)<input name="url" type="url" maxlength="500"></label></fieldset>').join('')+(review.items.length?'<button type="submit" class="btn">Save selected language evidence (maximum 25)</button>':'<p>No eligible unconfirmed-language records in this review.</p>')+'</form></section>');
   const form=allocationResults.querySelector('#sbcLanguageReviewForm'),message=allocationResults.querySelector('#sbcLanguageReviewStatus');
   form?.addEventListener('submit',async e=>{
    e.preventDefault();
    if(!owner()||String(window.state.me.id||'')!==actor||!form.isConnected)return;
    const button=form.querySelector('button[type=submit]');if(!button||button.disabled)return;
    const items=[...form.querySelectorAll('fieldset')].filter(f=>f.querySelector('input[name="reviewId"]').checked).map(f=>{
     const item=review.items.find(i=>i.id===f.querySelector('input[name="reviewId"]').value);
     return {id:item.id,revision:item.revision,kind:f.querySelector('select[name="kind"]').value,note:f.querySelector('textarea[name="note"]').value.trim(),url:f.querySelector('input[name="url"]').value.trim()};
    });
    if(!items.length||items.length>25||items.some(i=>!i.kind||i.note.length<20||(i.kind==='EXPLICIT_BUSINESS_STATEMENT'&&!i.url)||(i.kind==='DIRECT_CONFIRMATION'&&i.url))){message.textContent='Select 1–25 records and provide individual evidence notes and required source URLs.';return;}
    if(!window.confirm('Confirm documented English contact language for '+items.length+' records? This does not grant calling permission.'))return;
    button.disabled=true;allocationButton.disabled=true;message.textContent='Saving and verifying evidence…';
    try{
     const response=await fetch('/api/owner/language-review/confirm',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({approved:true,items})});
     const receipt=await response.json().catch(()=>({}));
     if(!owner()||String(window.state.me.id||'')!==actor||!form.isConnected)return;
     if(!response.ok||receipt.ok!==true||receipt.durable!==true||receipt.confirmed!==items.length||receipt.callingAuthorized!==false||receipt.assignmentsChanged!==false)throw Error(receipt.error||'LANGUAGE_SAVE_UNCONFIRMED');
     message.textContent=receipt.confirmed+' language records verified. Run allocation preview again to check remaining holds.';
     form.remove();
    }catch(err){if(form.isConnected)message.textContent='Language review not confirmed: '+String(err.message||err)+' — refresh and reconcile before retrying.';}
    finally{allocationButton.disabled=false;}
   });
  }catch(e){if(allocationResults.isConnected)allocationResults.textContent='Allocation preview unavailable. No changes made. '+String(e.message||e);}
  finally{allocationButton.disabled=false;}
 });
 const serviceButton=document.getElementById('sbcCallSystemCheck'),serviceResults=document.getElementById('sbcCallSystemResults');
 const setupButton=document.getElementById('sbcCallProviderSetup'),setupResult=document.getElementById('sbcCallProviderResult');
 let verifiedWebhook='',lastSetupResult='';
 function resetProviderSetup(){verifiedWebhook='';if(setupButton)setupButton.disabled=true;}
 setupButton?.addEventListener('click',async()=>{
  if(!owner()||!setupResult?.isConnected||setupButton.disabled||!verifiedWebhook)return;
  const actor=String(window.state.me.id||''),webhookUrl=verifiedWebhook;
  if(!window.confirm('Configure the dedicated SBC phone service?\n\n'+webhookUrl+'\n\nNo calls will be placed.'))return;
  resetProviderSetup();lastSetupResult='';if(serviceButton)serviceButton.disabled=true;setupResult.textContent='Configuring dedicated phone service…';
  try{
   const response=await fetch('/api/v6606/crm/call-command/provider-setup',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({confirm:true,webhookUrl})});
   const j=await response.json().catch(()=>({}));
   if(!owner()||String(window.state.me.id||'')!==actor||!setupResult.isConnected)return;
   if(!response.ok||j.ok!==true||j.durable!==true||j.configured!==true||j.callingAuthorized!==false||j.liveProviderVerified!==false)throw Error(j.code||j.error||'PROVIDER_SETUP_UNCONFIRMED');
   lastSetupResult='Dedicated phone configuration saved. Check readiness again. Live call testing remains required.';setupResult.textContent=lastSetupResult;
  }catch(e){if(owner()&&String(window.state.me.id||'')===actor&&setupResult.isConnected){lastSetupResult='Phone setup not confirmed: '+String(e.message||e);setupResult.textContent=lastSetupResult;}}
  finally{if(serviceButton)serviceButton.disabled=false;}
  if(owner()&&String(window.state.me.id||'')===actor&&serviceResults?.isConnected)serviceButton?.click();
 });
 serviceButton?.addEventListener('click',async()=>{
  if(!owner()||!serviceResults||serviceButton.disabled)return;
  const actor=String(window.state.me.id||'');resetProviderSetup();serviceButton.disabled=true;serviceResults.textContent='Checking phone infrastructure…';
  try{
   const r=await request('/call-system-readiness'),d=r.data;
   if(!owner()||String(window.state.me.id||'')!==actor||!serviceResults.isConnected)return;
   if(d?.readOnly!==true||d.callingAuthorized!==false||d.liveProviderVerified!==false||!Array.isArray(d.holds)||!Array.isArray(d.missingSettings))throw Error('PHONE_SYSTEM_RECEIPT_INVALID');
   const canSetup=d.missingSettings.length===1&&d.missingSettings[0]==='SBC_CALL_COMMAND_TWIML_APP_SID'&&d.activationState==='PROVIDER_SETUP_REQUIRED'&&d.databaseReady===true&&d.loggingReady===true&&d.sdkReady===true;
   if(canSetup&&setupButton){
    try{const url=new URL(d.webhookUrl);if(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/api/v6606/crm/call-command/twiml'){verifiedWebhook=url.href;setupButton.disabled=false;if(setupResult)setupResult.textContent=(lastSetupResult?lastSetupResult+' · ':'')+'Ready to configure: '+verifiedWebhook;}}catch{}
   }else if(setupResult&&d.activationState==='CONFIGURED')setupResult.textContent=(lastSetupResult?lastSetupResult+' · ':'')+'Phone configuration is present. Verify live calling separately.';
   serviceResults.innerHTML='<p><strong>'+esc(d.status==='CONFIGURATION_READY'?'Configuration checks passed':'Calling infrastructure blocked')+'</strong></p><p>Database query: '+(d.databaseReady?'passed':'not verified')+' · Voice SDK: '+(d.sdkReady?'loaded':'unavailable')+' · Recovery gate: '+(d.loggingReady?'open':'not ready')+'</p>'+d.holds.map(h=>'<p>'+esc(h)+'</p>').join('')+(d.missingSettings.length?'<p>Missing or invalid settings: '+d.missingSettings.map(esc).join(', ')+'</p>':'')+'<p>Configuration only. Live provider connectivity and individual calling authorization still require verification.</p>';
  }catch(e){if(serviceResults.isConnected)serviceResults.textContent='Phone infrastructure check unavailable: '+String(e.message||e);}
  finally{serviceButton.disabled=false;}
 });
 const historyButton=document.getElementById('sbcPhoneQueueHistory'),historyResults=document.getElementById('sbcPhoneQueueResults');
 historyButton?.addEventListener('click',async()=>{
  if(!owner()||!historyResults||historyButton.disabled)return;
  const actor=String(window.state.me.id||'');historyButton.disabled=true;historyResults.textContent='Reading saved repair approvals…';
  try{
   const response=await fetch('/api/owner/autonomy360/crm/repair-queue',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const j=await response.json().catch(()=>({}));
   if(!owner()||String(window.state.me.id||'')!==actor||!historyResults.isConnected)return;
   if(!response.ok||j.ok!==true||j.readOnly!==true||j.callingAuthorized!==false||!Array.isArray(j.repairs)||j.repairs.length>50)throw Error(j.error||'QUEUE_UNAVAILABLE');
   const names=new Map((window.state.data?.customers||[]).map(c=>[String(c.id),c.businessName||c.id]));
   historyResults.innerHTML='<p>Latest 50 approvals · '+(j.automationEnabled?'Automation enabled':'Automation paused')+' · Verified means a database repair receipt exists, not dialing permission.</p>'+(!j.repairs.length?'<p>No approvals recorded.</p>':'<div class="table-wrap"><table class="table"><thead><tr><th>Account</th><th>State</th><th>Attempts</th><th>Review</th></tr></thead><tbody>'+j.repairs.map(r=>'<tr><td>'+esc(names.get(String(r.customerId))||r.customerId)+'</td><td>'+esc(r.status==='VERIFIED'?'Repair receipt verified':r.status==='QUEUED'?'Pending repair':'Owner review required')+'</td><td>'+esc(r.attempts)+'</td><td>'+esc(r.lastError||'—')+'</td></tr>').join('')+'</tbody></table></div>');
  }catch(e){if(historyResults.isConnected)historyResults.textContent='Repair history unavailable: '+String(e.message||e);}
  finally{historyButton.disabled=false;}
 });
 const selectedManager=document.getElementById('sbcParityManager');
 const launchButton=document.getElementById('sbcManagerLaunchReview'),launchResult=document.getElementById('sbcManagerLaunchResult');
 const researchButton=document.getElementById('sbcManagerResearchReview'),researchResult=document.getElementById('sbcManagerResearchResult');
 let launchEpoch=0,researchEpoch=0;
 const ownerJson=async(url,body)=>{
  const r=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  const d=await r.json().catch(()=>({}));if(!r.ok||d.ok!==true)throw Error(d.code||d.error||'OWNER_ACTION_UNVERIFIED');return d;
 };
 const selection=()=>String(selectedManager?.value||'');
 const sameSelection=(id,actor,node)=>owner()&&String(window.state.me.id||'')===actor&&selection()===id&&node?.isConnected;
 selectedManager?.addEventListener('change',()=>{++launchEpoch;++researchEpoch;if(launchResult)launchResult.textContent='Check this manager.';if(researchResult)researchResult.textContent='Review this manager before assigning research.';});
 launchButton?.addEventListener('click',async()=>{
  const id=selection(),actor=String(window.state.me?.id||''),epoch=++launchEpoch;
  if(!owner()||!id||!launchResult?.isConnected)return;
  launchButton.disabled=true;launchResult.textContent='Checking existing workforce records…';
  const valid=()=>epoch===launchEpoch&&sameSelection(id,actor,launchResult);
  try{
   const month=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit'}).formatToParts(new Date());
   const key=month.find(x=>x.type==='year').value+'-'+month.find(x=>x.type==='month').value;
   const results=await Promise.allSettled([
    ownerJson('/api/owner/sales-command/workforce/academy?managerId='+encodeURIComponent(id)),
    ownerJson('/api/owner/sales-command/workforce/enrollment?managerId='+encodeURIComponent(id)),
    ownerJson('/api/owner/sales-command/overview?month='+encodeURIComponent(key))
   ]);
   if(!valid())return;
   const a=results[0].status==='fulfilled'?results[0].value.academy:null,t=results[1].status==='fulfilled'?results[1].value:null;
   const pay=results[2].status==='fulfilled'?results[2].value.managers?.find(m=>String(m.managerId)===id):null;
   launchResult.innerHTML='<p>Academy: '+esc(a?.certified===true?'Certified':a?.productionClearance?.active===true?'Temporary owner clearance active':a?'Clearance not verified':'Unavailable')+'</p><p>Training allowance review: '+esc(a? (a.ownerReviewRequired?'Required':'Not flagged'):'Unavailable')+' (separate from calling clearance)</p><p>Paid trial: '+esc(t?(t.trial?'Recorded':'Not recorded'):'Unavailable')+'</p><p>Signed commission terms · '+esc(key)+': '+esc(pay?(pay.termsConfigured===true?'Recorded':'Not recorded'):'Unavailable')+'</p><p><a href="/sbc-sales-command.html">Open Sales Command · review signed terms and paid trial</a>. No payroll or certification records are changed by this check.</p>';
  }catch(e){if(valid())launchResult.textContent='Workforce readiness unavailable: '+String(e.message||e);}
  finally{launchButton.disabled=false;}
 });
 researchButton?.addEventListener('click',async()=>{
  const id=selection(),actor=String(window.state.me?.id||''),epoch=++researchEpoch;
  if(!owner()||!id||!researchResult?.isConnected)return;
  researchButton.disabled=true;researchResult.textContent='Reconciling blank phone fields with owner CRM…';
  const valid=()=>epoch===researchEpoch&&sameSelection(id,actor,researchResult);
  try{
   const d=await ownerJson('/api/owner/phone-research-backlog?managerId='+encodeURIComponent(id));
   if(!valid())return;
   if(d.managerId!==id||typeof d.readOnly!=='boolean'||!Array.isArray(d.candidates)||d.candidates.length>25||d.candidates.some(x=>x.managerId!==id||typeof x.id!=='string')||!Array.isArray(d.assignees))throw Error('RESEARCH_SCOPE_UNVERIFIED');
   researchResult.innerHTML='<p>'+esc(d.missing)+' blank · '+esc(d.covered)+' already covered · '+esc(d.held)+' held · '+esc(d.eligible)+' eligible. Invalid or conflicting nonblank numbers require separate reconciliation.</p>';
   if(!d.candidates.length||d.readOnly||!d.assignees.length){researchResult.insertAdjacentHTML('beforeend','<p>No currently assignable batch, published writer or researcher available.</p>');return;}
   researchResult.insertAdjacentHTML('beforeend','<form id="sbcManagerResearchAssign"><label>Researcher<select name="researcher" required><option value="">Choose researcher</option>'+d.assignees.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.name)+'</option>').join('')+'</select></label><p>Review and select records:</p>'+d.candidates.map(x=>'<label style="display:block"><input type="checkbox" name="customer" value="'+esc(x.id)+'" checked> '+esc(x.name)+'</label>').join('')+'<button type="submit" class="btn">Assign selected research</button></form>');
   const form=researchResult.querySelector('form');
   form?.addEventListener('submit',async e=>{
    e.preventDefault();if(!valid())return;
    const data=new FormData(form),assigneeId=String(data.get('researcher')||''),customerIds=data.getAll('customer').map(String),button=form.querySelector('button[type=submit]');
    if(!d.assignees.some(u=>String(u.id)===assigneeId)||!customerIds.length||customerIds.some(cid=>!d.candidates.some(c=>c.id===cid)))return;
    if(!window.confirm('Assign '+customerIds.length+' verified blank-phone research tasks? This does not grant calling permission.'))return;
    button.disabled=true;researchButton.disabled=true;
    try{
     const receipt=await ownerJson('/api/owner/phone-research-backlog/assign',{approved:true,assigneeId,customerIds});
     if(!valid())return;
     if(receipt.persistence?.verified!==true||receipt.contactAuthorized!==false||receipt.created!==customerIds.length)throw Error('RESEARCH_ASSIGNMENT_UNCONFIRMED');
     researchResult.textContent=receipt.created+' research tasks saved and verified. No customer contact authorized.';
    }catch(err){if(valid())researchResult.textContent='Research assignment not confirmed: '+String(err.message||err)+'. Recheck before retrying.';}
    finally{researchButton.disabled=false;}
   });
  }catch(e){if(valid())researchResult.textContent='Research review unavailable: '+String(e.message||e);}
  finally{researchButton.disabled=false;}
 });
 const parityButton=document.getElementById('sbcParityRun'),parityResults=document.getElementById('sbcParityResults');
 parityButton?.addEventListener('click',async()=>{
  if(!owner()||!parityResults||parityButton.disabled)return;
  const uid=String(document.getElementById('sbcParityManager')?.value||''),actor=String(window.state.me.id||''),tenant=Number(window.state.me.tenantId??window.state.me.tenant_id);
  if(!uid){parityResults.textContent='Choose an active Account Manager.';return;}
  parityButton.disabled=true;parityResults.textContent='Comparing assigned CRM records…';
  try{
   const r=await request('/workstation-parity/'+encodeURIComponent(uid)),p=r.data;
   if(!owner()||String(window.state.me.id||'')!==actor||!parityResults.isConnected||String(document.getElementById('sbcParityManager')?.value||'')!==uid)return;
   if(p?.readOnly!==true||p.callingAuthorized!==false||p.managerId!==uid||!Array.isArray(p.accounts)||p.total!==p.accounts.length)throw Error('PARITY_RECEIPT_NOT_VERIFIED');
   const labels={MATCH:'Phone values agree',SQL_PHONE_MISSING:'Phone missing from database; reconcile',CACHE_PHONE_MISSING:'Phone missing from application data',BOTH_EMPTY:'Both sources empty; research may be needed',PHONE_CONFLICT:'Conflicting phone values; review',ASSIGNMENT_MISMATCH:'Account assignment mismatch',CACHE_UNAVAILABLE:'Application record unavailable',CACHE_AMBIGUOUS:'Duplicate application records',SQL_PHONE_INVALID:'Database phone invalid',CACHE_PHONE_INVALID:'Application phone invalid'};
   const names=new Map((window.state.data?.customers||[]).filter(c=>String(c.assignedTo??c.assigned_to??'')===uid).map(c=>[String(c.id),c.businessName||c.id]));
   parityResults.innerHTML='<p><strong>'+esc(p.total)+' accounts checked</strong> · '+esc(p.counts?.MATCH||0)+' matching · '+esc(p.total-(p.counts?.MATCH||0))+' require review.</p>'+(p.potentiallyTruncated?'<p>500-record limit reached; coverage may be incomplete.</p>':'')+(!p.total?'<p>No assigned accounts returned; verify coverage.</p>':'')+'<div class="table-wrap"><table class="table"><thead><tr><th>Account</th><th>Result</th></tr></thead><tbody>'+p.accounts.map(a=>'<tr><td>'+esc(names.get(String(a.id))||a.id)+'</td><td>'+esc(labels[a.status]||'Unknown result; review')+'</td></tr>').join('')+'</tbody></table></div><p>Phone agreement is not proof of calling permission or production readiness.</p>';
   const candidates=phoneRepairCandidates(p,window.state.data?.customers,uid,tenant);
   parityResults.insertAdjacentHTML('beforeend',phoneRepairPanel(candidates));
   bindPhoneRepair(candidates,uid,actor,tenant,parityButton);
  }catch(e){if(parityResults.isConnected)parityResults.textContent='Diagnostic unavailable: '+String(e.message||e)+'. No changes made.';}
  finally{parityButton.disabled=false;}
 });
 const paymentButton=document.getElementById('sbcWebsitePaymentPreview'),paymentResults=document.getElementById('sbcWebsitePaymentResults');
 const paymentPackage=document.getElementById('sbcWebsitePaymentPackage'),paymentMonths=document.getElementById('sbcWebsitePaymentMonths');
 const paymentChanged=()=>{if(paymentResults)paymentResults.textContent='Selection changed. Compare the updated terms.';};
 paymentPackage?.addEventListener('change',paymentChanged);paymentMonths?.addEventListener('change',paymentChanged);
 paymentButton?.addEventListener('click',async()=>{
  if(!owner())return;const pack=paymentPackage.value,months=paymentMonths.value;
  paymentButton.disabled=true;paymentResults.textContent='Calculating draft payment options…';
  try{
   const r=await request('/website-payment-preview?'+new URLSearchParams({packageId:pack,months})),p=r.preview;
   if(!owner()||!paymentResults.isConnected||paymentPackage.value!==pack||paymentMonths.value!==months)return;
   if(p?.quoteOnly!==true||p.customerOfferApproved!==false||p.providerPaymentCreated!==false||p.packageId!==pack||p.installment?.months!==Number(months)||p.installment.payments.reduce((s,x)=>s+x.amountCents,0)!==p.totalCents)throw Error('PAYMENT_PREVIEW_UNCONFIRMED');
   const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
   paymentResults.innerHTML='<h4>'+esc(p.title)+'</h4><div class="form-grid"><div class="panel"><strong>One-time payment</strong><h2>'+esc(money(p.oneTime.amountCents))+'</h2><p>Full website package price.</p></div><div class="panel"><strong>'+esc(p.installment.months)+' monthly installments</strong><h2>'+esc(money(p.installment.firstPaymentCents))+' first payment</h2><p>Total '+esc(money(p.totalCents))+' · no added preview fee</p></div></div><div class="table-wrap"><table class="table"><thead><tr><th>Payment</th><th>Proposed due</th><th>Amount</th></tr></thead><tbody>'+p.installment.payments.map(x=>'<tr><td>'+esc(x.number)+'</td><td>'+esc(x.due)+'</td><td>'+esc(money(x.amountCents))+'</td></tr>').join('')+'</tbody></table></div><p><strong>Optional separate website care:</strong> '+esc(money(p.care.monthlyAmountCents))+'/month, not part of the website installment.</p><p class="mini">'+esc(p.terms)+'</p>';
  }catch(e){if(paymentResults.isConnected)paymentResults.textContent='Preview unavailable. No payment created: '+String(e.message||e);}
  finally{paymentButton.disabled=false;}
 });
 const batch=document.getElementById('sbcPortfolioBatch');
 const pendingHost=document.getElementById('sbcBatchRequests');
 let selectedBatchRequest=null,smartPreview=null;
 const smartButton=document.getElementById('sbcSmartPreview'),smartResults=document.getElementById('sbcSmartResults'),smartFields=document.getElementById('sbcSmartFilters');
 const smartSelection=()=>{const d=new FormData(batch);return {managerId:String(d.get('managerId')||''),amount:Number(d.get('amount')),filters:{industry:String(d.get('industry')||'').trim(),state:String(d.get('targetState')||'').trim(),language:d.get('language'),priority:d.get('priority'),excludeWorked:d.has('excludeWorked'),requireValidNumber:d.has('requireValidNumber')}};};
 const smartActive=()=>batch?.elements.smartEnabled?.checked&&batch.elements.purpose.value==='sales';
 const invalidateSmart=()=>{smartPreview=null;if(smartResults)smartResults.textContent='Filters or manager changed. Preview the live database again before assignment.';if(smartFields)smartFields.hidden=!smartActive();if(smartButton)smartButton.hidden=!smartActive();};
 if(batch){const jm=people.find(p=>/jabez|^jm$/i.test(String(p.name||p.username||'')));if(jm)batch.elements.managerId.value=String(jm.id);invalidateSmart();}
 batch?.addEventListener('input',invalidateSmart);
 batch?.addEventListener('change',invalidateSmart);
 smartButton?.addEventListener('click',async()=>{
  if(!owner()||!smartActive()||smartButton.disabled)return;
  const selection=smartSelection(),signature=JSON.stringify(selection);
  if(!selection.managerId||!Number.isInteger(selection.amount)||selection.amount<1||selection.amount>100){smartResults.textContent='Choose an active account manager and 1–100 accounts.';return;}
  smartPreview=null;smartButton.disabled=true;smartResults.textContent='Reading real MySQL inventory, contact history and research evidence…';
  try{
   const q=new URLSearchParams({managerId:selection.managerId,amount:String(selection.amount),...selection.filters});
   const r=await request('/smart-batch-preview?'+q.toString()),p=r.preview;
   if(!owner()||!batch.isConnected||!smartActive()||JSON.stringify(smartSelection())!==signature)return;
   if(r.readOnly!==true||r.source!=='LIVE_MYSQL'||p?.contactAuthorized!==false||p.managerId!==selection.managerId||p.requested!==selection.amount||!Array.isArray(p.items)||p.items.length>selection.amount||p.shortfall!==selection.amount-p.items.length||!Number.isInteger(p.eligible)||!/^[a-f0-9]{64}$/.test(p.previewToken))throw Error('SMART_PREVIEW_UNCONFIRMED');
   smartPreview={signature,token:p.previewToken,purpose:p.purpose,filters:p.filters,count:p.items.length};
   const review=p.items.filter(i=>i.reviewRequired).length;
   smartResults.innerHTML='<p><strong>'+esc(p.items.length)+' of '+esc(p.requested)+' available for this batch</strong> · '+esc(p.eligible)+' eligible overall · '+esc(p.matched)+' match filters out of '+esc(p.scanned)+' unassigned prospects · '+esc(p.shortfall)+' unfilled</p><p>'+esc(p.items.length-review)+' sales-ready · '+esc(review)+' ownership review only · Database checked '+esc(new Date(r.observedAt).toLocaleString())+'</p>'+
    '<div class="table-wrap"><table class="table"><thead><tr><th>Business</th><th>Industry / state</th><th>Language / status</th><th>Need evidence</th></tr></thead><tbody>'+p.items.map(i=>'<tr><td>'+esc(i.name)+'</td><td>'+esc(i.industry)+' / '+esc(i.state||'Unknown')+'</td><td>'+esc(i.language==='en'?'English confirmed':'Unknown')+' · '+esc(i.reviewRequired?'Review only':'Sales-ready')+'</td><td>'+esc(i.need)+'</td></tr>').join('')+'</tbody></table></div>'+
    '<p>Excluded by filters: '+Object.entries(p.excluded||{}).map(([k,v])=>esc(k.replaceAll('_',' ').toLowerCase())+': '+esc(v)).join(' · ')+'</p><p>Eligibility holds: '+(Object.entries(p.holds||{}).map(([k,v])=>esc(k.replaceAll('_',' ').toLowerCase())+': '+esc(v)).join(' · ')||'None')+'</p><p class="mini">'+esc(p.validPhonePolicy)+' No assignments were saved.</p>';
  }catch(e){if(batch.isConnected&&JSON.stringify(smartSelection())===signature)smartResults.textContent='Live preview unavailable: '+String(e.message||e)+'. No assignments made.';}
  finally{smartButton.disabled=false;}
 });
 async function refreshBatchRequests(){
  if(!pendingHost?.isConnected)return;
  try{
   const r=await request('/batch-requests');const items=r.data?.items||[];
   pendingHost.innerHTML=items.length?items.map((x,i)=>'<p><strong>'+esc(x.managerName)+'</strong> · '+esc(x.amount)+' requested · '+esc(x.requestedAt)+' <button type="button" class="btn" data-batch-select="'+i+'">Prepare assignment</button></p>').join(''):'No pending batch requests.';
   pendingHost.querySelectorAll('[data-batch-select]').forEach(b=>b.onclick=()=>{
    const x=items[Number(b.dataset.batchSelect)];if(!x||!batch)return;
    selectedBatchRequest=x;batch.elements.managerId.value=x.managerId;batch.elements.amount.value=x.amount;batch.elements.purpose.value='portfolio';invalidateSmart();batch.scrollIntoView({block:'center'});batchStatus('Request selected. Review and submit the batch to fulfill it.');
   });
  }catch(e){pendingHost.textContent='Unable to verify batch requests: '+String(e.message||e);}
 }
 document.getElementById('sbcBatchRequestsRefresh')?.addEventListener('click',refreshBatchRequests);
 const releaseButton=document.getElementById('sbcBatchReleasePreview'),releaseResult=document.getElementById('sbcBatchReleaseResult');
 releaseButton?.addEventListener('click',async()=>{
  const managerId=document.getElementById('sbcBatchReleaseManager')?.value;if(!managerId){releaseResult.textContent='Select an account manager.';return;}
  releaseButton.disabled=true;releaseResult.textContent='Checking durable account history…';
  try{
   const r=await request('/release-worked',{method:'POST',body:JSON.stringify({managerId,preview:true})}),d=r.data;
   if(!d||!Array.isArray(d.items)||d.eligible!==d.items.length)throw Error('RETURN_PREVIEW_UNCONFIRMED');
   releaseResult.innerHTML='<p>'+esc(d.eligible)+' eligible cold leads to return. '+Object.entries(d.counts||{}).map(([k,v])=>esc(k)+': '+esc(v)).join(' · ')+'</p>';
   if(d.eligible){const b=document.createElement('button');b.type='button';b.className='btn primary';b.textContent='Return verified worked leads';releaseResult.append(b);
    b.onclick=async()=>{b.disabled=true;try{
      let total=0;for(let i=0;i<d.items.length;i+=500){
       const receipt=await request('/release-worked',{method:'POST',body:JSON.stringify({managerId,accountIds:d.items.slice(i,i+500).map(x=>x.id)})});
       if(receipt.data?.durable!==true)throw Error('RETURN_UNCONFIRMED');total+=receipt.data.returned;
      }
      releaseResult.textContent=total+' leads returned; history and restrictions retained. Refresh the manager workstation.';void refreshSummary();
     }catch(e){releaseResult.textContent='Return not fully confirmed. Preview again before retrying: '+String(e.message||e);}}
   }
  }catch(e){releaseResult.textContent='Preview unavailable: '+String(e.message||e);}
  finally{releaseButton.disabled=false;}
 });
 void refreshBatchRequests();
 // Keep the owner inbox current when a manager requests a batch after this
 // page was opened. Also refresh immediately when the owner returns to the tab.
 if(owner()){
  window.setInterval(()=>{if(document.visibilityState!=='hidden')void refreshBatchRequests();},15000);
  window.addEventListener('focus',()=>void refreshBatchRequests());
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refreshBatchRequests();});
 }
 batch?.elements.managerId?.addEventListener('change',()=>{selectedBatchRequest=null;});
 const batchStatus=msg=>{if(!batch?.isConnected)return;const el=document.getElementById('sbcPortfolioBatchStatus');if(el)el.textContent=msg;status(msg);};
 batch?.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!owner())return;
  const b=batch.querySelector('button[type=submit]');if(!b||b.disabled)return;b.disabled=true;batchStatus('Assigning only currently unowned CRM accounts…');
  try{
   const data=new FormData(batch),managerId=String(data.get('managerId')||''),amount=Number(data.get('amount'));
   if(!people.some(p=>String(p.id)===managerId))throw Error('Select an active account manager.');
   if(!Number.isInteger(amount)||amount<1||amount>100)throw Error('Choose 1–100 accounts.');
   const useSmart=smartActive(),selection=data.get('purpose'),purpose=selection==='strict_sales'?'sales':selection==='sales'&&!useSmart?'portfolio':selection;let payload={managerId,amount,purpose,...(selectedBatchRequest?.managerId===managerId&&purpose!=='relationships'?{batchRequestId:selectedBatchRequest.requestId}:{})};
   if(!useSmart&&purpose==='portfolio'&&!window.confirm('Assign up to '+amount+' active unowned prospects? Ready records come first; research or language needs do not restrict ownership.'))return;
    if(useSmart){if(!smartPreview||smartPreview.signature!==JSON.stringify(smartSelection())||!smartPreview.count)throw Error('Preview the live matching database and select a nonempty batch first.');if(!window.confirm('Assign exactly '+smartPreview.count+' previewed prospects? Review-only records are not calling clearance.'))return;payload={...payload,purpose:smartPreview.purpose,smart:smartPreview.filters,previewToken:smartPreview.token};smartPreview=null;}
    const result=await request('/assign-batch',{method:'POST',body:JSON.stringify(payload)});
   batchStatus(formatBatchReceipt(result,managerId,amount)+(result.reviewRequired&&!result.ownershipOnly?' '+result.reviewRequired+' prospects assigned for ownership review only.':'')+' Refresh the Account Manager workstation to verify.');if(useSmart&&smartResults)smartResults.textContent='Assignment completed. Preview a fresh batch before assigning again.';
   if(batch.isConnected){void refreshSummary();void refreshBatchRequests();if(result.assigned>0)selectedBatchRequest=null;}
  }catch(e){batchStatus('Assignment not confirmed: '+String(e.message||e)+'. Refresh the portfolio before retrying. If the database is recovering, do not repeat the write until it is ready.');}
  finally{b.disabled=false}
 });
 const transfer=document.getElementById('sbcPortfolioTransfer');
 if(transfer&&prior)transfer.addEventListener('submit',async event=>{
  event.preventDefault();if(!owner())return;
  const b=transfer.querySelector('button[type=submit]');b.disabled=true;status('Saving an audited account transfer…');
  try{
   const data=new FormData(transfer),managerId=String(data.get('managerId')||''),reason=String(data.get('reason')||'').trim();
   if(reason.length<12)throw Error('Explain why the account is being transferred.');
   if(managerId===prior)throw Error('Choose a different account manager.');
   const result=await request('/'+encodeURIComponent(id)+'/transfer',{
    method:'POST',body:JSON.stringify({managerId,expectedManagerId:prior,reason})});
   account.assignedTo=result.managerId;
   status('Verified durable transfer. Account '+id+' now belongs to '+result.managerId+'. History and scheduled services were not erased.');
   await refreshSummary();
  }catch(e){status('Transfer not completed: '+String(e.message||e)+'. Refresh the account before retrying.')}
  finally{b.disabled=false}
 });
 const followup=document.getElementById('sbcPortfolioFollowUp');
 followup?.addEventListener('submit',async event=>{
  event.preventDefault();if(!owner())return;
  const b=followup.querySelector('button[type=submit]');b.disabled=true;status('Saving the next account review…');
  try{
   const data=new FormData(followup),dueDate=String(data.get('dueDate')||''),purpose=String(data.get('purpose')||'').trim();
   if(!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)||purpose.length<12)throw Error('Provide a valid date and specific reason.');
   const result=await request('/'+encodeURIComponent(id)+'/follow-up',{method:'POST',body:JSON.stringify({dueDate,purpose})});
   if(result.durable!==true)throw Error('Follow-up confirmation missing.');
   account.followUp=result.followUp;account.followUpAt=result.followUp;
   status('Saved next account review for '+result.followUp+'. No message or phone call was sent.');
   await refreshSummary();
  }catch(e){status('Follow-up not saved: '+String(e.message||e))}
  finally{b.disabled=false}
 });

 const auditButton=document.getElementById('sbcManagerReadinessRun');
 auditButton?.addEventListener('click',async()=>{
  if(!owner())return;
  const message=document.getElementById('sbcManagerReadinessStatus');
  const target=document.getElementById('sbcManagerReadinessResults');
  auditButton.disabled=true;message.textContent='Reading CRM and Account/Social ownership without changing anything…';
  target.replaceChildren();
  try{
   const result=await request('/launch-readiness');
   if(!result.audit||result.readOnly!==true||result.writes!==0)throw Error('READINESS_RECEIPT_NOT_VERIFIED');
   const data=result.audit;
   message.textContent='Ownership audit: '+String(data.status)+' · '+String(data.observedAt)+
    '. Does not authorize social access or certify production readiness.';
   const h=document.createElement('p');h.textContent=
    'CRM accounts: '+Number(data.crm.total||0)+' · Active manager-owned: '+Number(data.crm.activeAccountManagerAssigned||0)+
    ' · Unassigned: '+Number(data.crm.unassigned||0)+' · Legacy caller-owned: '+Number(data.crm.legacyCallerAssigned||0)+
    ' · Invalid assignees: '+Number(data.crm.invalidAssignee||0)+
    ' · Social ownership records: '+(data.social.verified===false?'Unavailable — not counted':Number(data.social.total||0));
   target.appendChild(h);
   const items=document.createElement('ul');
   for(const issue of data.issues||[]){
    const row=document.createElement('li');
    row.textContent=String(issue.code||'REVIEW')+' · '+(issue.count===null?'Unknown':Number(issue.count||0))+': '+
     String(issue.description||'Requires owner review');
    items.appendChild(row);
   }
   if(!items.children.length){
    const item=document.createElement('li');
    item.textContent='No mismatches found in the returned data. This does not verify live employee authorization.';
    items.appendChild(item);
   }
   target.appendChild(items);
   const footer=document.createElement('p');footer.textContent=String(data.recommendation||'Review workforce permissions manually.');
   target.appendChild(footer);
  }catch(error){
   message.textContent='Audit unavailable or incomplete: '+String(error.message||error)+
    '. No readiness approval issued; check the database and staff roles.';
  }finally{auditButton.disabled=false}
 });
 refreshSummary();
}
window.SBC_ACCOUNT_PORTFOLIOS=Object.freeze({open});
delete window.__SBC_ACCOUNT_PORTFOLIOS_LAZY__;
})();
