'use strict';
async function executeWithSpendLedger(input){
 async function recordSettlement(ledgerState,reservationId){
  if(typeof input.telemetry?.recordSettlement!=='function')return;
  try{await input.telemetry.recordSettlement({reservationId,ledgerState,conversationId:input.telemetryContext?.conversationId??null,agentId:input.telemetryContext?.agentId??null});}
  catch(error){console.warn('[SBC_AI_FLAT_TELEMETRY] settlement record failed:',String(error?.code||error?.message||error));}
 }
 async function recordLeafUsage(result){
  if(typeof input.telemetry?.recordLeafProviderUsage!=='function')return;
  try{await input.telemetry.recordLeafProviderUsage({
   operationName:input.telemetryContext?.operationName||input.category,
   agentId:input.telemetryContext?.agentId??null,agentName:input.telemetryContext?.agentName??null,
   agentVersion:input.telemetryContext?.agentVersion??null,conversationId:input.telemetryContext?.conversationId??null,
   inputTokens:result?.usage?.inputTokens,outputTokens:result?.usage?.outputTokens
  });}catch(error){console.warn('[SBC_AI_FLAT_TELEMETRY] provider usage record failed:',String(error?.code||error?.message||error));}
 }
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
  await recordLeafUsage(result);
  const usageEvent=await input.ledger.commitUsage({reservationId:reservation.id,providerEventId:result.providerEventId,actualCostUsd:result.actualCostUsd,now:input.now});
  await recordSettlement('committed',reservation.id);
  return Object.freeze({output:result.output,usage:Object.freeze({provider:input.providerName,category:input.category,reservationId:reservation.id,providerEventId:result.providerEventId,actualCostUsd:result.actualCostUsd,maxChargeUsd:input.maxChargeUsd,authorized:true,usageEventId:usageEvent.id||null})});
 }catch(error){
  if(error?.code==='SBC_AI_RESERVATION_OVERRUN'){
   try{
    await input.ledger.freezeReservation({reservationId:reservation.id,reason:'provider_charge_exceeded_reserved_maximum'});
    await recordSettlement('frozen',reservation.id);
   }catch(freezeError){error.freezeErrorCode=freezeError?.code||'FREEZE_FAILED';}
  }else{
   if(error?.definitelyNotCharged===true){
    try{await input.ledger.release({reservationId:reservation.id,reason:'provider_confirmed_not_charged'});await recordSettlement('released',reservation.id);}
    catch(releaseError){error.releaseErrorCode=releaseError?.code||'RELEASE_FAILED';}
   }else{
    try{await input.ledger.freezeReservation?.({reservationId:reservation.id,reason:'ambiguous_provider_outcome_requires_reconciliation'});await recordSettlement('frozen',reservation.id);}
    catch(freezeError){error.freezeErrorCode=freezeError?.code||'FREEZE_FAILED';}
    error.reconciliationRequired=true;
   }
  }
  throw error;
 }
}
module.exports=Object.freeze({executeWithSpendLedger});
