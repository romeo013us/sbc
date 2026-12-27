'use strict';
async function executeWithSpendLedger(input){
 if(!input||typeof input!=='object'||!input.ledger||typeof input.ledger.reserve!=='function'||typeof input.ledger.commitUsage!=='function'||typeof input.ledger.release!=='function'||typeof input.ledger.freezeReservation!=='function')throw new TypeError('shared spend ledger with freezeReservation is required');
 if(!input.provider||typeof input.provider.execute!=='function')throw new TypeError('provider.execute is required');
 if(typeof input.idempotencyKey!=='string'||!input.idempotencyKey)throw new TypeError('idempotencyKey is required');
 for(const k of ['providerName','category'])if(typeof input[k]!=='string'||!input[k])throw new TypeError(k+' is required');
 if(typeof input.maxChargeUsd!=='number'||!Number.isFinite(input.maxChargeUsd)||input.maxChargeUsd<=0)throw new TypeError('maxChargeUsd must be greater than zero');
 const reservation=await input.ledger.reserve({idempotencyKey:input.idempotencyKey,provider:input.providerName,category:input.category,maxChargeUsd:input.maxChargeUsd,now:input.now});
 try{
  const result=await input.provider.execute(input.request);
  if(!result||typeof result!=='object'||typeof result.actualCostUsd!=='number'||!Number.isFinite(result.actualCostUsd)||result.actualCostUsd<0)throw new TypeError('provider result must include finite non-negative actualCostUsd');
  if(typeof result.providerEventId!=='string'||!result.providerEventId)throw new TypeError('provider result must include providerEventId');
  const usageEvent=await input.ledger.commitUsage({reservationId:reservation.id,providerEventId:result.providerEventId,actualCostUsd:result.actualCostUsd,now:input.now});
  return Object.freeze({output:result.output,usage:Object.freeze({provider:input.providerName,category:input.category,reservationId:reservation.id,providerEventId:result.providerEventId,actualCostUsd:result.actualCostUsd,maxChargeUsd:input.maxChargeUsd,authorized:true,usageEventId:usageEvent.id||null})});
 }catch(error){
  if(error?.code!=='SBC_AI_RESERVATION_OVERRUN'){
   if(error?.definitelyNotCharged===true){
    try{await input.ledger.release({reservationId:reservation.id,reason:'provider_confirmed_not_charged'});}
    catch(releaseError){error.releaseErrorCode=releaseError?.code||'RELEASE_FAILED';}
   }else{
    try{await input.ledger.freezeReservation?.({reservationId:reservation.id,reason:'ambiguous_provider_outcome_requires_reconciliation'});}
    catch(freezeError){error.freezeErrorCode=freezeError?.code||'FREEZE_FAILED';}
    error.reconciliationRequired=true;
   }
  }
  throw error;
 }
}
module.exports=Object.freeze({executeWithSpendLedger});
