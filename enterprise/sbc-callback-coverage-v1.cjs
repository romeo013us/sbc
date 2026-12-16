'use strict';
// Advisory coverage for the current standard AM schedule; not call or payroll authority.
function coverage(brief){
 const result=status=>({status,timeZone:'America/New_York',extraWorkApproved:false,ownerAccepted:false,contactAuthorized:false,standardScheduleOnly:true});
 const date=brief?.date,time=brief?.time;
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||(brief.timeZone&&brief.timeZone!=='America/New_York'))return result('TIME_REVIEW_REQUIRED');
 const d=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)return result('TIME_REVIEW_REQUIRED');
 if(brief.responsibility==='owner_help')return result('OWNER_ASSISTANCE_REQUESTED');
 if(brief.responsibility!==undefined&&brief.responsibility!=='manager')return result('TIME_REVIEW_REQUIRED');
 const [h,m]=time.split(':').map(Number),minutes=h*60+m;
 return result(d.getUTCDay()>=1&&d.getUTCDay()<=5&&minutes>=600&&minutes<960&&(minutes<780||minutes>=810)?'STANDARD_SHIFT':'COVERAGE_REQUIRED');
}
function attribution({managerId,actorId}={}){
 if(typeof managerId!=='string'||!managerId.trim()||typeof actorId!=='string'||!actorId.trim())throw Error('CALLBACK_ATTRIBUTION_UNVERIFIED');
 return {assignedManagerId:managerId,callbackCompletedBy:actorId,completedByAssignedManager:managerId===actorId,saleClosed:false,commissionAwarded:false};
}
module.exports=Object.freeze({coverage,attribution});
