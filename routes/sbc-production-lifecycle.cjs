'use strict';
const P=require('../enterprise/sbc-production-lifecycle.cjs');
function register(app,{auth,getDb,tenantForRead,ownership,unique,writerReady,readReady,serialize,save,verifyPaidOrder,verifyDelivery}){
 const path='/api/production-workstation';
 const error=(res,status,code)=>res.status(status).json({ok:false,error:code});
 const context=req=>{
  const db=getDb(),tenant=Number(tenantForRead(req)),actor=unique(db.users,req.user?.id);
  if(!Number.isSafeInteger(tenant)||tenant<1||!actor||actor.active===false||!['owner','fulfillment'].includes(actor.role)||actor.role!==req.user.role||Number(actor.tenantId??actor.tenant_id)!==tenant)throw Object.assign(Error('PRODUCTION_ACCESS_DENIED'),{status:403});
  return {db,tenant,actor};
 };
 const scoped=(ctx,t)=>{
  const worker=unique(ctx.db.users,t.assignedTo);
  return ownership(t)===ctx.tenant&&worker&&worker.role==='fulfillment'&&Number(worker.tenantId??worker.tenant_id)===ctx.tenant&&(ctx.actor.role==='owner'||String(t.assignedTo)===String(ctx.actor.id));
 };
 app.get(path+'/lifecycle',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const ctx=context(req);
   if(!readReady())return error(res,503,'PRODUCTION_READ_UNAVAILABLE');
   const rows=(ctx.db.tasks||[]).filter(t=>scoped(ctx,t)&&(t.production||!['completed','cancelled','canceled'].includes(String(t.status||'').toLowerCase()))).sort((a,b)=>(Date.parse(a.dueAt)||Infinity)-(Date.parse(b.dueAt)||Infinity)||String(a.id).localeCompare(String(b.id)));
   return res.json({ok:true,readOnly:!writerReady(),total:rows.length,tasks:rows.slice(0,100).map(t=>P.view(t,ctx.actor))});
  }catch(e){return error(res,e.status||503,e.status?e.message:'PRODUCTION_READ_UNAVAILABLE');}
 });
 app.post(path+'/lifecycle/:id',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{return await serialize(async()=>{
   const ctx=context(req);
   if(!writerReady())return error(res,423,'PUBLISHED_WRITER_REQUIRED');
   const task=unique(ctx.db.tasks,req.params.id);
   if(!task||!scoped(ctx,task))return error(res,404,'PRODUCTION_ASSIGNMENT_NOT_FOUND');
   const result=P.transition({...task,tenantId:ctx.tenant},ctx.actor,req.body);
   if(!result.replayed&&task.customerId){
    const orderId=result.task.production?.orderId;
    if(!orderId||typeof verifyPaidOrder!=='function'||await verifyPaidOrder(ctx.tenant,task.customerId,orderId)!==true)return error(res,409,'VERIFIED_CUSTOMER_ORDER_REQUIRED');
    if(['record_delivery','complete'].includes(req.body.action)&&(typeof verifyDelivery!=='function'||await verifyDelivery(ctx.tenant,orderId)!==true))return error(res,409,'DURABLE_ORDER_DELIVERY_EVIDENCE_REQUIRED');
   }
   if(result.replayed)return res.json({ok:true,replayed:true,task:P.view(task,ctx.actor)});
   const index=ctx.db.tasks.indexOf(task);
   ctx.db.tasks[index]=result.task;
   try{
    const saved=await save();if(saved?.skipped)throw Error('Skipped save');
   }catch(_){
    if(ctx.db.tasks[index]===result.task)ctx.db.tasks[index]=task;
    return error(res,503,'PRODUCTION_SAVE_NOT_CONFIRMED');
   }
   return res.json({ok:true,replayed:false,task:P.view(result.task,ctx.actor)});
  });}catch(e){return error(res,e.status||503,e.status?e.message:'PRODUCTION_SAVE_NOT_CONFIRMED');}
 });
}
module.exports={register};
