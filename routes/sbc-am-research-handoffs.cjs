'use strict';
// Reuse workforce task storage and the existing serialized writer / researcher UI.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const sameTask=(a,b)=>isDeepStrictEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));
const {ISSUES,researchInput}=require('../enterprise/sbc-am-workday-360.cjs');
const active=u=>u?.active!==false&&(!u?.expiresAt||(Number.isFinite(Date.parse(u.expiresAt))&&Date.parse(u.expiresAt)>Date.now()));
function register(app,{auth,getDb,tenantForRead,ownership,unique,writerReady,readReady,serialize,save,getPool}){
 const send=(res,status,error)=>res.status(status).json({ok:false,error});
 const actorFor=req=>{const tenant=tenantForRead(req),actor=unique(getDb().users,req.user?.id);return tenant&&actor&&ownership(actor)===tenant&&active(actor)&&req.user?.active!==false&&actor.role===req.user?.role&&['account_manager','owner'].includes(actor.role)?{tenant,actor}:null;};
 const readTasks=async()=>{const [rows]=await getPool().query("SELECT JSON_EXTRACT(payload,'$.tasks') AS tasks FROM sbc_workspace WHERE id=1 LIMIT 2");const raw=rows?.length===1?rows[0].tasks:null,items=typeof raw==='string'?JSON.parse(raw):raw;if(!Array.isArray(items))throw Error('RESEARCH_READBACK_UNAVAILABLE');return items;};
 const view=t=>({id:String(t.id),customerId:String(t.customerId),businessName:String(t.customerName||''),issue:t.amResearchV1?.issue||'MISSING_CONTACT',status:String(t.status||'Open'),researcher:String(t.assignedToName||''),updatedAt:t.updatedAt||t.createdAt||null,reviewRequired:String(t.status)==='Completed'&&!t.researchDecision,contactAuthorized:false});
 const isResearch=t=>t?.amResearchV1?.schema===1||t?.phoneResearchHandoff===true;
 const scoped=(t,tenant)=>ownership(t)===tenant&&isResearch(t);
 const accountRows=async(tenant,actor,id)=>{const params=[tenant];let sql='SELECT id,tenant_id,assigned_to,status,business_name,phone FROM sbc_customers WHERE tenant_id=?';if(actor.role!=='owner'){sql+=' AND assigned_to=?';params.push(String(actor.id));}if(id){sql+=' AND id=?';params.push(id);}sql+=" AND COALESCE(status,'')<>'Deleted' ORDER BY id LIMIT "+(id?'2':'501');const [rows]=await getPool().query(sql,params);if(!Array.isArray(rows)||rows.some(r=>Number(r.tenant_id)!==tenant||actor.role!=='owner'&&String(r.assigned_to)!==String(actor.id)||id&&String(r.id)!==id)||new Set(rows.map(r=>String(r.id))).size!==rows.length)throw Error('RESEARCH_SCOPE_UNVERIFIED');return rows;};
 app.get('/api/workforce/am-research-handoffs',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');const a=actorFor(req);if(!a)return send(res,403,'Account manager access required.');if(!readReady())return send(res,503,'Research tasks unavailable.');
  try{const rows=await accountRows(a.tenant,a.actor),ids=new Set(rows.slice(0,500).map(r=>String(r.id)));const tasks=(await readTasks()).filter(t=>scoped(t,a.tenant)&&ids.has(String(t.customerId)));if(new Set(tasks.map(t=>String(t.id))).size!==tasks.length)throw Error('RESEARCH_TASK_CONFLICT');tasks.sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));return res.json({ok:true,data:{items:tasks.slice(0,100).map(view),total:tasks.length,truncated:tasks.length>100||rows.length>500,readOnly:!writerReady()}});}catch{return send(res,503,'Research task history not confirmed.');}
 });
 app.post('/api/workforce/am-research-handoffs',auth,async(req,res)=>serialize(async()=>{
  res.setHeader('Cache-Control','no-store');const a=actorFor(req);if(!a)return send(res,403,'Account manager access required.');if(!writerReady())return send(res,423,'Published writer required.');
  let input;try{input=researchInput(req.body);}catch{return send(res,400,'Select an issue and enter specific evidence (12–1000 characters).');}
  const {tenant,actor}=a;
  try{
   const db=getDb(),c=unique(db.customers,input.customerId),rows=await accountRows(tenant,actor,input.customerId),row=rows[0];
   if(rows.length!==1||!c||ownership(c)!==tenant||c._recoveryProjection||c.test||c.isTestRecord||String(c.assignedTo||'')!==String(row.assigned_to||'')||String(c.status||'')!==String(row.status||''))return send(res,409,'Account assignment or CRM evidence changed.');
   const phoneIssue=['BAD_NUMBER','MISSING_CONTACT'].includes(input.issue);
   const sameLane=t=>scoped(t,tenant)&&String(t.customerId)===input.customerId&&(phoneIssue?t.phoneResearchHandoff===true:t.amResearchV1?.issue===input.issue);
   const stored=await readTasks(),local=(db.tasks||[]).filter(sameLane),durable=stored.filter(sameLane);
   if(local.length!==durable.length||local.length>1||local.some(t=>!durable.some(d=>String(d.id)===String(t.id)&&sameTask(d,t))))return send(res,409,'Research lane needs reconciliation; no duplicate created.');
   const existing=durable[0];if(existing)return res.json({ok:true,data:{durable:true,duplicate:true,item:view(existing),contactAuthorized:false}});
   const researchers=(db.users||[]).filter(u=>u.role==='lead_researcher'&&ownership(u)===tenant&&active(u)&&unique(db.users,u.id)===u);
   if(researchers.length!==1)return send(res,409,'Exactly one active tenant researcher is required; ask the owner to configure assignment.');
   const researcher=researchers[0],fresh=await accountRows(tenant,actor,input.customerId);
   if(fresh.length!==1||['id','tenant_id','assigned_to','status','business_name','phone'].some(k=>String(fresh[0][k]??'')!==String(row[k]??''))||getDb()!==db||unique(db.customers,input.customerId)!==c||String(c.assignedTo||'')!==String(row.assigned_to||'')||String(c.status||'')!==String(row.status||'')||!active(researcher)||unique(db.users,researcher.id)!==researcher||!writerReady())return send(res,409,'Research source changed. Refresh before retrying.');
   const id='am_research_'+createHash('sha256').update(JSON.stringify([tenant,input.customerId,phoneIssue?'PHONE':input.issue])).digest('hex');
   if((db.tasks||[]).some(t=>String(t.id)===id)||stored.some(t=>String(t.id)===id))return send(res,409,'Research task identity needs reconciliation.');
   const at=new Date().toISOString(),name=String(row.business_name||c.businessName||'Business').slice(0,200);
   const task={id,tenantId:tenant,customerId:input.customerId,customerName:name,title:ISSUES[input.issue]+' · '+name,type:'Research',priority:'High',status:'Open',notes:input.note+'\nVerify public business information, record source URL and date checked; report findings for owner review. No contact, CRM overwrite, assignment transfer or consent is authorized.',dueAt:new Date(Date.parse(at)+86400000).toISOString(),assignedTo:String(researcher.id),assignedToName:String(researcher.name||researcher.username||'Lead Researcher').slice(0,100),createdBy:String(actor.id),createdAt:at,updatedAt:at,contactAuthorized:false,...(phoneIssue?{phoneResearchHandoff:true}:{}),amResearchV1:{schema:1,issue:input.issue,managerId:String(row.assigned_to||''),note:input.note,contactAuthorized:false}};
   db.tasks.unshift(task);
   // A failed save is not proof that storage rejected the write. Read back under
   // the serialized writer lane; remove only our exact optimistic task when
   // authoritative storage proves absence. Unknown outcomes remain fenced.
   try{await save();}catch{/* durable readback decides */}
   const confirmed=(await readTasks()).filter(t=>String(t.id)===id);
   if(confirmed.length===0&&getDb()===db&&writerReady()){
    const index=db.tasks.indexOf(task);
    if(index>=0)db.tasks.splice(index,1);
   }
   if(confirmed.length!==1||!sameTask(confirmed[0],task))throw Error('RESEARCH_SAVE_UNCONFIRMED');
   return res.status(201).json({ok:true,data:{durable:true,duplicate:false,item:view(confirmed[0]),contactAuthorized:false}});
  }catch{return send(res,503,'Research handoff not confirmed. Refresh or retry the same request; do not create a duplicate.');}
 }));
}
module.exports={register};
