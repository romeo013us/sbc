'use strict';
const crypto=require('node:crypto');
const {MIN_MARGIN_PCT}=require('./sbc-margin-policy.cjs');
const {OWNER_THRESHOLD}=require('./v569-production-expansion.js');
const valid=n=>Number.isSafeInteger(n)&&n>=0;
class VendorPayoutLedger{
 constructor(){this.vaultBalanceCents=0;}
 async splitMargins(tx,gross,cost,policy={}){
  const fee=policy.processingFeeCents;
  const invalid=error=>({ok:false,error,payoutSubmitted:false,payoutAuthorized:false,requiresHuman:true});
  if(!valid(gross)||!valid(cost)||!gross||!cost)return invalid('PAYOUT_AMOUNT_UNVERIFIED');
  if(cost>gross)return invalid('WHOLESALE_COST_EXCEEDS_GROSS');
  if(!valid(fee)||fee>gross-cost)return invalid('PROCESSING_FEE_UNVERIFIED');
  const spread=gross-cost-fee;
  const hold=Math.max(gross,cost)>=OWNER_THRESHOLD*100?'OWNER_APPROVAL_REQUIRED':
   BigInt(spread)*100n<BigInt(gross)*BigInt(Math.round(MIN_MARGIN_PCT*100))?'MARGIN_BELOW_FLOOR':
   !tx||policy.autoPayout!==true||policy.providerConfigured!==true?'MANUAL_REVIEW':null;
  return {splitId:'SPL_'+crypto.randomBytes(6).toString('hex').toUpperCase(),transactionId:tx,
   grossCents:gross,costCents:cost,processingFeeCents:fee,netSpreadCents:spread,
   hold,payoutAuthorized:!hold,payoutSubmitted:false,requiresHuman:Boolean(hold)};
 }
}
module.exports=VendorPayoutLedger;
