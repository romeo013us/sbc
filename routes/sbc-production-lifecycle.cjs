'use strict';
const P=require('../enterprise/sbc-production-lifecycle.cjs');
const A=require('../enterprise/sbc-production-artifacts.cjs'),F=require('../enterprise/sbc-production-followup.cjs');
function register(app,{auth,getDb,tenantForRead,ownership,unique,writerReady,readReady,serialize,save,verifyPaidOrder,verifyDelivery,getPool,resolveFollowupManager}){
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
 const artifactStore=()=>A.createStore(typeof getPool==='function'?getPool():null);
 function artifactTask(req){
  const ctx=context(req),task=unique(ctx.db.tasks,req.params.id);
  if(!task||!scoped(ctx,task))throw Object.assign(Error('PRODUCTION_ASSIGNMENT_NOT_FOUND'),{status:404});
  if(!readReady())throw Object.assign(Error('PRODUCTION_READ_UNAVAILABLE'),{status:503});
  return {ctx,task};
 }
 const artifactError=(res,e)=>error(res,e.status||503,e.status?e.message:'PRODUCTION_ARTIFACT_STORE_UNAVAILABLE');
 app.get(path+'/lifecycle/:id/artifacts',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const {ctx,task}=artifactTask(req);return res.json({ok:true,artifacts:await artifactStore().list(ctx.tenant,String(task.id))});}
  catch(e){return artifactError(res,e);}
 });
 app.get(path+'/lifecycle/:id/artifacts/:sha',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const {ctx,task}=artifactTask(req),file=await artifactStore().get(ctx.tenant,String(task.id),req.params.sha);
   if(!file)return error(res,404,'PRODUCTION_ARTIFACT_NOT_FOUND');
   const filename=/^[A-Za-z0-9][A-Za-z0-9_. -]{0,119}$/.test(file.name)?file.name:'proof-'+file.sha;
   res.setHeader('Content-Type','application/octet-stream');res.setHeader('X-Content-Type-Options','nosniff');
   res.setHeader('Content-Disposition','attachment; filename="'+filename+'"');
   return res.send(file.content);
  }catch(e){return artifactError(res,e);}
 });
 app.post(path+'/lifecycle/:id/artifacts',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{return await serialize(async()=>{
   const {ctx,task}=artifactTask(req);
   if(!writerReady())return error(res,423,'PUBLISHED_WRITER_REQUIRED');
   if(ctx.actor.role!=='fulfillment'||!['IN_PRODUCTION','REVISION_REQUIRED'].includes(P.phase(task))||['Completed','Cancelled','Canceled'].includes(task.status))return error(res,403,'PRODUCTION_ARTIFACT_UPLOAD_DENIED');
   if(task.customerId&&(!task.production?.orderId||typeof verifyPaidOrder!=='function'||await verifyPaidOrder(ctx.tenant,task.customerId,task.production.orderId)!==true))return error(res,409,'VERIFIED_CUSTOMER_ORDER_REQUIRED');
   const file=A.decode(req.body);
   if(!writerReady())return error(res,423,'PUBLISHED_WRITER_REQUIRED');
   const saved=await artifactStore().put(ctx.tenant,String(task.id),String(ctx.actor.id),file);
   return res.json({ok:true,artifact:saved});
  });}catch(e){return artifactError(res,e);}
 });
 app.get(path+'/lifecycle',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const ctx=context(req);
   if(!readReady())return error(res,503,'PRODUCTION_READ_UNAVAILABLE');
   const rows=(ctx.db.tasks||[]).filter(t=>scoped(ctx,t)&&(t.production||!['completed','cancelled','canceled'].includes(String(t.status||'').toLowerCase()))).sort((a,b)=>Number(['completed','cancelled','canceled'].includes(String(a.status||'').toLowerCase()))-Number(['completed','cancelled','canceled'].includes(String(b.status||'').toLowerCase()))||(Date.parse(a.dueAt)||Infinity)-(Date.parse(b.dueAt)||Infinity)||String(a.id).localeCompare(String(b.id)));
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
   if(req.body.action==='submit_proof'&&String(req.body.reference||'').startsWith('artifact:')){
    const digest=String(req.body.reference).slice(9);
    if(!await artifactStore().get(ctx.tenant,String(task.id),digest))return error(res,409,'PRODUCTION_ARTIFACT_NOT_FOUND');
   }
   let handoff=null,priorHandoff=null,handoffIndex=-1;
   if(task.customerId&&['record_delivery','record_followup'].includes(req.body.action)){
    const manager=typeof resolveFollowupManager==='function'?await resolveFollowupManager(ctx.tenant,String(task.customerId)):null;
    const planned=F.plan({task:result.task,owner:ctx.actor,manager});
    if(!planned)return error(res,409,'PRODUCTION_FOLLOWUP_PLAN_REQUIRED');
    const matching=ctx.db.tasks.filter(t=>String(t.id)===planned.id);
    if(matching.length>1)return error(res,409,'PRODUCTION_FOLLOWUP_CONFLICT');
    priorHandoff=matching[0]||null;
    if(priorHandoff&&(Number(priorHandoff.tenantId)!==ctx.tenant||String(priorHandoff.customerId)!==String(task.customerId)||priorHandoff.productionFollowUp?.orderId!==planned.productionFollowUp.orderId))return error(res,409,'PRODUCTION_FOLLOWUP_CONFLICT');
    handoff=priorHandoff||planned;
    if(req.body.action==='record_followup')handoff={...handoff,status:'Completed',completedBy:String(ctx.actor.id),completedAt:result.task.updatedAt,updatedAt:result.task.updatedAt,completionBasis:'owner_attested_customer_followup',productionFollowUp:{...handoff.productionFollowUp,evidenceReference:req.body.reference}};
    result.task.production.followupTaskId=handoff.id;
   }
   if(!writerReady())return error(res,423,'PUBLISHED_WRITER_REQUIRED');
   const index=ctx.db.tasks.indexOf(task);
   ctx.db.tasks[index]=result.task;
   if(handoff){
    if(priorHandoff){handoffIndex=ctx.db.tasks.indexOf(priorHandoff);ctx.db.tasks[handoffIndex]=handoff;}
    else ctx.db.tasks.push(handoff);
   }
   try{
    const saved=await save();if(saved?.skipped)throw Error('Skipped save');
   }catch(_){
    if(ctx.db.tasks[index]===result.task)ctx.db.tasks[index]=task;
    if(handoff){
     if(priorHandoff&&ctx.db.tasks[handoffIndex]===handoff)ctx.db.tasks[handoffIndex]=priorHandoff;
     else if(!priorHandoff){const i=ctx.db.tasks.indexOf(handoff);if(i>=0)ctx.db.tasks.splice(i,1);}
    }
    return error(res,503,'PRODUCTION_SAVE_NOT_CONFIRMED');
   }
   return res.json({ok:true,replayed:false,task:P.view(result.task,ctx.actor),followupTaskId:handoff?.id||null,contactSent:false});
  });}catch(e){return error(res,e.status||503,e.status?e.message:'PRODUCTION_SAVE_NOT_CONFIRMED');}
 });
}
module.exports={register};
