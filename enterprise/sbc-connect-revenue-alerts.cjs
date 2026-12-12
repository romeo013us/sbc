'use strict';
// Internal, read-only projections from existing authoritative tables; no contact, charge or reassignment.
const {dueStage,isClosed}=require('./sbc-package-renewals-v20261115.cjs');
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(v)?v:'';
const date=v=>v instanceof Date?v.toISOString().slice(0,10):String(v||'').slice(0,10);
const retired=v=>/^(?:deleted|archived|duplicate|quarantined)$/i.test(String(v||'').trim());
const restricted=v=>/^(?:dnc|do not call|do not contact|opt[ -]?out|unsubscribe[d]?|suppressed|blocked|lost|closed|not interested|bad number|wrong number|invalid number)$/i.test(String(v||'').trim());
async function collect({pool,tenant,actor,today=new Date().toISOString().slice(0,10)}){
 const alerts=[],sources={renewals:'not_applicable',handoffs:'not_applicable'};
 if(!Number.isSafeInteger(tenant)||tenant<1||!id(actor?.id))return {alerts,sources};
 const owner=actor.role==='owner',am=actor.role==='account_manager',research=actor.role==='lead_researcher';
 const same=r=>Number(r?.tenant_id)===tenant&&id(r.id);
 async function read(name,sql,args,project){
  try{const [rows]=await pool.query(sql,args);if(!Array.isArray(rows))throw Error('UNVERIFIED_ROWS');
   const next=[];for(const row of rows.slice(0,50)){if(!same(row))continue;const item=project(row);if(item)next.push(item);}
   alerts.push(...next);if(rows.length>50)alerts.push({kind:'more_work',label:'Additional '+name+' records exist; review the source queue.',ref:''});
   sources[name]='available';
  }catch(_){sources[name]='unavailable';}
 }
 if(owner||am){
  await read('renewals',"SELECT r.id,r.customer_id,r.tenant_id,r.due_date,r.status,c.assigned_to,c.status AS customer_status FROM sbc_renewals r INNER JOIN sbc_customers c ON c.tenant_id=r.tenant_id AND c.id=r.customer_id WHERE r.tenant_id=? "+(am?'AND c.assigned_to=? ':'')+"AND r.due_date<=DATE_ADD(?,INTERVAL 90 DAY) AND UPPER(TRIM(COALESCE(r.status,''))) NOT IN ('PAID','CANCELLED','CANCELED','DECLINED','RENEWED','CLOSED') ORDER BY r.due_date,r.id LIMIT 51",am?[tenant,actor.id,today]:[tenant,today],r=>{
   if(isClosed(r.status)||!id(r.customer_id)||(am&&String(r.assigned_to)!==actor.id))return null;
   if(retired(r.customer_status))return owner?{kind:'renewal_review',label:'Renewal linked to retired CRM account; internal reconciliation only.',ref:r.id}:null;
   let due;try{due=dueStage(date(r.due_date),today);}catch{return {kind:'renewal_review',label:'Renewal date requires verification. Internal review only; do not contact or charge.',ref:r.id};}
   if(!due.ownerReviewNeeded)return null;
   if(restricted(r.customer_status))return {kind:'renewal_review',label:'Internal review only: renewal has a CRM contact restriction. Do not contact or charge.',ref:r.id};
   return {kind:'renewal',label:'Renewal '+due.stage.toLowerCase().replaceAll('_',' ')+' · '+(due.daysUntilDue<0?Math.abs(due.daysUntilDue)+' days overdue':due.daysUntilDue+' days remaining')+' · review before contact or charge',ref:r.id};
  });
 }
 if(owner){
  await read('handoffs',"SELECT h.id,h.tenant_id,h.status,h.manager_id,c.assigned_to,c.status AS customer_status,o.manager_id AS ownership_manager FROM sbc_lead_handoffs_v1 h LEFT JOIN sbc_customers c ON c.tenant_id=h.tenant_id AND c.id=h.customer_id LEFT JOIN sbc_account_ownership_v1 o ON o.tenant_id=h.tenant_id AND o.customer_id=h.customer_id WHERE h.tenant_id=? AND (h.status IN ('READY_FOR_REVIEW','NEEDS_OWNER_REVIEW') OR (h.status='ASSIGNED' AND (h.manager_id IS NULL OR h.manager_id='' OR NOT (c.assigned_to <=> h.manager_id) OR NOT (o.manager_id <=> h.manager_id) OR LOWER(TRIM(COALESCE(c.status,''))) IN ('deleted','archived','duplicate','quarantined','dnc','do not call','do not contact','opt out','opt-out','unsubscribe','unsubscribed','suppressed','blocked','lost','closed','not interested','bad number','wrong number','invalid number')))) ORDER BY h.updated_at,h.id LIMIT 51",[tenant],r=>{
   if(retired(r.customer_status)||restricted(r.customer_status))return {kind:'research_review',label:'Research handoff requires internal contact or account-status review; do not contact.',ref:r.id};
   if(['READY_FOR_REVIEW','NEEDS_OWNER_REVIEW'].includes(r.status))return {kind:'research_review',label:'Research handoff requires owner review',ref:r.id};
   if(r.status==='ASSIGNED'&&(!id(r.manager_id)||[r.assigned_to,r.ownership_manager].some(x=>String(x??'')!==r.manager_id)))return {kind:'ownership_review',label:'Research and CRM ownership disagree; owner reconciliation required',ref:r.id};
   return null;
  });
 }else if(am){
  await read('handoffs',"SELECT h.id,h.tenant_id,h.status,h.manager_id,c.assigned_to,c.status AS customer_status,o.manager_id AS ownership_manager FROM sbc_lead_handoffs_v1 h INNER JOIN sbc_customers c ON c.tenant_id=h.tenant_id AND c.id=h.customer_id INNER JOIN sbc_account_ownership_v1 o ON o.tenant_id=h.tenant_id AND o.customer_id=h.customer_id WHERE h.tenant_id=? AND h.manager_id=? AND c.assigned_to=? AND o.manager_id=? AND h.status='ASSIGNED' ORDER BY h.updated_at DESC,h.id LIMIT 51",[tenant,actor.id,actor.id,actor.id],r=>r.status==='ASSIGNED'&&!retired(r.customer_status)&&!restricted(r.customer_status)&&[r.manager_id,r.assigned_to,r.ownership_manager].every(x=>String(x)===actor.id)?{kind:'research_assigned',label:'Assigned research handoff available; review account queue',ref:r.id}:null);
 }else if(research){
  await read('handoffs',"SELECT id,tenant_id,researcher_id,status FROM sbc_research_feedback_v1 WHERE tenant_id=? AND researcher_id=? AND status='OPEN' ORDER BY created_at,id LIMIT 51",[tenant,actor.id],r=>r.status==='OPEN'&&String(r.researcher_id)===actor.id?{kind:'research_feedback',label:'Account Manager research request awaiting response',ref:r.id}:null);
 }
 return {alerts,sources};
}
module.exports={collect};
