'use strict';
// Authenticated SBC account workflow + signed Twilio callback, no schema changes.
// Calls are NEVER placed by this module; only a human click from Voice SDK
// may request a one-time permit. MySQL is authoritative for all permits.
const {randomUUID,createHash}=require('node:crypto');
const {requireTenantContext}=require('../enterprise/tenant-context.cjs');
const {positiveTenantId}=require('../enterprise/repositories/customer-repository.cjs');
const V3=require('../enterprise/sbc-call-command-live-v3.cjs');
// Load the Twilio provider only inside signed callbacks: offline CRM tests
// and read-only account routes must never depend on a telephony SDK install.
const getTwilio=()=>{try{return require('twilio')}catch{return null}};
const TYPE='sbc_call_command_v3';
const ROOT='/api/v6606/crm/account-portfolios';
const WEB='/api/v6606/crm/call-command';
const fail=(res,status,code)=>res.status(status).json({ok:false,code});
const stamp=()=>new Date().toISOString().slice(0,19).replace('T',' ');
function safeId(s){const x=String(s||'');if(!x||x.length>80||!/^[A-Za-z0-9_.:-]+$/.test(x))throw Error('INVALID_ACCOUNT_ID');return x;}
function getTenant(req){
 const t=positiveTenantId(requireTenantContext().tenantId);
 for(const x of [req.tenantId,req.user?.tenantId]){
  if(x!==undefined&&x!==null&&positiveTenantId(x)!==t)throw Error('TENANT_MISMATCH');
 }return t;
}
function cachedAccount(ctx,row){
 return (ctx.db?.customers||[]).find(c=>String(c.id)===String(row.id)&&
  Number(c.tenantId??c.tenant_id)===Number(row.tenant_id));
}
const policy=require('../enterprise/sbc-voice-dial-policy.cjs');
const transaction=policy.withLock;
const handoffs=require('../enterprise/sbc-automation-events.cjs');
const sqlAccount='SELECT id,phone,status,assigned_to,account_notes_json,tenant_id FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1';
async function account(conn,tenant,id,lock=false){
 const [r]=await conn.query(sqlAccount+(lock?' FOR UPDATE':''),[tenant,id]);
 return Array.isArray(r)?r[0]:null;
}
function userAllowed(ctx,req,row,tenant){
 return V3.validateActor(req.user,row,tenant,ctx.db?.users||[]);
}
function currentEvidence(ctx,row){
 const notes=V3.parseNotes(row);
 if(!notes)return {notes:null,cert:null};
 const cert=V3.authorizationRecord(notes,row);
 return {notes,cert};
}
async function checkCurrentPhoneSuppression(conn,ctx,row,tenant,phone){
 const canonical='REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone,\' \' ,\'\'),\'-\',\'\'),\'(\',\'\'),\')\',\'\'),\'+\',\'\'),\'.\',\'\')';
 const digits=phone.replace(/\D/g,'');
 const candidates=[digits,digits.slice(-10)];
 const sql='SELECT id,phone,status,assigned_to,account_notes_json,tenant_id FROM sbc_customers '+
     'WHERE tenant_id=? AND id<>? AND '+canonical+' IN (?,?) LIMIT 501';
 const [matches]=await policy.queryStage(conn,'CRM_DUPLICATE_SUPPRESSION',sql,[tenant,row.id,...candidates]);
    if(!Array.isArray(matches)||matches.length>500)throw Error('DNC_PHONE_CHECK_INCOMPLETE');
    if(matches.some(other=>V3.phone(other.phone)===phone&&V3.isSuppressed(other,cachedAccount(ctx,other))))
      throw Error('DNC_PHONE_SUPPRESSED');

}
async function authorize(ctx,row,user,tenant,cfg,queryable=ctx.mysqlPool,dialing=false){
 const cache=cachedAccount(ctx,row),ev=currentEvidence(ctx,row);
 const area=V3.phone(row.phone).match(/^\+1(305|786|645|954|754)\d{7}$/);
 const prospectTimeZone=cache?.prospectTimeZone||
  (/(?:\bMiami\b|\bFlorida\b|\bFL\b)/i.test(String(cache?.address||cache?.city||''))||area?'America/New_York':undefined);
 const latest=ev.notes?.filter(n=>n&&(n.kind===V3.authKind||n.kind===V3.revokedKind))
  .sort((a,b)=>Date.parse(b.authorizedAt||0)-Date.parse(a.authorizedAt||0))[0];
 const scoped=V3.evaluate({account:row,user,tenantId:tenant,
  providerReady:cfg.configured,loggingReady:typeof ctx.recoveryRequired==='function'&&ctx.recoveryRequired()===false,
  enabled:cfg.enabled,now:new Date(),suppressed:V3.isSuppressed(row,cache),
  revoked:latest?.kind===V3.revokedKind,prospectTimeZone});
 const reasons=[...(scoped.reasons||[])];
 if(!ev.notes)reasons.push('ACCOUNT_NOTES_UNREADABLE');
 // Recheck the current authoritative tenant CRM even after owner attestation.
 if(scoped.allowed){try{await checkCurrentPhoneSuppression(queryable,ctx,row,tenant,V3.phone(row.phone));}catch(e){reasons.push(e?.message==='DNC_PHONE_SUPPRESSED'?'DNC_PHONE_SUPPRESSED':'DNC_PHONE_CHECK_INCOMPLETE');}}

 // Every Account Manager dial rechecks the current employee's training clearance
 // and tenant-scoped CRM language state, including signed Twilio webhooks. A
 // missing/partially loaded CRM cache must fail closed rather than bypass approval.
 if(user?.role==='account_manager'){
  const openShifts=(ctx.db?.settings?.v9?.timeEntries||[]).filter(e=>String(e.userId)===String(user.id)&&!e.clockOut);
  if(openShifts.some(e=>Boolean(e.activeBreak)))reasons.push('ACCOUNT_MANAGER_ON_BREAK');
  const worker=(ctx.db?.users||[]).find(u=>String(u.id)===String(user.id)&&
   Number(u.tenantId??u.tenant_id)===Number(tenant)&&u.role==='account_manager'&&u.active!==false);
  if(!worker)reasons.push('ACCOUNT_MANAGER_NOT_ACTIVE');
  let cleared=false;
  try{cleared=typeof ctx.academyCleared==='function'&&(await ctx.academyCleared(worker,queryable))===true}catch{}
  if(!cleared)reasons.push('ACADEMY_CERTIFICATION_REQUIRED');
  if(!cache)reasons.push('ACCOUNT_ROUTING_CONTEXT_UNAVAILABLE');
  if(cache&&['spanish_callback','callback_assigned'].includes(String(cache.salesQueueState||''))){
   if(String(cache.salesCallbackAssignedTo||'')!==String(user.id)||
    worker?.spanishCallingApprovedByOwner!==true)
    reasons.push('BILINGUAL_ACCOUNT_MANAGER_APPROVAL_REQUIRED');
   const due=Date.parse(String(cache.salesNextAttemptAt||''));
   if(Number.isFinite(due)&&due>Date.now())reasons.push('SPANISH_CALLBACK_NOT_DUE');
  }
 }
 if(!reasons.length){
  try{await policy.check(queryable,tenant,V3.phone(row.phone),{customerId:row.id,lock:dialing});}
  catch(e){reasons.push(['PHONE_24H_LIMIT','OUTBOUND_PAUSED','DNC_PHONE_SUPPRESSED'].includes(e.message)?e.message:'DNC_PHONE_CHECK_INCOMPLETE');}
 }
 const result=Object.freeze({...scoped,allowed:reasons.length===0,reasons});
 return {result,cert:{id:V3.callBinding(row)},notes:ev.notes};
}
function selectedContext(req,res,getContext,write=false){
 if(!req.user||!['owner','account_manager'].includes(req.user.role)||req.user.active===false){
  fail(res,403,'CALL_COMMAND_ROLE_REQUIRED');return null;
 }
 let tenant;try{tenant=getTenant(req)}catch{fail(res,403,'TENANT_CONTEXT_REQUIRED');return null}
 const ctx=getContext();
 if(!ctx.mysqlPool||typeof ctx.mysqlPool.getConnection!=='function'){
  fail(res,503,'CALL_COMMAND_MYSQL_REQUIRED');return null;
 }
 if(write&&(!ctx.recoveryRequired||ctx.recoveryRequired())){
  fail(res,423,'CALL_COMMAND_RECOVERY_LOCKED');return null;
 }
 return {ctx,tenant};
}
function configPublic(cfg){return {enabled:cfg.enabled,configured:cfg.configured,
  activationState:cfg.activationState,missingSettings:cfg.missingSettings,
  webhookUrl:cfg.origin?cfg.origin+WEB+'/twiml':'',ownerSetupRequired:!cfg.configured}};
