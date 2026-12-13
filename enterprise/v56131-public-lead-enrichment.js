'use strict';
const crypto=require('crypto');
const SAFE=require('./sbc-public-probe-safe.cjs');
const OPPORTUNITY=require('./sbc-revenue-opportunity-v1.cjs');
const VERSION='56.13.1';
const clean=(v,n=500)=>String(v??'').trim().slice(0,n);
function normalizeUrl(v){const s=clean(v,500);if(!s)return '';return /^https?:\/\//i.test(s)?s:`https://${s}`;}
function hasPublicBusinessEmail(email,website){
  const e=clean(email,180).toLowerCase(); const w=clean(website,500).toLowerCase();
  if(!e||!/^\S+@\S+\.\S+$/.test(e))return false;
  const domain=w.replace(/^https?:\/\//,'').split('/')[0].replace(/^www\./,'');
  const ed=e.split('@')[1]||'';
  return Boolean(domain&&ed&&ed===domain);
}
function extractSignals(html,finalUrl){
  const text=String(html||'');
  const lower=text.toLowerCase();
  const title=(text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,180);
  const emails=[...text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/ig)].map(m=>m[0].toLowerCase()).filter((v,i,a)=>a.indexOf(v)===i).slice(0,10);
  const bookingTerms=['book','booking','appointment','schedule','reserve','calendly','acuity','fresha','squareup'];
  const socialTerms=['facebook.com','instagram.com','linkedin.com','yelp.com','google.com/maps','g.page'];
  const hasBookingPath=bookingTerms.some(x=>lower.includes(x));
  const socialPresence=socialTerms.filter(x=>lower.includes(x));
  return {finalUrl,title,emails,hasBookingPath,socialPresence,htmlBytes:Buffer.byteLength(text,'utf8')};
}
async function probeWebsite(website,options={}){
  const url=normalizeUrl(website); if(!url)return {status:'SKIPPED',reason:'NO_WEBSITE'};
  const started=Date.now(),r=await SAFE.websiteEvidence(url,options),latencyMs=Date.now()-started;
  return {status:r.status,httpStatus:r.httpStatus||null,reachable:r.reachable===true,latencyMs,slow:latencyMs>=2500,signals:r.reachable?extractSignals(r.html,r.finalUrl):{}};
}
async function enrichCustomer(customer,options={}){
  const website=normalizeUrl(customer?.website); const started=new Date().toISOString(),inputBinding=OPPORTUNITY.binding(customer);
  const [result,mail]=await Promise.all([probeWebsite(website,options),SAFE.mailEvidence(customer.email,options)]);
  if(inputBinding!==OPPORTUNITY.binding(customer))return {customer,result:{status:'EVIDENCE_CHANGED_REVIEW',reachable:false}};
  const intelligence=customer.leadIntelligence&&typeof customer.leadIntelligence==='object'?customer.leadIntelligence:{};
  const enrichment={inputBinding,mail,timezone:SAFE.timezoneHint(customer.phone),source:'SBC_PUBLIC_WEB_ENRICHMENT_V56.13.1',checkedAt:started,status:result.status,website:website||'',httpStatus:result.httpStatus||null,latencyMs:result.latencyMs||null,slowSite:Boolean(result.slow),reachable:Boolean(result.reachable),signals:result.signals||{},error:result.error||''};
  const domainEmail=hasPublicBusinessEmail(customer.email,website);
  enrichment.opportunity=OPPORTUNITY.score(customer,enrichment);
  intelligence.enrichment=enrichment;
  intelligence.verifiedSignals={
    businessEmailDomainMatch:domainEmail,
    bookingPathDetected:Boolean(result.signals?.hasBookingPath),
    socialPresence:Array.isArray(result.signals?.socialPresence)?result.signals.socialPresence:[],
    websiteReachable:Boolean(result.reachable)
  };
  intelligence.enrichmentId=crypto.createHash('sha256').update(`${customer.id||''}|${website}|${started}`).digest('hex').slice(0,24);
  customer.leadIntelligence=intelligence;
  customer.enrichmentStatus=result.status;
  customer.enrichmentCheckedAt=started;
  customer.updatedAt=new Date().toISOString();
  return {customer,result};
}
module.exports={VERSION,probeWebsite,enrichCustomer,extractSignals,hasPublicBusinessEmail,normalizeUrl};
