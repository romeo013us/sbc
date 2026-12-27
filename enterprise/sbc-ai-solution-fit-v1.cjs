'use strict';

const { publishedPriceBook } = require('./sbc-website-checkout-offers.cjs');

const NEED_TO_OFFER=Object.freeze({
 single_page_web_presence:'starter',
 multi_page_web_presence:'website-custom',
 google_business_profile_visibility:'quickstart',
 custom_workflow_or_integration:'custom-platform'
});
const KNOWN_NEEDS=new Set([...Object.keys(NEED_TO_OFFER),'social_profile_setup']);

function recommendSbcSolutions(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input))throw new TypeError('input must be an object');
 const needs=input.confirmedNeeds===undefined?[]:input.confirmedNeeds;
 if(!Array.isArray(needs)||needs.some(item=>typeof item!=='string'||!item.trim()))throw new TypeError('confirmedNeeds must be an array of non-empty strings');
 const normalized=[...new Set(needs)];
 if(!normalized.length)return {status:'needs_discovery',recommendations:[],reason:'No customer needs have been confirmed. Ask discovery questions before suggesting a package.'};
 const unknown=normalized.filter(item=>!KNOWN_NEEDS.has(item));
 if(unknown.length)return {status:'manual_review',recommendations:[],unknownNeeds:unknown,reason:'One or more needs do not map to a verified current SBC offer.'};
 if(normalized.includes('single_page_web_presence')&&normalized.includes('multi_page_web_presence')){
  return {status:'needs_clarification',recommendations:[],reason:'Confirm whether the customer needs a single-page or multi-page website before matching an offer.'};
 }
 if(normalized.includes('social_profile_setup')&&!normalized.includes('google_business_profile_visibility')){
  return {status:'manual_review',recommendations:[],reason:'Social-profile setup alone is not mapped to a standalone offer in the current approved catalog.'};
 }
 const priceBook=new Map(publishedPriceBook().map(offer=>[offer.id,offer]));
 const offerIds=[...new Set(normalized.filter(item=>item!=='social_profile_setup').map(item=>NEED_TO_OFFER[item]))];
 const recommendations=offerIds.map(id=>{
  const offer=priceBook.get(id);
  if(!offer)throw new Error('current SBC offer missing from published price book: '+id);
  return Object.freeze({
   offerId:offer.id,name:offer.name,price:offer.price,description:offer.description,
   features:Object.freeze([...offer.features]),checkoutAction:offer.action,
   rationale:offer.action==='quote'
    ?'This need requires a separately scoped quote; do not present it as a fixed-price checkout offer.'
    :'This offer appears relevant to the customer-confirmed need. Confirm scope and terms before presenting it.',
   checkoutAuthorized:false,guaranteedOutcome:false
  });
 });
 return Object.freeze({
  status:recommendations.length?'candidate_matches_found':'manual_review',
  recommendations:Object.freeze(recommendations),
  reason:'These are discussion candidates based only on confirmed needs. They are not a final quote, checkout authorization, bundle, or guarantee.'
 });
}

module.exports={recommendSbcSolutions};
