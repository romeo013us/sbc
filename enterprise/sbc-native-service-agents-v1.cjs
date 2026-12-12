'use strict';
const crypto=require('node:crypto');
const {supportDepartment}=require('./sbc-automation-review.cjs');
const E=require('./v6640-payment-evidence.cjs');
const TRUTH=require('./sbc-revenue-reporting-truth-v66142.cjs');
const {suppressed:contactSuppressed}=require('./sbc-sales-p0p1.cjs');
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const same=(a,b)=>String(a)===String(b);
const tenantOk=(x,t)=>Number(x?.tenantId??x?.tenant_id)===t;
const testRecord=o=>TRUTH.isQaOrder({...o,customerName:o.customerName??o.customer_name})||/sbc system test|do not service|sbc full-cycle test/i.test([o.customer_name,o.product,o.notes].join(' '))||o.testMode===true||o.sbcTest===true;
const norm=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ').replace(/[?.!]$/,'');
const FAQs=new Map([
 ['where can i view my orders','Open Orders in your SBC customer portal to view your orders.'],
 ['where can i see my orders','Open Orders in your SBC customer portal to view your orders.'],
 ['where can i view my services','Open Services in your SBC customer portal to view your services.'],
 ['where can i view my messages','Open Messages in your SBC customer portal to view your messages.']
]);
function supportPlan(m,c,tenant,now=Date.now()){
 if(!Number.isSafeInteger(tenant)||tenant<1||!c||!tenantOk(c,tenant)||!m||!m.id||Number(m.tenantId??m.tenant_id??tenant)!==tenant||!same(m.customerId,c.id)||m.senderType!=='customer')return null;
 const at=Date.parse(m.createdAt||'');if(!Number.isFinite(at)||at>now||now-at>86400000)return null;
 const suppressed=contactSuppressed(c)||c.optedOut===true||c.isTestRecord===true||c.test===true||TRUTH.isQaCustomer(c)||['deleted','duplicate','archived'].includes(norm(c.status));
 const body=FAQs.get(norm(m.body));return !suppressed&&body?{state:'ANSWER',body}:{state:'REVIEW'};
}
// Freeze the reporting cutoff to a UTC hour so the minute worker does not
// rewrite the same report every tick. These are order values, not bank cash.
function valueWindows(asOf){
 if(!Number.isSafeInteger(asOf)||asOf<48*3600000||asOf>8640000000000000)throw Error('FINANCE_SOURCE_UNAVAILABLE');
 const hour=3600000,cutoff=Math.floor(asOf/hour)*hour,d=new Date(cutoff),monthStart=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);
 const bucket=(from,to)=>({start:new Date(from).toISOString(),endExclusive:new Date(to).toISOString(),orderCount:0,orderValueCents:0});
 const last24h=bucket(cutoff-24*hour,cutoff),previous24h=bucket(cutoff-48*hour,cutoff-24*hour),monthToDate=bucket(monthStart,cutoff);
 const buckets=[[last24h,cutoff-24*hour,cutoff],[previous24h,cutoff-48*hour,cutoff-24*hour],[monthToDate,monthStart,cutoff]];
 let atOrAfterCutoffCount=0;
 return {
  add(at,cents){
   if(!Number.isFinite(at)||!Number.isSafeInteger(cents)||cents<=0)throw Error('FINANCE_SOURCE_UNAVAILABLE');
   if(at>=cutoff){atOrAfterCutoffCount++;return;}
   for(const [b,from,to] of buckets)if(at>=from&&at<to){b.orderCount++;b.orderValueCents+=cents;if(!Number.isSafeInteger(b.orderValueCents))throw Error('FINANCE_SOURCE_UNAVAILABLE');}
  },
  report(){
   const deltaCents=last24h.orderValueCents-previous24h.orderValueCents;
   return {asOf:new Date(cutoff).toISOString(),timezone:'UTC',cutoffGranularity:'hour',last24h,previous24h,monthToDate,deltaCents,
    deltaPct:previous24h.orderValueCents>0?Math.round(deltaCents/previous24h.orderValueCents*1000)/10:null,atOrAfterCutoffCount,
    mrrCents:null,bankCashCollectedCents:null,executionAllowed:false,
    basis:'Order values associated with reconciled stored Square capture metadata, excluding duplicates and reversals. Not actual provider settlement, cash, profit or recurring revenue.'};
  }
 };
}
function financeReport(rows,tenant,asOf=Date.now()){
 if(!Number.isSafeInteger(tenant)||tenant<1||!Array.isArray(rows))throw Error('FINANCE_SOURCE_UNAVAILABLE');
 const windows=valueWindows(asOf);
 const orders=rows.filter(o=>tenantOk(o,tenant)&&!testRecord(o)&&norm(o.status)!=='deleted');
 const reversed=o=>/^(refunded|chargeback|charged.back|void|voided|cancelled|canceled)$/i.test(String(o.status||''));
 const captures=orders.filter(o=>!reversed(o)&&E.providerCapturedSquare(o)),ids=new Map(),sqOrders=new Map(),links=new Map(),localIds=new Map();
 const increment=(map,key)=>{if(key)map.set(key,(map.get(key)||0)+1);};
 for(const o of orders){const p=E.proofFields(o);increment(ids,p.id);increment(sqOrders,p.order);increment(links,p.link);increment(localIds,String(o.id??'').trim());}
 const checkoutConflict=o=>{const p=E.proofFields(o);return (p.link&&links.get(p.link)>1)||localIds.get(String(o.id??'').trim())>1;};
 const checkoutReview=orders.filter(checkoutConflict);
 const sharedCheckoutLinkCount=[...links.values()].filter(n=>n>1).length,duplicateLocalOrderIdCount=[...localIds.values()].filter(n=>n>1).length;
 let recordedCaptureCount=0,recordedOrderValueCents=0,duplicateEvidenceCount=0,invalidAmountCount=0;
 const exceptions=[];
 const mark=(o,reason)=>{if(exceptions.length<100)exceptions.push({orderId:String(o.id),reason});};
 for(const o of checkoutReview)mark(o,'CHECKOUT_IDENTITY_CONFLICT');
 for(const o of captures){if(checkoutConflict(o))continue;const p=E.proofFields(o);if(ids.get(p.id)>1||sqOrders.get(p.order)>1){duplicateEvidenceCount++;mark(o,'DUPLICATE_PROVIDER_EVIDENCE');continue;}
  const amount=String(o.price??'');if(!/^\d{1,10}(\.\d{1,2})?$/.test(amount)||Number(amount)<=0){invalidAmountCount++;mark(o,'INVALID_ORDER_VALUE');continue;}
  const cents=Math.round(Number(amount)*100);recordedCaptureCount++;recordedOrderValueCents+=cents;if(!Number.isSafeInteger(recordedOrderValueCents))throw Error('FINANCE_SOURCE_UNAVAILABLE');windows.add(Date.parse(p.completedAt),cents);}
 const statusOnly=orders.filter(o=>!checkoutConflict(o)&&!E.providerCapturedSquare(o)&&!['REFUNDED','CANCELED','CANCELLED','CHARGEBACK','FAILED'].includes(E.proofFields(o).state)&&(E.statusOnlyPayment(o)||/^(paid|completed|fulfilled|delivered)$/i.test(String(o.status||''))));
 for(const o of statusOnly)mark(o,'STATUS_WITHOUT_CAPTURE');
 const manual=orders.filter(o=>!checkoutConflict(o)&&E.manualEvidence(o)&&!E.providerCapturedSquare(o));for(const o of manual)mark(o,'MANUAL_EVIDENCE_REVIEW');
 return {mode:'stored_order_evidence_reconciliation',orderCount:orders.length,recordedCaptureCount,recordedOrderValueCents,duplicateEvidenceCount,invalidAmountCount,statusOnlyCount:statusOnly.length,manualEvidenceCount:manual.length,checkoutIdentityReviewCount:checkoutReview.length,sharedCheckoutLinkCount,duplicateLocalOrderIdCount,exceptions,recordedValueWindows:windows.report(),bankVerified:false,providerLiveVerified:false,ledgerChanged:false};
}
const parse=v=>typeof v==='string'?JSON.parse(v):v;
const match=(a,b)=>{try{return JSON.stringify(parse(a))===JSON.stringify(b)}catch{return false}};
function requireWriter(canWrite){if(typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');}
async function financeCycle({pool,tenant,canWrite,clock=Date.now}){
 requireWriter(canWrite);if(!pool||!Number.isSafeInteger(tenant)||tenant<1)throw Error('FINANCE_SOURCE_UNAVAILABLE');
 const [rows]=await pool.query("SELECT id,tenant_id,customer_name,product,status,price,notes FROM sbc_orders WHERE tenant_id=? AND COALESCE(status,'') <> 'Deleted' ORDER BY id LIMIT 2001",[tenant]);
 if(!Array.isArray(rows)||rows.length>2000)throw Error('FINANCE_SOURCE_UNAVAILABLE');
 const report=financeReport(rows,tenant,clock());
 const read=async()=>{const [r]=await pool.query("SELECT value_json FROM sbc_agent_memory WHERE tenant_id=? AND scope_type='finance_operations' AND scope_id=? AND memory_key='order_evidence_v1' LIMIT 1",[tenant,'orders']);return r[0]?.value_json??null;};
 const old=await read();let created=0;
 if(!match(old,report)){requireWriter(canWrite);await pool.query("INSERT INTO sbc_agent_memory(memory_id,tenant_id,scope_type,scope_id,memory_key,value_json,sensitivity,source_agent,created_at,updated_at) VALUES (?,?,'finance_operations',?,'order_evidence_v1',?,'PRIVATE','FINANCE_OPERATIONS',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE value_json=VALUES(value_json),updated_at=UTC_TIMESTAMP()",['finance_'+hash([tenant,'orders']),tenant,'orders',JSON.stringify(report)]);
  if(!match(await read(),report))throw Error('FINANCE_READBACK_FAILED');created=1;}
 return {created,eligible:report.orderCount,held:report.duplicateEvidenceCount+report.invalidAmountCount+report.statusOnlyCount+report.manualEvidenceCount+report.checkoutIdentityReviewCount,remaining:0};
}
async function workspace(pool){const [rows]=await pool.query('SELECT payload FROM sbc_workspace WHERE id=1 LIMIT 1');const p=parse(rows[0]?.payload);if(!p||!Array.isArray(p.customerMessages)||!Array.isArray(p.customerAccounts)||!Array.isArray(p.tasks))throw Error('SUPPORT_SOURCE_UNAVAILABLE');return p;}
async function supportCycle({service,pool,tenant,canWrite,clock=Date.now,limit=20}){
 requireWriter(canWrite);if(!pool||!service||!Number.isSafeInteger(tenant)||tenant<1)throw Error('SUPPORT_SOURCE_UNAVAILABLE');
 const db=service.db, source=await workspace(pool);let created=0,eligible=0,remaining=0;
 // Unresolved persisted support reviews remain visible even after the message ages out.
 // Count distinct review keys, never other tenants or completed work.
 const pendingReviews=new Set(source.tasks.filter(t=>tenantOk(t,tenant)&&typeof t.journeyTaskKey==='string'&&t.journeyTaskKey.startsWith('support:')&&norm(t.status)!=='completed').map(t=>t.journeyTaskKey));
 let held=pendingReviews.size;
 const latest=new Map();
 for(const m of source.customerMessages){const at=Date.parse(m.createdAt||'');if(!Number.isFinite(at))continue;const prior=latest.get(String(m.customerId));if(!prior||at>=Date.parse(prior.createdAt))latest.set(String(m.customerId),m);}
 for(const m of latest.values()){
  const matches=(db.customers||[]).filter(c=>same(c.id,m.customerId));if(matches.length!==1)continue;const c=matches[0],p=supportPlan(m,c,tenant,clock());if(!p)continue;
  if(!source.customerAccounts.some(a=>same(a.customerId,c.id)&&a.active!==false&&a.passwordHash))continue;
  eligible++;const replyId='agent_support_'+hash([tenant,String(m.id)]),taskKey='support:'+m.id;
  if(source.customerMessages.some(x=>same(x.id,replyId))||source.tasks.some(t=>tenantOk(t,tenant)&&t.journeyTaskKey===taskKey))continue;
  if(created>=Math.min(20,Math.max(1,Number(limit)||20))){remaining++;continue;}
  requireWriter(canWrite);
  const result=await service.transaction(()=>{
   requireWriter(canWrite);
   const current=(db.customers||[]).filter(x=>same(x.id,c.id));if(current.length!==1||!tenantOk(current[0],tenant))return {state:'HELD'};
   const account=(db.customerAccounts||[]).some(a=>same(a.customerId,c.id)&&a.active!==false&&a.passwordHash);
   const thread=(db.customerMessages||[]).filter(x=>same(x.customerId,c.id));const last=thread.reduce((a,x)=>!a||Date.parse(x.createdAt)>=Date.parse(a.createdAt)?x:a,null);
   if(!account||!last||!same(last.id,m.id)||last.body!==m.body||last.createdAt!==m.createdAt)return {state:'HELD'};
   const action=supportPlan(last,current[0],tenant,clock());if(!action)return {state:'HELD'};
   const ordered=thread.slice().sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));const lastStaff=ordered.findLastIndex(x=>x.senderType==='staff'||x.senderType==='system');const outstanding=ordered.slice(lastStaff+1).filter(x=>x.senderType==='customer');
   if(outstanding.length!==1)action.state='REVIEW';
   if((db.customerMessages||[]).some(x=>same(x.id,replyId))||(db.tasks||[]).some(t=>tenantOk(t,tenant)&&t.journeyTaskKey===taskKey))return {state:'EXISTING'};
   if(action.state==='ANSWER'&&(db.customerMessages||[]).length<5000){
    const reply={id:replyId,customerId:c.id,senderType:'staff',senderName:'SBC Automated Support',body:action.body,createdAt:new Date(clock()).toISOString(),readAt:''};db.customerMessages.push(reply);return {state:'ANSWER',reply};
   }
   if(!service.ownerFor(current[0]))return {state:'HELD'};
   const department=supportDepartment(last.body);
   const task=service.task(current[0],department+' · Review customer portal request',taskKey,
    'Open the customer portal conversation and verify the request before taking action.');
   task.receivingDepartment=department;
   task.dueAt=new Date(Date.parse(m.createdAt)+30*60000).toISOString();
   return {state:'REVIEW',taskId:task.id,department,dueAt:task.dueAt};
  },['customerMessages','tasks'],async out=>{
   if(!['ANSWER','REVIEW'].includes(out.state))return;const v=await workspace(pool);
   if(out.state==='ANSWER'&&!v.customerMessages.some(x=>same(x.id,replyId)&&same(x.customerId,c.id)&&x.body===out.reply.body))throw Object.assign(Error('SUPPORT_READBACK_FAILED'),{status:503});
   if(out.state==='REVIEW'&&!v.tasks.some(t=>tenantOk(t,tenant)&&same(t.id,out.taskId)&&t.journeyTaskKey===taskKey&&t.receivingDepartment===out.department&&t.dueAt===out.dueAt))throw Object.assign(Error('SUPPORT_READBACK_FAILED'),{status:503});
  },out=>['ANSWER','REVIEW'].includes(out.state));
  if(['ANSWER','REVIEW'].includes(result.state))created++;
  if(result.state==='REVIEW'||result.state==='HELD')held++;
 }
 return {created,eligible,held,remaining};
}
module.exports={supportPlan,supportCycle,financeReport,financeCycle};
