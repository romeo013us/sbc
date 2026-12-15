'use strict';
/* SBC Sales Command V1 — pure compensation math, no transfers, no fulfillment.
 * Rates are PROPOSED TERMS until an owner records each worker's signed agreement.
 * Revenue means verified, owner-reconciled collected sales, net of refunds.
 */
const TIERS=Object.freeze({
 standard:Object.freeze({hourlyCents:500,quotaCents:260000,commissionBps:1000}),
 senior:Object.freeze({hourlyCents:600,quotaCents:433300,commissionBps:1500}),
 // Versioned contract keys are stored in the existing immutable monthly terms and statement tier fields.
 standard_v2:Object.freeze({hourlyCents:500,quotaCents:216700,commissionBps:900}),
 senior_v2:Object.freeze({hourlyCents:600,quotaCents:433300,commissionBps:1200}),
 // Explicit new signed agreements only; never rewrite legacy monthly terms.
 standard_hold_v1:Object.freeze({hourlyCents:500,quotaCents:216700,commissionBps:900}),
 senior_hold_v1:Object.freeze({hourlyCents:600,quotaCents:433300,commissionBps:1200})
});
const TEAM_DAILY_TARGET_CENTS=60000;
const TEAM_MONTHLY_TARGET_CENTS=1300000;
const VALID_ID=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/;
function id(v){const x=String(v??'');if(!VALID_ID.test(x))throw Error('INVALID_SALES_IDENTIFIER');return x;}
function tenant(v){const n=Number(v);if(!Number.isSafeInteger(n)||n<1)throw Error('SALES_TENANT_REQUIRED');return n;}
function monthKey(v){
 const m=String(v??'');
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(m))throw Error('INVALID_SALES_MONTH');
 return m;
}
const monthFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit'});
function miamiMonth(date){
 const d=new Date(date);
 if(!Number.isFinite(d.getTime()))throw Error('INVALID_CAPTURE_TIMESTAMP');
 const parts=monthFormatter.formatToParts(d);
 return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;
}
function amount(v,name='INVALID_CREDIT_AMOUNT'){
 if(!Number.isSafeInteger(v)||v<0||v>100000000000)throw Error(name);
 return v;
}
function credit(input,{tenantId,managerId}={}){
 const c=input||{};
 if(tenant(c.tenantId)!==tenant(tenantId))throw Error('CREDIT_TENANT_MISMATCH');
 if(id(c.managerId)!==id(managerId))throw Error('CREDIT_MANAGER_MISMATCH');
 if(c.proofVerified!==true)throw Error('CAPTURE_PROOF_REQUIRED');
 if(c.ownerAttested!==true)throw Error('OWNER_COST_ATTESTATION_REQUIRED');
 if(!['NEW_CUSTOMER','ACTIVE_UPSELL','MANUALLY_SOLD_RENEWAL'].includes(c.source))
  throw Error('CREDIT_SOURCE_INVALID');
 const gross=amount(c.grossCents),refund=amount(c.refundCents??0),
       direct=amount(c.directCostCents),labor=amount(c.laborCents??0),
       fees=amount(c.processingCents??0);
 if(gross<=0||refund>gross)throw Error('INVALID_CREDIT_AMOUNT');
 const grossNet=gross-refund;
 return {orderId:id(c.orderId),managerId:id(c.managerId),tenantId:tenant(c.tenantId),
   capturedAt:String(c.capturedAt),source:c.source,grossCents:grossNet,
   directCostCents:direct,laborCents:labor,processingCents:fees,
   refundCents:refund,profitCents:grossNet-direct-labor-fees};
}
function statement({tenantId,managerId,month,tier,credits=[]}={}){
 const t=tenant(tenantId),m=id(managerId),period=monthKey(month);
 if(!Object.hasOwn(TIERS,tier))throw Error('INVALID_COMPENSATION_TIER');
 if(!Array.isArray(credits)||credits.length>10000)throw Error('SALES_CREDIT_SNAPSHOT_INVALID');
 const found=new Set(),included=[];
 for(const raw of credits){
  const c=credit(raw,{tenantId:t,managerId:m});
  if(found.has(c.orderId))throw Error('DUPLICATE_SALES_CREDIT');
  found.add(c.orderId);
  if(miamiMonth(c.capturedAt)===period)included.push(c);
 }
 const revenueCents=included.reduce((v,c)=>v+c.grossCents,0);
 const profitCents=included.reduce((v,c)=>v+c.profitCents,0);
 if(!Number.isSafeInteger(revenueCents)||!Number.isSafeInteger(profitCents))throw Error('SALES_TOTAL_OVERFLOW');
 const config=TIERS[tier],eligible=revenueCents>=config.quotaCents;
 const commissionCents=eligible?Math.round(Math.max(0,profitCents)*config.commissionBps/10000):0;
 return {tenantId:t,managerId:m,month:period,tier,
  quotaCents:config.quotaCents,commissionBps:config.commissionBps,
  hourlyCents:config.hourlyCents,orderCount:included.length,revenueCents,profitCents,
  goalAttainmentPercent:Math.round(revenueCents/config.quotaCents*10000)/100,
  eligible,commissionCents,commissionStatus:eligible?'ELIGIBLE_PENDING_OWNER_REVIEW':'BELOW_QUOTA',
  paymentInitiated:false,ownerApprovalRequired:true,proof:'OWNER_RECONCILED_SBC_RECORDED_SQUARE_CAPTURE; NOT BANK_SETTLEMENT'};
}
// Reporting only: trailing days are NOT a payable commission cycle.
const dayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
function miamiDay(value){
 const d=new Date(value);
 if(!Number.isFinite(d.getTime()))throw Error('INVALID_CAPTURE_TIMESTAMP');
 const p=dayFormatter.formatToParts(d);
 return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');
}
function shiftDay(day,offset){
 const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+offset);
 return d.toISOString().slice(0,10);
}
// Coaching thresholds, not additional compensation gates or a cap.
const WEEK_MINIMUMS=Object.freeze({standard_v2:50000,senior_v2:100000,standard_hold_v1:50000,senior_hold_v1:100000});
function goalsFor(tier,revenueCents){
 const minimumCents=Object.hasOwn(WEEK_MINIMUMS,tier)?WEEK_MINIMUMS[tier]:null;
 if(minimumCents===null)return null;
 const growthCents=tier==='standard_hold_v1'?75000:minimumCents*2,exceptionalCents=minimumCents*3;
 return {minimumCents,growthCents,exceptionalCents,
  attainmentPercent:Math.round(revenueCents/minimumCents*10000)/100,
  band:revenueCents>=exceptionalCents?'EXCEPTIONAL':revenueCents>=growthCents?'GROWTH':revenueCents>=minimumCents?'MINIMUM_MET':'BELOW_MINIMUM',
  remainingMinimumCents:Math.max(0,minimumCents-revenueCents),remainingGrowthCents:Math.max(0,growthCents-revenueCents),
  remainingExceptionalCents:Math.max(0,exceptionalCents-revenueCents),
  commissionCapCents:null,additionalCommissionGate:false};
}
function earningsProgress({tenantId,managerId,tier,credits=[],asOf=Date.now()}={}){
 const t=tenant(tenantId),m=id(managerId),now=new Date(asOf).getTime();
 if(!Number.isFinite(now))throw Error('INVALID_CAPTURE_TIMESTAMP');
 if(tier!==null&&tier!==undefined&&!Object.hasOwn(TIERS,tier))throw Error('INVALID_COMPENSATION_TIER');
 if(!Array.isArray(credits)||credits.length>10000)throw Error('SALES_CREDIT_SNAPSHOT_INVALID');
 const throughDay=miamiDay(now),rollingStart=shiftDay(throughDay,-29);
 const weekStart=shiftDay(throughDay,-((new Date(throughDay+'T00:00:00Z').getUTCDay()+6)%7));
 const seen=new Set();let weekRevenueCents=0,rollingRevenueCents=0;
 for(const raw of credits){
  const c=credit(raw,{tenantId:t,managerId:m});
  if(seen.has(c.orderId))throw Error('DUPLICATE_SALES_CREDIT');
  seen.add(c.orderId);
  const day=miamiDay(c.capturedAt);
  if(Date.parse(c.capturedAt)>now)continue;
  if(day>=rollingStart&&day<=throughDay)rollingRevenueCents+=c.grossCents;
  if(day>=weekStart&&day<=throughDay)weekRevenueCents+=c.grossCents;
 }
 if(![weekRevenueCents,rollingRevenueCents].every(Number.isSafeInteger))throw Error('SALES_TOTAL_OVERFLOW');
 const goals=goalsFor(tier,weekRevenueCents),weekMinimumCents=goals?.minimumCents??null;
 return {weekStart,rollingStart,throughDay,weekRevenueCents,rollingRevenueCents,weekMinimumCents,
  weekMinimumMet:weekMinimumCents===null?null:weekRevenueCents>=weekMinimumCents,goals,
  payoutCycle:'CALENDAR_MONTH',paymentInitiated:false,ledgerCompletenessVerified:false,
  basis:'RECORDED_OWNER_RECONCILED_NET_SALES',timezone:'America/New_York'};
}
// Proposed V3 cycle simulation. Does not sign terms, freeze a statement,
// verify completion, allocate credits, authorize payment or supersede V1/V2.
function validDay(v){
 if(typeof v!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(v))throw Error('INVALID_CYCLE_DATE');
 const d=new Date(v+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)throw Error('INVALID_CYCLE_DATE');
 return v;
}
// Largest remainder distribution of the *aggregate* conditional estimate.
 // Loss-making orders reduce the aggregate before allocation; estimates are never payable balances.
