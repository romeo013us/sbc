'use strict';
const VERSION='1.0.0';
const DEFAULT_FRESHNESS_DAYS=90;
const INDUSTRY_QUESTIONS=Object.freeze({
 construction:['How do customers currently find you—referrals, Google, social media, or another channel?','Do you need more quote requests, better project galleries, or a simpler way to capture inquiries?','How do you follow up when someone requests an estimate?'],
 restaurant:['How do customers discover your menu, hours, and location today?','Are online orders, reservations, or catering inquiries important to growth?','Who updates your online information when hours or menus change?'],
 'barber-salon':['How do new clients find you and book appointments?','Would online booking, service information, or client re-engagement make a meaningful difference?','How do you currently manage cancellations and repeat visits?'],
 cleaning:['Are most new customers residential, commercial, or both?','How do customers request estimates and understand your service areas?','What is your current process for following up on inquiries?'],
 'real-estate':['How do prospects discover your listings and contact your team?','Do you need better lead capture, agent profiles, or listing presentation?','How do you track and respond to incoming inquiries?']
});
function normalizeProspect(input){
 if(!input||typeof input!=='object'||typeof input.businessName!=='string'||!input.businessName.trim())throw new TypeError('businessName is required');
 return Object.freeze({
  businessName:input.businessName.trim(),
  location:typeof input.location==='string'&&input.location.trim()?input.location.trim():null,
  website:normalizeOptionalUrl(input.website),
  industry:typeof input.industry==='string'&&input.industry.trim()?input.industry.trim().toLowerCase():null,
  profileUrls:Object.freeze((Array.isArray(input.profileUrls)?input.profileUrls:[]).map(validatePublicUrl))
 });
}
function normalizeOptionalUrl(value){return value?validatePublicUrl(value):null;}
function validatePublicUrl(value){
 if(typeof value!=='string')throw new TypeError('source URL must be a string');
 let u;try{u=new URL(value);}catch{throw new TypeError('source URL must be a valid public http(s) URL');}
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||!u.hostname||u.hostname==='localhost'||u.hostname.endsWith('.localhost')||u.hostname==='127.0.0.1'||u.hostname==='::1'||/^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(u.hostname))throw new TypeError('source URL must be a valid public http(s) URL');
 return u.toString();
}
function normalizeDate(value){
 const date=new Date(value);
 if(!value||!Number.isFinite(date.getTime()))return null;
 return date.toISOString();
}
function buildResearchBrief(input){
 if(!input||typeof input!=='object')throw new TypeError('research input is required');
 const prospect=normalizeProspect(input.prospect);
 const now=normalizeDate(input.now||new Date().toISOString());
 if(!now)throw new TypeError('now must be a valid date');
 const freshnessDays=Number.isFinite(input.freshnessDays)&&input.freshnessDays>=0?input.freshnessDays:DEFAULT_FRESHNESS_DAYS;
 const verified=[],excluded=[],groups=new Map();
 for(const raw of Array.isArray(input.observations)?input.observations:[]){
  if(!raw||typeof raw.claim!=='string'||!raw.claim.trim()){excluded.push({reason:'missing_claim'});continue;}
  let sourceUrl,observedAt;
  try{sourceUrl=validatePublicUrl(raw.url);}catch{excluded.push({reason:'invalid_source_url',claim:raw.claim});continue;}
  observedAt=normalizeDate(raw.observedAt);
  if(!observedAt){excluded.push({reason:'invalid_observed_at',claim:raw.claim});continue;}
  if(new Date(observedAt)>new Date(now)){excluded.push({reason:'future_observation',claim:raw.claim});continue;}
  if((new Date(now)-new Date(observedAt))/86400000>freshnessDays){excluded.push({reason:'stale',claim:raw.claim});continue;}
  if(raw.identityMatch!=='high'){excluded.push({reason:raw.identityMatch==='ambiguous'?'ambiguous_identity':'weak_identity_match',claim:raw.claim});continue;}
  const fact={claim:raw.claim.trim(),claimKey:typeof raw.claimKey==='string'&&raw.claimKey.trim()?raw.claimKey.trim():null,sourceUrl,observedAt,sourceType:raw.sourceType||'public_web',confidence:Number.isFinite(raw.confidence)?Math.max(0,Math.min(1,raw.confidence)):0.8,identityMatch:'high'};
  if(fact.claimKey){const arr=groups.get(fact.claimKey)||[];arr.push(fact);groups.set(fact.claimKey,arr);}else verified.push(fact);
 }
 const conflicts=[];
 for(const [claimKey,facts] of groups){
  const distinct=[...new Set(facts.map(f=>f.claim))];
  if(distinct.length>1){conflicts.push({claimKey,claims:distinct,sources:facts.map(f=>({url:f.sourceUrl,observedAt:f.observedAt}))});continue;}
  verified.push(facts.sort((a,b)=>new Date(b.observedAt)-new Date(a.observedAt))[0]);
 }
 let websiteStatus='not_assessed';
 if(prospect.website)websiteStatus='provided_not_independently_checked';
 else if(input.websiteCheck&&input.websiteCheck.performed===true){
  const check=input.websiteCheck,checkedAt=normalizeDate(check.checkedAt);
  let sourceUrl=null;try{sourceUrl=validatePublicUrl(check.sourceUrl);}catch{}
  if(checkedAt&&new Date(checkedAt)<=new Date(now)&&sourceUrl&&check.identityMatch==='high'&&(new Date(now)-new Date(checkedAt))/86400000<=freshnessDays)
   websiteStatus=check.found===true?'found_in_checked_sources':'not_found_in_checked_sources';
 }
 const hypotheses=(Array.isArray(input.hypotheses)?input.hypotheses:[]).filter(h=>h&&typeof h.statement==='string'&&h.statement.trim()).map(h=>({statement:h.statement.trim(),basis:typeof h.basis==='string'?h.basis:null,evidenceStatus:'hypothesis_requires_confirmation'}));
 const industryKey=prospect.industry&&INDUSTRY_QUESTIONS[prospect.industry]?prospect.industry:null;
 const discoveryQuestions=industryKey?INDUSTRY_QUESTIONS[industryKey]:['What is the most important business outcome you want to improve over the next few months?','How do customers currently find you and decide to contact you?','Where does your current process lose the most time or opportunities?'];
 const possibleSbcFit=[];
 if(websiteStatus==='not_found_in_checked_sources')possibleSbcFit.push({offerId:'starter',reason:'A website may be worth exploring if the business wants a dedicated online presence.',requiresDiscovery:true});
 if(verified.some(f=>/google business|business profile|maps listing/i.test(f.claim)))possibleSbcFit.push({offerId:'quickstart',reason:'Business visibility may be relevant; confirm the customer’s goals and current profile ownership.',requiresDiscovery:true});
 return Object.freeze({
  version:VERSION,prospect,generatedAt:now,websiteStatus,
  verifiedFacts:Object.freeze(verified.map(Object.freeze)),
  excludedObservations:Object.freeze(excluded.map(Object.freeze)),
  conflicts:Object.freeze(conflicts.map(Object.freeze)),
  hypotheses:Object.freeze(hypotheses.map(Object.freeze)),
  discoveryQuestions:Object.freeze(discoveryQuestions),
  possibleSbcFit:Object.freeze(possibleSbcFit.map(Object.freeze)),
  recommendationStatus:'requires_customer_discovery',
  limitations:Object.freeze(['Only supplied public-source observations are evaluated; no live web search is performed by this module.','A missing website is not asserted unless a recent, identity-matched check is documented.','Research hypotheses are not customer-confirmed needs.','Possible offer fit is not a quote, checkout authorization, or promise of results.'])
 });
}
function createResearchAdapter(config={}){
 const provider=config.provider;
 const enabled=config.enabled===true&&config.approved===true&&provider&&typeof provider.search==='function';
 if(!enabled)return Object.freeze({enabled:false,provider:null,execute:undefined});
 const maxObservations=Number.isInteger(config.maxObservations)&&config.maxObservations>0?Math.min(config.maxObservations,100):25;
 const costType=config.costType==='paid'?'paid':'free';
 return Object.freeze({enabled:true,providerName:typeof config.providerName==='string'?config.providerName:'approved-provider',execute:async input=>{
  if(!input||typeof input!=='object')throw new TypeError('research input is required');
  const prospect=normalizeProspect(input.prospect);
  let reservation=null;
  if(costType==='paid'){
   if(!config.spendLedger||typeof config.spendLedger.reserve!=='function'||typeof config.spendLedger.commitUsage!=='function'||typeof config.spendLedger.release!=='function')throw new Error('paid research requires the persistent shared spend ledger');
   if(typeof input.idempotencyKey!=='string'||!input.idempotencyKey)throw new Error('paid research requires an idempotencyKey');
   if(typeof config.estimatedMaxCostUsd!=='number'||!Number.isFinite(config.estimatedMaxCostUsd)||config.estimatedMaxCostUsd<=0)throw new Error('paid provider requires estimatedMaxCostUsd');
   reservation=await config.spendLedger.reserve({idempotencyKey:input.idempotencyKey,provider:typeof config.providerName==='string'?config.providerName:'approved-provider',category:'search',maxChargeUsd:config.estimatedMaxCostUsd,now:input.now||new Date().toISOString()});
  }
  const request=Object.freeze({prospect,now:normalizeDate(input.now||new Date().toISOString()),freshnessDays:Number.isFinite(input.freshnessDays)&&input.freshnessDays>=0?input.freshnessDays:DEFAULT_FRESHNESS_DAYS});
  try{
   const result=await provider.search(request);
   if(!result||typeof result!=='object')throw new TypeError('research provider returned an invalid result');
   const actualCost=costType==='paid'?result.costUsd:0;
   if(typeof actualCost!=='number'||!Number.isFinite(actualCost)||actualCost<0)throw new TypeError('provider must return a finite non-negative actual cost');
   if(costType==='paid'){
    if(typeof result.providerEventId!=='string'||!result.providerEventId)throw new TypeError('paid provider must return providerEventId for idempotent reconciliation');
    await config.spendLedger.commitUsage({reservationId:reservation.id,providerEventId:result.providerEventId,actualCostUsd:actualCost,now:request.now});
   }
   const observations=Array.isArray(result.observations)?result.observations.slice(0,maxObservations):[];
   const hypotheses=Array.isArray(result.hypotheses)?result.hypotheses.slice(0,25):[];
   const brief=buildResearchBrief({...request,observations,hypotheses,websiteCheck:result.websiteCheck});
   const providerUsage=Object.freeze({providerName:typeof config.providerName==='string'?config.providerName:'approved-provider',costType,costUsd:actualCost,estimatedMaxCostUsd:costType==='paid'?config.estimatedMaxCostUsd:0,authorized:true,reservationId:reservation?.id||null,providerEventId:costType==='paid'?result.providerEventId:null});
   return Object.freeze({...brief,providerUsage});
  }catch(error){
   if(reservation){try{await config.spendLedger.release({reservationId:reservation.id,reason:'provider_failed_or_usage_unreconciled'});}catch(releaseError){error.releaseErrorCode=releaseError?.code||'RELEASE_FAILED';}}
   throw error;
  }
 }});
}
module.exports=Object.freeze({VERSION,DEFAULT_FRESHNESS_DAYS,normalizeProspect,buildResearchBrief,createResearchAdapter,validatePublicUrl});
