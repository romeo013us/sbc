'use strict';
// Pure policy only. No scheduler, network, credentials, or database writes.
const slots=Object.freeze(['01:39','05:39','09:39','13:39','17:39','21:39']);
function latestSlot(instant){
 const d=new Date(instant);
 if(!Number.isFinite(d.getTime())) throw new TypeError('Invalid instant');
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
 const day=p.year+'-'+p.month+'-'+p.day;
 const slot=slots.filter(s=>s<=p.hour+':'+p.minute).pop();
 if(slot)return day+'/'+slot;
 const prior=new Date(day+'T00:00:00Z');prior.setUTCDate(prior.getUTCDate()-1);
 return prior.toISOString().slice(0,10)+'/21:39';
}
function publicationGate(input={}){
 const blockers=[];
 if(input.owner!=='native')blockers.push('NATIVE_NOT_OWNER');
 for(const key of ['legacyStopped','zeroCostVerified','providerAuthorized','historyFresh','historyComplete','confirmedMissing','atomicClaim','assetApproved'])if(input[key]!==true)blockers.push(key);
 if(input.incrementalCost!==undefined&&input.incrementalCost!==0)blockers.push('COST_NOT_ZERO');
 if(input.receiptId||!['NOT_SUBMITTED',undefined].includes(input.state))blockers.push('SUBMISSION_EXISTS_OR_UNCERTAIN');
 return {allowed:blockers.length===0,blockers};
}
module.exports={latestSlot,publicationGate};
