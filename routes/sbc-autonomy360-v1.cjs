'use strict';
const {createStore}=require('../enterprise/sbc-autonomy-ledger-v1.cjs');
const Scorecard=require('../enterprise/sbc-automation-scorecard.cjs');
const Review=require('../enterprise/sbc-automation-review.cjs');
const AutomationEvents=require('../enterprise/sbc-automation-events.cjs');
const EVENTS=require('../enterprise/sbc-autonomy-business-events-v1.cjs');
const {businessDate,validDay}=require('../enterprise/sbc-marketing-readback.cjs');
const {createRuntime}=require('../enterprise/sbc-autonomy-runtime-v1.cjs');
const FollowThrough=require('../enterprise/sbc-review-follow-through.cjs');
const {createSweep}=require('../enterprise/sbc-lifecycle-automation.cjs');
const Watchdog=require('../enterprise/sbc-enterprise-watchdog.cjs');
const ACADEMY_DIRECTOR=require('../enterprise/sbc-academy-director-v1.cjs');
const AM_GATES=require('../enterprise/sbc-am-academy-gates-v1.cjs');
const SERVICE_AGENTS=require('../enterprise/sbc-native-service-agents-v1.cjs');
function register(app,{auth,ownerOnly,tenantOf,corporateTenant,getPool,canWrite,reconcilePaidOrders,reconcileInquiryTasks,getDb,getJourney,researchHandoffs,scheduledBackup,watchdogRead=Watchdog.read,officeBoxAudit=require('../enterprise/sbc-officebox-sync-audit.cjs').audit,officeBoxCheckpoint=require('../enterprise/sbc-officebox-sync-checkpoint.cjs').advance,officeBoxAuditEnabled=()=>process.env.SBC_OFFICEBOX_SYNC_AUDIT_ENABLED==='1',outboundAllowed=()=>false,sendOutboxEmail,sendOutboxSms,backgroundPressure=()=>null,agentsAllowed=()=>false,routinesAllowed=agentsAllowed,clock=Date.now,backgroundRuntime=process.env.NODE_ENV==='production'&&process.env.SBC_RUNTIME_ROLE==='writer'&&process.env.SBC_AUTONOMY_RUNTIME_ENABLED!=='false'}){
 require('./owner-approvals-360.cjs').register(app,{auth,ownerOnly,tenantOf,corporateTenant,getPool,canWrite});
 const guard=()=>{if(agentsAllowed()!==true)throw Error('AGENT_POLICY_HOLD');};
 const backgroundAllowed=()=>canWrite()===true&&routinesAllowed()===true;
 const outbox=require('../enterprise/sbc-messaging-outbox-v1.cjs');
 const outboxSchema=new WeakSet();
 const Backup=require('../enterprise/sbc-backup-integrity.cjs'),verifyBackup=Backup.createVerifier();
 const phoneQueue=require('../enterprise/sbc-crm-phone-repair-queue.cjs'),phoneQueueSchema=new WeakSet();
 const ensurePhoneQueue=async(pool,tenant,allowed)=>{if(!phoneQueueSchema.has(pool)){await phoneQueue.ensureSchema(pool,tenant,allowed);phoneQueueSchema.add(pool);}};
 const outboxPolicy=require('../enterprise/sbc-outbox-owner-policy.cjs');
 const dispatchReady=()=>outboundAllowed()===true&&typeof getDb==='function'&&typeof sendOutboxEmail==='function'&&typeof sendOutboxSms==='function';
 const transport=()=>({authorize:context=>outboxPolicy.authorize({pool:getPool(),db:getDb(),context}),isSuppressed:async context=>!(await outboxPolicy.authorize({pool:getPool(),db:getDb(),context})),sendEmail:sendOutboxEmail,sendSms:sendOutboxSms});
 const sweep=createSweep(),followThrough=FollowThrough.createCycle(),callbackNotices=require('../enterprise/sbc-callback-notifications-v1.cjs').createSweep({clock});
 const runtime=createRuntime({tenant:corporateTenant,getPool,canWrite:backgroundAllowed,clock,
  outbox:async(tenant,{limit})=>{const pool=getPool(),allowed=()=>backgroundAllowed()&&getPool()===pool;
   if(!outboxSchema.has(pool)){await outbox.ensureSchema(pool,tenant,allowed);outboxSchema.add(pool);}
   if(!dispatchReady())return outbox.processOutboxBatch(pool,tenant,{limit,canWrite:allowed});
   return outbox.processOutboxBatch(pool,tenant,{limit,canWrite:()=>allowed()&&dispatchReady(),...transport()});
  },
  backupProducer:typeof scheduledBackup==='function'?(tenant,options)=>{const pool=getPool();return scheduledBackup(tenant,{...options,canWrite:()=>backgroundAllowed()&&getPool()===pool});}:undefined,
  backup:async tenant=>{const pool=getPool();return Backup.cycle({pool,tenant,canWrite:()=>backgroundAllowed()&&getPool()===pool,clock,verifyBackup,root:process.env.SBC_BACKUP_VERIFICATION_ROOT,manifestSha256:process.env.SBC_BACKUP_MANIFEST_SHA256});},
  research:typeof researchHandoffs==='function'?(tenant,options)=>{const pool=getPool();return researchHandoffs(tenant,{...options,canWrite:()=>backgroundAllowed()&&getPool()===pool});}:undefined,
  phoneRecovery:typeof getDb==='function'?async(tenant,{limit})=>{const pool=getPool(),allowed=()=>backgroundAllowed()&&getPool()===pool;await ensurePhoneQueue(pool,tenant,allowed);return phoneQueue.cycle({pool,tenant,getDb,canWrite:allowed,clock,limit});}:undefined,
  workstation:typeof getDb==='function'?async tenant=>{const pool=getPool(),db=getDb();return require('../enterprise/sbc-workstation-watchdog.cjs').cycle({pool,tenant,users:db?.users,customers:db?.customers,clock,config:require('../enterprise/sbc-call-command-live-v3.cjs').settings(),canRun:()=>backgroundAllowed()&&getPool()===pool});}:undefined,
  lifecycle:async tenant=>{
   const pool=getPool();
   return sweep(pool,tenant,()=>backgroundAllowed()&&getPool()===pool,backgroundPressure());
  },
  reviews:async tenant=>{
   const pool=getPool();
   return followThrough({pool,tenant,canWrite:()=>backgroundAllowed()&&getPool()===pool,pressure:backgroundPressure()});
  },
  handoffs:async(tenant,{limit})=>{
   const pool=getPool();
   const allowed=()=>canWrite()===true&&getPool()===pool&&routinesAllowed()===true;
   // Deliver committed events first. Discovery failure must not starve them.
   const routed=await AutomationEvents.routeBatch(pool,tenant,{limit,canWrite:allowed});
   routed.remaining+=await Review.discover(pool,tenant,allowed,backgroundPressure(),()=>{routed.held++;});
   if(typeof getDb==='function')try{const notices=await callbackNotices({pool,tenant,getDb,canWrite:allowed,pressure:backgroundPressure(),limit});routed.created+=notices.created;routed.eligible+=notices.eligible;routed.held+=notices.held;routed.remaining+=notices.remaining;}catch(e){if(e?.message==='AUTONOMY_WRITER_CLOSED')throw e;routed.held++;}
   return routed;
  },inquiries:reconcileInquiryTasks,delivery:typeof reconcilePaidOrders==='function'?async(tenant,options)=>{const pool=getPool(),allowed=()=>backgroundAllowed()&&getPool()===pool;let priorityRefs=[],eventReadHeld=0;try{priorityRefs=await AutomationEvents.paidOrderRefs(pool,tenant,{canRead:allowed});}catch{eventReadHeld=1;}const result=await reconcilePaidOrders(tenant,{...options,priorityRefs});if(eventReadHeld)result.held+=eventReadHeld;if(typeof getJourney!=='function')return result;const report=getJourney().recoveryEvidence(tenant);await require('../enterprise/sbc-autonomy-recovery-receipts.cjs').record({pool,tenant,report,canWrite:allowed});return {...result,held:Math.max(result.held,report.held),remaining:Math.max(result.remaining,report.held)};}:undefined,academy:typeof getDb==='function'?(tenant,options)=>{guard();const pool=getPool();return ACADEMY_DIRECTOR.cycle({db:getDb(),pool,tenant,canWrite:()=>canWrite()===true&&agentsAllowed()===true&&getPool()===pool,amGates:AM_GATES,clock,limit:options.limit});}:undefined,support:typeof getJourney==='function'?(tenant,options)=>{guard();const pool=getPool();return SERVICE_AGENTS.supportCycle({service:getJourney(),pool,tenant,clock,limit:options.limit,canWrite:()=>canWrite()===true&&agentsAllowed()===true&&getPool()===pool});}:undefined,finance:typeof getJourney==='function'?(tenant)=>{guard();const pool=getPool();return SERVICE_AGENTS.financeCycle({pool,tenant,canWrite:()=>canWrite()===true&&agentsAllowed()===true&&getPool()===pool});}:undefined,log:e=>console.info('[SBC_AUTONOMY360] '+JSON.stringify(e))});
 // Independent timer can observe a stalled awaited handler without replaying it.
 const watchdog=Watchdog.createWatchdog({tenant:corporateTenant,getPool,canWrite:backgroundAllowed,routinesAllowed,getStatus:runtime.status,expectedLanes:Object.keys(runtime.status().lanes),clock,log:code=>console.warn('[SBC_ENTERPRISE_WATCHDOG] '+code)});
 if(backgroundRuntime===true){runtime.start();watchdog.start();}
 app.get('/api/owner/autonomy360/reviews',auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const tenant=tenantOf(req);
   if(tenant!==corporateTenant||req.user?.role!=='owner'||req.user.active===false)return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
   const pool=getPool();
   if(!pool)throw Error('REVIEW_UNAVAILABLE');
   const data=await FollowThrough.summary(pool,tenant);
   if(getPool()!==pool)throw Error('REVIEW_UNAVAILABLE');
   const status=runtime.status();
   return res.json({ok:true,...data,observedAt:new Date(clock()).toISOString(),heartbeat:status.heartbeatState,
    enabled:backgroundRuntime===true&&backgroundAllowed(),lastCompletedAt:status.lastCompletedAt,
    rechecks:status.lanes.reviews,discovery:status.lanes.lifecycle});
  }catch{return res.status(503).json({ok:false,error:'REVIEW_UNAVAILABLE'});}
 });
 app.get('/api/owner/autonomy360/enterprise-watchdog',auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const tenant=tenantOf(req),pool=getPool();
   if(tenant!==corporateTenant||req.user?.role!=='owner'||req.user?.active===false)return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
   if(!pool)return res.status(503).json({ok:false,error:'WATCHDOG_EVIDENCE_UNAVAILABLE'});
   const evidence=await watchdogRead({pool,tenant,clock});
   if(getPool()!==pool)throw Error('WATCHDOG_EVIDENCE_UNAVAILABLE');
   const status=runtime.status(),writerReady=backgroundAllowed();
   const recovery=require('../enterprise/sbc-am-operational-recovery-v1.cjs').review({now:clock(),runtime:status,writerReady,watchdog:evidence});
   return res.json({ok:true,...evidence,supervisorHeartbeat:status.heartbeatState,routinesEnabled:routinesAllowed()===true,recovery});
  }catch{return res.status(503).json({ok:false,error:'WATCHDOG_EVIDENCE_UNAVAILABLE'});}
 });
 // Separate opt-in owner action: no automatic customer lookup or paid provisioning.
 let officeAuditBusy=false,officeAuditLast=null;
 app.post('/api/owner/autonomy360/officebox-sync-audit',auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const tenant=tenantOf(req),pool=getPool(),allowed=()=>canWrite()===true&&getPool()===pool&&officeBoxAuditEnabled()===true;
   if(tenant!==corporateTenant||req.user?.role!=='owner'||req.user?.active===false)return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
   if(!pool||!allowed())return res.status(423).json({ok:false,error:'SYNC_AUDIT_DISABLED_OR_WRITER_CLOSED'});
   const cursor=req.body?.cursor??'',limit=req.body?.limit??10;
   if(typeof cursor!=='string'||(cursor!==''&&!/^[A-Za-z0-9._:-]{6,80}$/.test(cursor))||!Number.isSafeInteger(limit)||limit<1||limit>20)return res.status(422).json({ok:false,error:'SYNC_PAGE_INVALID'});
   const now=clock();
   if(officeAuditBusy||(officeAuditLast!==null&&(now<officeAuditLast||now-officeAuditLast<60000)))return res.status(429).json({ok:false,error:'SYNC_AUDIT_RATE_LIMIT'});
   officeAuditBusy=true;officeAuditLast=now;
   try{
    const report=await officeBoxAudit({pool,tenant,cursor,limit,clock,canRead:allowed,entitlementReadback:process.env.SBC_OFFICEBOX_ENTITLEMENT_READBACK_ENABLED==='1',origin:process.env.SBC_OFFICE_BOX_PUBLIC_URL||process.env.SBC_OFFICE_BOX_URL,secret:process.env.OFFICE_BOX_WEBHOOK_SECRET||process.env.SBC_WEBHOOK_SECRET});
    if(!allowed())throw Error('SYNC_GATE_CLOSED');
    return res.json({ok:true,...report});
   }finally{officeAuditBusy=false;}
  }catch(e){return res.status(e?.message==='SYNC_GATE_CLOSED'?423:503).json({ok:false,error:e?.message==='SYNC_GATE_CLOSED'?'SYNC_GATE_CLOSED':'SYNC_AUDIT_UNVERIFIED'});}
 });

 // Durable scan pages are separate from the legacy stateless audit.
 app.post('/api/owner/autonomy360/officebox-sync-checkpoint',auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const tenant=tenantOf(req),pool=getPool(),allowed=()=>canWrite()===true&&getPool()===pool&&officeBoxAuditEnabled()===true;
   if(tenant!==corporateTenant||req.user?.role!=='owner'||req.user?.active===false)return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
   if(!pool||!allowed())return res.status(423).json({ok:false,error:'SYNC_AUDIT_DISABLED_OR_WRITER_CLOSED'});
   const {scanId,page}=req.body||{};
   if(typeof scanId!=='string'||!/^[a-f0-9]{32}$/.test(scanId)||!Number.isSafeInteger(page)||page<0||page>=10000)return res.status(422).json({ok:false,error:'SYNC_CHECKPOINT_INVALID'});
   if(officeAuditBusy)return res.status(429).json({ok:false,error:'SYNC_CHECKPOINT_BUSY'});
   officeAuditBusy=true;
   try{
    const store=require('../enterprise/sbc-officebox-sync-checkpoint.cjs').createStore(pool,tenant,allowed);
    const report=await officeBoxCheckpoint({store,audit:officeBoxAudit,tenant,scanId,page,clock,canRead:allowed,origin:process.env.SBC_OFFICE_BOX_PUBLIC_URL||process.env.SBC_OFFICE_BOX_URL,secret:process.env.OFFICE_BOX_WEBHOOK_SECRET||process.env.SBC_WEBHOOK_SECRET});
    if(!allowed())throw Error('SYNC_GATE_CLOSED');
    return res.json({ok:true,...report});
   }finally{officeAuditBusy=false;}
  }catch(e){
   const code=e?.message;
   if(code==='SYNC_GATE_CLOSED'||code==='AUTONOMY_WRITER_CLOSED')return res.status(423).json({ok:false,error:'SYNC_GATE_CLOSED'});
   if(['SYNC_CHECKPOINT_BUSY','SYNC_CHECKPOINT_RATE_LIMIT'].includes(code))return res.status(429).json({ok:false,error:code});
   if(['SYNC_CHECKPOINT_ACTIVE','SYNC_CHECKPOINT_STALE','SYNC_CHECKPOINT_PAGE_CONFLICT','SYNC_CHECKPOINT_LEASE_LOST','SYNC_CHECKPOINT_CLOCK_INVALID'].includes(code))return res.status(409).json({ok:false,error:code});
   return res.status(503).json({ok:false,error:'SYNC_CHECKPOINT_UNVERIFIED'});
  }
 });
 app.post('/api/owner/autonomy360/crm/repair-queue',auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const tenant=tenantOf(req),pool=getPool(),allowed=()=>canWrite()===true&&getPool()===pool;
   if(tenant!==corporateTenant||req.user?.role!=='owner'||req.user?.active===false)return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
   if(!pool||!allowed())return res.status(423).json({ok:false,error:'AUTONOMY_WRITER_CLOSED'});
   await ensurePhoneQueue(pool,tenant,allowed);
   const result=await phoneQueue.enqueue({pool,db:getDb(),tenant,actor:{...req.user,tenantId:req.user.tenantId??tenant},body:req.body,canWrite:allowed});
   return res.status(202).json({ok:true,...result,automationEnabled:backgroundRuntime===true&&backgroundAllowed()});
  }catch(e){const code=e?.message;return res.status(code==='OWNER_REQUIRED'?403:code==='INVALID_PHONE_REPAIR'?422:code==='APPROVAL_CONFLICT'?409:503).json({ok:false,error:['OWNER_REQUIRED','INVALID_PHONE_REPAIR','APPROVAL_CONFLICT'].includes(code)?code:'REPAIR_QUEUE_UNVERIFIED'});}
 });
 app.get('/api/owner/autonomy360/crm/repair-queue',auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const tenant=tenantOf(req),pool=getPool();if(tenant!==corporateTenant||req.user?.role!=='owner'||req.user?.active===false)return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
   if(!pool)return res.status(503).json({ok:false,error:'REPAIR_QUEUE_UNAVAILABLE'});
   return res.json({ok:true,...await phoneQueue.recent({pool,db:getDb(),tenant,actor:{...req.user,tenantId:req.user.tenantId??tenant}}),automationEnabled:backgroundRuntime===true&&backgroundAllowed()});
  }catch(e){return res.status(e?.message==='OWNER_REQUIRED'?403:503).json({ok:false,error:e?.message==='OWNER_REQUIRED'?'OWNER_REQUIRED':'REPAIR_QUEUE_UNAVAILABLE'});}
 });
 // Explicit owner confirmation is required before any phone data correction.
 app.post('/api/owner/autonomy360/crm/restore-phone',auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const tenant=tenantOf(req),pool=getPool(),allowed=()=>canWrite()===true&&getPool()===pool;
   if(tenant!==corporateTenant||req.user?.role!=='owner'||req.user?.active===false)return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
   if(!pool||!allowed())return res.status(423).json({ok:false,error:'AUTONOMY_WRITER_CLOSED'});
   const result=await require('../enterprise/sbc-crm-phone-recovery.cjs').restore({pool,db:getDb(),tenant,actor:{...req.user,tenantId:req.user.tenantId??tenant},body:req.body,canWrite:allowed});
   return res.json({ok:true,...result});
  }catch(e){const code=e?.message;
   if(['OWNER_REQUIRED','CONTACT_RESTRICTED'].includes(code))return res.status(403).json({ok:false,error:code});
   if(code==='INVALID_PHONE_REPAIR')return res.status(422).json({ok:false,error:code});
   if(['SOURCE_CHANGED','PHONE_NOT_BLANK','DUPLICATE_PHONE','PHONE_REPAIR_REPLAY_CONFLICT'].includes(code))return res.status(409).json({ok:false,error:code});
   if(code==='AUTONOMY_WRITER_CLOSED')return res.status(423).json({ok:false,error:code});
   return res.status(503).json({ok:false,error:'PHONE_REPAIR_UNVERIFIED'});
  }
 });
 app.post('/api/owner/autonomy360/outbox/queue',auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   const tenant=tenantOf(req),pool=getPool(),allowed=()=>backgroundAllowed()&&getPool()===pool&&dispatchReady();
   if(tenant!==corporateTenant||req.user?.role!=='owner'||req.user?.active===false)return res.status(403).json({ok:false,error:'OWNER_REQUIRED'});
   if(!pool||!allowed())return res.status(423).json({ok:false,error:'OUTBOX_DISPATCH_NOT_ENABLED'});
   if(!outboxSchema.has(pool)){await outbox.ensureSchema(pool,tenant,allowed);outboxSchema.add(pool);}
   const message=await outboxPolicy.prepare({pool,db:getDb(),tenant,actor:{...req.user,tenantId:req.user.tenantId??tenant},body:req.body});
   const queued=await outbox.enqueueMessage(pool,tenant,message,{canWrite:allowed});
   return res.status(202).json({ok:true,...queued,providerCalled:false});
  }catch(e){const code=e?.message;if(code==='OWNER_REQUIRED'||code==='MESSAGE_PERMISSION_UNVERIFIED')return res.status(403).json({ok:false,error:code});if(/^INVALID_(OWNER_MESSAGE|OUTBOX_)/.test(code||''))return res.status(422).json({ok:false,error:code});if(code==='OUTBOX_IDENTITY_CONFLICT')return res.status(409).json({ok:false,error:code});return res.status(503).json({ok:false,error:'OUTBOX_QUEUE_UNVERIFIED'});}
 });
 app.get('/api/sbc/academy-director/v1/my-guidance',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const tenant=tenantOf(req),db=typeof getDb==='function'?getDb():null;const user=(db?.users||[]).find(u=>String(u.id)===String(req.user?.id)&&Number(u.tenantId)===tenant&&u.role===req.user?.role&&u.active!==false);
   const expected=ACADEMY_DIRECTOR.plan(db,user,tenant,{amGates:AM_GATES,now:clock()});if(!expected)return res.status(403).json({ok:false,error:'ACADEMY_GUIDANCE_DENIED'});
   const pool=getPool();if(!pool)return res.status(503).json({ok:false,error:'ACADEMY_GUIDANCE_UNAVAILABLE'});
   const stored=await ACADEMY_DIRECTOR.read(pool,tenant,user.id);if(!ACADEMY_DIRECTOR.matches(stored,expected))return res.json({ok:true,state:'PENDING_REFRESH',guidance:null});
   return res.json({ok:true,state:'VERIFIED_GUIDANCE',guidance:expected});
  }catch{return res.status(503).json({ok:false,error:'ACADEMY_GUIDANCE_UNAVAILABLE'});}
 });
 app.get('/api/owner/autonomy360/runtime',auth,ownerOnly,(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{if(tenantOf(req)!==corporateTenant)return res.status(403).json({ok:false,error:'SBC_BUSINESS_ACCOUNT_REQUIRED'});res.json({ok:true,...runtime.status()});}catch{return res.status(503).json({ok:false,error:'AUTONOMY_RUNTIME_UNAVAILABLE'});}
 });
 function mount(method,path,handler){app[method](path,auth,ownerOnly,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const tenant=tenantOf(req);if(tenant!==corporateTenant)return res.status(403).json({ok:false,error:'SBC_BUSINESS_ACCOUNT_REQUIRED'});
   const day=req.query.day??businessDate(clock());if(!validDay(day)||day>businessDate(clock())||Date.parse(day+'T00:00:00Z')<clock()-32*86400000)return res.status(400).json({ok:false,error:'INVALID_REPORT_DATE'});
   const pool=getPool();if(!pool)return res.status(503).json({ok:false,error:'AUTONOMY_MYSQL_UNAVAILABLE'});
   if(method==='post'&&canWrite()!==true)return res.status(423).json({ok:false,error:'AUTONOMY_WRITER_CLOSED'});
   const store=createStore(pool,{canWrite});res.json({ok:true,day,...await handler(store,tenant,day)});
  }catch(e){res.status(503).json({ok:false,error:'AUTONOMY_LEDGER_UNAVAILABLE'});}
 });}
 mount('get','/api/owner/autonomy360/automation-200',async(_store,tenant)=>Scorecard.read({
  pool:getPool(),tenant,db:getDb?.(),now:clock(),writerReady:canWrite(),heartbeat:runtime.status().heartbeatState
 }));
 mount('get','/api/owner/autonomy360/backup-evidence',async(_store,tenant)=>{const [rows]=await getPool().query("SELECT value_json,updated_at FROM sbc_agent_memory WHERE tenant_id=? AND scope_type='backup_integrity' AND scope_id='system' AND memory_key='evidence_v1' LIMIT 1",[tenant]);if(!Array.isArray(rows)||rows.length>1)throw Error('BACKUP_EVIDENCE_UNAVAILABLE');const r=rows[0];return {readOnly:true,report:r?(typeof r.value_json==='string'?JSON.parse(r.value_json):r.value_json):null,updatedAt:r?.updated_at??null,restoreVerified:false,productionCertified:false};});
 mount('get','/api/owner/autonomy360/finance-evidence',async(_store,tenant)=>{const [rows]=await getPool().query("SELECT value_json,updated_at FROM sbc_agent_memory WHERE tenant_id=? AND scope_type='finance_operations' AND scope_id='orders' AND memory_key='order_evidence_v1' LIMIT 1",[tenant]);const r=rows[0];return {report:r?(typeof r.value_json==='string'?JSON.parse(r.value_json):r.value_json):null,updatedAt:r?.updated_at??null,liveProviderVerified:false};});
 mount('get','/api/owner/autonomy360/status',async(store,tenant,day)=>({jobs:await store.summary(tenant,day),coverageComplete:false,score:null,externalCalls:0,publicationPerformed:false,runtime:runtime.status()}));
 mount('post','/api/owner/autonomy360/reconcile',async(store,tenant,day)=>store.cycle(tenant,day));
 mount('get','/api/owner/autonomy360/business-events',async(_store,tenant)=>({events:await EVENTS.summary(getPool(),tenant),coverageComplete:false,score:null,externalCalls:0}));
 mount('post','/api/owner/autonomy360/business-events/reconcile',async(_store,tenant)=>EVENTS.reconcileAssignments(getPool(),tenant,{canWrite}));
 return {stop:()=>{watchdog.stop();runtime.stop();}};
}
module.exports={register};
