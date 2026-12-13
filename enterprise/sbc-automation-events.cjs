'use strict';
// Internal topics share the revenue broker's outbox. Only the originating SQL
// transaction may append. The consumer writes an internal activity, never a
// customer communication, payout, purchase or fulfillment instruction.
const {createHash}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const topics=Object.freeze({
 'order.paid':['Fulfillment','Confirmed payment recorded. Check release requirements and delivery.'],
 'payment.review':['Finance','Check the payment and order against provider records before retrying.'],
 'payment.failed':['Finance','Review the failed payment and current order balance.'],
 'call.completed':['Sales','Review the call outcome and next step on the account.'],
 'lead.stale':['Research','New lead unchanged for over four hours. Review assignment and contact accuracy.'],
 'quote.stalled':['Sales','Proposal unchanged for over five days. Check the customer response and next step.'],
 'lead.assigned':['Sales','CRM and handoff ownership agree. Check current outreach permissions.'],
 'lead.review':['Research','Resolve the account ownership or contact evidence mismatch.'],
 'lead.normalize':['Research','Contact formatting needs review. Verify the canonical phone or email without changing consent.'],
 'lead.duplicate':['Research','Potential duplicate contact. Compare evidence and preserve ownership and suppression; do not merge automatically.'],
 'lead.source':['Research','Lead source is missing. Verify provenance before outreach.'],
 'lead.followup':['Sales','An assigned follow-up date has passed. Review next action and current contact permissions.'],
 'quote.expired':['Sales','A sent quote is past its validity date. Review pricing and customer next steps before reissuing.'],
 'domain.renewal':['Fulfillment','A domain renewal is due within 30 days or overdue. Verify provider records and customer authorization.'],
 'checkout.stale':['Finance','A recorded pending Square checkout has not changed for 24 hours. Verify current provider status before any customer follow-up.'],
 'checkout.failed':['Finance','Stored provider evidence records a failed checkout. Verify balance and settlement; do not retry or charge automatically.'],
 'checkout.reconcile':['Finance','An existing checkout is marked reconciliation required. Resolve provider evidence before issuing a new checkout.'],
 'fulfillment.orphan':['Fulfillment','An active fulfillment job has no matching order in this tenant. Recover or reconcile the order before processing; do not delete or resubmit.'],
 'vendor.backorder':['Fulfillment','Supplier status records a backorder. Confirm stock, customer requirements and owner approval before proposing substitutions.'],
 'vendor.receipt':['Fulfillment','Submitted supplier work has no recorded order reference. Check the supplier portal before retrying or placing a duplicate order.'],
 'vendor.delivery':['Fulfillment','Supplier delivery status differs from the local fulfillment state. Verify proof of delivery before updating the order or contacting the customer.'],
 'renewal.upcoming':['Customer Support','A recorded non-domain service renewal is due within seven days. Confirm service continuity, terms and provider status before contacting the customer.'],
 'renewal.overdue':['Finance','A recorded non-domain service renewal is past due. Reconcile provider and payment evidence before any collection, suspension or renewal action.'],
 'lead.phone.review':['Research','An assigned lead has no syntactically usable dial number. Recover or independently verify the business contact; do not authorize outreach from formatting alone.'],
 'lead.domain.review':['Research','Two active records share a possible business website host. Check distinct locations, ownership and suppression before any merge.'],
 'officebox.checkout.review':['Finance','An aged Office Box monthly checkout has missing link or order evidence. Verify the original reservation with Square before any retry; do not issue a second checkout.'],
 'officebox.recurring.review':['Finance','A recorded paid Office Box order requires independent recurring subscription and entitlement reconciliation. Initial payment is not proof of current recurring access.'],
 'officebox.reversal.review':['Finance','A recorded Office Box order has a reversal or cancellation status. Reconcile provider and entitlement evidence; do not automatically revoke access or refund.'],
 "lifecycle.lead.unassigned":["Sales","An aged active prospect lacks an account manager. Review ownership and assign eligible staff."],
 "lifecycle.lead.no_contact":["Research","An aged active prospect lacks usable phone and email evidence. Research the business before outreach."],
 "lifecycle.lead.industry":["Research","An aged prospect has no industry. Verify classification before choosing an offer."],
 "lifecycle.quote.no_expiry":["Sales","A sent quote has no validity date. Review its terms before any reissue."],
 "lifecycle.quote.orphan":["Sales","An open quote has no matching customer in this tenant. Recover its account linkage before acting."],
 "lifecycle.order.orphan":["Fulfillment","An open or paid order has no matching customer in this tenant. Resolve ownership before delivery."],
 "lifecycle.order.value":["Finance","A recorded paid order has a nonpositive or missing value. Verify accounting and authorized terms."],
 "lifecycle.fulfillment.lease":["Fulfillment","An active fulfillment processing lease has expired. Verify vendor and execution evidence; do not resubmit."],
 "lifecycle.renewal.orphan":["Customer Support","An active renewal has no matching customer in this tenant. Reconcile ownership before renewal."],
 "lifecycle.renewal.value":["Finance","An active renewal has missing or nonpositive recorded value. Verify terms before billing."],
 'vendor.aging':['Fulfillment','A submitted supplier job has been unchanged for over seven days. Check the actual supplier commitment and status; do not resubmit or claim an SLA breach without evidence.']
});
function envelope(tenant,type,ref){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Object.hasOwn(topics,type)||
    typeof ref!=='string'||!/^[a-zA-Z0-9_:.\/-]{1,120}$/.test(ref))throw Error('INVALID_BUSINESS_EVENT');
 const key=createHash('sha256').update(JSON.stringify([1,tenant,type,ref])).digest('hex');
 const [department,message]=topics[type];
 return {key,tenant,type,ref,department,message};
}
async function append(tx,tenant,type,ref){
 const e=envelope(tenant,type,ref);
 await tx.query(`INSERT INTO sbc_revenue_event_jobs
 (id,tenant_id,event_type,entity_type,entity_id,payload_json,status,attempts,created_at,updated_at)
 VALUES (?,?,?,'sbc_automation',?,?,'ROUTE_PENDING',0,UTC_TIMESTAMP(),UTC_TIMESTAMP())
 ON DUPLICATE KEY UPDATE id=id`,[e.key,tenant,type,ref,JSON.stringify({v:1,department:e.department})]);
 const [rows]=await tx.query(`SELECT id FROM sbc_revenue_event_jobs
 WHERE tenant_id=? AND id=? AND entity_type='sbc_automation' AND event_type=? AND BINARY entity_id=?
 AND status IN ('ROUTE_PENDING','ROUTED') FOR UPDATE`,[tenant,e.key,type,ref]);
 if(rows?.length!==1||rows[0].id!==e.key)throw Error('BUSINESS_EVENT_NOT_DURABLE');
 return e.key;
}
// Retry only a rolled-back, local SQL unit. Never replay a provider operation
// or a transaction whose COMMIT outcome is uncertain.
async function transaction(pool,canWrite,fn){
 for(let attempt=0;;attempt++){
  if(canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
  const conn=await pool.getConnection();
  let begun=false,committing=false,discard=false;
  try{
   await conn.beginTransaction();begun=true;
   if(canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
   const value=await fn(conn);
   if(canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
   committing=true;
   await conn.commit();
   return value;
  }catch(err){
   if(begun)try{await conn.rollback();}catch{discard=true;}
   if(committing)discard=true;
   if(discard||attempt>=3||err.code!=='ER_LOCK_DEADLOCK')throw err;
  }finally{
   if(discard)conn.destroy();else conn.release();
  }
  await delay(10*2**attempt+Math.floor(Math.random()*12));
 }
}
async function routeBatch(pool,tenant,{canWrite=()=>false,limit=20}={}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Number.isSafeInteger(limit)||limit<1||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
 const [rows]=await pool.query(`SELECT id FROM sbc_revenue_event_jobs WHERE tenant_id=?
 AND entity_type='sbc_automation' AND status='ROUTE_PENDING' ORDER BY created_at,id LIMIT ?`,[tenant,Math.min(20,limit)]);
 let created=0;
 for(const {id} of rows){
  const routed=await transaction(pool,canWrite,async tx=>{
   const [locked]=await tx.query(`SELECT event_type,entity_id,payload_json FROM sbc_revenue_event_jobs
    WHERE tenant_id=? AND id=? AND entity_type='sbc_automation' AND status='ROUTE_PENDING' FOR UPDATE`,[tenant,id]);
   if(!locked.length)return false;
   const row=locked[0];
   let event;
   try{
    const e=envelope(tenant,row.event_type,row.entity_id),p=JSON.parse(row.payload_json);
    if(e.key===id&&p?.v===1&&p.department===e.department)event=e;
   }catch{/* Invalid stored data never becomes an instruction. */}
   if(event){
    const {type,ref,department,message}=event;
    const [insert]=await tx.query(`INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id)
     VALUES (?,'sbc_automation_handoff',?,?,UTC_TIMESTAMP(),?)`,
     ['auto_'+id,department+' · '+message,JSON.stringify({type,ref,department,version:1}),tenant]);
    if(insert.affectedRows!==1)throw Error('HANDOFF_ACTIVITY_UNCONFIRMED');
   }
   const [ack]=await tx.query(`UPDATE sbc_revenue_event_jobs SET status=?,attempts=attempts+1,updated_at=UTC_TIMESTAMP()
    WHERE tenant_id=? AND id=? AND status='ROUTE_PENDING' AND entity_type='sbc_automation'`,
    [event?'ROUTED':'ROUTE_HELD',tenant,id]);
   if(ack.affectedRows!==1)throw Error('HANDOFF_ACK_CONFLICT');
   return Boolean(event);
  });
  if(routed)created++;
 }
 const [counts]=await pool.query(`SELECT COUNT(CASE WHEN status='ROUTE_PENDING' THEN 1 END) AS pending,
  COUNT(CASE WHEN status='ROUTE_HELD' THEN 1 END) AS held FROM sbc_revenue_event_jobs
  WHERE tenant_id=? AND entity_type='sbc_automation' AND status IN ('ROUTE_HELD','ROUTE_PENDING')`,[tenant]);
 return {created,eligible:rows.length,held:Number(counts[0].held),remaining:Number(counts[0].pending)};
}
// Persisted events are scheduling hints only; payment evidence is rechecked by Journey.
async function paidOrderRefs(pool,tenant,{canRead=()=>false,limit=20}={}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Number.isSafeInteger(limit)||limit<1||limit>20||canRead()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
 const [rows]=await pool.query(`SELECT id,entity_id,payload_json FROM sbc_revenue_event_jobs WHERE tenant_id=? AND entity_type='sbc_automation' AND event_type='order.paid' AND status IN ('ROUTE_PENDING','ROUTED') ORDER BY created_at DESC,id LIMIT ?`,[tenant,limit]);
 if(canRead()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
 if(!Array.isArray(rows)||rows.length>limit)throw Error('PAID_EVENT_READ_UNVERIFIED');
 const refs=[];for(const r of rows){try{const e=envelope(tenant,'order.paid',r.entity_id),p=typeof r.payload_json==='string'?JSON.parse(r.payload_json):r.payload_json;if(r.id===e.key&&p?.v===1&&p.department===e.department&&!refs.includes(e.ref))refs.push(e.ref);}catch{/* malformed event cannot schedule a target */}}
 return refs;
}
module.exports={append,transaction,routeBatch,envelope,paidOrderRefs};
