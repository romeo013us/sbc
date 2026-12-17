'use strict';
function allowed(method,path){return method==="GET"&&["/api/sbc/connect/v1/inbox","/api/sbc/connect/v1/workflow-alerts"].includes(path)||method==="POST"&&["/api/sbc/connect/v1/send","/api/sbc/connect/v1/read"].includes(path);}
function directory(users,tenant,now=Date.now()){const map=new Map();for(const u of users||[]){if(!u||Number(u.tenantId??u.tenant_id)!==tenant||u.tenantId!=null&&u.tenant_id!=null&&Number(u.tenantId)!==Number(u.tenant_id))continue;const id=String(u.id??"");if(!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(id))continue;if(map.has(id)){map.set(id,null);continue;}map.set(id,u.active!==false&&["owner","lead_researcher","account_manager","hr_manager","fulfillment"].includes(u.role)&&(u.expiresAt==null||u.expiresAt===""||Date.parse(u.expiresAt)>now)?{id,role:u.role,name:String(u.name||u.username||id).slice(0,130)}:null);}return [...map.values()].filter(Boolean);}
function validate(body,actor,people){const id=typeof body?.id==="string"?body.id:"",to=typeof body?.to==="string"?body.to:"",message=typeof body?.message==="string"?body.message.trim():"",priority=body?.priority;if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)||!message||message.length>2000||!["normal","action","urgent"].includes(priority))throw Object.assign(Error("INVALID_MESSAGE"),{status:422});if(to===actor.id||!people.some(p=>p.id===to))throw Object.assign(Error("RECIPIENT_UNAVAILABLE"),{status:403});return {id,to,message,priority};}
function taskAlerts(tasks,tenant,actor,people,now=Date.now(),assignedIds=new Set()){
 const alerts=[],active=new Map(people.map(p=>[p.id,p]));
 const expectedRoles={research:'lead_researcher',accounts:'account_manager',fulfillment:'fulfillment',owner:'owner'};
 for(const t of tasks||[]){
  if(!t||Number(t.tenantId??t.tenant_id)!==tenant||t.tenantId!=null&&t.tenant_id!=null&&Number(t.tenantId)!==Number(t.tenant_id))continue;
  const state=String(t.status||'').trim().toLowerCase();
  const ref=String(t.id||'');if(!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(ref))continue;
  const worker=active.get(String(t.assignedTo)),p=t.production?.phase,due=Date.parse(t.dueAt),overdue=Number.isFinite(due)&&due<=now;
  const urgent=String(t.priority||'').trim().toLowerCase()==='urgent';
  const add=(kind,label,rank)=>alerts.push({kind,label,ref,rank,due:Number.isFinite(due)?due:Infinity});
  const research=t.amResearchV1?.schema===1&&t.amResearchV1.contactAuthorized===false&&t.contactAuthorized===false;
  if(research&&state==='completed'&&!t.researchDecision&&(actor.role==='owner'||actor.role==='account_manager'&&String(t.amResearchV1.managerId||'')===actor.id&&assignedIds.has(String(t.customerId)))){add('research_review','Research completed; review evidence and CRM before outreach.',1);continue;}
  if(['completed','cancelled','canceled'].includes(state))continue;
  if(actor.role==='owner'&&t.accountHandoffV1?.kind==='social_review'&&t.accountHandoffV1.contactAuthorized===false){add('social_content_review','Internal social content awaiting owner review; no publication authorized.',overdue?1:3);continue;}
  if(research&&actor.role==='owner'&&(!worker||worker.role!=='lead_researcher')){add('research_routing','Research request needs active researcher assignment.',0);continue;}
  if(research&&actor.role==='lead_researcher'&&worker?.id===actor.id){add('research_assignment',overdue?'Research request overdue; review assigned evidence.':'New research request; review assigned evidence.',overdue?1:3);continue;}
  const handoff=t.caseHandoff&&Object.hasOwn(expectedRoles,t.caseHandoff.department);
  const retention=(t.productionFollowUp?.orderId&&t.productionFollowUp.contactAuthorized===false)||(String(t.journeyTaskKey||'').startsWith('handoff:')&&t.contactAuthorized===false);
  const workflow=handoff||retention||p||/^(?:delivery|checkout-handoff|inquiry|callback|support):/.test(String(t.journeyTaskKey||''));
  if(actor.role==='owner'&&workflow&&!worker){add('assignment_review','Internal workflow requires an active assignee; review routing.',0);continue;}
  if(actor.role==='owner'&&handoff&&(t.ownerRoutingReview===true||worker?.role!==expectedRoles[t.caseHandoff.department])){add('handoff_routing_review','Departmental handoff requires owner routing review.',0);continue;}
  if(actor.role==='owner'&&worker?.role==='fulfillment'&&['PROOF_SUBMITTED','QA_PASSED','APPROVED','DELIVERY_RECORDED','FOLLOWUP_RECORDED'].includes(p)){add('production_review','Production: '+p.replaceAll('_',' ').toLowerCase(),1);continue;}
  if(String(t.assignedTo)!==actor.id||!worker||worker.role!==actor.role)continue;
  if(handoff){add('departmental_handoff',overdue?'Departmental handoff overdue; review the assigned case.':'Departmental handoff awaiting action; review the assigned case.',urgent?0:overdue?1:3);continue;}
  if(actor.role==='fulfillment'&&['ASSIGNED','ACCEPTED','IN_PRODUCTION','REVISION_REQUIRED'].includes(p)){add('production_assignment','Production: '+p.replaceAll('_',' ').toLowerCase(),urgent?0:2);continue;}
  if(['owner','account_manager'].includes(actor.role)&&retention){add(overdue?'postdelivery_overdue':'postdelivery_review',overdue?'Post-delivery satisfaction review overdue; check contact permission':'Post-delivery satisfaction and growth review; check contact permission',overdue?1:3);continue;}
  if(overdue)add('due_task','Assigned task due',urgent?0:4);
 }
 alerts.sort((a,b)=>a.rank-b.rank||a.due-b.due||a.ref.localeCompare(b.ref));
 const result=alerts.slice(0,alerts.length>100?99:100).map(({rank,due,...a})=>a);
 if(alerts.length>100)result.push({kind:'more_work',label:(alerts.length-99)+' additional workflow alerts; review the assigned work queue.',ref:''});
 return result;
}
module.exports={allowed,directory,validate,taskAlerts};
