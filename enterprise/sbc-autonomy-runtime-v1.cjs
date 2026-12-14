'use strict';
// Native SBC reconciliation supervisor. Existing MySQL ledgers remain authoritative.
// Provider dispatch is limited to explicitly configured, owner-approved outbox work; all other lanes are internal.
const {createStore}=require('./sbc-autonomy-ledger-v1.cjs');
const {reconcileAssignments,summary:readAssignmentSummary}=require('./sbc-autonomy-business-events-v1.cjs');
const {businessDate}=require('./sbc-marketing-readback.cjs');
const {daySlots}=require('./creative-intelligence/marketing-cadence.cjs');
const INTERVAL=60000,HEARTBEAT_MAX_AGE=5*INTERVAL;
const OUTCOMES=new Set(['VERIFIED','RETRY','RECONCILE','DEAD_LETTER','LEASE_LOST','SUPERSEDED']);
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const safeCode=e=>e?.code==='ER_NO_SUCH_TABLE'?'SCHEMA_MISSING':['AUTONOMY_WRITER_CLOSED','WRITER_UNAVAILABLE'].includes(e?.message)?'WRITER_CLOSED':e?.message==='INQUIRY_READBACK_UNAVAILABLE'?'INQUIRY_READBACK_UNAVAILABLE':e?.message==='JOURNEY_NOT_COMMITTED'?'JOURNEY_NOT_COMMITTED':['ACADEMY_GUIDANCE_READBACK_FAILED','SUPPORT_READBACK_FAILED','FINANCE_READBACK_FAILED','SUPPORT_SOURCE_UNAVAILABLE','FINANCE_SOURCE_UNAVAILABLE','AGENT_POLICY_HOLD','AGENT_EVIDENCE_UNVERIFIED','WATCHDOG_READBACK_FAILED'].includes(e?.message)?e.message:'LEDGER_UNAVAILABLE';
function tally(values){const out={};for(const v of Array.isArray(values)?values:[])if(OUTCOMES.has(v))out[v]=(out[v]||0)+1;return out;}
function backlogCounts(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('AGENT_EVIDENCE_UNVERIFIED');
 let pending=0,exceptions=0;
 for(const [status,n] of Object.entries(raw)){
  if(count(n)===null)throw Error('AGENT_EVIDENCE_UNVERIFIED');
  if(['QUEUED','RUNNING','RETRY'].includes(status))pending+=n;
  else if(['RECONCILE','DEAD_LETTER','LEASE_LOST'].includes(status))exceptions+=n;
  else if(!['VERIFIED','SUPERSEDED'].includes(status))throw Error('AGENT_EVIDENCE_UNVERIFIED');
 }
 if(count(pending)===null||count(exceptions)===null)throw Error('AGENT_EVIDENCE_UNVERIFIED');
 return {pending,exceptions};
}
function createRuntime({tenant,getPool,canWrite,clock=Date.now,receiptStore=createStore,assignments=reconcileAssignments,assignmentSummary=assignments===reconcileAssignments?readAssignmentSummary:null,inquiries,delivery,academy,support,finance,handoffs,lifecycle,reviews,workstation,outbox,phoneRecovery,research,backup,backupProducer,schedule=setTimeout,cancel=clearTimeout,log=()=>{}}){
 if(!Number.isSafeInteger(tenant)||tenant<1)throw Error('INVALID_TENANT');
 const laneNames=['receipts','assignments',...(typeof inquiries==='function'?['inquiries']:[]),...(typeof delivery==='function'?['delivery']:[]),...(typeof academy==='function'?['academy']:[]),...(typeof support==='function'?['support']:[]),...(typeof finance==='function'?['finance']:[]),...(typeof handoffs==='function'?['handoffs']:[]),...(typeof lifecycle==='function'?['lifecycle']:[]),...(typeof reviews==='function'?['reviews']:[]),...(typeof phoneRecovery==='function'?['phoneRecovery']:[]),...(typeof research==='function'?['research']:[]),...(typeof backup==='function'?['backup']:[]),...(typeof backupProducer==='function'?['backupProducer']:[]),...(typeof workstation==='function'?['workstation']:[]),...(typeof outbox==='function'?['outbox']:[])];
 const laneState=(status,reason)=>Object.fromEntries(laneNames.map(k=>[k,{status,...(reason?{reason}:{})}]));
 let enabled=false,stopped=false,generation=0,running=false,timer=null,lastStartedAt=null,lastCompletedAt=null,lastOutcome='not_run',nextRunAt=null,lanes=laneState('not_run');
 let lastLoggedAt=null,lastSignature=null;
 const iso=()=>new Date(clock()).toISOString();
 function heartbeatState(){
  if(!enabled)return 'DISABLED';
  const stamp=running?lastStartedAt:lastCompletedAt;
  if(!stamp)return 'NOT_RUN';
  const age=clock()-Date.parse(stamp);
  if(!Number.isFinite(age)||age<0||age>HEARTBEAT_MAX_AGE)return running?'STALLED':'STALE';
  return running?'RUNNING':'FRESH';
 }
 function businessOutcome(){
  if(['STALE','STALLED'].includes(heartbeatState()))return 'review_required';
  if(lastOutcome==='not_run')return 'not_verified';
  if(lastOutcome==='blocked')return 'blocked';
  if(lastOutcome==='partial')return 'review_required';
  const exceptions=x=>Object.entries(x||{}).some(([k,n])=>['RETRY','RECONCILE','DEAD_LETTER','LEASE_LOST'].includes(k)&&n>0);
  if(['receipts','assignments'].some(k=>lanes[k]?.backlogStatus==='unavailable'||lanes[k]?.backlog?.pending>0||lanes[k]?.backlog?.exceptions>0))return 'review_required';
  if(lanes.receipts.days?.some(d=>exceptions(d.outcomes)||d.observedSlots===null||d.expectedDueSlots>d.observedSlots)||exceptions(lanes.assignments.outcomes)||['inquiries','delivery','academy','support','finance','handoffs','lifecycle','reviews','phoneRecovery','workstation','outbox','research','backup','backupProducer'].some(k=>lanes[k]&&(lanes[k].held>0||lanes[k].remaining>0||(k==='workstation'&&(lanes[k].ownerReviewCandidates>0||lanes[k].researchCandidates>0||lanes[k].blockedRecords>0)))))return 'review_required';
  return 'local_cycle_only';
 }
 function heartbeat(){
  const now=clock(),outcome=businessOutcome();
  const signature=JSON.stringify([lastOutcome,outcome,Object.entries(lanes).map(([k,l])=>[k,l.status,l.reason||null,l.backlogStatus||null,l.backlog||null,['lifecycle','reviews'].includes(k)?[l.held,l.remaining]:k==='workstation'?[l.held,l.allMissingPortfolios,l.missingPhones,l.providerBlocked,l.openIncidents,l.pendingRecovery,l.recoveredIncidents,l.ownerReviewCandidates,l.researchCandidates,l.blockedRecords,l.expiredPreparesRecovered,l.staleDialingHolds,l.invalidCallEvidence]:k==='backupProducer'?[l.held,l.backupProducerStatus,l.localIntegrityVerified,l.storageCapacityVerified,l.storageCapacityLow]:k==='backup'?[l.held,l.backupStatus,l.integrityVerified,l.fresh]:k==='research'?[l.held,l.remaining,l.existing,l.systemHeld]:k==='phoneRecovery'?[l.held,l.remaining,l.verifiedTotal]:k==='outbox'?[l.held,l.remaining,l.ambiguous,l.deadLetters,l.dispatchEnabled]:null,l.days?.map(d=>[d.status,d.reason||null])||null])]);
  const work=Object.values(lanes).some(l=>l.created>0||l.processed>0||l.days?.some(d=>d.recovered>0||Object.values(d.outcomes||{}).some(n=>n>0)));
  if(lastLoggedAt!==null&&now-lastLoggedAt<900000&&signature===lastSignature&&!work)return;
  lastLoggedAt=now;lastSignature=signature;
  try{log({at:lastCompletedAt,outcome:lastOutcome,businessOutcome:outcome,lanes:JSON.parse(JSON.stringify(lanes)),coverageComplete:false,externalCalls:externalCalls(),costCents:externalCalls()===0?0:null});}catch{}
 }
 const externalCalls=()=>!lanes.outbox||lanes.outbox.status==='not_run'||lanes.outbox.reason==='WRITER_CLOSED'||lanes.outbox.reason==='WRITER_OR_DB_UNAVAILABLE'||lanes.outbox.reason==='AUTOMATION_STOPPED'?0:lanes.outbox.status==='completed'?lanes.outbox.externalCalls:null;
 const permitted=()=>canWrite()===true;
 function status(){return {mode:enabled?'enabled':'disabled',running,lastStartedAt,lastCompletedAt,lastOutcome,businessOutcome:businessOutcome(),heartbeatState:heartbeatState(),nextRunAt,lanes:JSON.parse(JSON.stringify(lanes)),coverageComplete:false,externalCalls:externalCalls(),costCents:externalCalls()===0?0:null,publicationPerformed:false};}
 async function tick(){
  if(running||stopped)return status();
  const cycleGeneration=generation;
  const cycleCurrent=()=>!stopped&&generation===cycleGeneration;
  const closedReason=()=>cycleCurrent()?'WRITER_CLOSED':'AUTOMATION_STOPPED';
  running=true;lastStartedAt=iso();lanes=laneState('not_run');
  try{
   const pool=getPool();
   if(!pool||!permitted()){
    lanes=laneState('blocked','WRITER_OR_DB_UNAVAILABLE');
    lastOutcome='blocked';return;
   }
   const gate=()=>cycleCurrent()&&permitted()&&getPool()===pool;
   const today=businessDate(clock()),yesterday=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
   const days=[];let receiptReader=null;
   async function readBacklog(name,reader){
    if(typeof reader!=='function')return;
    try{if(!gate())throw Error('AUTONOMY_WRITER_CLOSED');const raw=await reader();if(!gate())throw Error('AUTONOMY_WRITER_CLOSED');lanes[name].backlog=backlogCounts(raw);lanes[name].backlogStatus='available';}
    catch{lanes[name].backlog=null;lanes[name].backlogStatus='unavailable';}
   }
   for(const day of [today,yesterday]){
    if(!gate()){days.push({day,status:'blocked',reason:closedReason()});continue;}
    try{const store=receiptStore(pool,{canWrite:gate});if(typeof store.backlog==='function')receiptReader=()=>store.backlog(tenant);const v=await store.cycle(tenant,day);days.push({day,status:'completed',observedSlots:count(v.observedSlots),expectedDueSlots:daySlots(day).filter(x=>x.at<=clock()).length*4,recovered:count(v.recovered),outcomes:tally(v.outcomes)});}
    catch(e){days.push({day,status:'blocked',reason:safeCode(e)});}
   }
   lanes.receipts={status:days.every(d=>d.status==='completed')?'completed':days.some(d=>d.status==='completed')?'partial':'blocked',days};
   await readBacklog('receipts',receiptReader);
   if(!gate())lanes.assignments={status:'blocked',reason:closedReason()};
   else try{const v=await assignments(pool,tenant,{canWrite:gate,requestedJobs:20});lanes.assignments={status:'completed',processed:count(v.processed),outcomes:Object.fromEntries(Object.entries(v.outcomes||{}).filter(([k,n])=>OUTCOMES.has(k)&&count(n)!==null))};}
   catch(e){lanes.assignments={status:'blocked',reason:safeCode(e)};}
   await readBacklog('assignments',typeof assignmentSummary==='function'?()=>assignmentSummary(pool,tenant):null);
   for(const [name,work] of [['inquiries',inquiries],['delivery',delivery],['academy',academy],['support',support],['finance',finance],['handoffs',handoffs],['lifecycle',lifecycle],['reviews',reviews],['phoneRecovery',phoneRecovery],['workstation',workstation],['research',research],['outbox',outbox],['backupProducer',backupProducer],['backup',backup]]){
    if(typeof work!=='function')continue;
    if(!gate())lanes[name]={status:'blocked',reason:closedReason()};
    else try{const v=await work(tenant,{limit:20});const totals=Object.fromEntries(['created','eligible','held','remaining'].map(k=>[k,count(v?.[k])]));if(Object.values(totals).some(n=>n===null))throw Error('AGENT_EVIDENCE_UNVERIFIED');if(name==='lifecycle'||name==='reviews'){
     if(v.externalCalls!==0)throw Error('AGENT_EVIDENCE_UNVERIFIED');
     totals.externalCalls=0;
    }
    if(name==='workstation'){for(const k of ['allMissingPortfolios','missingPhones','providerBlocked','openIncidents','pendingRecovery','recoveredIncidents','ownerReviewCandidates','researchCandidates','blockedRecords','expiredPreparesRecovered','staleDialingHolds','invalidCallEvidence']){if(count(v?.[k])===null)throw Error('AGENT_EVIDENCE_UNVERIFIED');totals[k]=v[k];}}if(name==='backupProducer'){if(typeof v.localIntegrityVerified!=='boolean'||v.restoreVerified!==false||v.offsiteVerified!==false||v.held!==1||v.externalCalls!==0||!/^([A-Z_]+)$/.test(v.status||''))throw Error('AGENT_EVIDENCE_UNVERIFIED');totals.backupProducerStatus=v.status;totals.localIntegrityVerified=v.localIntegrityVerified;totals.storageCapacityVerified=v.storageCapacityVerified===true;totals.availableBytes=totals.storageCapacityVerified?count(v.availableBytes):null;totals.minimumFreeBytes=totals.storageCapacityVerified?count(v.minimumFreeBytes):null;if(totals.storageCapacityVerified&&(totals.availableBytes===null||totals.minimumFreeBytes===null||totals.minimumFreeBytes<1))throw Error('AGENT_EVIDENCE_UNVERIFIED');totals.storageCapacityLow=totals.storageCapacityVerified?totals.availableBytes<totals.minimumFreeBytes:null;totals.restoreVerified=false;totals.completedAt=v.completedAt||null;totals.checkedAt=v.checkedAt||null;}if(name==='backup'){if(typeof v.integrityVerified!=='boolean'||typeof v.fresh!=='boolean'||v.restoreVerified!==false||v.held!==1||v.externalCalls!==0||!/^([A-Z_]+)$/.test(v.backupStatus||''))throw Error('AGENT_EVIDENCE_UNVERIFIED');totals.integrityVerified=v.integrityVerified;totals.fresh=v.fresh;totals.restoreVerified=false;totals.backupStatus=v.backupStatus;}if(name==='research'){for(const k of ['existing','systemHeld']){if(count(v?.[k])===null)throw Error('AGENT_EVIDENCE_UNVERIFIED');totals[k]=v[k];}if(v.externalCalls!==0)throw Error('AGENT_EVIDENCE_UNVERIFIED');}if(name==='phoneRecovery'){if(count(v.verifiedTotal)===null||v.externalCalls!==0)throw Error('AGENT_EVIDENCE_UNVERIFIED');totals.verifiedTotal=v.verifiedTotal;}if(name==='outbox'){for(const k of ['ambiguous','deadLetters']){if(count(v?.[k])===null)throw Error('AGENT_EVIDENCE_UNVERIFIED');totals[k]=v[k];}if(typeof v.dispatchEnabled!=='boolean'||count(v.externalCalls)===null||(!v.dispatchEnabled&&v.externalCalls!==0))throw Error('AGENT_EVIDENCE_UNVERIFIED');totals.dispatchEnabled=v.dispatchEnabled;totals.externalCalls=v.externalCalls;}lanes[name]={status:'completed',...totals};}
    catch(e){lanes[name]={status:'blocked',reason:safeCode(e)};}
   }
   lastOutcome=Object.values(lanes).every(l=>l.status==='completed')?'completed':Object.values(lanes).every(l=>l.status==='blocked')?'blocked':'partial';
  }catch{lastOutcome='blocked';lanes=laneState('blocked','RUNTIME_UNAVAILABLE');}
  finally{running=false;lastCompletedAt=iso();heartbeat();}
 }
 function arm(delay){if(!enabled||timer!==null)return;const armedGeneration=generation;nextRunAt=new Date(clock()+delay).toISOString();timer=schedule(async()=>{if(!enabled||generation!==armedGeneration)return;timer=null;nextRunAt=null;try{await tick();}finally{if(generation===armedGeneration)arm(INTERVAL);}},delay);timer?.unref?.();}
 return {tick,status,start(){if(!enabled){stopped=false;enabled=true;arm(0);}},stop(){enabled=false;stopped=true;generation++;if(timer!==null)cancel(timer);timer=null;nextRunAt=null;}};
}
module.exports={createRuntime,INTERVAL};
