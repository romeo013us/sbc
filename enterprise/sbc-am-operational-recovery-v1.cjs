'use strict';
// Advisory routing over existing durable watchdog incidents. Never executes a job.
const lanes=new Set(['receipts','assignments','inquiries','delivery','academy','support','finance','handoffs','lifecycle','reviews','phoneRecovery','research','workstation','outbox','backupProducer','backup','runtime']);
const reasons=new Set(['HANDLER_BLOCKED','EVIDENCE_MISSING','BACKLOG_EXCEPTIONS','BACKLOG_PENDING','MISSING_RECEIPTS','WORK_HELD','WORK_REMAINING','HEARTBEAT_STALE','NOT_RUN']);
const stamp=v=>typeof v==='string'?Date.parse(v):NaN;
function review({now=Date.now(),runtime,writerReady,watchdog}={}){
 if(!Number.isSafeInteger(now)||now<0)throw Error('RECOVERY_CLOCK_INVALID');
 const fresh=Number.isFinite(stamp(watchdog?.observedAt))&&stamp(watchdog.observedAt)<=now&&now-stamp(watchdog.observedAt)<=300000;
 const nativeCycleObserved=writerReady===true&&fresh&&watchdog?.state==='OBSERVED'&&runtime?.mode==='enabled'&&runtime.running===false&&runtime.heartbeatState==='FRESH'&&Number.isFinite(stamp(runtime.lastCompletedAt))&&stamp(runtime.lastCompletedAt)<=now&&now-stamp(runtime.lastCompletedAt)<=300000;
 const available=!!watchdog&&watchdog.incidents&&typeof watchdog.incidents==='object'&&!Array.isArray(watchdog.incidents)&&Object.keys(watchdog.incidents).length<=128;
 const actions=[];
 if(available)for(const [key,item] of Object.entries(watchdog.incidents)){
  if(item?.state==='RECOVERED')continue;
  const [lane,reason,...rest]=key.split(':');
  let action='OWNER_REVIEW',priority='REVIEW';
  if(rest.length||!lanes.has(lane)||!reasons.has(reason)||!['OPEN','RECOVERY_PENDING'].includes(item?.state)||!Number.isSafeInteger(item?.affected)||item.affected<0){actions.push({key:'unrecognized:'+actions.length,action:'REVIEW_UNRECOGNIZED_EVIDENCE',priority});continue;}
  if(lane==='backup'||lane==='backupProducer'){action='VERIFY_BACKUP_AND_RESTORE_DRILL';priority='HIGH';}
  else if(lane==='outbox'||lane==='finance'||lane==='receipts'){action='RECONCILE_PROVIDER_EVIDENCE';priority='HIGH';}
  else if(lane==='runtime'||!nativeCycleObserved){action='VERIFY_RUNTIME_AND_WRITER';priority='HIGH';}
  else if(item.state==='RECOVERY_PENDING')action='AWAIT_DISTINCT_VERIFIED_CYCLE';
  else if(['BACKLOG_PENDING','WORK_REMAINING'].includes(reason))action='OBSERVE_NATIVE_RECONCILIATION';
  else if(reason==='HANDLER_BLOCKED'||reason==='EVIDENCE_MISSING'){action='VERIFY_DEPENDENCY_EVIDENCE';priority='HIGH';}
  else if(lane==='workstation'||lane==='phoneRecovery')action='REVIEW_EXISTING_REPAIR_QUEUE';
  actions.push({key,action,priority,state:item.state,affected:item.affected});
 }
 return {schema:'SBC_AM_OPERATIONAL_RECOVERY_V1',state:!available?'EVIDENCE_UNAVAILABLE':!fresh?'STALE_EVIDENCE':nativeCycleObserved?'NATIVE_CYCLE_OBSERVED':'REVIEW_REQUIRED',nativeCycleObserved,actions,readOnly:true,replayAuthorized:false,restoreAuthorized:false,productionCertified:false,jobsCreated:0,externalCalls:0,aiCostCents:0,limitation:'Watchdog evidence routes review; it never restarts processes, replays ambiguous transactions, restores production or authorizes provider calls. Existing native supervisor owns retries.'};
}
module.exports={review};
