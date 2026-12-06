'use strict';
const CALC=require('./sbc-sales-compensation-v1.cjs');
// Coaching only. Never alters signed terms or generates a payment entitlement.
const TIERS=Object.freeze([
 [50000,'Bronze',0],[75000,'Silver',1500],[100000,'Gold',3000],
 [150000,'Platinum',6000],[200000,'Diamond',10000],[300000,'Elite',15000],[500000,'Legend',25000]
].map(Object.freeze));
const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
function day(value){const d=new Date(value);if(!Number.isFinite(+d))throw Error('INVALID_CHAMPIONS_DATE');const p=fmt.formatToParts(d);return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');}
function week(d){const v=new Date(d+'T00:00:00Z');v.setUTCDate(v.getUTCDate()-((v.getUTCDay()+6)%7));return v.toISOString().slice(0,10);}
function tier(amount){return TIERS.findLast(t=>amount>=t[0])||null;}
function bonusPreview(revenueCents,availableContributionCents){
 CALC.amount(revenueCents);if(availableContributionCents!==null)CALC.amount(availableContributionCents);
 const proposedTierBonusCents=tier(revenueCents)?.[2]??0;
 return {proposedTierBonusCents,withinIllustrativeBudget:availableContributionCents!==null&&availableContributionCents>=proposedTierBonusCents,simulationOnly:true,payableBonusCents:null,paymentInitiated:false,bonusProgramActive:false};
}
function progress({tenantId,managerId,credits=[],asOf=Date.now()}={}){
 const t=CALC.tenant(tenantId),m=CALC.id(managerId),now=+new Date(asOf),weekStart=week(day(now));
 if(!Array.isArray(credits)||credits.length>10000)throw Error('SALES_CREDIT_SNAPSHOT_INVALID');
 const seen=new Set(),weeks=new Map(),days=new Map();
 for(const raw of credits){
  const c=CALC.credit(raw,{tenantId:t,managerId:m});
  if(seen.has(c.orderId))throw Error('DUPLICATE_SALES_CREDIT');seen.add(c.orderId);
  const d=day(c.capturedAt);if(Date.parse(c.capturedAt)>now||c.grossCents<=0)continue;
  const w=week(d);weeks.set(w,(weeks.get(w)||0)+c.grossCents);days.set(d,(days.get(d)||0)+c.grossCents);
 }
 const weekRevenueCents=weeks.get(weekStart)||0,previous=[...weeks].filter(([w])=>w<weekStart).map(([,v])=>v);
 if([...weeks.values(),...days.values()].some(v=>!Number.isSafeInteger(v)))throw Error('SALES_TOTAL_OVERFLOW');
 const achieved=tier(weekRevenueCents),next=TIERS.find(x=>x[0]>weekRevenueCents);
 return {weekStart,weekRevenueCents,level:achieved?.[1]??null,nextLevel:next?.[1]??null,remainingCents:next?next[0]-weekRevenueCents:0,bestCompletedWeekCents:previous.length?Math.max(...previous):null,bestRecordedDayCents:days.size?Math.max(...days.values()):null,leaderboard:null,basis:'RECORDED_OWNER_RECONCILED_NET_SALES',ledgerCompletenessVerified:false,coachingOnly:true,bonusProgramActive:false,payableBonusCents:null,paymentInitiated:false,automaticPromotion:false};
}
module.exports={TIERS,progress,bonusPreview};
