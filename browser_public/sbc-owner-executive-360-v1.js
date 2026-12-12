/* SBC Executive Command 360 — read-only, owner-scoped, progressive enhancement. */
(function(root,factory){
 const M=factory();if(typeof module==='object'&&module.exports){module.exports=M;return;}
 if(root.SBC_OWNER_EXECUTIVE_360)return;root.SBC_OWNER_EXECUTIVE_360=M;M.install(root);
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const n=v=>Number.isSafeInteger(v)&&v>=0?v:null;
 const signed=v=>Number.isSafeInteger(v)?v:null;
 const ok=v=>v?.ok===true?v:null;
 const count=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)?n(v[k]??0):null;
 const missing=v=>Array.isArray(v?.missingTables)?v.missingTables.filter(x=>typeof x==='string'&&/^sbc_[a-z0-9_]+$/.test(x)):null;
 function eligible(s){return s?.me?.role==='owner'&&s.view==='dashboard'&&s.data?.readOnly!==true&&s.data?.recovery?.required===false;}
 function team(rows,me){
  const tenant=Number(me?.tenantId??me?.tenant_id);
  if(me?.role!=='owner'||!Number.isSafeInteger(tenant)||tenant<1||!Array.isArray(rows))return [];
  return rows.filter(u=>u&&u.role==='account_manager'&&u.active!==false&&Number(u.tenantId??u.tenant_id)===tenant&&typeof u.id==='string'&&u.id.length>0&&u.id.length<=120).map(u=>({id:u.id,name:String(u.name||u.username||'Account manager').slice(0,130)})).slice(0,6);
 }
 const serviceNames=['academy','support','finance'];
 function serviceEvidence(lanes,fresh){
  return Object.fromEntries(serviceNames.map(k=>{const l=lanes?.[k],status=fresh&&['completed','partial','blocked','not_run'].includes(l?.status)?l.status:'Unavailable';const measured=status==='completed'||status==='partial';return [k,{status,created:measured?n(l.created):null,held:measured?n(l.held):null,remaining:measured?n(l.remaining):null}];}));
 }
 function backlogEvidence(lanes,fresh){
  return Object.fromEntries(['receipts','assignments'].map(k=>{
   const l=lanes?.[k],p=n(l?.backlog?.pending),e=n(l?.backlog?.exceptions);
   const available=fresh&&l?.backlogStatus==='available'&&p!==null&&e!==null;
   return [k,{status:available?'Available':'Unavailable',pending:available?p:null,exceptions:available?e:null}];
  }));
 }
 function runtimeEvidence(value,now=Date.now()){
  const v=ok(value),states=new Set(['completed','partial','blocked','not_run']);
  if(!v)return {backlogs:backlogEvidence(null,false),services:serviceEvidence(null,false),status:'Unavailable',coverageComplete:false,receipt:'Unavailable',assignment:'Unavailable',inquiries:'Unavailable',delivery:'Unavailable',inquiryRecovered:null,deliveryRecovered:null,held:null,slotEvidence:null,lastCompletedAt:null};
  const at=Date.parse(v.lastCompletedAt),fresh=v.mode==='enabled'&&!['STALE','STALLED','DISABLED','NOT_RUN'].includes(v.heartbeatState)&&Number.isFinite(at)&&at<=now+5000&&now-at<=180000;
  const status=v.mode==='disabled'?'Disabled':v.mode!=='enabled'?'Unavailable':v.heartbeatState==='STALLED'?'Stalled':v.heartbeatState==='STALE'?'Stale':!Number.isFinite(at)?'Not yet verified':!fresh?'Stale':v.lastOutcome==='completed'?(v.businessOutcome==='review_required'?'Review required':'Cycle completed'):v.lastOutcome==='partial'?'Partial':v.lastOutcome==='blocked'?'Blocked':'Not yet verified';
  const lane=x=>fresh&&states.has(x?.status)?x.status:'Unavailable';
  const current=v.lanes?.receipts?.days?.[0], observed=fresh?n(current?.observedSlots):null,due=fresh?n(current?.expectedDueSlots):null;
  const ih=fresh?n(v.lanes?.inquiries?.held):null,dh=fresh?n(v.lanes?.delivery?.held):null;
  return {backlogs:backlogEvidence(v.lanes,fresh),services:serviceEvidence(v.lanes,fresh&&v.mode==='enabled'),status,coverageComplete:false,receipt:lane(v.lanes?.receipts),assignment:lane(v.lanes?.assignments),inquiries:lane(v.lanes?.inquiries),delivery:lane(v.lanes?.delivery),inquiryRecovered:fresh?n(v.lanes?.inquiries?.created):null,deliveryRecovered:fresh?n(v.lanes?.delivery?.created):null,held:ih!==null&&dh!==null?ih+dh:null,slotEvidence:observed!==null&&due!==null?observed+' / '+due:null,slotGap:observed!==null&&due!==null?Math.max(0,due-observed):null,lastCompletedAt:Number.isFinite(at)?v.lastCompletedAt:null};

 }
 function communicationEvidence(value,now){
  const v=ok(value);
  const classify=(key)=>{
   if(!v)return 'Unavailable';
   const r=v.lastResult?.[key],configured=v.channels?.[key]?.configured===true;
   if(!r)return key==='briefing'?'No recorded attempt':configured?'Configured — no recorded attempt':'Not configured or unavailable';
   const at=Date.parse(r.at||'');
   if(!Number.isFinite(at)||at>now)return 'Attempt timestamp unavailable';
   if(r.ok!==true)return 'Attempt not confirmed';
   if(key==='email')return 'Provider accepted — delivery unverified';
   if(key==='briefing')return 'Submission reported — delivery unverified';
   const status=String(r.status||'').toLowerCase();
   if(status==='delivered')return 'Provider reported delivered — unverified';
   if(['queued','accepted','sending','sent'].includes(status))return 'Provider '+status+' — delivery unverified';
   if(['failed','undelivered','canceled'].includes(status))return 'Provider reported '+status;
   return 'Provider response — delivery unverified';
  };
  return {email:classify('email'),sms:classify('sms'),briefing:classify('briefing')};
 }
 function financeEvidence(value,now){
  const v=ok(value),r=v?.report,at=Date.parse(v?.updatedAt||'');
  const empty=status=>({status,orderCount:null,captures:null,recordedValue:null,duplicateEvidence:null,invalidValue:null,statusOnly:null,manualEvidence:null,lastChanged:null});
  if(!v||!r)return empty('Unavailable');
  const keys=['orderCount','recordedCaptureCount','recordedOrderValueCents','duplicateEvidenceCount','invalidAmountCount','statusOnlyCount','manualEvidenceCount'];
  if(v.liveProviderVerified!==false||r.mode!=='stored_order_evidence_reconciliation'||r.bankVerified!==false||r.providerLiveVerified!==false||r.ledgerChanged!==false||!Number.isFinite(at)||at>now||keys.some(k=>n(r[k])===null)||r.orderCount>2000||['recordedCaptureCount','duplicateEvidenceCount','invalidAmountCount','statusOnlyCount','manualEvidenceCount'].some(k=>r[k]>r.orderCount)||r.recordedCaptureCount+r.duplicateEvidenceCount+r.invalidAmountCount>r.orderCount)return empty('Unverified evidence');
  return {status:'Stored evidence only',orderCount:r.orderCount,captures:r.recordedCaptureCount,recordedValue:r.recordedOrderValueCents,duplicateEvidence:r.duplicateEvidenceCount,invalidValue:r.invalidAmountCount,statusOnly:r.statusOnlyCount,manualEvidence:r.manualEvidenceCount,lastChanged:new Date(at).toISOString()};
 }
 function automationEvidence(input,now){
  const v=ok(input),at=Date.parse(v?.observedAt||'');
  if(!v||v.readOnly!==true||v.score!==null||v.productionCertified!==false||v.coverageComplete!==false||
     !Number.isFinite(at)||at>now+5000||now-at>180000||!Array.isArray(v.targets)||v.targets.length!==10||
     !v.targets.every(t=>typeof t?.label==='string'&&t.label.length<=40&&Number.isFinite(t.target)&&t.target>0&&t.target<=10)||
     v.targetAverage!==9.88||Math.round(v.targets.reduce((total,t)=>total+t.target,0)*10)!==988)return null;
  function group(name,keys){
   const row=v[name];
   if(keys.some(k=>n(row?.[k])===null))return null;
   return Object.fromEntries(keys.map(k=>[k,row[k]]));
  }
  const billing=group('billing',['queued','running','retries','failed','held','expired','overdue','unknownState']);
  const handoffs=group('handoffs',['pending','held','logged']);
  const leads=group('leads',['stale','roleInbox','checkContact']),quotes=group('quotes',['stalled']);
  const messaging=group('messaging',['unread','actionRequired']);
  if(messaging&&messaging.actionRequired>messaging.unread)return null;
  const support=group('support',['overdue','billing','technical','other']);
  if(support&&support.overdue!==support.billing+support.technical+support.other)return null;
  if(billing&&billing.expired>billing.running)return null;
  const flags=['schema','strict','writer','worker','billing','handoffs','leads','quotes','support','messaging'];
  const missing=flags.some(k=>typeof v.checks?.[k]!=='boolean')||![billing,handoffs,leads,quotes,support,messaging].every(Boolean);
  const label=missing?'Evidence incomplete':flags.some(k=>!v.checks[k])?'Review needed':'Checks recorded';
  return {billing,handoffs,leads,quotes,support,messaging,label,
   flags:flags.map(k=>v.checks?.[k]===true?'Observed':v.checks?.[k]===false?'Review':'Unavailable'),
   targets:v.targets.map(t=>[t.label,t.target.toFixed(1)]),at:new Date(at).toISOString()};
 }
 function reviewEvidence(input,now=Date.now()){
  const v=ok(input),at=Date.parse(v?.observedAt),finished=Date.parse(v?.lastCompletedAt);
  const keys=['OPEN','PENDING','CHECKING','CLEARED','ESCALATED','UNVERIFIED'];
  if(!v||v.readOnly!==true||v.productionCertified!==false||v.externalCalls!==0||!n(v.ruleCount)||
     n(v.late)===null||!Number.isFinite(at)||at>now+5000||now-at>180000||
     !Array.isArray(v.priorities)||v.priorities.length>v.ruleCount||keys.some(k=>n(v.counts?.[k])===null))return null;
  const counts=Object.fromEntries(keys.map(k=>[k,v.counts[k]]));
  if(v.priorities.some(x=>!['Sales','Research','Finance','Customer Support','Fulfillment'].includes(x?.department)||
    typeof x.message!=='string'||x.message.length>500||!n(x.active)||n(x.priority)===null||x.priority>x.active)||
    v.priorities.reduce((n,r)=>n+r.priority,0)!==counts.ESCALATED+counts.UNVERIFIED||
    v.priorities.reduce((n,r)=>n+r.active,0)!==counts.OPEN+counts.ESCALATED+counts.UNVERIFIED)return null;
  const checked=v.enabled===true&&v.heartbeat==='FRESH'&&Number.isFinite(finished)&&finished<=at+5000&&at-finished<=300000&&
    [v.discovery,v.rechecks].every(x=>x?.status==='completed'&&n(x.held)!==null&&n(x.eligible)!==null&&x.externalCalls===0);
  const status=v.enabled===false?'Paused':v.heartbeat==='RUNNING'?'Running':!checked?'Unverified':
    v.discovery.held+v.rechecks.held+v.late>0?'Needs review':'Running';
  return {counts,status,late:v.late,priorities:v.priorities,ruleCount:v.ruleCount,
   checked:checked?v.rechecks.eligible:null,failed:checked?v.discovery.held+v.rechecks.held:null};
 }
 function model(input={},now=Date.now()){
  const h=ok(input.health),c=ok(input.commercial)?.result||null,w=ok(input.workforce),s=ok(input.sales),o=ok(input.overview),a=ok(input.automation),e=ok(input.events);
  const health=!h?'Unavailable':h.productionReady===true&&h.writerLeaseReady===true&&h.recoveryEvaluated===true&&h.recoveryRequired===false&&h.database==='connected'?'Ready':'Review required';
  const workforceMissing=missing(w),salesMissing=missing(s);
  const automation={verified:count(a?.jobs,'VERIFIED'),dead:count(a?.jobs,'DEAD_LETTER'),queued:count(a?.jobs,'QUEUED'),retry:count(a?.jobs,'RETRY'),running:count(a?.jobs,'RUNNING'),eventsVerified:count(e?.events,'VERIFIED'),coverageComplete:false};
  const runtime=runtimeEvidence(input.runtime,now),financeReview=financeEvidence(input.financeEvidence,now);const actions=[];
  const bridge=ok(input.officeBox),signedBridge=bridge?.authenticated===true&&bridge.readOnly===true&&bridge.chargeAmount===0&&bridge.ack==='ACTIVATION_NOT_FOUND';
  const officeBox=signedBridge?(bridge.briefingCapability==='advertised_v1'?(bridge.dailyReviewAction==='advertised_owner_confirmed'?(bridge.dailyReviewSchedule==='advertised_opt_in'?'Briefing + opt-in daily review advertised':'Briefing + owner-confirmed task advertised'):'Briefing v1 advertised'):'Signed transport only'):'Unavailable';
  const add=(key,priority,title,detail,route)=>actions.push({key,priority,title,detail,route});
  const program=automationEvidence(input.program,now),reviews=reviewEvidence(input.reviews,now);
  if(reviews&&(reviews.counts.ESCALATED+reviews.counts.UNVERIFIED+reviews.late>0||reviews.status==='Needs review')){
   add('native-reviews',3,'Check department exceptions',reviews.counts.ESCALATED+' escalated, '+reviews.counts.UNVERIFIED+' unverified and '+reviews.late+' late rechecks.','reviews');
  }
  if(program){
   const {billing:b,handoffs:h,leads:l,quotes:q,support:t}=program;
   if(!b||b.held+b.failed+b.expired+b.overdue+b.unknownState>0)add('billing-jobs',1,'Reconcile payment jobs',b?
    b.held+' held, '+b.failed+' failed, '+b.expired+' expired and '+b.overdue+' overdue, '+b.unknownState+' unknown. Verify the original payment before retrying.':
    'Payment job records are unavailable. Check the database before replaying receipts.','orders');
   if(h?.held>0)add('held-events',3,'Review held handoffs',h.held+' internal handoffs need verification.','automation');
   if(t?.overdue>0)add('portal-overdue',3,'Answer overdue portal requests',t.overdue+' customer conversations have waited over 30 minutes.','tasks');
   if(l?.stale>0||q?.stalled>0)add('stale-records',5,'Review stalled sales records',(l?.stale??'Unknown')+' new leads over four hours and '+(q?.stalled??'unknown')+' proposals over five days. Check the latest activity.','pipeline');
  }
  const renewalData=ok(input.renewals),rr=renewalData?.summary;
  const renewalFields=['recordCount','openCount','overdue','dueToday','dueNext7','dueNext30','dueNext90','needsReconciliation','providerAutoRenewUnknown','amountUnverified'];
  const validRenewal=renewalData?.readOnly===true&&renewalData.ownerApprovalRequired===true&&renewalData.noAutomaticCharges===true&&['COMPLETE_WINDOW','LIMIT_REACHED'].includes(rr?.coverage)&&renewalFields.every(k=>n(rr?.[k])!==null&&rr[k]<=rr.recordCount)&&rr.openCount<=rr.recordCount&&rr.overdue+rr.dueToday+rr.dueNext7+rr.dueNext30+rr.dueNext90+rr.needsReconciliation<=rr.openCount;
  const renewalReview={status:validRenewal?(rr.coverage==='LIMIT_REACHED'?'Partial window':'Recorded window'):renewalData?'Review required':'Unavailable',...Object.fromEntries(renewalFields.map(k=>[k,validRenewal?rr[k]:null]))};
  if(!validRenewal||rr.coverage==='LIMIT_REACHED'||rr.needsReconciliation>0||rr.providerAutoRenewUnknown>0||rr.amountUnverified>0)add('renewal-evidence',5,'Reconcile renewal evidence',validRenewal?'Review legacy records, provider auto-renew settings and unconfirmed amounts. '+(rr.coverage==='LIMIT_REACHED'?'The 1,000-row window is incomplete.':'No automatic charge is authorized.'):'Renewal evidence unavailable. Review the existing Renewal Center.','renewals');
  if(validRenewal&&rr.overdue+rr.dueToday+rr.dueNext7>0)add('renewal-urgent',5,'Review urgent renewals',rr.overdue+' overdue, '+rr.dueToday+' due today, '+rr.dueNext7+' due in 1–7 days. Confirm provider status and customer approval.','renewals');
  else if(validRenewal&&rr.dueNext30+rr.dueNext90>0)add('renewal-upcoming',6,'Prepare upcoming renewal reviews',rr.dueNext30+' due in 8–30 days; '+rr.dueNext90+' due in 31–90 days. No renewal revenue inferred.','renewals');
  const leadAudit=ok(input.leadReadiness);
  const fields=['verifiedHumanCallReady','verifiedEmailReviewReady','needsRecordVerification','invalidOrMissingContact'];
  const matched=leadAudit?.readOnly===true&&leadAudit.readiness==='REVIEW_ONLY'&&leadAudit.recoveryRequired===false&&leadAudit.sqlEvidence==='SELECT_ONLY'&&n(leadAudit.totalTenantRecords)!==null&&leadAudit.totalTenantRecords===leadAudit.sqlVisibleTenantRecords&&leadAudit.tenantHydrationDelta===0&&fields.every(k=>n(leadAudit[k])!==null&&leadAudit[k]<=leadAudit.totalTenantRecords);
  const leadReview={status:matched?'Counts matched':leadAudit?'Review required':'Unavailable',humanCall:matched?leadAudit.verifiedHumanCallReady:null,emailReview:matched?leadAudit.verifiedEmailReviewReady:null,needsVerification:matched?leadAudit.needsRecordVerification:null,invalidContact:matched?leadAudit.invalidOrMissingContact:null};
  if(!matched)add('lead-evidence',5,'Reconcile lead readiness evidence','CRM and SQL counts or review fields are not confirmed. No outreach clearance inferred.','pipeline');
  else{
   if(leadReview.needsVerification>0||leadReview.invalidContact>0)add('lead-verification',5,'Review leads needing research',leadReview.needsVerification+' records need verification; '+leadReview.invalidContact+' lack usable contact details.','pipeline');
   if(leadReview.humanCall>0||leadReview.emailReview>0)add('verified-lead-review',5,'Review verified sales opportunities',leadReview.humanCall+' human-call review candidates; '+leadReview.emailReview+' email-review candidates. Counts may overlap; check current permission and staff readiness before outreach.','sales');
  }
  if(health!=='Ready')add('runtime',1,'Verify runtime and recovery','Readiness or writer lease is not confirmed. Preserve existing safeguards.','recovery');
  if(w?.schemaReady!==true||w?.writeReady!==true)add('workforce',2,'Resolve workforce readiness',workforceMissing?.length?workforceMissing.length+' required tables missing. Review existing migration and enrollment.':'Schema / writer readiness not confirmed. Review HR and Academy.','team');
  if(s?.schemaReady!==true||s?.writeReady!==true)add('sales',3,'Resolve sales ledger readiness',salesMissing?.length?salesMissing.length+' required tables missing. Do not estimate commissions.':'Sales ledger or writer readiness not confirmed.','sales');
  if(runtime.status!=='Cycle completed')add('native-worker',4,'Review native automation runtime','Worker status: '+runtime.status+'. Verify current writer and ledger evidence.','automation');
  if(runtime.held>0)add('handoff-held',4,'Review held business handoffs',runtime.held+' pending handoffs lack proof or a valid responsible owner.','automation');
  for(const [key,id,label] of [['receipts','receipt','Marketing receipt'],['assignments','assignment','CRM assignment']]){
   const b=runtime.backlogs[key];
   if(b.status!=='Available')add(id+'-backlog-evidence',4,'Verify '+label.toLowerCase()+' backlog','Persistent ledger evidence unavailable or stale; do not assume outstanding work is zero.','automation');
   else if(b.pending>0||b.exceptions>0)add(id+'-backlog',4,'Review '+label.toLowerCase()+' backlog',b.pending+' pending jobs · '+b.exceptions+' reconciliation exceptions across recorded history. Review existing evidence; do not replay blindly.','automation');
  }
  if(runtime.slotGap>0)add('receipt-coverage',4,'Reconcile missing marketing receipt records',runtime.slotGap+' due slots have no matching recorded receipt count. This is not proof that posts failed.','automation');
  if(automation.dead>0||automation.retry>0)add('automation',4,'Review automation exceptions','Retry or dead-letter jobs require reconciliation, not automatic replay.','automation');
  else if(!a||!e)add('automation',4,'Verify automation evidence','One or more ledgers are unavailable. Do not treat unverified work as completed.','automation');
  for(const [key,label,route] of [['academy','Academy','training'],['support','Customer support','automation'],['finance','Finance reconciliation','sales']]){
   const l=runtime.services[key];if(l.status==='blocked'||l.status==='partial'||l.held>0||l.remaining>0)add(key+'-lane',4,'Review '+label+' automation','Lane: '+l.status+' · held: '+(l.held??'unavailable')+' · remaining: '+(l.remaining??'unavailable')+'. Review existing records; do not replay blindly.',route);
  }
  if(n(c?.revenue?.dailyTargetCents)>0&&n(c?.revenue?.dailyGapCents)>0)add('revenue-gap',6,'Review remaining daily revenue goal','Recorded gap: $'+(c.revenue.dailyGapCents/100).toFixed(2)+'. Review qualified opportunities and verified follow-ups; this is not a revenue forecast.','sales');
  if(n(c?.leads?.dueFollowUps)>0)add('followups',5,'Review due follow-ups',c.leads.dueFollowUps+' eligible contacts due in the CRM cache.','followups');
  if(n(c?.fulfillment?.capturedOrdersWithoutRecordedDelivery)>0)add('delivery',6,'Review paid-order delivery',c.fulfillment.capturedOrdersWithoutRecordedDelivery+' captured orders without recorded delivery.','orders');
  if(financeReview.status==='Stored evidence only'&&[financeReview.duplicateEvidence,financeReview.invalidValue,financeReview.statusOnly,financeReview.manualEvidence].some(x=>x>0))add('finance-evidence-review',3,'Review financial reconciliation exceptions','Recorded evidence needs owner review: duplicate provider evidence '+financeReview.duplicateEvidence+' · invalid order values '+financeReview.invalidValue+' · status-only '+financeReview.statusOnly+' · manual evidence '+financeReview.manualEvidence+'. Categories may overlap. No payment changes or bank verification.','sales');
  if(!c)add('commercial',5,'Refresh commercial evidence','Revenue and lead snapshot not available.','sales');
  actions.sort((a,b)=>a.priority-b.priority);
  return {health,program,reviews,workforceMissing,salesMissing,workforceReady:w?.schemaReady===true&&w?.writeReady===true,salesReady:s?.schemaReady===true&&s?.writeReady===true,
   today:n(c?.revenue?.todayCents),target:n(c?.revenue?.dailyTargetCents),gap:n(c?.revenue?.dailyGapCents),credited:n(o?.teamRevenueCents),commission:n(o?.commissionLiabilityCents),profit:o?.profitCoverage?.status==='matched_snapshot'?signed(o.profitCoverage.matchedContributionCents):null,month:o?.month||null,
   eligible:n(c?.leads?.eligibleTotal),unassigned:n(c?.leads?.unassignedPool),assigned:n(c?.leads?.assignedToActiveManagers),due:n(c?.leads?.dueFollowUps),managers:n(c?.workforce?.activeManagers),researchers:n(c?.workforce?.activeResearchers),delivery:n(c?.fulfillment?.capturedOrdersWithoutRecordedDelivery),asOf:c?.asOf||null,automation,runtime,officeBox,leadReview,renewalReview,financeReview,communication:communicationEvidence(input.notifications,now),actions};
 }
 function install(win){
  const d=win.document;let active=null,cache=null,epoch=0,controller=null,queued=false;
  const fmt=v=>v===null||v===undefined?'Unavailable':String(v.toLocaleString('en-US'));
  const money=v=>v===null||v===undefined?'Unavailable':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(v/100);
  function el(tag,value,cls){const x=d.createElement(tag);if(value!==undefined)x.textContent=String(value);if(cls)x.className=cls;return x;}
  function button(label,fn){const b=el('button',label,'btn small');b.type='button';b.addEventListener('click',fn);return b;}
  const go=route=>{if(route==='reviews'){
   const review=d.querySelector('.sbc-x360-reviews');
   if(review){review.closest('details').open=true;review.focus();review.scrollIntoView({block:'center'});}return;
  }const map={tasks:'tasks',team:'workforce',followups:'followups',orders:'orders',marketing:'marketing',training:'training',timeclock:'timeclock',pipeline:'crm',recovery:'dashboard'};if(route==='renewals'){win.open('/renewals-center.html','_blank','noopener');return;}if(route==='sales'){win.open('/sbc-sales-command.html','_blank','noopener');return;}if(route==='automation'){const x=d.querySelector('.nav-item[data-view="automation"]')||d.querySelector('.nav-item[data-view="kimautomation"]');if(x){x.click();return;}if(typeof win.sbcNavigate==='function')win.sbcNavigate('kimcenter');return;}if(route==='recovery'){if(typeof win.sbcOpenOwnerAcceptanceDesk==='function')win.sbcOpenOwnerAcceptanceDesk();else win.SBC_COMMAND_FOCUS?.showAll();return;}if(map[route]&&typeof win.sbcNavigate==='function')win.sbcNavigate(map[route]);};
  function metric(parent,label,value){const x=el('div',undefined,'sbc-x360-metric');x.append(el('span',label),el('strong',value));parent.append(x);}
  function card(grid,title,items,note){const c=el('article',undefined,'sbc-x360-card');c.append(el('h3',title));items.forEach(([k,v])=>metric(c,k,v));if(note)c.append(el('p',note,'sbc-x360-note'));grid.append(c);return c;}
  function scope(){const s=win.state;return eligible(s)&&s.me.id!=null?String(s.me.id)+'|'+String(s.me.tenantId??s.me.tenant_id??''):null;}
  function paint(panel,snapshot){
   const m=model(snapshot?.data),body=panel.querySelector('.sbc-x360-body');if(!body)return;
   const wasOpen=body.querySelector('details.sbc-x360-legacy')?.open===true;
   body.replaceChildren();const note=el('p',snapshot?.loading?'Reading current evidence…':snapshot?.at?'Read at '+new Date(snapshot.at).toLocaleTimeString('en-US',{timeZone:'America/New_York'})+' ET · refresh on demand':'No verified snapshot yet.','sbc-x360-note');body.append(note);
   const queue=el('section',undefined,'sbc-x360-queue');queue.append(el('h3','Your decision queue'));if(snapshot?.loading&&!snapshot?.at)queue.append(el('p','Checking readiness and commercial evidence.'));else if(!m.actions.length)queue.append(el('p','No exceptions in the available sources. This is not full production certification.'));else for(const x of m.actions){const row=el('div',undefined,'sbc-x360-action');const copy=el('div');copy.append(el('strong',x.title),el('p',x.detail));row.append(copy,button('Review',()=>go(x.route)));queue.append(row);}body.append(queue);
   const evidence=m.program;
   const report=el('details',undefined,'sbc-x360-legacy');
   report.open=wasOpen;
   report.append(el('summary','SBC Automation 200 · '+(evidence?.label||'Evidence unavailable')));
   const review=el('section',undefined,'sbc-x360-card sbc-x360-reviews');review.tabIndex=-1;
   const r=m.reviews;
   review.append(el('h3','Automatic rechecks · '+(r?.status||'Unavailable')));
   if(!r)review.append(el('p','Refresh to check internal handoffs and outstanding work.','sbc-x360-note'));
   else{
    const c=r.counts;
    review.append(el('p',r.ruleCount+' local rules · No paid AI or outbound messages','sbc-x360-note'));
    const groups=el('div',undefined,'sbc-x360-grid');
    groups.style.gridTemplateColumns='repeat(auto-fit,minmax(min(100%,240px),1fr))';
    for(const [title,items] of [['Last recorded status',[['Open',c.OPEN],['Escalated',c.ESCALATED],['Unverified',c.UNVERIFIED]]],
     ['Verification',[['Awaiting first check',c.PENDING],['Confirming a fix',c.CHECKING],['Cleared',c.CLEARED]]],
     ['Worker activity',[['Checked last cycle',r.checked],['Held last cycle',r.failed],['Rechecks over 15 min late',r.late]]]]){
     const block=el('div');block.append(el('strong',title));for(const [label,value] of items)metric(block,label,fmt(value));groups.append(block);
    }
    review.append(groups,el('p','Two clean checks clear a flag. A missing record stays under review. A cleared flag confirms only the condition checked.','sbc-x360-note'));
    if(r.priorities.length){
     const list=el('details');list.append(el('summary','Department priorities ('+r.priorities.length+')'));
     for(const row of r.priorities){
      const line=el('div',undefined,'sbc-x360-action'),copy=el('div');
      copy.append(el('strong',row.department+' · '+fmt(row.active)+' active · '+fmt(row.priority)+' priority'),el('p',row.message));
      const route={Sales:'sales',Research:'pipeline',Finance:'orders',Fulfillment:'orders','Customer Support':'renewals'}[row.department];
      line.append(copy,button('Open',()=>go(route)));list.append(line);
     }
     review.append(list);
    }
   }
   report.append(review);
   if(!evidence)report.append(el('p','Refresh the briefing to check payment jobs, service requests and handoffs.'));
   else{
    const {billing:b,handoffs:h,leads:l,quotes:q,support:s,messaging:msg,flags}=evidence;
    const panels=el('div',undefined,'sbc-x360-grid');
    card(panels,'Payment jobs',[
     ['Needs reconciliation',fmt(b?.held)],['Failed',fmt(b?.failed)],['Waiting to retry',fmt(b?.retries)],
     ['Queued',fmt(b?.queued)],['Running',fmt(b?.running)],['Expired claims',fmt(b?.expired)],['Overdue jobs',fmt(b?.overdue)],['Unknown status',fmt(b?.unknownState)]
    ],'Check provider records before retrying a held payment.');
    card(panels,'Department handoffs',[
     ['Logged in 24 hours',fmt(h?.logged)],['Waiting',fmt(h?.pending)],['Held',fmt(h?.held)],
     ['New leads unchanged over 4 hours',fmt(l?.stale)],['Proposals unchanged over 5 days',fmt(q?.stalled)],
     ['Review contact details',fmt(l?.checkContact)],['Shared email addresses',fmt(l?.roleInbox)]
    ],'A logged handoff still needs a department response.');
    card(panels,'Messages over 30 minutes',[
     ['Awaiting a reply',fmt(s?.overdue)],['Billing',fmt(s?.billing)],['Technical support',fmt(s?.technical)],['Other support',fmt(s?.other)],
     ['Connect 360 unread',fmt(msg?.unread)],['Connect 360 action required',fmt(msg?.actionRequired)]
    ],'Portal requests count once per customer. Connect 360 counts individual team messages over 30 minutes old.');
    card(panels,'Operational checks',['Database schema','Strict SQL mode','Database writer','Worker heartbeat','Payments','Handoffs','Portal support','Leads','Quotes','Connect 360'].map((key,i)=>[key,flags[i]]));
    report.append(panels);
    card(report,'Engineering targets · 9.88 / 10',evidence.targets,'Production scores require independent verification.');
   }
   body.insertBefore(report,queue);
   const grid=el('div',undefined,'sbc-x360-grid');
   card(grid,'Revenue & cash evidence',[['Recorded captures today',money(m.today)],['Daily team goal',money(m.target)],['Gap to goal',money(m.gap)],['Reconciled AM sales · '+(m.month||'month'),money(m.credited)],['Matched contribution · month',money(m.profit)],['Recorded commission liability',money(m.commission)],['Finance agent evidence',m.financeReview.status],['Stored orders reviewed',fmt(m.financeReview.orderCount)],['Recorded capture-linked order value (all reviewed orders)',money(m.financeReview.recordedValue)],['Duplicate evidence / invalid value',fmt(m.financeReview.duplicateEvidence)+' / '+fmt(m.financeReview.invalidValue)],['Status-only / manual evidence review',fmt(m.financeReview.statusOnly)+' / '+fmt(m.financeReview.manualEvidence)],['Finance snapshot last changed',m.financeReview.lastChanged||'Unavailable']],'Recorded Square metadata and reconciled ledger only. Finance snapshot is stored order evidence, not live provider verification, collected cash or a current-day total. Exception categories may overlap. Contribution is not net profit or bank balance. Owner sales excluded from AM totals.');
   card(grid,'Sales engine',[['Eligible leads · cache',fmt(m.eligible)],['Unassigned eligible',fmt(m.unassigned)],['Assigned to active AMs',fmt(m.assigned)],['Due follow-ups',fmt(m.due)],['Lead readiness evidence',m.leadReview.status],['Human-call review candidates',fmt(m.leadReview.humanCall)],['Email-review candidates',fmt(m.leadReview.emailReview)],['Need verification',fmt(m.leadReview.needsVerification)],['Invalid contact',fmt(m.leadReview.invalidContact)],['Paid orders pending recorded delivery',fmt(m.delivery)]],'Planning counts only. Matched counts do not establish record-level equality, freshness or outreach clearance. Call and email categories may overlap.');
   card(grid,'Renewal review',[['Recorded evidence',m.renewalReview.status],['Overdue',fmt(m.renewalReview.overdue)],['Due today',fmt(m.renewalReview.dueToday)],['Due in 1–7 days',fmt(m.renewalReview.dueNext7)],['Due in 8–30 days',fmt(m.renewalReview.dueNext30)],['Due in 31–90 days',fmt(m.renewalReview.dueNext90)],['Records needing reconciliation',fmt(m.renewalReview.needsReconciliation)],['Provider auto-renew unknown',fmt(m.renewalReview.providerAutoRenewUnknown)],['Renewal amount unverified',fmt(m.renewalReview.amountUnverified)]],'Recorded renewal evidence only; UTC calendar dates. The query covers at most 1,000 rows. No provider confirmation, customer approval or collected revenue inferred.');
   const staff=card(grid,'People & Academy',[['Active AM accounts',fmt(m.managers)],['Active researcher accounts',fmt(m.researchers)],['Workforce schema / writer',m.workforceReady?'Ready':'Review required'],['Sales schema / writer',m.salesReady?'Ready':'Review required']],'Account counts are not certification. Academy records are read from the existing owner endpoint.');
   for(const row of snapshot?.academy||[]){const a=ok(row.result)?.academy;metric(staff,row.name,a?fmt(n(a.completedModules))+' / '+fmt(n(a.totalModules))+' modules · '+fmt(n(a.trainingMinutes))+' min · '+(a.certified===true?'Certified':'Certification pending'):'Academy evidence unavailable');}
   if(!snapshot?.academy?.length)staff.append(el('p','Individual progress not available in this snapshot.','sbc-x360-note'));
   card(grid,'Automation & system integrity',[['Runtime readiness',m.health],['Owner email evidence',m.communication.email],['Owner SMS evidence',m.communication.sms],['Executive briefing evidence',m.communication.briefing],['Office Box signed connection',m.officeBox],['Native reconciliation worker',m.runtime.status],['Last native cycle',m.runtime.lastCompletedAt||'Unavailable'],['Receipt reconciliation',m.runtime.receipt],['Assignment reconciliation',m.runtime.assignment],['Marketing ledger pending / exceptions',fmt(m.runtime.backlogs.receipts.pending)+' / '+fmt(m.runtime.backlogs.receipts.exceptions)],['CRM assignment pending / exceptions',fmt(m.runtime.backlogs.assignments.pending)+' / '+fmt(m.runtime.backlogs.assignments.exceptions)],['Website inquiry recovery',m.runtime.inquiries],['Paid-order handoff recovery',m.runtime.delivery],['Inquiry / order tasks restored last cycle',fmt(m.runtime.inquiryRecovered)+' / '+fmt(m.runtime.deliveryRecovered)],['Due-slot receipt records',m.runtime.slotEvidence||'Unavailable'],['Held business handoffs',fmt(m.runtime.held)],['Verified ledger jobs today',fmt(m.automation.verified)],['Queued / retry',fmt(m.automation.queued)+' / '+fmt(m.automation.retry)],['Dead-letter jobs',fmt(m.automation.dead)],['Verified assignment events',fmt(m.automation.eventsVerified)],...serviceNames.flatMap(k=>{const l=m.runtime.services[k],label={academy:'Academy',support:'Support',finance:'Finance'}[k];return [[label+' native lane',l.status],[label+' created / held / remaining',fmt(l.created)+' / '+fmt(l.held)+' / '+fmt(l.remaining)]];})],'Ledger coverage incomplete; no company-wide autonomy score. Office Box capability is a signed transport check and service declaration, not proof of customer execution or scheduled delivery.');
   body.append(grid);
   const press=el('section',undefined,'sbc-x360-evidence');press.append(el('h3','SBC in the news · December 7, 2026'),el('p','Smart SME (UK) published founder Jonathan Jones’s guest perspective: Seven ways small firms earn visibility without more ads. Editorial confirmation received. Related founder contribution, not direct Project Zero coverage.'));const pressLinks=el('div',undefined,'actions');for(const [label,url] of [['Read Smart SME article','https://smartsme.co.uk/seven-ways-small-firms-earn-visibility-without-more-ads/'],['SBC supplier profile','https://smartsme.co.uk/suppliers/successful-by-choice-llc/'],['SBC news section','https://sbcmia.com/#sbc-media-coverage'],['Project Zero media','https://projectzero.sbcmia.com/#media-coverage']]){const link=el('a',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';pressLinks.append(link);}press.append(pressLinks,el('p','Facebook and LinkedIn publication receipts received December 7; Google Business Profile submitted, processing at time of receipt. Website links require deployment verification.','sbc-x360-note'));body.append(press);
   const quick=el('section',undefined,'sbc-x360-evidence');quick.append(el('h3','Department command'));const links=el('div',undefined,'actions');for(const [label,route] of [['Sales Command','sales'],['Sales pipeline','pipeline'],['Team & HR','team'],['Academy 360','training'],['Timekeeping','timeclock'],['Marketing Hub','marketing'],['Automation','automation'],['Orders & delivery','orders']])links.append(button(label,()=>go(route)));quick.append(links);body.append(quick);
   if(m.workforceMissing?.length||m.salesMissing?.length){const det=el('details',undefined,'sbc-x360-evidence');det.append(el('summary','Database readiness evidence'));for(const x of [...new Set([...(m.workforceMissing||[]),...(m.salesMissing||[])])])det.append(el('p',x));body.append(det);}
   body.append(el('p','Commercial source: '+(m.asOf||'Unavailable')+' · no automatic hiring, outreach, migration, payment or publishing.','sbc-x360-note'));
  }
  async function refresh(panel,key){
   if(!panel.isConnected||scope()!==key||active?.busy)return;
   const generation=++epoch;controller?.abort();controller=new win.AbortController();const signal=controller.signal;
   active.busy=true;panel.querySelector('button[data-refresh]').disabled=true;
   const previous=cache?.key===key?cache:null;paint(panel,{...previous,loading:true});
   async function read(path){try{const local=new win.AbortController();const cancel=()=>local.abort();signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)local.abort();const timer=win.setTimeout(cancel,12000);try{const r=await win.fetch(path,{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:local.signal});if(!r.ok)return null;const v=await r.json();return ok(v);}finally{win.clearTimeout(timer);signal.removeEventListener('abort',cancel);}}catch(_){return null;}}
   const data={};const entries=[['health','/api/health'],['commercial','/api/owner/sales-command/commercial-execution'],['workforce','/api/owner/sales-command/workforce/readiness'],['sales','/api/owner/sales-command/readiness'],['automation','/api/owner/autonomy360/status'],['events','/api/owner/autonomy360/business-events'],['runtime','/api/owner/autonomy360/runtime'],['program','/api/owner/autonomy360/automation-200'],['reviews','/api/owner/autonomy360/reviews'],['financeEvidence','/api/owner/autonomy360/finance-evidence'],['officeBox','/api/owner/officebox/federation-preflight'],['leadReadiness','/api/owner/lead-readiness?limit=0'],['renewals','/api/owner/renewals/overview?summary=1'],['notifications','/api/owner/notifications/status']];
   for(let i=0;i<entries.length&&!signal.aborted;i+=3)await Promise.all(entries.slice(i,i+3).map(async([k,p])=>{data[k]=await read(p);}));
   if(data.sales?.schemaReady===true&&!signal.aborted)data.overview=await read('/api/owner/sales-command/overview');
   let people=team(win.state?.data?.users,win.state?.me);if(!people.length&&Array.isArray(data.overview?.managers))people=data.overview.managers.filter(x=>x.active===true&&typeof x.managerId==='string').slice(0,6).map(x=>({id:x.managerId,name:String(x.name||'Account manager').slice(0,130)}));
   const academy=[];for(let i=0;i<people.length&&!signal.aborted;i+=3){const rows=await Promise.all(people.slice(i,i+3).map(async p=>({name:p.name,result:await read('/api/owner/sales-command/workforce/academy?managerId='+encodeURIComponent(p.id))})));academy.push(...rows);}
   if(epoch!==generation||scope()!==key||!panel.isConnected)return;
   cache={key,data,academy,at:Date.now()};active.busy=false;panel.querySelector('button[data-refresh]').disabled=false;paint(panel,cache);
  }
  function mount(){
   queued=false;const key=scope(),home=d.getElementById('sbc-owner-daily-home');const focus=d.documentElement.dataset.sbcOwnerRoutine==='true';
   if(!key||!home||!focus){if(active){++epoch;controller?.abort();active.panel.remove();active=null;}if(!key||cache?.key!==key)cache=null;return;}
   if(active?.panel.isConnected&&active.home===home&&active.key===key)return;
   ++epoch;controller?.abort();if(active)active.panel.remove();
   const panel=el('section',undefined,'sbc-x360');panel.setAttribute('aria-label','Executive Command 360');
   const head=el('header',undefined,'sbc-x360-head'),heading=el('div');heading.append(el('p','SUCCESSFUL BY CHOICE · OWNER OS','sbc-x360-kicker'),el('h2','Executive Command 360'),el('p','Run the company. Know what matters. Act with evidence.'));const reload=button('Refresh briefing',()=>refresh(panel,key));reload.dataset.refresh='true';head.append(heading,reload);panel.append(head,el('div',undefined,'sbc-x360-body'));home.prepend(panel);
   // Preserve the original six controls as a single reversible detail group.
   const legacy=Array.from(home.children).filter(x=>x.matches('[data-sbc-owner-daily-card]'));if(legacy.length){const detail=el('details',undefined,'sbc-x360-legacy');detail.append(el('summary','Daily operations · tasks, quotes, production and shortcuts'));const inner=el('div',undefined,'sbc-x360-grid');legacy.forEach(x=>inner.append(x));detail.append(inner);home.append(detail);}
   active={panel,home,key,busy:false};const saved=cache?.key===key?cache:null;paint(panel,saved);if(!saved||Date.now()-saved.at>60000)void refresh(panel,key);
  }
  function schedule(){if(queued)return;queued=true;win.queueMicrotask(mount);}
  const content=d.getElementById('content');if(content&&typeof win.MutationObserver==='function')new win.MutationObserver(schedule).observe(content,{childList:true,subtree:true});
  if(typeof win.MutationObserver==='function')new win.MutationObserver(schedule).observe(d.documentElement,{attributes:true,attributeFilter:['data-sbc-owner-routine']});
  win.addEventListener('sbc:authenticated',schedule);win.addEventListener('sbc:view-rendered',schedule);schedule();
 }
 return Object.freeze({model,team,eligible,install,runtimeEvidence,automationEvidence,reviewEvidence});
});
