'use strict';
// Internal exception detection only. No network, contact, quote, or payment mutations.
const events=require('./sbc-automation-events.cjs');
const rules=[
 {type:'lead.stale',source:'sbc_customers',alias:'c',condition:"c.status='New' AND c.updated_at<UTC_TIMESTAMP()-INTERVAL 4 HOUR"},
 {type:'quote.stalled',source:'sbc_quotes',alias:'q',condition:"q.status IN ('Sent','Proposal Sent') AND q.updated_at<UTC_TIMESTAMP()-INTERVAL 5 DAY"}
];
async function discover(pool,tenant,canWrite,pressure){
 const batch=pressure?.throttled===true?1:5;
 if(!Number.isSafeInteger(tenant)||tenant<1||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');
 // One alert per record per topic. The source record is rechecked and locked
 // just before append, so a customer change during a sweep cancels stale work.
 let created=0;
 for(const {type,source,alias,condition} of rules){
  const from=source+' '+alias;
  const where=alias+'.tenant_id=? AND '+condition;
  if(!canWrite())throw Error('AUTONOMY_WRITER_CLOSED');
  const [candidates]=await pool.query(`SELECT ${alias}.id FROM ${from}
   WHERE ${where} AND ${alias}.id REGEXP '^[A-Za-z0-9_.:/-]{1,80}$'
    AND NOT EXISTS (SELECT 1 FROM sbc_revenue_event_jobs e WHERE e.tenant_id=${alias}.tenant_id
    AND e.event_type=? AND e.entity_id=${alias}.id)
   ORDER BY ${alias}.updated_at,${alias}.id LIMIT ?`,[tenant,type,batch]);
  for(const {id} of candidates){
   const added=await events.transaction(pool,canWrite,async tx=>{
    const [current]=await tx.query(`SELECT ${alias}.id FROM ${from} WHERE ${where} AND ${alias}.id=? FOR UPDATE`,[tenant,id]);
    if(current.length!==1||current[0].id!==id)return false;
    await events.append(tx,tenant,type,id);
    return true;
   });
   if(added)created++;
  }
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
module.exports={discover,supportDepartment,supportSummary};
