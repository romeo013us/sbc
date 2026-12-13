'use strict';
// Research prioritization only. No contact consent, verified buyer intent, scheduling,
// public site generation, payment, or vendor authority may be derived from this score.
const {createHash}=require('node:crypto');
const SOURCE='SBC_PUBLIC_WEB_ENRICHMENT_V56.13.1';
const MAX_AGE=7*86400000;
const clean=(v,n)=>String(v??'').trim().slice(0,n);
function binding(c){return createHash('sha256').update(JSON.stringify([1,Number(c?.tenantId),clean(c?.id,120),clean(c?.website,500),clean(c?.email,320).toLowerCase(),clean(c?.phone,100)])).digest('hex');}
function score(c,e,now=Date.now()){
 const result=(tier,score=0,reasons=[])=>({version:1,tier,score,reasons,callingAuthorized:false,timezoneVerified:false,previewAuthorized:false,buyerIntentVerified:false});
 const status=clean(c?.status,80).toLowerCase(),state=clean(c?.salesQueueState,80).toLowerCase();
 if(!c||!Number.isSafeInteger(Number(c.tenantId))||Number(c.tenantId)<1||!clean(c.id,120))return result('EVIDENCE_HELD');
 if(c.doNotCall===true||c.doNotContact===true||c.optedOut===true||c.salesSuppressed===true||c.isSuppressed===true||c._recoveryProjection||['customer','lost','do not call','do not contact','dnc','closed','duplicate','not qualified','archived','deleted','quarantined','unsubscribe','opt out'].includes(status)||['retired','phone_hold','pipeline','processed','spanish_callback','callback_assigned'].includes(state))return result('SUPPRESSED',0,['ACCOUNT_RESTRICTION']);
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
module.exports={binding,score};
