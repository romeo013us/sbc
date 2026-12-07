'use strict';
// Evidence-aware advisory scorecard. No employment, compensation or payment actions.
const WEIGHTS=Object.freeze({sales:30,profit:15,productivity:10,conversion:10,customerExperience:15,crmFollowUp:10,reliability:5,knowledge:5});
const BENCHMARKS=Object.freeze({dailyAttempts:[50,70],dailyConversations:[8,12],dailyOpportunities:[3,5],dailyQuotes:[2,3],followUpPercent:100,crmPercent:100,pipelineCoverage:3,csatPercent:95,firstContactResolutionPercent:80,interactionQualityPercent:90,onTimeDeliveryPercent:95,proofApprovalPercent:100,firstPassQualityPercent:95,reworkPercentUpperExclusive:5,orderAccuracyPercent:99});
const COACHING=Object.freeze([
 {metric:'Contact rate',trigger:'High attempts, low connections',action:'Review lead accuracy, business hours and opening script',training:'Prospecting and call opening'},
 {metric:'Qualification rate',trigger:'Connections without qualified opportunities',action:'Practice discovery questions and need identification',training:'Consultative discovery'},
 {metric:'Quote rate',trigger:'Qualified opportunities without quotes',action:'Review product fit, approved pricing and quote workflow',training:'Product mastery and proposal practice'},
 {metric:'Win rate',trigger:'Quotes without collected sales',action:'Practice objection handling, follow-up and closing',training:'Sales roleplay and closing'},
 {metric:'Gross profit',trigger:'Revenue without adequate margin',action:'Owner reviews cost evidence and product mix',training:'Value selling and approved offer selection'},
 {metric:'Customer quality',trigger:'Complaints, refunds or rework',action:'Review scope promises and handoff evidence',training:'Customer experience and expectation setting'},
 {metric:'Follow-up compliance',trigger:'Missed due follow-ups or missing CRM evidence',action:'Practice task scheduling and documentation',training:'Command Center daily workflow'}
]);
const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const cents=v=>Number.isSafeInteger(v)&&v>=0?v:null;
function scorecard(evidence={}){
 const categories={};let coveragePoints=0,total=0;
 for(const [name,weight] of Object.entries(WEIGHTS)){
  const e=evidence?.[name];const verified=e?.verified===true&&valid(e.actual)&&valid(e.target)&&e.target>0;
  const points=verified?Math.min(weight,weight*e.actual/e.target):null;
  categories[name]={weight,points,actual:verified?e.actual:null,target:valid(e?.target)&&e.target>0?e.target:null,status:verified?'VERIFIED':'EVIDENCE_REQUIRED'};
  if(verified){coveragePoints+=weight;total+=points;}
 }
 const score=coveragePoints===100?Math.round(total*100)/100:null;
 const classification=score===null?'INCOMPLETE':score>=95?'GOD_TIER':score>=90?'EXCEPTIONAL':score>=85?'EXCEEDS':score>=75?'MEETS':score>=65?'IMPROVEMENT_REQUIRED':'MANAGEMENT_REVIEW';
 return {score,classification,coveragePoints,categories,automaticPersonnelAction:false,compensationChanged:false};
}
function recordedProjection(report,{owner=false,month}={}){
 const p=report?.earningsProgress;const recorded=cents(p?.weekRevenueCents),target=cents(p?.weekMinimumCents);
 const weekly=p?{start:p.weekStart,through:p.throughDay,recordedCents:recorded,targetCents:target,remainingCents:recorded===null||target===null?null:Math.max(0,target-recorded)}:null;
 return {version:'2026-12-07-v1',month,weekly,recordedMonthCents:cents(report?.revenueCents),...(owner?{recordedProfitCents:Number.isSafeInteger(report?.profitCents)?report.profitCents:null}:{}),ledgerCompletenessVerified:false,scorecard:scorecard(),benchmarks:BENCHMARKS,coaching:COACHING,source:'RECORDED_OWNER_RECONCILED_SALES_LEDGER',limitations:'Recorded ledger subset only; no certified score without reconciled period-specific evidence for every category.'};
}
// Funnel counts must represent a single nested cohort, not unrelated calendar event totals.
const FUNNEL=Object.freeze([
 {key:'contact',numerator:'conversations',denominator:'attempts',target:1/6,minSample:50,moduleIds:['am-04','am-05'],action:'Verify lead quality, timing and permission; practice call opening.'},
 {key:'qualification',numerator:'opportunities',denominator:'conversations',target:.4,minSample:20,moduleIds:['am-05'],action:'Practice discovery and identifying a genuine business need.'},
 {key:'quote',numerator:'quotes',denominator:'opportunities',target:.75,minSample:10,moduleIds:['am-06','am-07','am-10'],action:'Practice offer fit, demonstration and approved quote preparation.'},
 {key:'close',numerator:'wins',denominator:'quotes',target:1/3,minSample:10,moduleIds:['am-08','am-09','am-12'],action:'Practice objection handling, agreed follow-up and ethical closing.'}
]);
function diagnoseFunnel({counts,ownerReviewed=false}={}){
 const result={status:'EVIDENCE_REQUIRED',stages:[],recommendations:[],automaticAssignment:false,automaticPersonnelAction:false};
 if(ownerReviewed!==true)return result;
 const keys=['attempts','conversations','opportunities','quotes','wins'];
 if(!counts||keys.some(k=>!Number.isSafeInteger(counts[k])||counts[k]<0||counts[k]>1000000)||keys.some((k,i)=>i>0&&counts[k]>counts[keys[i-1]]))throw Error('INVALID_FUNNEL_COHORT');
 const round=n=>Math.round(n*10000)/100;
 result.status='OWNER_REVIEWED_PREVIEW';
 result.stages=FUNNEL.map(f=>{
  const n=counts[f.numerator],d=counts[f.denominator],rate=d?n/d:null;
  const status=d<f.minSample?'INSUFFICIENT_SAMPLE':rate<f.target?'BELOW_TARGET':'MEETS_TARGET';
  const stage={key:f.key,numerator:n,denominator:d,ratePercent:rate===null?null:round(rate),targetPercent:round(f.target),minSample:f.minSample,status};
  if(status==='BELOW_TARGET')result.recommendations.push({key:f.key,moduleIds:f.moduleIds.slice(),action:f.action,requiresOwnerApproval:true});
  return stage;
 });
 return result;
}
function compareFunnel({before,after}={}){
 const b=diagnoseFunnel(before),a=diagnoseFunnel(after);
 return {status:b.status==='OWNER_REVIEWED_PREVIEW'&&a.status==='OWNER_REVIEWED_PREVIEW'?'OWNER_REVIEWED_PREVIEW':'EVIDENCE_REQUIRED',
 stages:FUNNEL.map((f,i)=>{const x=b.stages[i],y=a.stages[i];const comparable=x&&y&&x.status!=='INSUFFICIENT_SAMPLE'&&y.status!=='INSUFFICIENT_SAMPLE';const delta=comparable?Math.round((y.ratePercent-x.ratePercent)*100)/100:null;return {key:f.key,changePoints:delta,improved:delta===null?null:delta>0};}),
 automaticAssignment:false,causalEffectVerified:false,automaticPersonnelAction:false};
}
module.exports={WEIGHTS,BENCHMARKS,COACHING,scorecard,recordedProjection,FUNNEL,diagnoseFunnel,compareFunnel};
