'use strict';
// Internal exception detection only. No network, contact, quote, or payment mutations.
const events=require('./sbc-automation-events.cjs');
const rules=[
 {type:'lead.stale',source:'sbc_customers',alias:'c',condition:"c.status='New' AND c.updated_at<UTC_TIMESTAMP()-INTERVAL 4 HOUR"},
 {type:'quote.stalled',source:'sbc_quotes',alias:'q',condition:"q.status IN ('Sent','Proposal Sent') AND q.updated_at<UTC_TIMESTAMP()-INTERVAL 5 DAY"}
];
// Wave 2: all conditions are fixed server-side SQL, never user-generated.
const activeLead="c.status IN ('New','Lead','Prospect','Qualified','Contacted')";
const canonicalPhone=a=>`CASE WHEN REGEXP_REPLACE(COALESCE(${a}.phone,''),'[^0-9]','') REGEXP '^[2-9][0-9]{2}[2-9][0-9]{6}$' THEN CONCAT('1',REGEXP_REPLACE(${a}.phone,'[^0-9]','')) ELSE REGEXP_REPLACE(COALESCE(${a}.phone,''),'[^0-9]','') END`;
const validPhone=a=>`(${canonicalPhone(a)} REGEXP '^1[2-9][0-9]{2}[2-9][0-9]{6}$' OR (TRIM(${a}.phone) LIKE '+%' AND ${canonicalPhone(a)} REGEXP '^[1-9][0-9]{7,14}$'))`;
const validEmail=a=>`LOWER(TRIM(COALESCE(${a}.email,''))) REGEXP '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'`;
const wave2Rules=[
 {type:'lead.normalize',source:'sbc_customers',alias:'c',condition:`${activeLead} AND ((${validPhone('c')} AND BINARY c.phone<>BINARY CONCAT('+',${canonicalPhone('c')})) OR (${validEmail('c')} AND BINARY c.email<>BINARY TRIM(c.email)))`},
 {type:'lead.duplicate',source:'sbc_customers',alias:'c',condition:`${activeLead} AND EXISTS (SELECT 1 FROM sbc_customers d WHERE d.tenant_id=c.tenant_id AND d.id<>c.id AND d.status IN ('New','Lead','Prospect','Qualified','Contacted','Customer') AND ((${validPhone('c')} AND ${validPhone('d')} AND ${canonicalPhone('c')}=${canonicalPhone('d')}) OR (${validEmail('c')} AND ${validEmail('d')} AND LOWER(TRIM(c.email))=LOWER(TRIM(d.email)))))`},
 {type:'lead.source',source:'sbc_customers',alias:'c',condition:activeLead+" AND TRIM(COALESCE(c.source,''))=''"},
 {type:'lead.followup',source:'sbc_customers',alias:'c',condition:activeLead+" AND c.follow_up<UTC_DATE()"},
 {type:'quote.expired',source:'sbc_quotes',alias:'q',condition:"q.status IN ('Sent','Proposal Sent') AND q.valid_until<UTC_DATE()"},
 {type:'domain.renewal',source:'sbc_renewals',alias:'r',condition:"r.status IN ('Upcoming','Due','Overdue') AND LOWER(r.service) REGEXP '(^|[^a-z])domains?([^a-z]|$)' AND r.due_date<=UTC_DATE()+INTERVAL 30 DAY"}
];
// Wave 4: stored checkout evidence is a review trigger, never payment authority.
const checkoutField=k=>"COALESCE(JSON_UNQUOTE(JSON_EXTRACT(CASE WHEN JSON_VALID(o.notes) THEN o.notes ELSE '{}' END,'$."+k+"')),'')";
const checkoutState=checkoutField('squarePaymentStatus');
const noCapture=checkoutField('squarePaymentId')+" IN ('','null')";
const noTest=['sbcTest','testMode'].map(k=>checkoutField(k)+" NOT IN ('true','1')").join(' AND ');
const checkoutBase="o.status IN ('New','Pending','Pending Payment','Awaiting Payment','Payment Pending','Draft','Failed') AND JSON_VALID(o.notes) AND "+noTest+" AND "+noCapture+" AND LOWER(COALESCE(o.notes,'')) NOT REGEXP 'sbc system test|do not service|sbc full-cycle test|protected.launch.qa'";
const reconcile=checkoutField('checkoutLinkStatus')+"='RECONCILIATION_REQUIRED'";
const knownOrder=checkoutField('squareOrderId')+" NOT IN ('','null')";
const knownLink=checkoutField('squarePaymentLinkId')+" NOT IN ('','null')";
const wave4Rules=[
 {type:'checkout.reconcile',source:'sbc_orders',alias:'o',condition:checkoutBase+" AND "+reconcile+" AND "+checkoutState+" NOT IN ('COMPLETED','PAID','REFUNDED','CHARGEBACK','CANCELED','CANCELLED')"},
 {type:'checkout.failed',source:'sbc_orders',alias:'o',condition:checkoutBase+" AND NOT ("+reconcile+") AND "+knownOrder+" AND "+checkoutState+"='FAILED'"},
 {type:'checkout.stale',source:'sbc_orders',alias:'o',condition:checkoutBase+" AND NOT ("+reconcile+") AND "+knownOrder+" AND "+knownLink+" AND "+checkoutState+"='PENDING' AND o.updated_at<=UTC_TIMESTAMP()-INTERVAL 24 HOUR"}
];
// Wave 5: supplier evidence is internal review only; no supplier API or state mutation.
const openJob="LOWER(TRIM(COALESCE(j.status,''))) NOT IN ('cancelled','canceled','completed','delivered','fulfilled','refunded','deleted')";
const supplier="LOWER(TRIM(COALESCE(j.vendor,''))) IN ('vistaprint','fouroverfour','4over4')";
const hasOrder="EXISTS (SELECT 1 FROM sbc_orders o WHERE o.tenant_id=j.tenant_id AND o.id=j.order_id AND LOWER(TRIM(COALESCE(o.status,''))) NOT IN ('cancelled','canceled','refunded','deleted','chargeback','void','voided'))";
const vendorActive=openJob+" AND "+supplier+" AND "+hasOrder;
const wave5Rules=[
 {type:'fulfillment.orphan',source:'sbc_fulfillment_jobs',alias:'j',condition:openJob+" AND NOT EXISTS (SELECT 1 FROM sbc_orders o WHERE o.tenant_id=j.tenant_id AND o.id=j.order_id)"},
 {type:'vendor.backorder',source:'sbc_fulfillment_jobs',alias:'j',condition:vendorActive+" AND LOWER(TRIM(COALESCE(j.vendor_status,''))) IN ('backorder','backordered','back_order','back_ordered')"},
 {type:'vendor.receipt',source:'sbc_fulfillment_jobs',alias:'j',condition:vendorActive+" AND LOWER(TRIM(COALESCE(j.status,''))) IN ('submitted','in_production','processing','shipped','dispatched') AND (TRIM(COALESCE(j.vendor_order_number,''))='' OR LOWER(TRIM(j.vendor_order_number)) REGEXP '^(test|demo|fake|pending|unknown|none|n/a|tbd|manual|placeholder)([-_:].*)?$')"},
 {type:'vendor.delivery',source:'sbc_fulfillment_jobs',alias:'j',condition:vendorActive+" AND LOWER(TRIM(COALESCE(j.vendor_status,'')))='delivered'"}
];
// Wave 6: recurrence keys include the recorded due date, not a mutable timestamp.
const renewalBase="LOWER(TRIM(COALESCE(r.status,''))) IN ('upcoming','due','overdue','contacted','upcoming_owner_review','needs_approval','follow_up') AND TRIM(COALESCE(r.service,''))<>'' AND LOWER(r.service) NOT REGEXP '(^|[^a-z])domains?([^a-z]|$)'";
const renewalRef="CONCAT(r.id,':',DATE_FORMAT(r.due_date,'%Y-%m-%d'))";
const wave6Rules=[
 {type:'renewal.upcoming',source:'sbc_renewals',alias:'r',refExpression:renewalRef,condition:renewalBase+" AND r.due_date>=UTC_DATE() AND r.due_date<=UTC_DATE()+INTERVAL 7 DAY"},
 {type:'renewal.overdue',source:'sbc_renewals',alias:'r',refExpression:renewalRef,condition:renewalBase+" AND r.due_date<UTC_DATE()"}
];
// Wave 7: operational review, never a claim that a phone is verified or a supplier SLA breached.
const dialShape=a=>`(${validPhone(a)} AND TRIM(COALESCE(${a}.phone,'')) REGEXP '^([+])?[0-9(). -]+$')`;
const siteHost=a=>`REGEXP_REPLACE(SUBSTRING_INDEX(SUBSTRING_INDEX(SUBSTRING_INDEX(REGEXP_REPLACE(LOWER(TRIM(COALESCE(${a}.website,''))),'^https?://',''), '/',1),'?',1),'#',1),'^www[.]','')`;
const siteValid=a=>`LOWER(TRIM(COALESCE(${a}.website,''))) REGEXP '^https?://([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z]{2,63}([/?#][^[:space:]]*)?$'`;
const sharedHost=a=>`${siteHost(a)} REGEXP '(^|[.])(facebook[.]com|instagram[.]com|linkedin[.]com|yelp[.]com|google[.]com|linktr[.]ee|wixsite[.]com|wordpress[.]com|square[.]site|myshopify[.]com|godaddysites[.]com)$'`;
const comparableSite=a=>`(${siteValid(a)} AND NOT (${sharedHost(a)}))`;
const wave7Rules=[
 {type:'lead.phone.review',source:'sbc_customers',alias:'c',condition:activeLead+" AND TRIM(COALESCE(c.assigned_to,''))<>'' AND NOT COALESCE("+dialShape('c')+",FALSE)"},
 {type:'lead.domain.review',source:'sbc_customers',alias:'c',condition:`${activeLead} AND ${comparableSite('c')} AND EXISTS (SELECT 1 FROM sbc_customers d WHERE d.tenant_id=c.tenant_id AND d.id<>c.id AND d.status IN ('New','Lead','Prospect','Qualified','Contacted','Customer') AND ${comparableSite('d')} AND ${siteHost('c')}=${siteHost('d')})`},
 {type:'vendor.aging',source:'sbc_fulfillment_jobs',alias:'j',condition:vendorActive+" AND LOWER(TRIM(COALESCE(j.status,''))) IN ('submitted','in_production','processing') AND LOWER(TRIM(COALESCE(j.vendor_status,''))) IN ('submitted','in_production','processing') AND TRIM(COALESCE(j.vendor_order_number,''))<>'' AND LOWER(TRIM(j.vendor_order_number)) NOT REGEXP '^(test|demo|fake|pending|unknown|none|n/a|tbd|manual|placeholder)([-_:].*)?$' AND j.updated_at<UTC_TIMESTAMP()-INTERVAL 7 DAY"}
];
// Wave 8: never infer a recurring subscription from an initial checkout or order.
const officeSku=checkoutField('officeBoxSku')+" IN ('OFFICE_BOX_STARTER','OFFICE_BOX_BUSINESS','OFFICE_BOX_PROFESSIONAL','OFFICE_BOX_TEAM')";
const officeBase="JSON_VALID(o.notes) AND "+officeSku+" AND "+noTest+" AND "+['sbcLaunchQa','launchQaOwnerCreated'].map(k=>checkoutField(k)+" NOT IN ('true','1')").join(' AND ')+" AND LOWER(COALESCE(o.notes,'')) NOT REGEXP 'sbc system test|do not service|sbc full-cycle test|protected.launch.qa'";
const monthlyReservation=checkoutField('monthlyCheckout.termsVersion')+"='office-box-monthly-v1' AND "+checkoutField('monthlyCheckout.cadence')+"='MONTHLY'";
const wave8Rules=[
 {type:'officebox.checkout.review',source:'sbc_orders',alias:'o',condition:officeBase+" AND "+monthlyReservation+" AND o.status IN ('Pending','Pending Payment','Awaiting Payment','Payment Pending') AND "+noCapture+" AND o.updated_at<=UTC_TIMESTAMP()-INTERVAL 24 HOUR AND (NOT ("+knownOrder+") OR NOT ("+knownLink+"))"},
 {type:'officebox.recurring.review',source:'sbc_orders',alias:'o',condition:officeBase+" AND o.status IN ('Paid','Completed','Fulfilled','Delivered')"},
 {type:'officebox.reversal.review',source:'sbc_orders',alias:'o',condition:officeBase+" AND o.status IN ('Refunded','Chargeback','Canceled','Cancelled','Void','Voided') AND "+checkoutField('squarePaymentId')+" NOT IN ('','null')"}
];
async function scanRules(pool,tenant,canWrite,selected,batch){
 if(!Number.isSafeInteger(tenant)||tenant<1||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
 // One alert per record per topic. The source record is rechecked and locked
 // just before append, so a customer change during a sweep cancels stale work.
 let created=0;
 for(const {type,source,alias,condition,refExpression} of selected){
  const refSql=refExpression||alias+'.id';
  const from=source+' '+alias;
  const where=alias+'.tenant_id=? AND '+condition;
  if(!canWrite())throw Error('AUTONOMY_WRITER_CLOSED');
  const [candidates]=await pool.query(`SELECT ${alias}.id${refExpression?', '+refSql+' AS event_ref':''} FROM ${from}
   WHERE ${where} AND ${alias}.id REGEXP '^[A-Za-z0-9_.:/-]{1,80}$'
    AND NOT EXISTS (SELECT 1 FROM sbc_revenue_event_jobs e WHERE e.tenant_id=${alias}.tenant_id
    AND e.event_type=? AND e.entity_id=${refSql})
   ORDER BY ${alias}.updated_at,${alias}.id LIMIT ?`,[tenant,type,batch]);
  for(const {id,event_ref} of candidates){
   const ref=refExpression?event_ref:id;
   if(typeof ref!=='string'||!/^[A-Za-z0-9_:.\/-]{1,120}$/.test(ref))continue;
   const added=await events.transaction(pool,canWrite,async tx=>{
    const [current]=await tx.query(`SELECT ${alias}.id FROM ${from} WHERE ${where} AND ${alias}.id=?${refExpression?' AND BINARY '+refSql+'=?':''} FOR UPDATE`,refExpression?[tenant,id,ref]:[tenant,id]);
    if(current.length!==1||current[0].id!==id)return false;
    await events.append(tx,tenant,type,ref);
    return true;
   });
   if(added)created++;
  }
 }
 return created;
}
async function discoverWave2(pool,tenant,canWrite,pressure){
 return scanRules(pool,tenant,canWrite,wave2Rules,pressure?.throttled===true?1:2);
}
async function discoverWave4(pool,tenant,canWrite,pressure){
 return scanRules(pool,tenant,canWrite,wave4Rules,pressure?.throttled===true?1:2);
}
async function discoverWave5(pool,tenant,canWrite,pressure){
 return scanRules(pool,tenant,canWrite,wave5Rules,pressure?.throttled===true?1:2);
}
async function discoverWave6(pool,tenant,canWrite,pressure){
 return scanRules(pool,tenant,canWrite,wave6Rules,pressure?.throttled===true?1:2);
}
async function discoverWave7(pool,tenant,canWrite,pressure){
 return scanRules(pool,tenant,canWrite,wave7Rules,pressure?.throttled===true?1:2);
}
async function discoverWave8(pool,tenant,canWrite,pressure){
 return scanRules(pool,tenant,canWrite,wave8Rules,pressure?.throttled===true?1:2);
}
// A missing table or a locked row must not starve unrelated departments.
// Connectivity failures and changes in writer ownership stop the batch.
const isolatedCodes=new Set(['ER_NO_SUCH_TABLE','ER_BAD_FIELD_ERROR','ER_INVALID_JSON_TEXT',
 'ER_INVALID_JSON_TEXT_IN_PARAM','ER_LOCK_WAIT_TIMEOUT','ER_LOCK_DEADLOCK','ER_QUERY_TIMEOUT']);
async function discover(pool,tenant,canWrite,pressure,onHold){
 let created=0;
 const gate=()=>{if(typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};
 for(const rule of reviewRules){
  gate();
  try{created+=await scanRules(pool,tenant,canWrite,[rule],pressure?.throttled===true?1:rules.includes(rule)?5:2);}
  catch(e){
   gate();
   if(typeof onHold!=='function'||!isolatedCodes.has(e?.code))throw e;
   onHold(rule.type);
  }
  gate();
 }
 return created;
}
function supportDepartment(body){
 const text=String(body||'').slice(0,6000);
 if(/\b(?:cancel(?:lation)?|billing|invoices?|charge(?:s|back)?|payments?|refunds?)\b/i.test(text))return 'Billing';
 if(/\b(?:dns|ssl|outage|offline|down|error|hosting|unavailable)\b/i.test(text))return 'Technical Support';
 return 'Customer Support';
}
function supportSummary(db,tenant,now){
 if(!Array.isArray(db?.customerMessages)||!Array.isArray(db?.customers)||!Number.isSafeInteger(tenant)||tenant<1)return null;
 const accounts=new Map(),threads=new Map();
 for(const c of db.customers){
  if(!c?.id)continue;
  const id=String(c.id);
  accounts.set(id,accounts.has(id)?null:Number(c.tenantId??c.tenant_id));
 }
 for(const m of db.customerMessages){
  const id=String(m?.customerId||'');
  if(accounts.get(id)!==tenant||Number(m?.tenantId??m?.tenant_id??tenant)!==tenant)continue;
  const at=Date.parse(m.createdAt);
  if(!Number.isFinite(at)||at>now||!['staff','system','customer'].includes(m.senderType))return null;
  const thread=threads.get(id)||{reply:-1,requests:[]};
  if(m.senderType==='customer')thread.requests.push({at,body:m.body});
  else thread.reply=Math.max(thread.reply,at);
  threads.set(id,thread);
 }
 const counts={overdue:0,billing:0,technical:0,other:0};
 for(const {requests,reply} of threads.values()){
  const first=requests.filter(x=>x.at>reply).sort((a,b)=>a.at-b.at)[0];
  if(!first||now-first.at<=30*60000)continue;
  counts.overdue++;
  const department=supportDepartment(first.body);
  counts[department==='Billing'?'billing':department==='Technical Support'?'technical':'other']++;
 }
 return counts;
}
// Share exactly the same predicates between discovery and rechecks.
const reviewRules=Object.freeze([...rules,...wave2Rules,...wave4Rules,...wave5Rules,...wave6Rules,...wave7Rules,...wave8Rules].map(Object.freeze));
module.exports={reviewRules,scanRules,discover,discoverWave2,discoverWave4,discoverWave5,discoverWave6,discoverWave7,discoverWave8,supportDepartment,supportSummary};
