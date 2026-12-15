'use strict';
// Research prioritization only. No contact consent, verified buyer intent, scheduling,
// public site generation, payment, or vendor authority may be derived from this score.
const {createHash}=require('node:crypto');
const {isHeld}=require('./sbc-phone-recovery-v66137.cjs');
const SOURCE='SBC_PUBLIC_WEB_ENRICHMENT_V56.13.1';
const MAX_AGE=7*86400000;
const clean=(v,n)=>String(v??'').trim().slice(0,n);
function binding(c){return createHash('sha256').update(JSON.stringify([1,Number(c?.tenantId),clean(c?.id,120),clean(c?.website,500),clean(c?.email,320).toLowerCase(),clean(c?.phone,100)])).digest('hex');}
function score(c,e,now=Date.now()){
 const result=(tier,score=0,reasons=[])=>({version:1,tier,score,reasons,callingAuthorized:false,timezoneVerified:false,previewAuthorized:false,buyerIntentVerified:false});
 const status=clean(c?.status,80).toLowerCase(),state=clean(c?.salesQueueState,80).toLowerCase();
 if(!c||!Number.isSafeInteger(Number(c.tenantId))||Number(c.tenantId)<1||!clean(c.id,120)||(c.tenant_id!=null&&Number(c.tenant_id)!==Number(c.tenantId)))return result('EVIDENCE_HELD');
 if(c.doNotCall===true||c.doNotContact===true||c.optedOut===true||c.salesSuppressed===true||c.isSuppressed===true||c._recoveryProjection||c.test===true||c.isTestRecord===true||isHeld(c)||['customer','lost','do not call','do not contact','dnc','closed','duplicate','not qualified','archived','deleted','quarantined','unsubscribe','opt out','opt-out','unsubscribed','bad number','wrong number','invalid number','suppressed','blocked','not interested'].includes(status)||['retired','phone_hold','pipeline','processed','spanish_callback','callback_assigned'].includes(state))return result('SUPPRESSED',0,['ACCOUNT_RESTRICTION']);
 const at=Date.parse(e?.checkedAt||'');
 if(!Number.isFinite(now)||!Number.isFinite(at)||at>now||now-at>MAX_AGE||e?.source!==SOURCE||e.inputBinding!==binding(c))return result('EVIDENCE_HELD',0,['FRESH_BOUND_EVIDENCE_REQUIRED']);
 const reasons=[];let points=0;
 if(e.mail?.status==='MX_PRESENT'){points+=20;reasons.push('MAIL_DOMAIN_ROUTES');}
 if(!clean(c.website,500)&&e.status==='SKIPPED'&&!e.website){points+=45;reasons.push('WEBSITE_RECORD_MISSING');return result(points>=65?'RESEARCH_PRIORITY':'RESEARCH_REVIEW',points,reasons);}
 if(e.status!=='VERIFIED'||e.reachable!==true||!Number.isInteger(e.httpStatus)||e.httpStatus<200||e.httpStatus>=300)return result('RESEARCH_REVIEW',points,[...reasons,'WEBSITE_EVIDENCE_REVIEW']);
 if(e.signals?.hasBookingPath===false){points+=15;reasons.push('BOOKING_SIGNAL_NOT_FOUND');}
 if(e.slowSite===true){points+=10;reasons.push('OBSERVED_SLOW_RESPONSE');}
 if(typeof e.signals?.finalUrl==='string'&&/^http:\/\//i.test(e.signals.finalUrl)){points+=10;reasons.push('OBSERVED_HTTP_RESPONSE');}
 return result(points>=40?'RESEARCH_REVIEW':'LOW_PRIORITY',points,reasons);
}
function rank(customers,tenant,{limit=50,now=Date.now()}={}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Number.isSafeInteger(limit)||limit<1||limit>100||!Array.isArray(customers)||!Number.isFinite(now))throw Error('INVALID_OPPORTUNITY_SCOPE');
 // Index tenant identities before scoring so a duplicate outside the displayed
 // scan window cannot make a conflicting record look authoritative.
 const identities=new Map();
 for(const c of customers){if(Number(c?.tenantId)!==tenant)continue;const id=clean(c.id,120);identities.set(id,(identities.get(id)||0)+1);}
 const rows=[];let scanned=0,truncated=false,identityHolds=0;for(const c of customers){
  if(Number(c?.tenantId)!==tenant)continue;if(scanned>=5000){truncated=true;break;}scanned++;
  const id=clean(c.id,120);
  if(!id||identities.get(id)!==1||(c.tenant_id!=null&&Number(c.tenant_id)!==tenant)){identityHolds++;continue;}
  const e=c.leadIntelligence?.enrichment,r=score(c,e,now);
  if(!['RESEARCH_PRIORITY','RESEARCH_REVIEW'].includes(r.tier))continue;
  rows.push({leadId:String(c.id),checkedAt:e.checkedAt,...r});
 }
 rows.sort((a,b)=>Number(b.tier==='RESEARCH_PRIORITY')-Number(a.tier==='RESEARCH_PRIORITY')||b.score-a.score||a.leadId.localeCompare(b.leadId));
 return {items:rows.slice(0,limit),eligible:rows.length,scanned,truncated,identityHolds,readOnly:true,dispatchAuthorized:false};
}
module.exports={binding,score,rank};
