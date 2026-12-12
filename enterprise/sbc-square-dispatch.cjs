'use strict';
const {isDeepStrictEqual}=require('node:util');
const {outcome}=require('./v6671-square-webhook-readback.cjs');
// Both the restart sweep and the HTTP route feed the same queue. Only a
// claimed job can invoke the payment handler. A receipt is not an execution.
function createDispatch({getPool,writerReady,records,receiptPending,queue,processPayment,save,now}){
 const admitted=new WeakSet(),orders=new Map();
 let sweep=null,cursor=0;
 const writable=pool=>Boolean(pool&&getPool()===pool&&writerReady()===true);
 const review=()=>({ok:false,status:'RECONCILIATION_REQUIRED'});
 async function feed(){
  const pool=getPool();
  if(!writable(pool))return;
  const pending=records().filter(r=>!receiptPending(r)&&!admitted.has(r)&&!r.processedAt&&
   ['RECEIVED','RETRY'].includes(r.status)&&Number(r.attempts||0)<10);
  const offset=cursor%Math.max(pending.length,1);
  const batch=pending.slice(offset).concat(pending.slice(0,offset)).slice(0,25);
  cursor=offset+batch.length;
  let failed=0;
  for(const rec of batch){
   if(!writable(pool))break;
   try{
    const result=await queue.enqueue({pool,tenantId:1,eventType:'square.webhook',payload:{event:rec.payload},idempotencyKey:'square:'+rec.eventId});
    if(result?.ok!==true)throw Error('INSERT_UNCONFIRMED');
    admitted.add(rec);
   }catch{failed++;}
  }
  if(failed)throw Error('SQUARE_RECEIPTS_REQUIRE_REVIEW');
 }
 function recover(){
  if(!sweep)sweep=feed().finally(()=>{sweep=null;});
  return sweep;
 }
 async function execute(job){
  const {pool,payload,tenantId}=job,event=payload?.event;
  if(tenantId!==1||job.eventType!=='square.webhook'||!event?.event_id||!writable(pool))return review();
  const matches=records().filter(r=>r.eventId===event.event_id),rec=matches[0];
  if(matches.length!==1||receiptPending(rec)||!isDeepStrictEqual(rec.payload,event))return review();
  if(rec.status==='PROCESSED'&&rec.processedAt&&rec.result)return rec.result;
  if(!['RECEIVED','RETRY'].includes(rec.status)||rec.processedAt)return review();
  admitted.add(rec);
  const payment=event.data?.object?.payment||event.data?.object;
  const isPayment=['payment.updated','payment.created'].includes(event.type);
  const key=isPayment?payment?.order_id||payment?.id:event.event_id;
  // Distinct Square notifications can refer to the same order. The app's
  // writer lease gives one process authority. Serialize those reads there.
  const previous=orders.get(key)||Promise.resolve();
  const work=previous.catch(()=>{}).then(async()=>{
   if(!writable(pool)||!records().includes(rec))return review();
   let result;
   if(!isPayment)result={ignored:true,type:event.type};
   else if(!key||!payment?.id||!payment?.status)result=review();
   else result=await processPayment(event,()=>writable(pool));
   if(!writable(pool))throw Error('BILLING_WRITER_UNAVAILABLE');
   if(result?.retryableRead===true&&result.ok===false&&result.code==='SQUARE_READ_UNAVAILABLE'&&job.attempt<8)return result;
   const before={...rec};
   rec.status=outcome(result);rec.processedAt=now();rec.result=result;rec.lastError='';
   try{
    const stored=await save();
    if(stored?.skipped||stored?.persisted===false||!writable(pool))throw Error('UNCONFIRMED');
   }catch{
    for(const field of ['processedAt','result','lastError'])delete rec[field];
    Object.assign(rec,before);
    throw Error('SQUARE_RESULT_WRITE_UNCONFIRMED');
   }
   return result;
  });
  orders.set(key,work);
  try{return await work;}finally{if(orders.get(key)===work)orders.delete(key);}
 }
 return {recover,execute};
}
module.exports={createDispatch};
