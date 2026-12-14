'use strict';
const {createHash,createHmac}=require('node:crypto');
const {baseUrl,parseNotes}=require('./v66112-officebox-postcommit.cjs');
const DAY=86400000;
const {receiptEvidence}=require('./sbc-officebox-revenue360.cjs');
const requireProof=(value,code)=>{if(!value)throw Object.assign(Error(code),{code});};
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9._:-]{6,120}$/.test(value);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Square invoice dates use the subscription timezone. The first instant
// of the named local day also works during daylight-saving transitions.
function startOfDay(date,timezone){
 requireProof(/^\d{4}-\d{2}-\d{2}$/.test(date)&&timezone,'SUBSCRIPTION_DATE_REQUIRED');
 const noon=Date.parse(date+'T12:00:00Z');
 requireProof(Number.isFinite(noon)&&new Date(noon).toISOString().slice(0,10)===date,'SUBSCRIPTION_DATE_INVALID');
 const format=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'});
 const localDate=ms=>{
  const parts=Object.fromEntries(format.formatToParts(ms).map(p=>[p.type,p.value]));
  return [parts.year,parts.month,parts.day].join('-');
 };
 let lo=noon-2*DAY,hi=noon+DAY;
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(localDate(mid)<date)lo=mid+1;else hi=mid;}
 requireProof(localDate(lo)===date,'SUBSCRIPTION_DATE_INVALID');
 return lo;
}
async function readEvidence({notes,customerId,orderId},api,now){
 const consent=notes.monthlyCheckout;
 requireProof(consent?.customerId===customerId&&identifier(notes.squarePaymentId)&&identifier(notes.squareOrderId),'SUBSCRIPTION_BINDING_REQUIRED');
 const {payment}=await api('/v2/payments/'+encodeURIComponent(notes.squarePaymentId));
 requireProof(payment?.id===notes.squarePaymentId&&payment.order_id===notes.squareOrderId&&payment.location_id===consent.location&&
  payment.status==='COMPLETED'&&payment.amount_money?.amount===consent.amount&&payment.amount_money.currency==='USD'&&identifier(payment.customer_id),'SUBSCRIPTION_PAYMENT_MISMATCH');
 const existing=notes.monthlyEntitlement?.subscriptionId;
 let subscription;
 if(existing){
  ({subscription}=await api('/v2/subscriptions/'+encodeURIComponent(existing)));
 }else{
  const result=await api('/v2/subscriptions/search',{method:'POST',body:{query:{filter:{customer_ids:[payment.customer_id],location_ids:[consent.location]}}}});
  const candidates=(result.subscriptions||[]).filter(s=>s.plan_variation_id===consent.variation&&s.customer_id===payment.customer_id&&s.location_id===consent.location);
  requireProof(candidates.length===1&&!result.cursor,'SUBSCRIPTION_IDENTITY_UNCONFIRMED');
  subscription=candidates[0];
 }
 requireProof(identifier(subscription?.id)&&(!existing||existing===subscription.id)&&subscription.customer_id===payment.customer_id&&
  subscription.location_id===consent.location&&subscription.plan_variation_id===consent.variation,'SUBSCRIPTION_IDENTITY_UNCONFIRMED');
 const invoiceFor=async id=>{
  requireProof(identifier(id),'SUBSCRIPTION_INVOICE_REQUIRED');
  const {invoice}=await api('/v2/invoices/'+encodeURIComponent(id));
  requireProof(invoice?.id===id&&invoice.subscription_id===subscription.id&&invoice.location_id===consent.location&&
   invoice.primary_recipient?.customer_id===payment.customer_id,'SUBSCRIPTION_INVOICE_MISMATCH');return invoice;
 };
 const ids=subscription.invoice_ids||[];
 if(!existing){
  const first=await invoiceFor(ids.at(-1));
  requireProof(first.order_id===payment.order_id,'SUBSCRIPTION_FIRST_INVOICE_NOT_BOUND');
 }
 const base={billingProvider:'SQUARE_SUBSCRIPTIONS',subscriptionId:subscription.id,orderId,paymentReference:payment.id,plan:consent.plan};
 const reversed=p=>Boolean(p.refund_ids?.length||(p.refunded_money&&
  (p.refunded_money.currency!=='USD'||p.refunded_money.amount!==0)));
 if(reversed(payment)||['CANCELED','DEACTIVATED'].includes(subscription.status))
  return {...base,status:'CANCELED',providerStatus:subscription.status};
 if(subscription.status==='PAUSED')return {...base,status:'PAST_DUE',providerStatus:'PAUSED'};
 requireProof(subscription.status==='ACTIVE','SUBSCRIPTION_NOT_ACTIVE');
 const invoice=await invoiceFor(ids[0]);
 const [request]=invoice.payment_requests||[];
 if(invoice.status!=='PAID'){
  // A future invoice must never suspend the already-paid period early.
  return null;
 }
 requireProof(invoice.payment_requests?.length===1&&request?.total_completed_amount_money?.amount===consent.amount&&
  request.total_completed_amount_money.currency==='USD','SUBSCRIPTION_INVOICE_AMOUNT_UNCONFIRMED');
 const {order}=await api('/v2/orders/'+encodeURIComponent(invoice.order_id));
 requireProof(order?.id===invoice.order_id&&order.location_id===consent.location&&order.tenders?.length===1,'SUBSCRIPTION_PAID_ORDER_UNCONFIRMED');
 const tender=order.tenders[0],captureId=tender.payment_id||tender.id;
 requireProof(identifier(captureId),'SUBSCRIPTION_PAYMENT_MISSING');
 const current=captureId===payment.id?payment:(await api('/v2/payments/'+encodeURIComponent(captureId))).payment;
 requireProof(current?.id===captureId&&current.order_id===invoice.order_id&&current.location_id===consent.location&&current.status==='COMPLETED'&&
  current.amount_money?.amount===consent.amount&&current.amount_money.currency==='USD','SUBSCRIPTION_PAYMENT_MISMATCH');
 if(reversed(current))return {...base,status:'PAST_DUE',providerStatus:'REFUNDED'};
 const start=startOfDay(request.due_date,subscription.timezone);
 const endDate=subscription.charged_through_date;
 startOfDay(endDate,subscription.timezone);
 const nextDay=new Date(Date.parse(endDate+'T12:00:00Z')+DAY).toISOString().slice(0,10);
 const end=startOfDay(nextDay,subscription.timezone);
 requireProof(start<=now&&end>start&&end-start<=32*DAY,'SUBSCRIPTION_PERIOD_UNCONFIRMED');
 return end<=now?{...base,status:'EXPIRED',providerStatus:'ACTIVE'}:
  {...base,status:'ACTIVE',providerStatus:'ACTIVE',currentPeriodStart:new Date(start).toISOString(),currentPeriodEnd:new Date(end).toISOString()};
}
async function signedPost(dep,path,payload,header){
 const raw=JSON.stringify(payload),ts=String(Math.floor(Date.now()/1000));
 const signature=createHmac('sha256',dep.secret).update(ts+'.'+raw).digest('hex');
 const response=await dep.fetch(baseUrl(dep.baseUrl)+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
  headers:{'content-type':'application/json','x-sbc-timestamp':ts,[header]:'sha256='+signature},body:raw});
 requireProof(response.ok,'OFFICE_BOX_SYNC_NOT_ACKNOWLEDGED');
 return response.json();
}
async function syncOrder(row,dep){
 const notes=parseNotes(row.notes),intent=notes.monthlyCheckout;
 if(!intent||intent.environment!==dep.environment||intent.location!==dep.locationId||!identifier(notes.officeBoxV2CorrelationId))return 'pending';
 const lookup={schema:'sbc.office-box.activation-lookup.v1',correlationId:notes.officeBoxV2CorrelationId,customerId:row.customer_id,orderId:row.id,plan:intent.plan};
 const {ok,data}=await signedPost(dep,'/api/sbc/activation-status',lookup,'x-sbc-signature-v2');
 requireProof(ok&&data?.schema==='sbc.office-box.activation-status.v1'&&['correlationId','customerId','orderId','plan'].every(k=>data[k]===lookup[k]),'ACTIVATION_BINDING_UNCONFIRMED');
 if(data.status!=='ACTIVATED')return 'pending';
 requireProof(/^tenant_[0-9a-f]{16}$/.test(data.tenantId),'ACTIVATION_BINDING_UNCONFIRMED');
 const proof=await readEvidence({notes,customerId:row.customer_id,orderId:row.id},dep.api,Date.now());
 if(!proof)return 'pending';
 const payload={schema:'sbc.office-box.entitlement.v1',tenantId:data.tenantId,customerId:row.customer_id,...proof};
 const snapshot=digest(payload);
 const unchanged=notes.monthlyEntitlement?.snapshot===snapshot;
 const checkedAt=dep.service.now(),evidence=receiptEvidence(proof,intent,checkedAt);
 if(unchanged&&(!evidence||Date.parse(checkedAt)-Date.parse(notes.monthlyEntitlement?.revenueEvidence?.checkedAt)<60*60000))return 'unchanged';
 const update=async fn=>dep.service.transaction(()=>{
  const order=dep.service.db.orders.find(o=>o.id===row.id&&o.customerId===row.customer_id&&Number(o.tenantId)===Number(row.tenant_id));
  requireProof(order,'LOCAL_ORDER_MISSING');const local=parseNotes(order.notes);
  requireProof(local.monthlyCheckout?.requestKey===intent.requestKey,'LOCAL_ORDER_CHANGED');
  const result=fn(local);order.notes=JSON.stringify(local);order.updatedAt=dep.service.now();return result;
 },['orders']);
 if(unchanged){await update(local=>{requireProof(local.monthlyEntitlement?.snapshot===snapshot&&!local.monthlyEntitlementPending,'ENTITLEMENT_RECEIPT_SUPERSEDED');local.monthlyEntitlement.revenueEvidence=evidence;});return 'unchanged';}
 const event=await update(local=>{
  if(local.monthlyEntitlementPending?.snapshot===snapshot)return local.monthlyEntitlementPending.event;
  const verifiedAt=dep.service.now();
  const event={...payload,eventId:'sbc_evt_'+digest([snapshot,verifiedAt]).slice(0,40),verifiedAt};
  local.monthlyEntitlementPending={snapshot,event};return event;
 });
 const ack=await signedPost(dep,'/api/sbc/entitlements',event,'x-sbc-signature');
 requireProof(ack.ok&&ack.accepted&&ack.eventId===event.eventId&&ack.status===event.status&&ack.plan===event.plan,'ENTITLEMENT_RECEIPT_MISMATCH');
 await update(local=>{
  requireProof(local.monthlyEntitlementPending?.event.eventId===event.eventId,'ENTITLEMENT_RECEIPT_SUPERSEDED');
  local.monthlyEntitlement={snapshot,subscriptionId:event.subscriptionId,status:event.status,verifiedAt:event.verifiedAt,eventId:event.eventId,revenueEvidence:receiptEvidence(proof,intent,dep.service.now())};
  delete local.monthlyEntitlementPending;
 });
 return 'acknowledged';
}
let latestSweep=null;
function workerHealth(tenantId,now=Date.now()){
 if(!latestSweep||latestSweep.tenantId!==Number(tenantId))return {status:'NO_RUN_OBSERVED'};
 const {tenantId:scope,...run}=latestSweep;
 return {...run,stale:now-Date.parse(run.finishedAt)>15*60*1000};
}
function createSweep(getDeps){
 let running=false,cursor='';
 return async function sweep(){
  if(running)return;
  const dep=getDeps();if(!dep)return;running=true;
  const run={tenantId:Number(dep.tenantId),startedAt:new Date().toISOString(),status:'COMPLETED',scanned:0,acknowledged:0,unchanged:0,pending:0,held:0};
  try{
   const [rows]=await dep.pool.query("SELECT id,tenant_id,customer_id,notes FROM sbc_orders WHERE tenant_id=? AND id>? AND JSON_EXTRACT(IF(JSON_VALID(notes),notes,'{}'),'$.monthlyCheckout') IS NOT NULL ORDER BY id LIMIT 10",[dep.tenantId,cursor]);
   for(const row of rows){
    if(!getDeps()){run.status='INTERRUPTED';break;}
    run.scanned++;
    try{const result=await syncOrder(row,dep);run[result]++;}catch(e){run.held++;dep.report(row.id,e.code||'PROVIDER_UNCONFIRMED');}
    cursor=row.id;
   }
   if(rows.length<10&&run.status==='COMPLETED')cursor='';
  }catch(e){run.status='FAILED';throw e;}finally{latestSweep={...run,finishedAt:new Date().toISOString()};running=false;}
 };
}
module.exports={startOfDay,readEvidence,syncOrder,createSweep,workerHealth};