function estimateLines(included,total){
 const positive=included.reduce((sum,c)=>sum+BigInt(Math.max(0,c.profitCents)),0n);
 const lines=included.map(c=>{
  const numerator=BigInt(Math.max(0,c.profitCents))*BigInt(total);
  return {orderId:c.orderId,capturedAt:c.capturedAt,source:c.source,revenueCents:c.grossCents,
   profitCents:c.profitCents,conditionalCommissionCents:positive?Number(numerator/positive):0,
   remainder:positive?numerator%positive:0n,payableCommissionCents:null};
 });
 const rank=lines.slice().sort((a,b)=>a.remainder>b.remainder?-1:a.remainder<b.remainder?1:a.orderId<b.orderId?-1:a.orderId>b.orderId?1:0);
 const leftover=total-lines.reduce((sum,l)=>sum+l.conditionalCommissionCents,0);
 if(leftover<0||leftover>rank.length)throw Error('COMMISSION_ALLOCATION_MISMATCH');
 for(let i=0;i<leftover;i++)rank[i].conditionalCommissionCents++;
 return lines.sort((a,b)=>a.orderId<b.orderId?-1:a.orderId>b.orderId?1:0).map(({remainder,...line})=>line);
}
function previewCycle({tenantId,managerId,tier,startDay,excludedDays=[],credits=[],asOf=Date.now()}={}){
 const t=tenant(tenantId),m=id(managerId),start=validDay(startDay);
 if(!Object.hasOwn(WEEK_MINIMUMS,tier))throw Error('INVALID_COMPENSATION_TIER');
 const now=new Date(asOf).getTime(),throughDay=miamiDay(now),endDay=shiftDay(start,29);
 if(!Array.isArray(excludedDays)||excludedDays.length>30)throw Error('INVALID_EXCLUDED_DAY');
 const weekday=d=>{const n=new Date(d+'T00:00:00Z').getUTCDay();return n>=1&&n<=5;};
 const excluded=new Set();
 for(const day of excludedDays){
  validDay(day);
  if(day<start||day>endDay||!weekday(day)||excluded.has(day))throw Error('INVALID_EXCLUDED_DAY');
  excluded.add(day);
 }
 let sellingDays=0,elapsedSellingDays=0;
 for(let i=0;i<30;i++){
  const d=shiftDay(start,i);
  if(weekday(d)&&!excluded.has(d)){sellingDays++;if(d<=throughDay)elapsedSellingDays++;}
 }
 if(!sellingDays)throw Error('INVALID_SELLING_DAY_COUNT');
 if(!Array.isArray(credits)||credits.length>10000)throw Error('SALES_CREDIT_SNAPSHOT_INVALID');
 const seen=new Set(),included=[];let revenueCents=0,profitCents=0,orderCount=0;
 for(const raw of credits){
  const c=credit(raw,{tenantId:t,managerId:m});
  if(seen.has(c.orderId))throw Error('DUPLICATE_SALES_CREDIT');
  seen.add(c.orderId);
  const day=miamiDay(c.capturedAt);
  if(day<start||day>endDay||Date.parse(c.capturedAt)>now)continue;
  revenueCents+=c.grossCents;profitCents+=c.profitCents;orderCount++;included.push(c);
 }
 if(![revenueCents,profitCents].every(Number.isSafeInteger))throw Error('SALES_TOTAL_OVERFLOW');
 const minimumCents=WEEK_MINIMUMS[tier]/5*sellingDays,minimumMet=revenueCents>=minimumCents;
 const commissionBps=TIERS[tier].commissionBps;
 const conditionalCommissionCents=minimumMet?Number((BigInt(Math.max(0,profitCents))*BigInt(commissionBps)+5000n)/10000n):0;
 if(!Number.isSafeInteger(conditionalCommissionCents))throw Error('SALES_TOTAL_OVERFLOW');
 return {tenantId:t,managerId:m,tier,startDay:start,endDay,throughDay,sellingDays,elapsedSellingDays,
  remainingSellingDays:sellingDays-elapsedSellingDays,minimumCents,growthCents:minimumCents*2,exceptionalCents:minimumCents*3,
  revenueCents,profitCents,orderCount,minimumMet,commissionBps,conditionalCommissionCents,
  lines:estimateLines(included,conditionalCommissionCents),
  cycleEnded:throughDay>endDay,remainingMinimumCents:Math.max(0,minimumCents-revenueCents),
  payableCommissionCents:null,fulfillmentVerified:false,signedTermsVerified:false,
  ledgerCompletenessVerified:false,simulationOnly:true,paymentInitiated:false,
  timezone:'America/New_York'};
}
// Read-only disclosure of the recorded policy version; no actual company costs.
function signedTermsSummary(tier){
 if(tier==null)return null;
 if(!Object.hasOwn(TIERS,tier))throw Error('INVALID_COMPENSATION_TIER');
 const t=TIERS[tier];
 return {tier,hourlyCents:t.hourlyCents,weeklyMinimumCents:WEEK_MINIMUMS[tier]??null,monthlyQuotaCents:t.quotaCents,commissionBps:t.commissionBps,commissionBasis:'ELIGIBLE_GROSS_PROFIT',monthlyQuotaRequired:true,holdDays:tier.endsWith('_hold_v1')?30:null,payoutCycle:'CALENDAR_MONTH',paymentInitiated:false};
}
module.exports={signedTermsSummary,TIERS,TEAM_DAILY_TARGET_CENTS,TEAM_MONTHLY_TARGET_CENTS,tenant,id,monthKey,miamiMonth,amount,credit,statement,earningsProgress,previewCycle};