function parseAttempt(row){
 try{const m=JSON.parse(row.meta_json);return m&&typeof m==='object'?m:null}catch{return null}
}
function validAttemptId(x){return /^ccv3_[a-f0-9]{32}$/.test(String(x||''));}
function signed(req,cfg){
 return V3.verifyTwilioForm(req,{authToken:cfg.authToken,
  origins:[cfg.origin],validateRequest:getTwilio()?.validateRequest});
}
function appendActivitySql(){return 'INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id) VALUES (?,?,?,?,?,?)'}
// Independent number permissions are tenant-scoped activity records, not customer records.
const MANUAL_TYPE='sbc_manual_number_permission_v1';
// Independent human-click calls share the configured provider and all existing
// owner-approved number, Academy, suppression and daily limit gates. Missing
// optional mode setting must not consume a 51st secret; explicit stops and
// malformed settings still fail closed.
const manualEnabled=()=>{const flag=String(process.env.SBC_CALL_COMMAND_MANUAL_ENABLED??'').trim();return flag===''||flag==='1';};
const manualId=(tenant,phone)=>'manual_'+createHash('sha256').update(String(tenant)+':'+phone).digest('hex').slice(0,40);
async function manualRecord(conn,tenant,phone,lock=false){
 const id=manualId(tenant,phone);
 const [rows]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE id=? AND activity_type=? LIMIT 1'+(lock?' FOR UPDATE':''),[id,MANUAL_TYPE]);
 if(!Array.isArray(rows)||rows.length>1)throw Error('MANUAL_PERMISSION_UNAVAILABLE');
 if(!rows.length)return null;
 const m=parseAttempt(rows[0]);
 if(!m||Number(rows[0].tenant_id)!==tenant||Number(m.tenantId)!==tenant||m.phone!==phone||rows[0].id!==id)throw Error('MANUAL_PERMISSION_UNAVAILABLE');
 return m;
}
async function checkManualNumber(conn,ctx,tenant,phone){
 const canonical="REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone,' ',''),'-',''),'(',''),')',''),'+',''),'.','')";
 const digits=phone.replace(/\D/g,'');
 const [rows]=await policy.queryStage(conn,'MANUAL_DUPLICATE_SUPPRESSION','SELECT id,phone,status,assigned_to,account_notes_json,tenant_id FROM sbc_customers WHERE tenant_id=? AND id<>? AND '+canonical+' IN (?,?) LIMIT 501',[tenant,'',digits,digits.slice(-10)]);
 if(!Array.isArray(rows)||rows.length>500)throw Error('DNC_PHONE_CHECK_INCOMPLETE');
 const matches=rows.filter(r=>V3.phone(r.phone)===phone);
 if(matches.some(r=>V3.isSuppressed(r,cachedAccount(ctx,r))))throw Error('DNC_PHONE_SUPPRESSED');
 if(matches.length)throw Error('USE_EXISTING_CONTACT');
}
async function manualAuthorize(ctx,conn,user,tenant,phone,cfg,dialing=false){
 const m=await manualRecord(conn,tenant,phone,true);
 const row={tenant_id:tenant,assigned_to:String(user?.id||''),phone,status:'Lead'};
 const cert=m?.revoked===false?m.cert:null;
 const scoped=V3.evaluate({account:row,user,tenantId:tenant,cert,requiresPermission:true,providerReady:cfg.configured,loggingReady:typeof ctx.recoveryRequired==='function'&&ctx.recoveryRequired()===false,enabled:cfg.enabled&&manualEnabled(),now:new Date()});
 const reasons=[...scoped.reasons];
 const expiry=user?.expiresAt;
 if(expiry&&(!Number.isFinite(Date.parse(expiry))||Date.parse(expiry)<=Date.now()))reasons.push('CALLER_NOT_AUTHORIZED');
 if(user?.role==='account_manager'){
  const worker=(ctx.db?.users||[]).find(u=>String(u.id)===String(user.id)&&Number(u.tenantId??u.tenant_id)===tenant&&u.role==='account_manager'&&u.active!==false);
  if(!worker)reasons.push('ACCOUNT_MANAGER_NOT_ACTIVE');
  let cleared=false;try{cleared=!!worker&&typeof ctx.academyCleared==='function'&&(await ctx.academyCleared(worker,conn))===true}catch{}
  if(!cleared)reasons.push('ACADEMY_CERTIFICATION_REQUIRED');
  if((ctx.db?.settings?.v9?.timeEntries||[]).some(e=>String(e.userId)===String(user.id)&&!e.clockOut&&e.activeBreak))reasons.push('ACCOUNT_MANAGER_ON_BREAK');
 }
 try{await checkManualNumber(conn,ctx,tenant,phone)}catch(e){reasons.push(e.message==='USE_EXISTING_CONTACT'||e.message==='DNC_PHONE_SUPPRESSED'?e.message:'DNC_PHONE_CHECK_INCOMPLETE')}
 if(!reasons.length){
  try{await policy.check(conn,tenant,phone,{lock:dialing});}
  catch(e){reasons.push(['PHONE_24H_LIMIT','OUTBOUND_PAUSED','DNC_PHONE_SUPPRESSED'].includes(e.message)?e.message:'DNC_PHONE_CHECK_INCOMPLETE');}
 }
 return {allowed:reasons.length===0,reasons,cert};
}
async function writeManualPermission(ctx,tenant,phone,record){
 return transaction(ctx.mysqlPool,async conn=>{
  const prior=await manualRecord(conn,tenant,phone,true);
  const id=manualId(tenant,phone);
  if(!record.revoked)await checkManualNumber(conn,ctx,tenant,phone);
  if(prior){
   const [out]=await conn.query('UPDATE sbc_activities SET meta_json=? WHERE tenant_id=? AND id=?',[JSON.stringify(record),tenant,id]);
   if(out?.affectedRows!==1)throw Error('MANUAL_PERMISSION_NOT_DURABLE');
  }else{
   const [out]=await conn.query(appendActivitySql(),[id,MANUAL_TYPE,'SBC manual number permission',JSON.stringify(record),stamp(),tenant]);
   if(out?.affectedRows!==1)throw Error('MANUAL_PERMISSION_NOT_DURABLE');
  }
  const [audit]=await conn.query(appendActivitySql(),['act_'+randomUUID().replace(/-/g,''),'sbc_manual_permission_audit_v1','SBC manual number permission review',JSON.stringify(record),stamp(),tenant]);
  if(audit?.affectedRows!==1)throw Error('MANUAL_PERMISSION_AUDIT_FAILED');
  return record;
 });
}
async function prepareAttempt(conn,x,user,identity,requestId,id,phone,authorizationId,manual=false){
    // A worker-scoped database lock serializes preparation even across accounts.
    // DIALING never expires by age; only signed provider completion clears it.
    const json="CASE WHEN JSON_VALID(meta_json) THEN meta_json ELSE '{}' END";
    const field=k=>"JSON_UNQUOTE(JSON_EXTRACT("+json+", '$."+k+"'))";
    const now=Date.now(),expiry=field('expiresAt'),status=field('status');
    const utcPattern='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$';
    const [recent]=await conn.query("SELECT id,meta_json FROM sbc_activities WHERE tenant_id=? AND activity_type=? AND "+field('actorId')+"=? AND ("+status+"='DIALING' OR ("+status+"='PREPARED' AND ("+expiry+" IS NULL OR "+expiry+">? OR "+expiry+" NOT REGEXP ?))) ORDER BY created_at DESC LIMIT 251 FOR UPDATE",[x.tenant,TYPE,String(user.id),new Date(now).toISOString(),utcPattern]);
    if(!Array.isArray(recent)||recent.length>250)throw Error('CALL_SESSION_EVIDENCE_INCOMPLETE');
    let replay=null;
    for(const item of recent){
     const m=parseAttempt(item);if(!m||m.actorId!==String(user.id)||Number(m.tenantId)!==x.tenant)throw Error('CALL_SESSION_EVIDENCE_INCOMPLETE');
     if(m.status==='DIALING')throw Error('ANOTHER_CALL_SESSION_ACTIVE');
     if(m.status!=='PREPARED'||!Number.isFinite(Date.parse(m.expiresAt)))throw Error('CALL_SESSION_EVIDENCE_INCOMPLETE');
     if(Date.parse(m.expiresAt)<=now)continue;
     if(m.requestId===requestId&&m.customerId===id&&m.phone===phone&&Boolean(m.manual)===manual&&!replay){replay={attemptId:item.id,identity,duplicate:true};continue;}
     throw Error('ANOTHER_CALL_SESSION_ACTIVE');
    }
    if(replay)return replay;
    const attemptId='ccv3_'+randomUUID().replace(/-/g,'');
    const createdAt=new Date().toISOString();
    const meta={customerId:id,tenantId:x.tenant,actorId:String(user.id),identity,
     requestId,phone,authorizationId,manual,
     createdAt,expiresAt:new Date(Date.now()+120000).toISOString(),status:'PREPARED'};
    await conn.query(appendActivitySql(),[attemptId,TYPE,'SBC Call Command manual outbound attempt',
     JSON.stringify(meta),stamp(),x.tenant]);
    return {attemptId,identity,duplicate:false};

}
function register(app,{auth,getContext}){
 const runtimeSettings=(ctx=getContext(),conn)=>V3.runtimeSettings(
  typeof ctx.readCallCommandAppSid==='function'?()=>ctx.readCallCommandAppSid(conn):undefined);
 // Owner-only, published writer only. No call attempts, token minting, or
 // contact authorization changes are part of configuring the provider.
 app.post(WEB+'/provider-setup',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.user?.role!=='owner'||req.user.active===false)return fail(res,403,'OWNER_REQUIRED');
  const x=selectedContext(req,res,getContext,true);if(!x)return;
  if(x.tenant!==x.ctx.callCommandSetupTenant)return fail(res,403,'PROVIDER_SETUP_TENANT_REQUIRED');
  if(req.body?.confirm!==true)return fail(res,400,'PROVIDER_SETUP_CONFIRMATION_REQUIRED');
  const expectedWebhook=V3.settings().origin+WEB+'/twiml';
  if(!expectedWebhook.startsWith('https://')||req.body?.webhookUrl!==expectedWebhook)
   return fail(res,409,'PROVIDER_SETUP_WEBHOOK_CONFIRMATION_REQUIRED');
  if(typeof x.ctx.readCallCommandAppSid!=='function'||typeof x.ctx.saveCallCommandAppSid!=='function'||
   typeof x.ctx.readLegacyCallAppSid!=='function')return fail(res,503,'PROVIDER_VAULT_UNAVAILABLE');
  if(String(process.env.SBC_CALL_COMMAND_TWIML_APP_SID||'').trim())
   return fail(res,409,'PROVIDER_APP_ENVIRONMENT_MANAGED');
  let stage='PROVIDER_DATABASE_TRANSACTION_UNAVAILABLE';
  try{
   const result=await transaction(x.ctx.mysqlPool,async conn=>{
    stage='PROVIDER_VAULT_READ_UNAVAILABLE';
    const prior=String(await x.ctx.readCallCommandAppSid(conn)||'').trim();
    stage='PROVIDER_LEGACY_VAULT_READ_UNAVAILABLE';
    const legacy=await x.ctx.readLegacyCallAppSid(conn);
    if(prior){
     const cfg=await V3.runtimeSettings(()=>prior);
     if(!cfg.configured||[legacy,process.env.TWILIO_TWIML_APP_SID].some(s=>s&&String(s).toLowerCase()===prior.toLowerCase()))
      throw Error('PROVIDER_VAULT_APP_REVIEW_REQUIRED');
     stage='PROVIDER_DATABASE_COMMIT_UNCONFIRMED';
     return {configured:true,alreadyConfigured:true,providerAppVerified:false};
    }
    const writerCheck=()=>{if(x.ctx.recoveryRequired())throw Error('CALL_COMMAND_RECOVERY_LOCKED')};
    writerCheck();
    const cfg=V3.settings();
    stage='PROVIDER_APP_REQUEST_FAILED';
    const sid=await V3.ensureDedicatedApp(cfg,{legacySid:[legacy,process.env.TWILIO_TWIML_APP_SID],beforeCreate:writerCheck});
    writerCheck();
    stage='PROVIDER_VAULT_WRITE_UNCONFIRMED';
    await x.ctx.saveCallCommandAppSid(conn,sid);
    if(await x.ctx.readCallCommandAppSid(conn)!==sid)throw Error('PROVIDER_VAULT_WRITE_UNCONFIRMED');
    stage='PROVIDER_SETUP_AUDIT_UNCONFIRMED';
    const [saved]=await conn.query(appendActivitySql(),['act_'+randomUUID().replace(/-/g,''),'sbc_call_provider_configured',
     'Owner configured dedicated Call Command TwiML application',JSON.stringify({actorId:String(req.user.id),at:new Date().toISOString(),providerAppVerified:true}),stamp(),x.tenant]);
    if(saved?.affectedRows!==1)throw Error('PROVIDER_SETUP_AUDIT_UNCONFIRMED');
    writerCheck();
    stage='PROVIDER_DATABASE_COMMIT_UNCONFIRMED';
    return {configured:true,alreadyConfigured:false,providerAppVerified:true};
   },'sbc-call-command-v3-app-setup');
   return res.json({ok:true,...result,durable:true,liveProviderVerified:false,callingAuthorized:false});
  }catch(e){
   const code=String(e?.message||'');
   const allowed=new Set(['PROVIDER_CREDENTIALS_REQUIRED','PROVIDER_APP_REQUEST_FAILED','PROVIDER_APP_COVERAGE_UNVERIFIED','PROVIDER_APP_CONFLICT','PROVIDER_APP_CREATION_UNVERIFIED','PROVIDER_VAULT_APP_REVIEW_REQUIRED','CALL_COMMAND_RECOVERY_LOCKED','ANOTHER_CALL_SESSION_ACTIVE','PROVIDER_VAULT_WRITE_UNCONFIRMED','PROVIDER_SETUP_AUDIT_UNCONFIRMED','PROVIDER_APP_NETWORK_UNAVAILABLE','PROVIDER_APP_AUTH_REJECTED','PROVIDER_APP_RATE_LIMITED','PROVIDER_APP_RESPONSE_INVALID','CALL_SESSION_LOCK_UNAVAILABLE']);
   return fail(res,503,allowed.has(code)?code:stage);
  }
 });
 // Owner-only system check, independent of individual contact authorization.
 app.get(ROOT+'/call-system-readiness',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.user?.role!=='owner'||req.user.active===false)return fail(res,403,'OWNER_REQUIRED');
  let tenant;try{tenant=getTenant(req)}catch{return fail(res,403,'TENANT_CONTEXT_REQUIRED')}
  const ctx=getContext();let conn,databaseReady=false,loggingReady=false;
  try{
   conn=await ctx.mysqlPool.getConnection();
   const [rows]=await conn.query('SELECT 1 AS ready');
   databaseReady=Array.isArray(rows)&&Number(rows[0]?.ready)===1;
   loggingReady=databaseReady&&typeof ctx.recoveryRequired==='function'&&ctx.recoveryRequired()===false;
  }catch{}finally{try{conn?.release()}catch{}}
  const sdk=getTwilio();
  const cfg=await runtimeSettings(ctx);
  const data={...V3.systemReadiness({cfg,databaseReady,loggingReady,sdkReady:typeof sdk?.jwt?.AccessToken==='function'&&typeof sdk?.validateRequest==='function'}),webhookUrl:configPublic(cfg).webhookUrl};
  return res.json({ok:true,data,checkedAt:new Date().toISOString()});
 });
 // Supervisor 360 phase 1: read-only owner status from existing durable attempts.
 // No new provider calls or audio access. Provider lookup is read-only and bounded.
 app.get(WEB+'/supervisor',auth,async(req,res)=>{
  if(req.user?.role!=='owner'||req.user.active===false)return fail(res,403,'OWNER_REQUIRED');
  const x=selectedContext(req,res,getContext);if(!x)return;
  res.setHeader('Cache-Control','no-store');
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query("SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? AND created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR) ORDER BY created_at DESC LIMIT 251",[x.tenant,TYPE]);
   if(!Array.isArray(rows))throw Error('ATTEMPT_COVERAGE_UNAVAILABLE');
   try{conn.release()}finally{conn=null}
   const cfg=await runtimeSettings(x.ctx);
   const data=await require('../enterprise/sbc-call-supervisor-v1.cjs').snapshot({rows,tenant:x.tenant,people:x.ctx.db?.users||[],
    providerReady:cfg.configured,
    readStatus:async sid=>{
     const response=await fetch('https://api.twilio.com/2010-04-01/Accounts/'+encodeURIComponent(cfg.accountSid)+'/Calls/'+encodeURIComponent(sid)+'.json',{
      headers:{Authorization:'Basic '+Buffer.from(cfg.accountSid+':'+cfg.authToken).toString('base64'),Accept:'application/json'},
      redirect:'error',signal:AbortSignal.timeout(4000)
     });
     if(!response.ok)throw Error('PROVIDER_READ_UNAVAILABLE');
     const info=await response.json();
     if(info.sid!==sid||info.account_sid!==cfg.accountSid)throw Error('PROVIDER_SCOPE_UNVERIFIED');
     return info.status;
    }});
   return res.json({ok:true,...data,checkedAt:new Date().toISOString(),supervisionMode:'STATUS_ONLY'});
  }catch{return fail(res,503,'SUPERVISOR_STATUS_UNAVAILABLE')}
  finally{try{conn?.release()}catch{}}
 });

 app.get(ROOT+'/:id/call-readiness',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext);if(!x)return;
  let conn;
  try{
   const id=safeId(req.params.id);conn=await x.ctx.mysqlPool.getConnection();
   const row=await account(conn,x.tenant,id);
   if(!row)return fail(res,404,'ACCOUNT_NOT_FOUND');
   if(!userAllowed(x.ctx,req,row,x.tenant))return fail(res,403,'ACCOUNT_NOT_ASSIGNED');
   const cfg=await runtimeSettings(x.ctx,conn),a=await authorize(x.ctx,row,req.user,x.tenant,cfg,conn);
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,accountId:id,...a.result,authorizationExpiresAt:a.cert?.expiresAt||null,
    ...configPublic(cfg),liveCallAvailable:a.result.allowed});
  }catch{return fail(res,503,'CALL_READINESS_UNAVAILABLE')}
  finally{try{conn?.release()}catch{}}
 });
 // Certified managers may document actual screening for their assigned accounts.
 // Owner override and revocation remain separate. No automatic legal verification.
 const saveAccountVerification=delegated=>async(req,res)=>{
  const x=selectedContext(req,res,getContext,true);if(!x)return;
  if(req.user.role!==(delegated?'account_manager':'owner'))return fail(res,403,delegated?'ACCOUNT_MANAGER_REQUIRED':'OWNER_REQUIRED');
  const b=req.body||{},evidence=String(b.evidence||'').trim();
  const timezone=String(b.prospectTimeZone||'');
  let tzOk=false;try{new Intl.DateTimeFormat('en-US',{timeZone:timezone}).format();tzOk=timezone.length<=65}catch{}
  if(b.phoneVerified!==true||b.dncChecked!==true||b.callingAuthorized!==true||
   b.consentOrLegalBasisVerified!==true||b.policyReviewed!==true||
   evidence.length<24||evidence.length>1200||!tzOk)
   return fail(res,400,'CALL_AUTHORIZATION_EVIDENCE_REQUIRED');
  try{
   const id=safeId(req.params.id);
   const cert=await transaction(x.ctx.mysqlPool,async conn=>{
    const row=await account(conn,x.tenant,id,true);
    if(!row)throw Error('ACCOUNT_NOT_FOUND');
    if(V3.isSuppressed(row,cachedAccount(x.ctx,row)))throw Error('CONTACT_SUPPRESSED');
    if(delegated){
     if(!userAllowed(x.ctx,req,row,x.tenant))throw Error('ACCOUNT_NOT_ASSIGNED');
     const worker=(x.ctx.db?.users||[]).find(u=>String(u.id)===String(req.user.id)&&Number(u.tenantId??u.tenant_id)===x.tenant&&u.role==='account_manager'&&u.active!==false);
     if(!worker||typeof x.ctx.academyCleared!=='function'||await x.ctx.academyCleared(worker,conn)!==true)throw Error('ACADEMY_CERTIFICATION_REQUIRED');
     const cache=cachedAccount(x.ctx,row);
     if(!cache||String(cache.assignedTo??cache.assigned_to??'')!==String(req.user.id))throw Error('ACCOUNT_ROUTING_CONTEXT_UNAVAILABLE');
    }
    const phone=V3.phone(row.phone);
    if(!phone)throw Error('PHONE_INVALID');
    if(delegated&&V3.phone(b.expectedPhone)!==phone)throw Error('PHONE_VERIFICATION_STALE');
    // Cross-account suppression must be checked against durable tenant CRM,
    // not just the current customer or an optionally hydrated memory cache.
    // Normalize common telephone punctuation inside MySQL for matching.
    await checkCurrentPhoneSuppression(conn,x.ctx,row,x.tenant,phone);
    const notes=V3.parseNotes(row);if(!notes)throw Error('ACCOUNT_NOTES_UNREADABLE');
    if(delegated){
     const latest=notes.filter(n=>n&&(n.kind===V3.authKind||n.kind===V3.revokedKind)).sort((a,b)=>Date.parse(b.authorizedAt||0)-Date.parse(a.authorizedAt||0))[0];
     if(latest?.kind===V3.revokedKind)throw Error('OWNER_REVOCATION_ACTIVE');
     await policy.check(conn,x.tenant,phone,{customerId:id,lock:true});
    }
    const now=new Date(),approvedAt=now.toISOString();
    const record={id:'cauth_'+randomUUID().replace(/-/g,''),kind:V3.authKind,
     phone,authorizedAt:approvedAt,expiresAt:new Date(now.getTime()+7*86400000).toISOString(),
     verifiedBy:String(req.user.id),phoneVerified:true,dncChecked:true,callingAuthorized:true,
     consentOrLegalBasisVerified:true,prospectTimeZone:timezone,
     evidence,policyReviewed:true,...(delegated?{verificationRole:'account_manager',assignedManagerId:String(req.user.id)}:{verificationRole:'owner'})};
    const updated=[record,...notes].slice(0,100);
    const [saved]=await conn.query('UPDATE sbc_customers SET account_notes_json=?,updated_at=? WHERE tenant_id=? AND id=?',
      [JSON.stringify(updated),stamp(),x.tenant,id]);
    if(saved?.affectedRows!==1)throw Error('CALL_AUTHORIZATION_NOT_DURABLE');
    await conn.query(appendActivitySql(),['act_'+randomUUID().replace(/-/g,''),'sbc_call_permission_review',
     delegated?'Certified assigned manager documented calling verification':'Owner documented an account calling authorization review',
     JSON.stringify({customerId:id,actorId:String(req.user.id),actorRole:req.user.role,recordId:record.id,at:approvedAt}),
     stamp(),x.tenant]);
    return record;
   });
   return res.json({ok:true,durable:true,accountId:id,expiresAt:cert.expiresAt,phone:cert.phone,
    notice:'Documented verification recorded; legal/DNC screening must remain current.'});
  }catch(e){const code=String(e.message||'CALL_AUTHORIZATION_SAVE_FAILED');
   return fail(res,['ACCOUNT_NOT_ASSIGNED','ACADEMY_CERTIFICATION_REQUIRED','OWNER_REVOCATION_ACTIVE','ACCOUNT_ROUTING_CONTEXT_UNAVAILABLE'].includes(code)?403:['CONTACT_SUPPRESSED','DNC_PHONE_SUPPRESSED','OUTBOUND_PAUSED','PHONE_24H_LIMIT','PHONE_VERIFICATION_STALE'].includes(code)?409:503,code)}
 };
 app.post(ROOT+'/:id/call-authorization',auth,saveAccountVerification(false));
 app.post(ROOT+'/:id/call-verification',auth,saveAccountVerification(true));
 app.post(ROOT+'/:id/call-revoke',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext,true);if(!x)return;
  if(req.user.role!=='owner')return fail(res,403,'OWNER_REQUIRED');
  try{
   const id=safeId(req.params.id);
   await transaction(x.ctx.mysqlPool,async conn=>{
    const row=await account(conn,x.tenant,id,true);if(!row)throw Error('ACCOUNT_NOT_FOUND');
    const notes=V3.parseNotes(row);if(!notes)throw Error('ACCOUNT_NOTES_UNREADABLE');
    const now=new Date().toISOString(),record={id:'crevoke_'+randomUUID().replace(/-/g,''),
     kind:V3.revokedKind,authorizedAt:now,verifiedBy:String(req.user.id)};
    const [saved]=await conn.query('UPDATE sbc_customers SET account_notes_json=?,updated_at=? WHERE tenant_id=? AND id=?',
      [JSON.stringify([record,...notes].slice(0,100)),stamp(),x.tenant,id]);
    if(saved?.affectedRows!==1)throw Error('REVOCATION_NOT_DURABLE');
    await conn.query(appendActivitySql(),['act_'+randomUUID().replace(/-/g,''),'sbc_call_permission_revoked',
     'Owner revoked account calling authorization',
     JSON.stringify({customerId:id,actorId:String(req.user.id),at:now}),stamp(),x.tenant]);
   });
   return res.json({ok:true,durable:true,revoked:true});
  }catch{return fail(res,503,'CALL_REVOCATION_FAILED')}
 });
 app.post(ROOT+'/:id/call-start',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext,true);if(!x)return;
  const requestId=String(req.body?.requestId||'');
  if(!/^[a-f0-9]{32}$/.test(requestId))return fail(res,400,'REQUEST_ID_REQUIRED');
  const cfg=await runtimeSettings(x.ctx);
  if(!cfg.enabled||!cfg.configured)return fail(res,423,cfg.activationState==='PAUSED_BY_OWNER'?'CALL_COMMAND_PAUSED_BY_OWNER':cfg.activationState==='INVALID_SETTING'?'CALL_COMMAND_INVALID_SETTING':'CALL_COMMAND_NOT_CONFIGURED');
  try{
   const id=safeId(req.params.id),identity=V3.identityFor(x.tenant,req.user.id);
   const result=await transaction(x.ctx.mysqlPool,async conn=>{
    const row=await account(conn,x.tenant,id,true);
    if(!row)throw Error('ACCOUNT_NOT_FOUND');
    if(!userAllowed(x.ctx,req,row,x.tenant))throw Error('ACCOUNT_NOT_ASSIGNED');
    const evaluation=await authorize(x.ctx,row,req.user,x.tenant,cfg,conn);
    if(!evaluation.result.allowed)throw Error('CALL_PREFLIGHT_DENIED');
    return prepareAttempt(conn,x,req.user,identity,requestId,id,V3.phone(row.phone),evaluation.cert.id);
   },identity);
   // Token returned only AFTER the one-use server record committed.
   const token=V3.voiceToken(cfg,result.identity);
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,durable:true,attemptId:result.attemptId,token,expiresIn:300,
    duplicate:result.duplicate,manualOnly:true});
  }catch(e){const code=String(e.message||'CALL_PREPARE_FAILED');
   return fail(res,code==='CALL_PREFLIGHT_DENIED'?403:code==='ANOTHER_CALL_SESSION_ACTIVE'?409:503,code)}
 });
 // Number-only calling has no dependency on account assignment or CRM creation.
 app.post(WEB+'/manual/readiness',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext);if(!x)return;
  const phone=V3.phone(req.body?.phone);if(!phone)return fail(res,400,'PHONE_INVALID');
  let conn;try{conn=await x.ctx.mysqlPool.getConnection();const cfg=await runtimeSettings(x.ctx,conn);
   const a=await manualAuthorize(x.ctx,conn,req.user,x.tenant,phone,cfg);
   res.setHeader('Cache-Control','no-store');return res.json({ok:true,liveCallAvailable:a.allowed,reasons:a.reasons,...configPublic(cfg),manualOnly:true,manualModeEnabled:manualEnabled()});
  }catch{return fail(res,503,'MANUAL_READINESS_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 app.post(WEB+'/manual/authorization',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext,true);if(!x)return;
  if(req.user.role!=='owner')return fail(res,403,'OWNER_REQUIRED');
  const b=req.body||{},phone=V3.phone(b.phone),evidence=String(b.evidence||'').trim(),timezone=String(b.prospectTimeZone||'');
  let tzOk=false;try{new Intl.DateTimeFormat('en-US',{timeZone:timezone}).format();tzOk=timezone.length<=65}catch{}
  if(!phone||!tzOk||evidence.length<24||evidence.length>1200||!['phoneVerified','dncChecked','callingAuthorized','consentOrLegalBasisVerified','policyReviewed'].every(k=>b[k]===true))return fail(res,400,'CALL_AUTHORIZATION_EVIDENCE_REQUIRED');
  const now=Date.now(),cert={id:'mauth_'+randomUUID().replace(/-/g,''),kind:V3.authKind,phone,authorizedAt:new Date(now).toISOString(),expiresAt:new Date(now+7*86400000).toISOString(),verifiedBy:String(req.user.id),phoneVerified:true,dncChecked:true,callingAuthorized:true,consentOrLegalBasisVerified:true,policyReviewed:true,prospectTimeZone:timezone,evidence};
  try{await writeManualPermission(x.ctx,x.tenant,phone,{tenantId:x.tenant,phone,revoked:false,cert,actorId:String(req.user.id),at:cert.authorizedAt});return res.json({ok:true,durable:true,expiresAt:cert.expiresAt})}
  catch(e){return fail(res,['USE_EXISTING_CONTACT','DNC_PHONE_SUPPRESSED'].includes(e.message)?409:503,e.message)}
 });
 app.post(WEB+'/manual/revoke',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext,true);if(!x)return;
  if(req.user.role!=='owner')return fail(res,403,'OWNER_REQUIRED');
  const phone=V3.phone(req.body?.phone);if(!phone)return fail(res,400,'PHONE_INVALID');
  try{await writeManualPermission(x.ctx,x.tenant,phone,{tenantId:x.tenant,phone,revoked:true,cert:null,actorId:String(req.user.id),at:new Date().toISOString()});return res.json({ok:true,durable:true,revoked:true})}catch{return fail(res,503,'REVOCATION_NOT_DURABLE')}
 });
 app.post(WEB+'/manual/start',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext,true);if(!x)return;
  const phone=V3.phone(req.body?.phone),requestId=String(req.body?.requestId||'');
  if(!phone||!/^[a-f0-9]{32}$/.test(requestId))return fail(res,400,'INVALID_MANUAL_REQUEST');
  const cfg=await runtimeSettings(x.ctx);if(!cfg.enabled||!cfg.configured||!manualEnabled())return fail(res,423,'MANUAL_CALLING_NOT_ENABLED');
  const identity=V3.identityFor(x.tenant,req.user.id);
  try{
   const result=await transaction(x.ctx.mysqlPool,async conn=>{
    const a=await manualAuthorize(x.ctx,conn,req.user,x.tenant,phone,cfg);
    if(!a.allowed)throw Error('CALL_PREFLIGHT_DENIED');
    return prepareAttempt(conn,x,req.user,identity,requestId,null,phone,a.cert.id,true);
   },identity);
   const token=V3.voiceToken(cfg,result.identity);res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,durable:true,attemptId:result.attemptId,token,expiresIn:300,duplicate:result.duplicate,manualOnly:true});
  }catch(e){return fail(res,e.message==='CALL_PREFLIGHT_DENIED'?403:e.message==='ANOTHER_CALL_SESSION_ACTIVE'?409:503,e.message)}
 });
 app.post(WEB+'/manual/history',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext);if(!x)return;
  const phone=V3.phone(req.body?.phone);if(!phone)return fail(res,400,'PHONE_INVALID');
  let conn;try{conn=await x.ctx.mysqlPool.getConnection();
   const [events]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? ORDER BY created_at DESC LIMIT 500',[x.tenant,TYPE]);
   const history=(events||[]).map(e=>({id:e.id,...parseAttempt(e)})).filter(m=>m.manual===true&&m.phone===phone&&Number(m.tenantId)===x.tenant&&(req.user.role==='owner'||m.actorId===String(req.user.id))).slice(0,25).map(m=>({attemptId:m.id,status:m.status,providerStatus:m.providerStatus||'',callSid:m.childCallSid||'',startedAt:m.startedAt||m.createdAt,endedAt:m.endedAt||''}));
   res.setHeader('Cache-Control','no-store');return res.json({ok:true,history,source:'SIGNED_TWILIO_AND_MYSQL'});
  }catch{return fail(res,503,'CALL_HISTORY_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 // Twilio signs every callback. This is the ONLY place that may return Dial.
 app.post(WEB+'/twiml',async(req,res)=>{
  const cfg=await runtimeSettings();
  if(!cfg.enabled||!cfg.configured||!signed(req,cfg))return fail(res,403,'VOICE_WEBHOOK_NOT_AUTHORIZED');
  const attemptId=String(req.body?.AttemptId||''),from=String(req.body?.From||'');
  if(!validAttemptId(attemptId)||!/^client:sbc-cc-/.test(from)||
   String(req.body?.AccountSid||'')!==cfg.accountSid)return fail(res,403,'VOICE_ATTEMPT_INVALID');
  const ctx=getContext();
  if(!ctx.mysqlPool||!ctx.recoveryRequired||ctx.recoveryRequired())return fail(res,503,'VOICE_WRITER_LOCKED');
  try{
   const lockForAttempt=async conn=>{
    const [rows]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE id=? AND activity_type=? LIMIT 1',[attemptId,TYPE]);
    if(!Array.isArray(rows)||rows.length!==1)throw Error('UNKNOWN_CALL_ATTEMPT');
    const m=parseAttempt(rows[0]);return policy.lockName(Number(rows[0].tenant_id),m?.phone);
   };
   const result=await transaction(ctx.mysqlPool,async (conn,lockKey)=>{
    const [attempts]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE id=? AND activity_type=? LIMIT 1 FOR UPDATE',[attemptId,TYPE]);
    if(!Array.isArray(attempts)||attempts.length!==1)throw Error('UNKNOWN_CALL_ATTEMPT');
    const meta=parseAttempt(attempts[0]);
    if(!meta||meta.status!=='PREPARED'||!Number.isFinite(Date.parse(meta.expiresAt))||Date.parse(meta.expiresAt)<=Date.now()||
     policy.lockName(Number(meta.tenantId),meta.phone)!==lockKey||
     from!=='client:'+meta.identity||Number(meta.tenantId)!==Number(attempts[0].tenant_id))
     throw Error('CALL_ATTEMPT_EXPIRED_OR_USED');
    const user=(ctx.db?.users||[]).find(u=>String(u.id)===meta.actorId&&
      Number(u.tenantId??u.tenant_id)===Number(meta.tenantId));
    if(!user||user.active===false||!['owner','account_manager'].includes(user.role))throw Error('ACCOUNT_ROLE_CHANGED');
    if(meta.manual===true){
     if(meta.customerId!==null||!V3.phone(meta.phone))throw Error('CALL_PERMISSION_CHANGED');
     const a=await manualAuthorize(ctx,conn,user,Number(meta.tenantId),meta.phone,cfg,true);
     if(!a.allowed||a.cert?.id!==meta.authorizationId)throw Error('CALL_PERMISSION_CHANGED');
    }else{
     const row=await account(conn,meta.tenantId,meta.customerId,true);
     if(!row||!V3.validateActor(user,row,meta.tenantId,ctx.db?.users||[]))throw Error('ACCOUNT_ROLE_CHANGED');
     const evaluation=await authorize(ctx,row,user,meta.tenantId,cfg,conn,true);
     if(!evaluation.result.allowed||V3.phone(row.phone)!==meta.phone||evaluation.cert?.id!==meta.authorizationId)throw Error('CALL_PERMISSION_CHANGED');
    }
    if(ctx.recoveryRequired()||Date.parse(meta.expiresAt)<=Date.now())throw Error('CALL_PERMISSION_CHANGED');
    const parentSid=String(req.body?.CallSid||'');
    if(!/^CA[a-f0-9]{32}$/i.test(parentSid))throw Error('PROVIDER_CALL_ID_MISSING');
    meta.status='DIALING';meta.parentCallSid=parentSid;meta.startedAt=new Date().toISOString();
    const [changed]=await conn.query('UPDATE sbc_activities SET meta_json=? WHERE tenant_id=? AND id=?',
      [JSON.stringify(meta),meta.tenantId,attemptId]);
    if(changed?.affectedRows!==1)throw Error('ATTEMPT_NOT_DURABLE');
    return {phone:meta.phone};
   },lockForAttempt);
   const statusUrl=cfg.origin+WEB+'/status?attempt='+encodeURIComponent(attemptId);
   return res.status(200).type('text/xml').send(V3.dialXml({phone:result.phone,from:cfg.callerId,statusUrl}));
  }catch{return res.status(403).type('text/xml').send('<Response><Reject/></Response>')}
 });
 // Signed provider events make account history authoritative even if browser exits.
 app.post(WEB+'/status',async(req,res)=>{
  const cfg=await runtimeSettings();
  // Emergency stop disables new calls, not signed status callbacks from calls
  // already in progress; otherwise active sessions can remain locked forever.
  if(!cfg.configured||!signed(req,cfg))return fail(res,403,'VOICE_STATUS_NOT_AUTHORIZED');
  const attemptId=String(req.query?.attempt||''),providerStatus=String(req.body?.CallStatus||'').toLowerCase();
  const callSid=String(req.body?.CallSid||'');
  if(!validAttemptId(attemptId)||!['initiated','ringing','in-progress','completed','busy','failed','no-answer','canceled'].includes(providerStatus)||
    !/^CA[a-f0-9]{32}$/i.test(callSid)||String(req.body?.AccountSid||'')!==cfg.accountSid)
   return fail(res,400,'VOICE_STATUS_INVALID');
  const ctx=getContext();
  if(!ctx.mysqlPool||!ctx.recoveryRequired||ctx.recoveryRequired())return fail(res,503,'VOICE_WRITER_LOCKED');
  try{
   await transaction(ctx.mysqlPool,async conn=>{
    const [r]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE id=? AND activity_type=? LIMIT 1 FOR UPDATE',[attemptId,TYPE]);
    if(!Array.isArray(r)||r.length!==1)throw Error('ATTEMPT_NOT_FOUND');
    const meta=parseAttempt(r[0]);
    if(!meta||Number(meta.tenantId)!==Number(r[0].tenant_id)||!['DIALING','COMPLETED'].includes(meta.status))throw Error('ATTEMPT_NOT_ACTIVE');
    if(req.body?.ParentCallSid&&meta.parentCallSid!==req.body.ParentCallSid)throw Error('CALL_ID_MISMATCH');
    if(meta.childCallSid&&meta.childCallSid!==callSid)throw Error('CALL_ID_MISMATCH');
    if(meta.status==='COMPLETED')return;
    meta.childCallSid=callSid;meta.providerStatus=providerStatus;
    meta.lastProviderEventAt=new Date().toISOString();
    if(['completed','busy','failed','no-answer','canceled'].includes(providerStatus)){
     meta.status='COMPLETED';meta.endedAt=meta.lastProviderEventAt;
    }
    const [updated]=await conn.query('UPDATE sbc_activities SET meta_json=? WHERE tenant_id=? AND id=?',
      [JSON.stringify(meta),meta.tenantId,attemptId]);
    if(updated?.affectedRows!==1||ctx.recoveryRequired())throw Error('CALL_STATUS_NOT_DURABLE');
    if(meta.status==='COMPLETED')await handoffs.append(conn,Number(meta.tenantId),'call.completed',attemptId);
   });
   return res.status(200).send('OK');
  }catch{return fail(res,503,'VOICE_STATUS_SAVE_UNCONFIRMED')}
 });
 app.get(ROOT+'/:id/call-history',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext);if(!x)return;let conn;
  try{
   const id=safeId(req.params.id);
   conn=await x.ctx.mysqlPool.getConnection();
   const row=await account(conn,x.tenant,id);
   if(!row)return fail(res,404,'ACCOUNT_NOT_FOUND');
   if(!userAllowed(x.ctx,req,row,x.tenant))return fail(res,403,'ACCOUNT_NOT_ASSIGNED');
   const [events]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? ORDER BY created_at DESC LIMIT 500',
      [x.tenant,TYPE]);
   const history=(events||[]).map(e=>({id:e.id,...parseAttempt(e)}))
    .filter(m=>m.customerId===id&&Number(m.tenantId)===Number(x.tenant))
    .slice(0,25).map(m=>({attemptId:m.id,status:m.status,providerStatus:m.providerStatus||'',
     parentCallSid:m.parentCallSid||'',callSid:m.childCallSid||'',
     startedAt:m.startedAt||m.createdAt,endedAt:m.endedAt||'',
     actorId:m.actorId}));
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,accountId:id,history,source:'SIGNED_TWILIO_AND_MYSQL'});
  }catch{return fail(res,503,'CALL_HISTORY_UNAVAILABLE')}
  finally{try{conn?.release()}catch{}}
 });
}
module.exports={register};
