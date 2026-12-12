'use strict';
const {isDeepStrictEqual}=require('node:util');
// A signed notification is not payment proof. Acknowledge only a persisted receipt.
function createSquareWebhook(getContext){
 const inFlight=new Map(),pendingRecords=new WeakSet();
 const unavailable=res=>res.status(503).json({error:'Webhook receipt could not be durably recorded; please retry.'});
 const ready=ctx=>Boolean(ctx.mysqlPool)&&typeof ctx.writerReady==='function'&&ctx.writerReady()===true;
 const handler=async(req,res)=>{
  const ctx=getContext();const {squareSignatureValid,safeJsonParse,squareWebhookRecords,processPendingSquareWebhooks,now,saveData,MONETIZATION_QUEUE}=ctx;
  const raw=req.rawBody?.toString('utf8')||JSON.stringify(req.body||{});
  const sig=req.headers['x-square-hmacsha256-signature'];
  if(!squareSignatureValid(raw,sig))return res.status(403).json({error:'Invalid Square webhook signature.'});
  let event;try{event=safeJsonParse(raw,{});}catch{return res.status(400).json({error:'Invalid webhook JSON.'});}
  if(!event||typeof event!=='object'||Array.isArray(event)||typeof event.event_id!=='string'||!event.event_id.trim()||event.event_id.length>200||event.event_id!==event.event_id.trim()||typeof event.type!=='string'||!event.type.trim())return res.status(400).json({error:'Square event_id is required.'});
  const eventId=event.event_id;
  const conflict=()=>res.status(409).json({error:'Square event identity conflict.'});
  if(!ready(ctx))return unavailable(res);
  // A duplicate received during the first write must not acknowledge an in-memory receipt.
  const pending=inFlight.get(eventId);
  if(pending){const result=await pending;if(!result||!ready(ctx))return unavailable(res);if(!isDeepStrictEqual(result.payload,event))return conflict();return res.status(200).json({ok:true,duplicate:true,queued:result.status!=='PROCESSED'});}
  const events=squareWebhookRecords(),existing=events.find(x=>x.eventId===eventId);
  if(existing){
   if(!isDeepStrictEqual(existing.payload,event))return conflict();
   if(existing.status==='RETRY')Promise.resolve().then(()=>processPendingSquareWebhooks()).catch(()=>{});
   return res.status(200).json({ok:true,duplicate:true,queued:existing.status!=='PROCESSED'});
  }
  // Preserve unprocessed and reconciliation-required records. Only legacy
  // processed history may be retired to respect the existing bounded cache.
  let retired=null,retiredIndex=-1;
  if(events.length>=5000){
   if(events.length>5000)return unavailable(res);
   for(let i=events.length-1;i>=0;i--){if(events[i].status==='PROCESSED'&&!pendingRecords.has(events[i])){retiredIndex=i;break;}}
   if(retiredIndex<0)return unavailable(res);
   retired=events.splice(retiredIndex,1)[0];
  }
  const rec={eventId,type:String(event.type||''),status:'RECEIVED',createdAt:now(),receivedAt:now(),attempts:0,payload:event};
  pendingRecords.add(rec);events.unshift(rec);
  const persist=(async()=>{
   try{
    if(!ready(ctx))throw Error('WRITER_UNAVAILABLE');
    const result=await saveData();
    if(result?.skipped===true||result?.persisted===false||!ready(ctx))throw Error('RECEIPT_PERSISTENCE_UNCONFIRMED');
    return rec;
   }catch{
    const i=events.indexOf(rec);if(i>=0)events.splice(i,1);
    if(retired&&!events.some(x=>x.eventId===retired.eventId))events.splice(Math.min(retiredIndex,events.length),0,retired);
    return null;
   }finally{pendingRecords.delete(rec);}
  })();
  inFlight.set(eventId,persist);
  let saved;try{saved=await persist;}finally{if(inFlight.get(eventId)===persist)inFlight.delete(eventId);}
  if(!saved)return unavailable(res);
  res.status(200).json({ok:true,received:true,queued:true});
  // Queue failure never erases the durable receipt; the existing retry worker can recover it.
  Promise.resolve().then(()=>MONETIZATION_QUEUE.enqueue({pool:ctx.mysqlPool,tenantId:1,eventType:'square.webhook',payload:{event},idempotencyKey:'square:'+eventId})).catch(()=>processPendingSquareWebhooks()).catch(()=>{});
 };
 handler.receiptPending=rec=>pendingRecords.has(rec);
 return handler;
}
module.exports={createSquareWebhook};
