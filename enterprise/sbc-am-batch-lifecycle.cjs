'use strict';
// Queue release is not deletion, a call, or a change to a contact restriction.
const cold=new Set(['lead','prospect','contacted','bad number','wrong number','do not call','do not contact','dnc','opt out','unsubscribe','lost','not qualified']);
const terminalNotes=new Set(['NO_ANSWER','CONNECTED','BAD_NUMBER','DO_NOT_CONTACT']);
const time=v=>{const n=Date.parse(v||'');return Number.isFinite(n)?n:null;};
const id=v=>String(v??'');
function eventMeta(e){try{return typeof e.meta_json==='string'?JSON.parse(e.meta_json):e.meta_json;}catch{return null;}}
function releaseReason({row,customer,managerId,tenantId,assignments=[],provider=[],logs=[],protectedAccount=false,spanishApproved=false,now=Date.now()}){
 if(!row||!customer||Number(row.tenant_id)!==Number(tenantId)||Number(customer.tenantId??customer.tenant_id)!==Number(tenantId)||id(row.id)!==id(customer.id)||id(row.assigned_to)!==id(managerId)||id(customer.assignedTo??customer.assigned_to)!==id(managerId)||id(row.status).trim().toLowerCase()!==id(customer.status).trim().toLowerCase())return '';
 if(protectedAccount||row.follow_up||customer.followUp||customer.followUpAt||!cold.has(id(row.status).trim().toLowerCase()))return '';
 const spanish=customer.preferredContactLanguage==='es'||['spanish_callback','callback_assigned'].includes(customer.salesQueueState);
 if(spanish&&!spanishApproved)return 'SPANISH_HANDOFF';
 let notes;
 try{notes=typeof row.account_notes_json==='string'?JSON.parse(row.account_notes_json):row.account_notes_json||[];}catch{return '';}
 if(!Array.isArray(notes)||notes.some(n=>!n||typeof n!=='object'))return '';
 const scoped=(e,m)=>Number(e.tenant_id)===Number(tenantId)&&m&&id(m.customerId)===id(row.id);
 const starts=assignments.map(e=>({e,m:eventMeta(e)})).filter(({e,m})=>scoped(e,m)&&id(m.toManagerId)===id(managerId)).map(({e,m})=>time(m.assignedAt||m.transferredAt||e.created_at)).filter(n=>n!==null&&n<=now);
 // Reassignment starts a new work cycle. Never return a lead based on an older call.
 if(!starts.length)return '';
 const start=Math.max(...starts);
 const latestNote=notes.filter(n=>n.source==='MANUAL_MANAGER_REPORTED'&&id(n.authorId)===id(managerId)&&time(n.createdAt)!==null&&time(n.createdAt)>=start&&time(n.createdAt)<=now).sort((a,b)=>time(b.createdAt)-time(a.createdAt))[0];
 const calls=provider.map(e=>({e,m:eventMeta(e)})).filter(({e,m})=>scoped(e,m)&&Number(m.tenantId)===Number(tenantId)&&id(m.actorId)===id(managerId)&&/^CA[a-f0-9]{32}$/i.test(id(m.childCallSid))).map(({m})=>({status:m.providerStatus,at:time(m.endedAt||m.lastProviderEventAt||m.answeredAt||m.ringingAt||m.initiatedAt||m.startedAt||m.createdAt)}));
 for(const l of logs){if(Number(l.tenantId??l.tenant_id)!==Number(tenantId)||id(l.customerId)!==id(row.id)||id(l.actorId||l.userId||l.callerId)!==id(managerId))continue;calls.push({status:id(l.outcome||l.status).toLowerCase().replace(/ /g,'-'),at:time(l.endedAt||l.updatedAt||l.createdAt)});}
 const latest=calls.filter(c=>c.at!==null&&c.at>=start&&c.at<=now).sort((a,b)=>b.at-a.at)[0];
 if(latest&&['initiated','ringing','in-progress','queued','pending'].includes(latest.status))return '';
 if(latestNote&&(!latest||time(latestNote.createdAt)>=latest.at)&&terminalNotes.has(latestNote.outcome))return latestNote.outcome;
 // Provider no-answer/busy can finish a cold lead without invented manual notes.
 // A connected or failed/cancelled call still needs a human disposition.
 if(latest&&['no-answer','busy','left-voicemail'].includes(latest.status))return 'CALL_'+latest.status.toUpperCase().replace(/-/g,'_');
 return '';
}
function pendingRequests(events){
 const requests=new Map(),fulfilled=new Set(),assignments=[];
 for(const e of events){const m=eventMeta(e);if(!m)continue;
  if(e.activity_type==='am_batch_request_fulfilled'&&m.requestId)fulfilled.add(id(m.requestId));
  else if(e.activity_type==='am_batch_requested'&&m.managerId&&m.requestId&&!requests.has(id(m.requestId)))requests.set(id(m.requestId),{requestId:id(m.requestId),managerId:id(m.managerId),requestedAt:m.requestedAt,amount:m.amount});
  else if(e.activity_type==='account_assigned'&&m.toManagerId&&m.assignedAt&&m.customerId)assignments.push({managerId:id(m.toManagerId),customerId:id(m.customerId),at:time(m.assignedAt)});
 }
 const byManager=new Map();for(const r of requests.values()){
  if(fulfilled.has(r.requestId))continue;
  const requestedAt=time(r.requestedAt),required=Math.max(1,Number.isSafeInteger(Number(r.amount))?Number(r.amount):1);
  // Older deployments allowed an owner to assign leads without linking the
  // manager's pending request. Reconcile only when enough distinct durable
  // ownership events for that manager occurred after the request timestamp.
  if(requestedAt!==null){
   const assigned=new Set(assignments.filter(a=>a.managerId===r.managerId&&a.at!==null&&a.at>=requestedAt).map(a=>a.customerId));
   if(assigned.size>=required)continue;
  }
  const current=byManager.get(r.managerId);if(!current||id(r.requestedAt)>id(current.requestedAt))byManager.set(r.managerId,r);
 }
 return [...byManager.values()];
}
module.exports={releaseReason,pendingRequests};
