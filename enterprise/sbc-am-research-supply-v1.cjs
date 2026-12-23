'use strict';
// Shared stock forecast, not an assignment or a research task store.
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000;
function forecast({plans,eligibleUnassigned,researchDailyTarget=16,phoneBacklog=null}={}){
 if(!Array.isArray(plans)||plans.length>50||!count(eligibleUnassigned)||!count(researchDailyTarget)||researchDailyTarget<1)throw Error('RESEARCH_SUPPLY_EVIDENCE_UNVERIFIED');
 const seen=new Set();let requested=0,capacityBlocked=0;
 const managers=plans.map(p=>{
  if(typeof p?.managerId!=='string'||!p.managerId||seen.has(p.managerId)||!['usable','lowWater','target'].every(k=>count(p[k]))||!(p.capacity===null||count(p.capacity))||p.lowWater<1||p.target<p.lowWater||p.target>100)throw Error('RESEARCH_MANAGER_EVIDENCE_UNVERIFIED');
  seen.add(p.managerId);
  const demand=p.usable<p.lowWater?p.target-p.usable:0,capacityLimited=p.capacity===null?demand:Math.min(demand,p.capacity);
  requested+=demand;capacityBlocked+=demand-capacityLimited;
  return {managerId:p.managerId,usable:p.usable,lowWater:p.lowWater,target:p.target,requested:demand,capacityLimited,capacityBlocked:demand-capacityLimited};
 });
 const assignableDemand=requested-capacityBlocked,coveredByInventory=Math.min(assignableDemand,eligibleUnassigned),newQualifiedLeadGap=assignableDemand-coveredByInventory;
 let phoneRepair=null;
 if(phoneBacklog&&['missing','covered','held'].every(k=>count(phoneBacklog[k]))&&Array.isArray(phoneBacklog.candidates)&&phoneBacklog.candidates.every(c=>typeof c?.id==='string'&&c.id)&&new Set(phoneBacklog.candidates.map(c=>c.id)).size===phoneBacklog.candidates.length&&phoneBacklog.missing===phoneBacklog.covered+phoneBacklog.held+phoneBacklog.candidates.length)phoneRepair={missing:phoneBacklog.missing,covered:phoneBacklog.covered,held:phoneBacklog.held,eligible:phoneBacklog.candidates.length};
 return {schema:'SBC_AM_RESEARCH_SUPPLY_V1',managers,requested,capacityBlocked,assignableDemand,eligibleUnassigned,coveredByInventory,newQualifiedLeadGap,researchDailyTarget,researchTargetDays:Math.ceil(newQualifiedLeadGap/researchDailyTarget),phoneRepair,completionGuaranteed:false,readOnly:true,assignmentAuthorized:false,contactAuthorized:false,tasksCreated:0,aiCostCents:0,limitation:'Snapshot demand; inventory is shared, not reserved. Research target is an illustration, not staff availability or completion promise. Phone repair is separate; it may not produce a newly assignable lead.'};
}
module.exports={forecast};
