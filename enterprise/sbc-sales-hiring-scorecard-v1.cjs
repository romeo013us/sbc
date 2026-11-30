'use strict';
/* SBC Sales Hiring V1. Advisory-only; no autonomous hiring, rejection or worker classification.
 * Scores are structured observations, not a predictor of legal eligibility or protected traits.
 */
const COMPENSATION=require('./sbc-sales-compensation-v1.cjs');
const RUBRIC=Object.freeze({
 verifiedClosingHistory:20,englishRoleplay:15,spanishRoleplay:20,
 objectionClosing:20,crmFluency:10,accountOwnership:10,reliability:5
});
const EVIDENCE=Object.freeze(['referenceVerified','salesEvidenceVerified','englishLive','spanishLive','closingSimulationPassed']);
function integer(v,code='INVALID_SCORE'){
 if(!Number.isSafeInteger(v)||v<0)throw Error(code);
 return v;
}
function evaluate(scores={},evidence={}){
 let total=0;
 const criteria={};
 for(const [name,max] of Object.entries(RUBRIC)){
  const score=integer(scores[name]);
  if(score>max)throw Error('INVALID_SCORE');
  criteria[name]={score,max};
  total+=score;
 }
 const missing=EVIDENCE.filter(k=>evidence[k]!==true).map(k=>({
 referenceVerified:'REFERENCES_REQUIRED',salesEvidenceVerified:'VERIFIED_SALES_RESULTS_REQUIRED',
 englishLive:'LIVE_ENGLISH_REQUIRED',spanishLive:'LIVE_SPANISH_REQUIRED',
 closingSimulationPassed:'CLOSING_SIMULATION_REQUIRED'
 })[k]);
 const passedScore=total>=85;
 const demonstratedSkills=scores.spanishRoleplay>=15&&scores.englishRoleplay>=10&&scores.objectionClosing>=15;
 return {score:total,maxScore:100,criteria,passedScore,missing,
  decision:missing.length?'HOLD_FOR_VERIFICATION':passedScore&&demonstratedSkills?'SHORTLIST':'DO_NOT_ADVANCE',
  ownerInterviewRequired:true,automaticHiring:false,
  notice:'Job-related performance criteria only; human review required. No protected traits considered.'};
}
function probation({weeklyCollectedCents=[],weeklyQuotaCents=60000,
 verifiedSales=false,attendanceReviewed=false,ownerApproval=false}={}){
 const quota=integer(weeklyQuotaCents,'INVALID_QUOTA');
 if(quota<1)throw Error('INVALID_QUOTA');
 if(!Array.isArray(weeklyCollectedCents)||weeklyCollectedCents.length!==4)
  throw Error('FOUR_WEEKS_REQUIRED');
 const amounts=weeklyCollectedCents.map(v=>integer(v,'INVALID_WEEKLY_REVENUE'));
 const metWeeks=amounts.filter(v=>v>=quota).length;
 const totalCollectedCents=amounts.reduce((a,b)=>a+b,0);
 if(!Number.isSafeInteger(totalCollectedCents))throw Error('REVENUE_OVERFLOW');
 let recommendation='OWNER_DECISION_REQUIRED';
 if(metWeeks<3)recommendation='BELOW_PERFORMANCE_GATE';
 if(!verifiedSales||!attendanceReviewed)recommendation='REVIEW_INCOMPLETE';
 return {weeklyQuotaCents:quota,weeklyCollectedCents:amounts,metWeeks,
  totalCollectedCents,recommendation,ownerApprovalRecorded:ownerApproval===true,
  automaticTermination:false,automaticPromotion:false,
  note:'Advisory production review. Owner must consider lead quality, compliance, opportunity volume, attendance and signed agreement.'};
}
function forecast({monthlyRevenueCents,productGrossMarginBps,standardManagers=0,seniorManagers=0,
 hoursPerWeek=30,weeksPerMonth=52/12,fixedOverheadCents=0}={}){
 const revenue=integer(monthlyRevenueCents,'INVALID_FORECAST_INPUT'),
 margin=integer(productGrossMarginBps,'INVALID_FORECAST_INPUT');
 const std=integer(standardManagers,'INVALID_FORECAST_INPUT'),sen=integer(seniorManagers,'INVALID_FORECAST_INPUT');
 const overhead=integer(fixedOverheadCents,'INVALID_FORECAST_INPUT');
 if(margin>10000||std+sen>100||!Number.isFinite(hoursPerWeek)||hoursPerWeek<0||hoursPerWeek>168||
 !Number.isFinite(weeksPerMonth)||weeksPerMonth<0||weeksPerMonth>5)
  throw Error('INVALID_FORECAST_INPUT');
 const grossProfit=Math.round(revenue*margin/10000);
 const standard=COMPENSATION.TIERS.standard_v2,senior=COMPENSATION.TIERS.senior_v2;
 const monthlyBasePay=Math.round((std*standard.hourlyCents+sen*senior.hourlyCents)*hoursPerWeek*weeksPerMonth);
 // New-hire planning assumes equal revenue allocation and applies each proposed V2 monthly threshold.
 const managers=std+sen;
 const perManager=managers?revenue/managers:0;
 const profitPerManager=managers?grossProfit/managers:0;
 const commission=Math.round(
 (perManager>=standard.quotaCents?std*profitPerManager*standard.commissionBps/10000:0)+
 (perManager>=senior.quotaCents?sen*profitPerManager*senior.commissionBps/10000:0));
 const contribution=grossProfit-monthlyBasePay-commission-overhead;
 return {monthlyRevenueCents:revenue,productGrossMarginBps:margin,
  monthlyGrossProfitCents:grossProfit,monthlyBasePayCents:monthlyBasePay,
  monthlyCommissionCents:commission,fixedOverheadCents:overhead,
  estimatedOperatingContributionCents:contribution,
  isForecast:true,compensationPolicy:'V2_PROPOSED_SIGNED_TERMS',paymentInitiated:false,
  assumptions:'Equal revenue split; V2 monthly quotas and rates require signed terms. No taxes, owner labor, refunds or other unlisted costs; not actual financial results.'};
}

