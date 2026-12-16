'use strict';
const P=require('../enterprise/sbc-connect-policy-v1.cjs');
const {requireTenantContext}=require('../enterprise/tenant-context.cjs');
const BASE='/api/sbc/connect/v1',TABLE='sbc_connect_messages_v1';
const deny=(status,code)=>Object.assign(Error(code),{status});
async function messageQuery(pool,sql,args){try{return await pool.query(sql,args);}catch(e){if(['ER_NO_SUCH_TABLE','ER_BAD_FIELD_ERROR'].includes(e?.code))throw deny(503,'CONNECT_SCHEMA_REQUIRED');throw e;}}
function register(app,{auth,getContext,tenantForRead,requireActivation=false}){
 function context(req,write=false){
  const ctx=getContext(),tenant=tenantForRead(req),identity=requireTenantContext();
  if(Number(identity.tenantId)!==tenant)throw deny(403,'CONNECT_TENANT_MISMATCH');
  const people=P.directory(ctx.db?.users,tenant);
  const actor=people.find(p=>p.id===String(req.user?.id)&&p.role===req.user?.role);
  if(!actor||req.user?.active===false||identity.actorId!==actor.id||identity.role!==actor.role)throw deny(403,'CONNECT_ACCESS_DENIED');
  if(!ctx.mysqlPool||typeof ctx.mysqlPool.query!=='function')throw deny(503,'CONNECT_STORAGE_UNAVAILABLE');
  if(write&&(typeof ctx.connectWriterReady!=='function'||ctx.connectWriterReady()!==true))throw deny(423,'CONNECT_WRITER_REQUIRED');
  return {ctx,tenant,actor,people};
 }
 function endpoint(method,path,write,fn){app[method](BASE+path,auth,async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  try{const c=context(req,write);if(requireActivation){
   if(typeof c.ctx.connectActivation?.read!=='function')throw deny(503,'CONNECT_ACTIVATION_STORAGE_UNAVAILABLE');
   let active;try{active=await c.ctx.connectActivation.read(c.tenant)}catch{throw deny(503,'CONNECT_VAULT_READ_UNAVAILABLE');}
   if(active!==true)throw deny(423,'CONNECT_ACTIVATION_REQUIRED');
  }return res.json({ok:true,...await fn(c,req)});}
  catch(e){const tenantDenied=['TENANT_CONTEXT_MISSING','VALID_TENANT_CONTEXT_REQUIRED','TENANT_DATABASE_ID_INVALID','TENANT_CONTEXT_MISMATCH'].includes(e?.code);return res.status(e.status||(tenantDenied?403:503)).json({ok:false,error:e.status?e.message:tenantDenied?'CONNECT_ACCESS_DENIED':'CONNECT_UNAVAILABLE'});}
 });}
 // Internal read-only workflow alerts use existing task/CRM evidence, independently
 // of the optional message table. Never grants messaging activation or send access.
 async function workflowAlerts(ctx,tenant,actor,people){
  const sources={tasks:Array.isArray(ctx.db?.tasks)?'available':'unavailable',followups:'not_applicable',researchAssignment:'not_applicable'};
  const assignedIds=new Set(),followups=[];
  if(actor.role==='account_manager'){
   if(!(await require('../enterprise/sbc-am-academy-gates-v1.cjs').hasCurrentClearance(ctx.db,actor.id,ctx.mysqlPool)))return {alerts:[],sources:{customerWorkflows:'training_required'}};
   try{
    const [rows]=await ctx.mysqlPool.query("SELECT id,tenant_id,assigned_to,follow_up,status FROM sbc_customers WHERE tenant_id=? AND assigned_to=? AND COALESCE(status,'')<>'Deleted' ORDER BY id LIMIT 501",[tenant,actor.id]);
    if(!Array.isArray(rows)||rows.length>500||rows.some(r=>Number(r.tenant_id)!==tenant||String(r.assigned_to)!==actor.id)||new Set(rows.map(r=>String(r.id))).size!==rows.length)throw Error('ASSIGNMENT_UNVERIFIED');
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),day=['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
    for(const r of rows){assignedIds.add(String(r.id));const d=r.follow_up instanceof Date?r.follow_up.toISOString().slice(0,10):String(r.follow_up||'').slice(0,10);
     if(/^\d{4}-\d{2}-\d{2}$/.test(d)&&d<=day&&!/^(?:deleted|archived|duplicate|lost|do not call|do not contact|dnc|opt out|closed|bad number|wrong number)$/i.test(String(r.status||'').trim()))followups.push({kind:'followup',label:'Recorded follow-up due; review account and contact eligibility.',ref:String(r.id)});
    }
    sources.followups='available';sources.researchAssignment='available';
   }catch{sources.followups='unavailable';sources.researchAssignment='unavailable';}
  }
  const alerts=[...P.taskAlerts(ctx.db?.tasks,tenant,actor,people,Date.now(),assignedIds),...followups];
  return {alerts:alerts.slice(0,100),sources,truncated:alerts.length>100};
 }
 app.get(BASE+'/workflow-alerts',auth,async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  try{const {ctx,tenant,actor,people}=context(req,false);return res.json({ok:true,...await workflowAlerts(ctx,tenant,actor,people),readOnly:true,messagingAvailability:'not_checked'});}
  catch(e){return res.status(e.status||503).json({ok:false,error:e.status?e.message:'WORKFLOW_ALERTS_UNAVAILABLE'});}
 });
 endpoint('get','/inbox',false,async({ctx,tenant,actor,people})=>{
  const [received]=await messageQuery(ctx.mysqlPool,'SELECT id,sender_id,recipient_id,message,priority,created_at,read_at FROM '+TABLE+' WHERE tenant_id=? AND recipient_id=? ORDER BY created_at DESC,id DESC LIMIT 100',[tenant,actor.id]);
  const [sent]=await messageQuery(ctx.mysqlPool,'SELECT id,sender_id,recipient_id,message,priority,created_at,read_at FROM '+TABLE+' WHERE tenant_id=? AND sender_id=? ORDER BY created_at DESC,id DESC LIMIT 100',[tenant,actor.id]);
  const [counts]=await messageQuery(ctx.mysqlPool,'SELECT COUNT(*) AS total FROM '+TABLE+' WHERE tenant_id=? AND recipient_id=? AND read_at IS NULL',[tenant,actor.id]);
  // Internal communication is available to trainees, but customer workflow alerts are not.
  if(actor.role==='account_manager'&&!(await require('../enterprise/sbc-am-academy-gates-v1.cjs').hasCurrentClearance(ctx.db,actor.id,ctx.mysqlPool)))return {received,sent,unread:Number(counts[0].total),people:people.filter(p=>p.id!==actor.id),alerts:[],sources:{customerWorkflows:'training_required'},readOnly:typeof ctx.connectWriterReady!=='function'||ctx.connectWriterReady()!==true};
  const alerts=P.taskAlerts(ctx.db?.tasks,tenant,actor,people);
  const sources={tasks:Array.isArray(ctx.db?.tasks)?'available':'unavailable',followups:'not_applicable',escalation:'not_applicable'};
  if(actor.role==='account_manager'){try{const [rows]=await ctx.mysqlPool.query("SELECT id FROM sbc_customers WHERE tenant_id=? AND assigned_to=? AND follow_up<=UTC_DATE() AND LOWER(status) NOT IN ('deleted','archived','duplicate','lost','do not call','do not contact','dnc','opt out','closed') ORDER BY follow_up LIMIT 100",[tenant,actor.id]);for(const r of rows)alerts.push({kind:'followup',label:'Customer follow-up due; check contact permission',ref:String(r.id)});sources.followups='available';}catch(_){sources.followups='unavailable';}}
  if(actor.role==='owner'){try{const [rows]=await ctx.mysqlPool.query("SELECT COUNT(*) AS total FROM "+TABLE+" WHERE tenant_id=? AND read_at IS NULL AND priority IN ('action','urgent') AND created_at<=UTC_TIMESTAMP()-INTERVAL 24 HOUR",[tenant]);if(Number(rows[0].total)>0)alerts.push({kind:'escalation',label:Number(rows[0].total)+' action/urgent messages unread for 24 hours; check with team',ref:''});sources.escalation='available';}catch(_){sources.escalation='unavailable';}}
  const revenue=await require('../enterprise/sbc-connect-revenue-alerts.cjs').collect({pool:ctx.mysqlPool,tenant,actor});
  alerts.push(...revenue.alerts);Object.assign(sources,revenue.sources);
  return {received,sent,unread:Number(counts[0].total),people:people.filter(p=>p.id!==actor.id),alerts,sources,readOnly:typeof ctx.connectWriterReady!=='function'||ctx.connectWriterReady()!==true};
 });
 endpoint('post','/send',true,async({ctx,tenant,actor,people},req)=>{
  const m=P.validate(req.body,actor,people);
  if(!ctx.connectWriterReady())throw deny(423,'CONNECT_WRITER_REQUIRED');
  try{await messageQuery(ctx.mysqlPool,'INSERT INTO '+TABLE+' (tenant_id,id,sender_id,recipient_id,message,priority,created_at) VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(3))',[tenant,m.id,actor.id,m.to,m.message,m.priority]);}
  catch(e){if(e.code!=='ER_DUP_ENTRY')throw e;}
  const [rows]=await messageQuery(ctx.mysqlPool,'SELECT id,recipient_id,message,priority FROM '+TABLE+' WHERE tenant_id=? AND sender_id=? AND id=? LIMIT 1',[tenant,actor.id,m.id]);
  if(rows.length!==1||rows[0].recipient_id!==m.to||rows[0].message!==m.message||rows[0].priority!==m.priority)throw deny(409,'CONNECT_MESSAGE_CONFLICT');
  return {id:m.id,stored:true};
 });
 endpoint('post','/read',true,async({ctx,tenant,actor},req)=>{
  const id=String(req.body?.id||''),sender=String(req.body?.sender||'');
  if(!/^[a-f0-9-]{36}$/i.test(id)||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(sender))throw deny(422,'INVALID_MESSAGE');
  if(!ctx.connectWriterReady())throw deny(423,'CONNECT_WRITER_REQUIRED');
  await messageQuery(ctx.mysqlPool,'UPDATE '+TABLE+' SET read_at=COALESCE(read_at,UTC_TIMESTAMP(3)) WHERE tenant_id=? AND recipient_id=? AND sender_id=? AND id=?',[tenant,actor.id,sender,id]);
  const [rows]=await messageQuery(ctx.mysqlPool,'SELECT read_at FROM '+TABLE+' WHERE tenant_id=? AND recipient_id=? AND sender_id=? AND id=?',[tenant,actor.id,sender,id]);
  if(rows.length!==1||!rows[0].read_at)throw deny(404,'CONNECT_MESSAGE_NOT_FOUND');
  return {acknowledged:true};
 });
}
module.exports={register};
