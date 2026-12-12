'use strict';
// A bounded rotation on the native minute worker, using the broker's locked
// second read. These are internal work items only. No provider integrations.
const {scanRules}=require('./sbc-automation-review.cjs');
const agedLead="c.status IN ('New','Lead','Prospect','Qualified','Contacted') AND c.updated_at<UTC_TIMESTAMP()-INTERVAL 1 HOUR";
const unlinked=a=>"NOT EXISTS (SELECT 1 FROM sbc_customers customer WHERE customer.tenant_id="+a+".tenant_id AND customer.id="+a+".customer_id AND customer.status<>'Deleted')";
const activeRenewal="r.status IN ('Upcoming','Due','Overdue','Contacted','Follow_Up','Needs_Approval') AND r.due_date<=UTC_DATE()+INTERVAL 30 DAY";
const renewalRef="CONCAT(r.id,':',DATE_FORMAT(r.due_date,'%Y-%m-%d'))";
function rule(type,source,alias,condition,refExpression){
 return Object.freeze({type:'lifecycle.'+type,source,alias,condition,refExpression});
}
const rules=Object.freeze([
 rule('lead.unassigned','sbc_customers','c',agedLead+" AND TRIM(COALESCE(c.assigned_to,''))=''"),
 rule('lead.no_contact','sbc_customers','c',agedLead+" AND CHAR_LENGTH(REGEXP_REPLACE(COALESCE(c.phone,''),'[^0-9]','')) NOT BETWEEN 8 AND 15 AND TRIM(COALESCE(c.email,'')) NOT REGEXP '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'"),
 rule('lead.industry','sbc_customers','c',agedLead+" AND TRIM(COALESCE(c.industry,''))=''"),
 rule('quote.no_expiry','sbc_quotes','q',"q.status IN ('Sent','Proposal Sent') AND q.valid_until IS NULL"),
 rule('quote.orphan','sbc_quotes','q',"q.status IN ('Draft','Sent','Proposal Sent','Accepted') AND "+unlinked('q')),
 rule('order.orphan','sbc_orders','o',"o.status IN ('New','Pending','Awaiting Payment','Pending Payment','Paid','In Progress','Processing') AND "+unlinked('o')),
 rule('order.value','sbc_orders','o',"o.status IN ('Paid','Completed','Fulfilled','Delivered') AND COALESCE(o.price,0)<=0"),
 rule('fulfillment.lease','sbc_fulfillment_jobs','j',"j.status IN ('claimed','processing','in_progress') AND j.lease_until<UTC_TIMESTAMP()"),
 rule('renewal.orphan','sbc_renewals','r',activeRenewal+" AND "+unlinked('r'),renewalRef),
 rule('renewal.value','sbc_renewals','r',activeRenewal+" AND COALESCE(r.amount,0)<=0",renewalRef)
]);

function createSweep({scan=scanRules}={}){
 let cursor=0;
 return async function sweep(pool,tenant,canWrite,pressure){
  const gate=()=>{
   if(!Number.isSafeInteger(tenant)||tenant<1||typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
  };
  gate();
  const slow=pressure?.throttled===true,eligible=slow?2:5,batch=slow?1:2;
  let created=0,held=0;
  for(let i=0;i<eligible;i++){
   gate();
   const current=rules[cursor];
   cursor=(cursor+1)%rules.length;
   try{
    const n=await scan(pool,tenant,canWrite,[current],batch);
    if(!Number.isSafeInteger(n)||n<0||n>batch)throw Error('AGENT_EVIDENCE_UNVERIFIED');
    created+=n;
   }catch(err){
    if(err.message==='AUTONOMY_WRITER_CLOSED')throw err;
    held++;
   }
   gate();
  }
  return {created,eligible,held,remaining:0,externalCalls:0};
 };
}
module.exports={rules,createSweep};