const TIER_RUBRIC=Object.freeze({independentClosing:25,coldCalling:20,objectionHandling:15,spokenCommunication:10,customerDiscovery:10,accountOwnership:5,technicalAptitude:5,professionalism:5,reliability:5});
function evaluateTier(tier,scores={},evidence={}){
 if(!['standard','senior'].includes(tier))throw Error('INVALID_TIER');
 if(!scores||typeof scores!=='object'||!evidence||typeof evidence!=='object')throw Error('INVALID_SCORE');
 const criteria={};let score=0;
 for(const [key,max] of Object.entries(TIER_RUBRIC)){
  const points=integer(scores[key]);if(points>max)throw Error('INVALID_SCORE');
  criteria[key]={score:points,max};score+=points;
 }
 const requirements={englishLive:'LIVE_ENGLISH_REQUIRED',closingSimulationPassed:'CLOSING_SIMULATION_REQUIRED'};
 if(tier==='senior')Object.assign(requirements,{spanishLive:'LIVE_SPANISH_REQUIRED',salesEvidenceVerified:'VERIFIED_SALES_RESULTS_REQUIRED',referenceVerified:'REFERENCES_REQUIRED'});
 const missing=Object.entries(requirements).filter(([key])=>evidence[key]!==true).map(([,value])=>value);
 const minimumScore=tier==='senior'?90:80;
 return {tier,score,maxScore:100,criteria,minimumScore,scoreThresholdMet:score>=minimumScore,missing,
  spanishRequirement:tier==='senior'?'required':'preferred',priorSalesRequirement:tier==='senior'?'required':'preferred',
  ownerReviewRequired:true,automaticHiring:false,notice:'Owner-entered interview observations only; no automated selection, rejection, or employment decision.'};
}

// Planning assumptions, never a hiring authorization or a verified inventory count.
const CAPACITY_POLICY=Object.freeze({managersPerResearcher:2,leadsPerManagerDay:10,researchMinimum:16,researchStretch:20,horizonDays:40,alertDays:[30,15,7]});
function capacity(b={}){
 const bounded=(key,max,min=0)=>{const v=b[key];if(!Number.isSafeInteger(v)||v<min||v>max)throw Error('INVALID_CAPACITY_INPUT');return v;};
 const standardManagers=bounded('standardManagers',100),seniorManagers=bounded('seniorManagers',100),researchers=bounded('researchers',100),fulfillment=bounded('fulfillment',100);
 const availableLeads=bounded('availableLeads',10000000),leadsPerManagerDay=bounded('leadsPerManagerDay',100,1),researchLeadsPerDay=bounded('researchLeadsPerDay',100,1),qualifiedYieldBps=bounded('qualifiedYieldBps',10000);
 const weeklyResearchCostCents=bounded('weeklyResearchCostCents',1000000),weeklyFulfillmentCostCents=bounded('weeklyFulfillmentCostCents',1000000);
 const monthlyRevenueCents=bounded('monthlyRevenueCents',10000000000),productGrossMarginBps=bounded('productGrossMarginBps',10000),fixedOverheadCents=bounded('fixedOverheadCents',10000000000);
 const ams=standardManagers+seniorManagers;if(ams>100)throw Error('INVALID_CAPACITY_INPUT');
 const recommendedResearchers=Math.ceil(ams/2),dailyDemand=ams*leadsPerManagerDay,dailySupply=Math.floor(researchers*researchLeadsPerDay*qualifiedYieldBps/10000),netBurn=dailyDemand-dailySupply;
 const runwayDays=netBurn>0?Math.floor(availableLeads/netBurn):null;
 const projected=availableLeads-netBurn*40;
 const alert=ams===0?'NO_AMS':availableLeads===0?'CRITICAL':runwayDays===null?'SUSTAINABLE':runwayDays<=7?'CRITICAL':runwayDays<=15?'LOW':runwayDays<=30?'WATCH':'HEALTHY';
 const weeklyBasePayrollCents=standardManagers*15000+seniorManagers*18000+researchers*weeklyResearchCostCents+fulfillment*weeklyFulfillmentCostCents;
 const economics=forecast({monthlyRevenueCents,productGrossMarginBps,standardManagers,seniorManagers,fixedOverheadCents:fixedOverheadCents+Math.round((researchers*weeklyResearchCostCents+fulfillment*weeklyFulfillmentCostCents)*52/12)});
 const conservativeMargin=productGrossMarginBps*(1-(seniorManagers?0.12:0.09))/10000;
 const monthlyFixedCents=Math.round(weeklyBasePayrollCents*52/12)+fixedOverheadCents;
 const breakEvenMonthlyRevenueCents=conservativeMargin>0?Math.ceil(monthlyFixedCents/conservativeMargin):null;
 return {policy:CAPACITY_POLICY,ams,researchers,fulfillment,recommendedResearchers,researcherGap:Math.max(0,recommendedResearchers-researchers),availableLeads,dailyDemand,dailySupply,netBurn,runwayDays,alert,leadsAfter40Days:Math.max(0,projected),shortfall40Days:Math.max(0,-projected),weeklyBasePayrollCents,monthlyFixedCents,breakEvenMonthlyRevenueCents,economics,automaticHiring:false,inventoryVerified:false,simulationOnly:true};
}
module.exports={RUBRIC,EVIDENCE,TIER_RUBRIC,evaluate,evaluateTier,probation,forecast,capacity,CAPACITY_POLICY};
