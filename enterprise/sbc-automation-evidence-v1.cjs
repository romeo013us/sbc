'use strict';
// Legacy orchestration has no registered, independently verified business adapters.
// Caller flags, generated envelopes and historical status are not execution evidence.
const PROTECTED=/refund|payment[-_]?status|secret|owner[-_]?security|destructive|notar|pricing|payout|payroll|credential|authority|permanent[-_]?delete|unreviewed[-_]?external|unverified[-_]?provider/i;
function executionDecision({action}={}){
 if(typeof action!=='string'||!action.trim())throw Error('INVALID_AUTOMATION_ACTION');
 return PROTECTED.test(action)?{status:'ESCALATED',reason:'OWNER_AUTHORITY_REQUIRED',verified:false}:{status:'BLOCKED_UNBOUND',reason:'NO_VERIFIED_EXECUTION_ADAPTER',verified:false};
}
function proofSummary(jobs=[]){
 if(!Array.isArray(jobs))throw Error('INVALID_AUTOMATION_JOBS');
 const result={verifiedCompleted:0,legacyUnverified:0,blocked:0,escalated:0,queued:0,retry:0,deadLetters:0,other:0};
 for(const j of jobs){
  switch(j?.status){case 'COMPLETED':result.legacyUnverified++;break;case 'BLOCKED_UNBOUND':result.blocked++;break;case 'ESCALATED':case 'WAITING_APPROVAL':result.escalated++;break;case 'QUEUED':result.queued++;break;case 'RETRY':result.retry++;break;case 'DEAD_LETTER':result.deadLetters++;break;default:result.other++;}
 }
 return result;
}
function automationScore({verifiedCompleted,eligibleRuns,coverageComplete}={}){
 if(coverageComplete!==true||!Number.isSafeInteger(eligibleRuns)||eligibleRuns<=0||!Number.isSafeInteger(verifiedCompleted)||verifiedCompleted<0||verifiedCompleted>eligibleRuns)return {score:null,status:'EVIDENCE_REQUIRED'};
 return {score:Math.round(verifiedCompleted/eligibleRuns*1000)/100,status:'VERIFIED_EXECUTION_RATE_ONLY'};
}
module.exports={executionDecision,proofSummary,automationScore};
