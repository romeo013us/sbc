'use strict';
const crypto=require('node:crypto');
const VERSION='1.0.0';
const WEEKLY_CAP_USD=100;
const CATEGORIES=Object.freeze(['model','search','enrichment','voice','telephony','transcription','other']);
const round=n=>Number(n.toFixed(8));
function fail(message,code){return Object.assign(new Error(message),{code});}
function normalizeMoney(value){
 if(typeof value!=='number'||!Number.isFinite(value))throw new TypeError('cost must be finite');
 if(value<0)throw new RangeError('cost must be non-negative');
 if(Math.round(value*1e8)!==value*1e8)throw new RangeError('cost precision is limited to 8 decimal places');
 return round(value);
}
function getUtcWeekStart(value){
 const d=new Date(value);if(!value||!Number.isFinite(d.getTime()))throw new TypeError('valid timestamp required');
 const day=d.getUTCDay(),delta=(day+6)%7;d.setUTCDate(d.getUTCDate()-delta);d.setUTCHours(0,0,0,0);return d.toISOString().slice(0,10);
}
function validateReservation(input){
 if(!input||typeof input!=='object')throw new TypeError('reservation input is required');
 for(const k of ['idempotencyKey','provider','category'])if(typeof input[k]!=='string'||!input[k].trim())throw new TypeError(k+' is required');
 if(input.idempotencyKey.length>190||input.provider.length>80)throw new TypeError('reservation key or provider is too long');
 if(!CATEGORIES.includes(input.category))throw new TypeError('unsupported spend category');
 const maxChargeUsd=normalizeMoney(input.maxChargeUsd);
 if(maxChargeUsd<=0)throw new RangeError('maximum charge must be greater than zero');
 const createdAt=new Date(input.now||Date.now());if(!Number.isFinite(createdAt.getTime()))throw new TypeError('valid reservation timestamp required');
 if(input.tenantId!==undefined&&(typeof input.tenantId!=='string'||!input.tenantId.trim()||input.tenantId.length>64))throw new TypeError('tenantId must be a non-empty string of at most 64 characters');
 return {idempotencyKey:input.idempotencyKey.trim(),provider:input.provider.trim(),category:input.category,maxChargeUsd,createdAt:createdAt.toISOString(),weekStart:getUtcWeekStart(createdAt),...(input.tenantId?{tenantId:input.tenantId.trim()}:{})};
}
function sameReservation(a,b){return a.provider===b.provider&&a.category===b.category&&a.maxChargeUsd===b.maxChargeUsd&&a.weekStart===b.weekStart;}
function normalizeSignedMoney(value){
 if(typeof value!=='number'||!Number.isFinite(value))throw new TypeError('adjustment amount must be finite');
 if(Math.abs(value)>0&&Math.round(Math.abs(value)*1e8)!==Math.abs(value)*1e8)throw new RangeError('adjustment precision is limited to 8 decimal places');
 return Number(value.toFixed(8));
}
function sameAdjustment(a,b){return a.provider===b.provider&&a.category===b.category&&a.weekStart===b.weekStart&&a.amountUsd===b.amountUsd&&a.reason===b.reason&&a.sourceReference===b.sourceReference;}
function createSpendLedger({repository,weeklyCapUsd=WEEKLY_CAP_USD,authorizeAdjustment}={}){
 const cap=normalizeMoney(weeklyCapUsd);
 async function requireRepository(){if(!repository||typeof repository.transaction!=='function'||typeof repository.getWeek!=='function')throw fail('Durable spend ledger repository unavailable','SBC_AI_LEDGER_UNAVAILABLE');}
 async function reserve(input){
  await requireRepository();const data=validateReservation(input);let existing;
  try{
   return await repository.transaction(async tx=>{
    const week=await tx.lockWeek(data.weekStart);
    existing=await tx.getReservationByIdempotency(data.idempotencyKey);
    if(existing){if(!sameReservation(existing,data))throw fail('Idempotency key reused with different reservation terms','SBC_AI_IDEMPOTENCY_CONFLICT');const boundTenant=await tx.getReservationTenantId?.(existing.id);if((boundTenant||null)!==(data.tenantId||null))throw fail('Reservation tenant binding does not match','SBC_AI_TENANT_BINDING_CONFLICT');if(existing.status==='reserved')return existing;throw fail('Idempotency key already consumed','SBC_AI_IDEMPOTENCY_CONFLICT');}
    if(week.frozen)throw fail('Weekly spend ledger is frozen; owner review required','SBC_AI_BUDGET_FROZEN');
    const committed=normalizeMoney(week.committedUsd||0),reserved=normalizeMoney(week.reservedUsd||0);
    if(round(committed+reserved+data.maxChargeUsd)>cap)throw fail('Weekly AI spend cap would be exceeded','SBC_AI_BUDGET_EXCEEDED');
    const reservation={id:crypto.randomUUID(),...data,status:'reserved',createdAt:data.createdAt,actualCostUsd:null,providerEventId:null};
    await tx.insertReservation(reservation);return reservation;
   });
  }catch(e){
   if(e?.code==='ER_DUP_ENTRY') {
    const found=await repository.getReservationByIdempotency?.(data.idempotencyKey);
    if(found&&sameReservation(found,data)&&found.status==='reserved'){const boundTenant=await repository.getReservationTenantId?.(found.id);if((boundTenant||null)===(data.tenantId||null))return found;throw fail('Reservation tenant binding does not match','SBC_AI_TENANT_BINDING_CONFLICT');}
    if(found)throw fail('Idempotency key reused with different reservation terms','SBC_AI_IDEMPOTENCY_CONFLICT');
   }
   throw e;
  }
 }
 async function commitUsage(input){
  await requireRepository();
  if(!input||typeof input.reservationId!=='string'||!input.reservationId)throw new TypeError('reservationId is required');
  if(typeof input.providerEventId!=='string'||!input.providerEventId)throw new TypeError('providerEventId is required');
  const actual=normalizeMoney(input.actualCostUsd),now=new Date(input.now||Date.now());if(!Number.isFinite(now.getTime()))throw new TypeError('valid usage timestamp required');
  const outcome=await repository.transaction(async tx=>{
   let reservation=await tx.getReservation(input.reservationId);if(!reservation)throw fail('Reservation not found','SBC_AI_RESERVATION_NOT_FOUND');
   const week=await tx.lockWeek(reservation.weekStart);
   reservation=await tx.getReservation(input.reservationId);
   const eventKey=crypto.createHash('sha256').update(reservation.provider+'|'+input.providerEventId).digest('hex');
   const prior=await tx.getUsageEvent(eventKey);
   if(prior){if(prior.actualCostUsd!==actual||prior.reservationId!==reservation.id)throw fail('Provider event replay conflicts with recorded usage','SBC_AI_IDEMPOTENCY_CONFLICT');return {event:prior};}
   if(reservation.status!=='reserved')throw fail('Reservation is not open','SBC_AI_RESERVATION_NOT_OPEN');
   if(input.providerEventId.length>190)throw new TypeError('providerEventId is too long');
   const overrun=actual>reservation.maxChargeUsd;
   const event={id:crypto.randomUUID(),idempotencyKey:eventKey,provider:reservation.provider,category:reservation.category,weekStart:reservation.weekStart,reservationId:reservation.id,providerEventId:input.providerEventId,actualCostUsd:actual,occurredAt:now.toISOString(),status:'committed'};
   await tx.insertUsageEvent(event);
   await tx.applyUsageToWeek(reservation.weekStart,reservation.maxChargeUsd,actual);
   await tx.updateReservation(reservation.id,{status:'committed',actualCostUsd:actual,providerEventId:input.providerEventId,completedAt:now.toISOString()});
   if(overrun)await tx.markWeekFrozen(reservation.weekStart);
   return {event,overrun};
  });
  if(outcome.overrun)throw Object.assign(fail('Actual provider charge exceeded its reserved maximum; charge was recorded and weekly spend ledger frozen','SBC_AI_RESERVATION_OVERRUN'),{usageEvent:outcome.event});
  return outcome.event;
 }
 async function release(input){
  await requireRepository();if(!input||typeof input.reservationId!=='string'||!input.reservationId)throw new TypeError('reservationId is required');
  return repository.transaction(async tx=>{
   const r=await tx.getReservation(input.reservationId);if(!r)throw fail('Reservation not found','SBC_AI_RESERVATION_NOT_FOUND');
   await tx.lockWeek(r.weekStart);
   const current=await tx.getReservation(input.reservationId);
   if(current.status!=='reserved')throw fail('Reservation is not open','SBC_AI_RESERVATION_NOT_OPEN');
   await tx.releaseWeekReservation(current.weekStart,current.maxChargeUsd);
   await tx.updateReservation(current.id,{status:'released',releaseReason:String(input.reason||'not_provided').slice(0,190),completedAt:new Date().toISOString()});
   return {id:current.id,status:'released'};
  });
 }
 async function freezeReservation(input){
  await requireRepository();if(!input||typeof input.reservationId!=='string'||!input.reservationId)throw new TypeError('reservationId is required');
  return repository.transaction(async tx=>{
   const r=await tx.getReservation(input.reservationId);if(!r)throw fail('Reservation not found','SBC_AI_RESERVATION_NOT_FOUND');
   await tx.lockWeek(r.weekStart);await tx.markWeekFrozen(r.weekStart);
   return {id:r.id,status:r.status,frozen:true,reason:String(input.reason||'ambiguous_provider_outcome').slice(0,190)};
  });
 }
 async function recordAdjustment(input){
  await requireRepository();
  if(typeof authorizeAdjustment!=='function')throw fail('Owner approval is required to record spend adjustments','SBC_AI_ADJUSTMENT_NOT_AUTHORIZED');
  if(!input||typeof input!=='object')throw new TypeError('adjustment input is required');
  for(const k of ['idempotencyKey','provider','category','weekStart','reason','sourceReference'])if(typeof input[k]!=='string'||!input[k].trim())throw new TypeError(k+' is required');
  if(!CATEGORIES.includes(input.category))throw new TypeError('unsupported spend category');
  const weekStart=input.weekStart.trim();
  if(getUtcWeekStart(weekStart+'T00:00:00Z')!==weekStart)throw new TypeError('weekStart must be a Monday UTC week start');
  const amountUsd=normalizeSignedMoney(input.amountUsd);if(amountUsd===0)throw new RangeError('adjustment amount must be non-zero');
  if(input.idempotencyKey.length>190||input.provider.length>80||input.reason.length>190||input.sourceReference.length>190)throw new TypeError('adjustment metadata is too long');
  const createdAt=new Date(input.now||Date.now());if(!Number.isFinite(createdAt.getTime()))throw new TypeError('valid adjustment timestamp required');
  const data={idempotencyKey:input.idempotencyKey.trim(),provider:input.provider.trim(),category:input.category,weekStart,amountUsd,reason:input.reason.trim(),sourceReference:input.sourceReference.trim(),createdAt:createdAt.toISOString()};
  const approval=await authorizeAdjustment(Object.freeze({...data}));
  if(!approval||approval.authorized!==true||typeof approval.actorId!=='string'||!approval.actorId||typeof approval.approvalId!=='string'||!approval.approvalId)throw fail('Owner approval is required to record spend adjustments','SBC_AI_ADJUSTMENT_NOT_AUTHORIZED');
  const outcome=await repository.transaction(async tx=>{
   const week=await tx.lockWeek(data.weekStart);
   const prior=await tx.getAdjustmentByIdempotency(data.idempotencyKey);
   if(prior){if(!sameAdjustment(prior,data))throw fail('Adjustment idempotency key reused with different terms','SBC_AI_IDEMPOTENCY_CONFLICT');return prior;}
   const committed=normalizeMoney(week.committedUsd||0),reserved=normalizeMoney(week.reservedUsd||0);
   if(round(committed+amountUsd)<0)throw fail('Refund exceeds committed provider spend for the selected week','SBC_AI_ADJUSTMENT_EXCEEDS_COMMITTED');
   const adjustment={id:crypto.randomUUID(),...data,actorId:approval.actorId,approvalId:approval.approvalId,status:'recorded'};
   await tx.insertAdjustment(adjustment);
   await tx.applyAdjustmentToWeek(data.weekStart,amountUsd);
   if(round(committed+amountUsd+reserved)>cap)await tx.markWeekFrozen(data.weekStart);
   return adjustment;
  });
  return outcome;
 }
 async function getWeek(value){
  await requireRepository();const weekStart=getUtcWeekStart(value),row=await repository.getWeek(weekStart);
  const committed=normalizeMoney(row.committedUsd||0),reserved=normalizeMoney(row.reservedUsd||0);
  return Object.freeze({...row,weekStart,committedUsd:committed,reservedUsd:reserved,weeklyCapUsd:cap,availableUsd:round(Math.max(0,cap-committed-reserved)),frozen:row.frozen===true,categories:Object.freeze({...row.categories})});
 }
 return Object.freeze({version:VERSION,weeklyCapUsd:cap,reserve,commitUsage,release,freezeReservation,recordAdjustment,getWeek});
}
module.exports=Object.freeze({VERSION,WEEKLY_CAP_USD,CATEGORIES,normalizeMoney,normalizeSignedMoney,getUtcWeekStart,validateReservation,createSpendLedger});
