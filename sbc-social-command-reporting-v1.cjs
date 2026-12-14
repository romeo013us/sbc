'use strict';
// Read-only projection of server-authenticated evidence. No provider or CRM writes.
const CAMPAIGN='officebox_founding20';
const MAX_AGE_MS=86400000;
const REQUIREMENTS=Object.freeze(['providerAuthorization','providerReadback','receiptMigration','databaseConcurrency','exclusivePublisherLock','legacyShutdown','destinationVerified','assetApproval','releaseIntegrity','fullRegression','ownerApproval']);
function validDay(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;}
function count(v){return Number.isSafeInteger(v)&&v>=0?v:null;}
function campaignReport({period,now,traffic,crm,commercial}={}){
 if(!period||!validDay(period.from)||!validDay(period.to)||period.from>period.to||!Number.isFinite(now))throw Error('VALID_REPORT_PERIOD_REQUIRED');
 function read(e,source){return e&&e.source===source&&e.campaign===CAMPAIGN&&e.from===period.from&&e.to===period.to&&e.authenticated===true&&e.complete===true&&Number.isFinite(e.observedAt)&&now>=e.observedAt&&now-e.observedAt<=MAX_AGE_MS&&e.values&&typeof e.values==='object'?e.values:{};}
 const t=read(traffic,'ga4'),c=read(crm,'crm_qualified'),b=read(commercial,'billing_reconciled');
 const paidBusinesses=count(b.paidBusinesses);
 return {campaign:CAMPAIGN,period:{...period},readOnly:true,sessions:count(t.sessions),engagedSessions:count(t.engagedSessions),qualifiedInterest:count(c.qualifiedInterest),demos:count(c.demos),paidBusinesses,paidSubscriptions:count(b.paidSubscriptions),activatedAccounts:count(b.activatedAccounts),collectedRevenueCents:b.currency==='USD'?count(b.collectedRevenueCents):null,foundingProgress:paidBusinesses===null?null:{actual:paidBusinesses,target:20},goal:20};
}
function releaseReadiness({evidence={},incrementalCost}={}){
 const blockers=REQUIREMENTS.filter(k=>evidence[k]!==true);
 if(incrementalCost!==0)blockers.push('EXPLICIT_ZERO_COST_REQUIRED');
 return {ready:blockers.length===0,blockers,readOnly:true};
}
module.exports={campaignReport,releaseReadiness};
