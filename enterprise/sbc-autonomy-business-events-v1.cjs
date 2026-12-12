'use strict';
const crypto=require('node:crypto');
const TABLE='sbc_autonomy_business_events_v1';
const id=v=>typeof v==='string'&&v.length>=1&&v.length<=120&&/^[A-Za-z0-9_.:-]+$/.test(v);
function eventKey(e){
 if(!Number.isSafeInteger(e?.tenantId)||e.tenantId<1||![e.handoffId,e.customerId,e.managerId].every(id)||typeof e.occurredAt!=='string'||!Number.isFinite(Date.parse(e.occurredAt))||new Date(e.occurredAt).toISOString()!==e.occurredAt)throw Error('INVALID_ASSIGNMENT_EVENT');
 return crypto.createHash('sha256').update(JSON.stringify([e.tenantId,'LEAD_ASSIGNED',e.handoffId,e.customerId,e.managerId,e.occurredAt])).digest('hex');
}
function planAssignment(e){return {key:eventKey(e),action:'VERIFY_ACCOUNT_ASSIGNMENT',externalCalls:0,costCents:0,outreachAuthorized:false};}
function assignmentReadback(e,row){
 eventKey(e);
 if(!row||Number(row.tenant_id)!==e.tenantId||String(row.id)!==e.handoffId||String(row.customer_id)!==e.customerId)return {status:'RECONCILE',reason:'HANDOFF_IDENTITY_MISMATCH'};
 if(row.status!=='ASSIGNED'||String(row.manager_id)!==e.managerId)return {status:'SUPERSEDED',reason:'HANDOFF_NO_LONGER_MATCHES'};
 if(String(row.owner_manager_id)!==e.managerId)return {status:'RECONCILE',reason:'OWNERSHIP_MISMATCH'};
 if(String(row.crm_customer_id||'')!==e.customerId||String(row.crm_manager_id||'')!==e.managerId)return {status:'RECONCILE',reason:'CRM_ASSIGNMENT_MISMATCH'};
 if(typeof row.crm_status!=='string'||!row.crm_status.trim()||/^(?:deleted|archived|duplicate|quarantined|dnc|do not call|do not contact|opt[ -]?out|unsubscribe[d]?|lost|closed|suppressed|blocked|bad number|wrong number|invalid number)$/i.test(row.crm_status.trim()))return {status:'RECONCILE',reason:'CRM_ACCOUNT_REVIEW_REQUIRED'};
 return {status:'VERIFIED',reason:'CANONICAL_ASSIGNMENT_MATCH'};
}
function resourceBudget({requestedJobs,externalCalls,costCents}={}){
 if(!Number.isSafeInteger(requestedJobs)||requestedJobs<0||externalCalls!==0||costCents!==0)return {allowedJobs:0,reason:'ZERO_INCREMENTAL_SPEND_GUARD'};
 return {allowedJobs:Math.min(20,requestedJobs),reason:'BOUNDED_LOCAL_WORK'};
}
async function recordAssignment(tx,e){
 const key=eventKey(e);
 await tx.query('INSERT INTO '+TABLE+' (tenant_id,event_key,event_type,handoff_id,customer_id,manager_id,occurred_at) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE event_key=event_key',[e.tenantId,key,'LEAD_ASSIGNED',e.handoffId,e.customerId,e.managerId,e.occurredAt.slice(0,23).replace('T',' ')]);
 return key;
}
async function reconcileAssignments(pool,tenantId,{canWrite=()=>false,requestedJobs=20}={}){
 if(!Number.isSafeInteger(tenantId)||tenantId<1||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
 const {allowedJobs}=resourceBudget({requestedJobs,externalCalls:0,costCents:0});
 if(!allowedJobs)return {processed:0,externalCalls:0,costCents:0};
 const [events]=await pool.query('SELECT event_key,handoff_id,customer_id,manager_id,DATE_FORMAT(occurred_at,\'%Y-%m-%dT%H:%i:%s.%f\') occurred_at FROM '+TABLE+" WHERE tenant_id=? AND status='QUEUED' ORDER BY occurred_at,event_key LIMIT ?",[tenantId,allowedJobs]);
 const outcomes={};let processed=0;
 for(const row of events){
  if(canWrite()!==true)break;
  const e={tenantId,handoffId:String(row.handoff_id),customerId:String(row.customer_id),managerId:String(row.manager_id),occurredAt:row.occurred_at.slice(0,23)+'Z'};
  const conn=await pool.getConnection();let begun=false;
  try{
   await conn.beginTransaction();begun=true;
   const [locked]=await conn.query('SELECT status FROM '+TABLE+' WHERE tenant_id=? AND event_key=? FOR UPDATE',[tenantId,row.event_key]);
   if(locked[0]?.status!=='QUEUED'){await conn.rollback();begun=false;continue;}
   const [matches]=await conn.query('SELECT h.tenant_id,h.id,h.customer_id,h.manager_id,h.status,o.manager_id owner_manager_id,c.id crm_customer_id,c.assigned_to crm_manager_id,c.status crm_status FROM sbc_lead_handoffs_v1 h LEFT JOIN sbc_account_ownership_v1 o ON o.tenant_id=h.tenant_id AND o.customer_id=h.customer_id LEFT JOIN sbc_customers c ON c.tenant_id=h.tenant_id AND c.id=h.customer_id WHERE h.tenant_id=? AND h.id=? LIMIT 2 FOR UPDATE',[tenantId,e.handoffId]);
   const d=eventKey(e)===row.event_key?assignmentReadback(e,Array.isArray(matches)&&matches.length===1?matches[0]:null):{status:'RECONCILE',reason:'EVENT_KEY_MISMATCH'};
   if(canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
   const [ack]=await conn.query('UPDATE '+TABLE+" SET status=?,reason=?,checked_at=UTC_TIMESTAMP(3) WHERE tenant_id=? AND event_key=? AND status='QUEUED'",[d.status,d.reason,tenantId,row.event_key]);
   if(ack?.affectedRows!==1)throw Error('ASSIGNMENT_EVENT_WRITE_CONFLICT');
   if(d.status!=='SUPERSEDED')await require('./sbc-automation-events.cjs').append(conn,tenantId,d.status==='VERIFIED'?'lead.assigned':'lead.review',row.event_key);
   if(canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
   await conn.commit();begun=false;processed++;outcomes[d.status]=(outcomes[d.status]||0)+1;
  }catch(err){if(begun)try{await conn.rollback()}catch{}throw err;}finally{conn.release();}
 }
 return {processed,outcomes,externalCalls:0,costCents:0};
}
async function summary(pool,tenantId){
 if(!Number.isSafeInteger(tenantId)||tenantId<1)throw Error('INVALID_TENANT');
 const [rows]=await pool.query('SELECT status,COUNT(*) AS count FROM '+TABLE+' WHERE tenant_id=? GROUP BY status',[tenantId]);
 return Object.fromEntries(rows.map(r=>[r.status,Number(r.count)]));
}
module.exports={eventKey,planAssignment,assignmentReadback,resourceBudget,recordAssignment,reconcileAssignments,summary};
