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
const sqlAccount='SELECT id,phone,status,assigned_to,account_notes_json,tenant_id,follow_up FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 1';
async function account(conn,tenant,id,lock=false){
 const [r]=await conn.query(sqlAccount+(lock?' FOR UPDATE':''),[tenant,id]);
 return Array.isArray(r)?r[0]:null;
}
function userAllowed(ctx,req,row,tenant){
 return V3.validateActor(req.user,row,tenant,ctx.db?.users||[]);
}
function callActor(ctx,user,row,tenant){return V3.validateActor(user,row,tenant,ctx.db?.users||[])||!!V3.delegatedCallGrant(user,row,tenant,ctx.db?.users||[]);}
function currentEvidence(ctx,row){
 const notes=V3.parseNotes(row);
 if(!notes)return {notes:null,cert:null};
 const cert=V3.authorizationRecord(notes,row);
 return {notes,cert};
}
function phoneContext(ctx,lock=false){
 return {lock,getCached:other=>cachedAccount(ctx,other)};
}
function policyReason(e){
 const known=['PHONE_24H_LIMIT','OUTBOUND_PAUSED','DNC_PHONE_SUPPRESSED','USE_EXISTING_CONTACT',
  'ACCOUNT_NOT_ASSIGNED','CRM_PHONE_CHANGED','CALL_HISTORY_UNAVAILABLE','MANUAL_PERMISSION_UNAVAILABLE'];
 if(known.includes(e?.message))return e.message;
 const stage=e?.voiceStage;
 if(['CRM_PHONE_MATCH','CRM_PHONE_FALLBACK'].includes(stage))return 'CRM_PHONE_LOOKUP_UNAVAILABLE';
 if(['CONSENT_REGISTRY','CONSENT_PHONE_FALLBACK','CONSENT_CONTACT_FALLBACK'].includes(stage))return 'OPT_OUT_LOOKUP_UNAVAILABLE';
 if(['CALL_HISTORY','CALL_HISTORY_FALLBACK'].includes(stage))return 'CALL_HISTORY_UNAVAILABLE';
 if(stage==='CHANNEL_SUPPRESSION')return 'CHANNEL_LOOKUP_UNAVAILABLE';
 if(stage==='OUTBOUND_CONTROL')return 'OUTBOUND_SETTINGS_UNAVAILABLE';
 if(stage==='VOICE_SCHEMA_EVIDENCE')return 'CALL_SCHEMA_UNAVAILABLE';
 return 'DNC_PHONE_CHECK_INCOMPLETE';
}
function phoneTimeZone(phone,cache){
 return V3.prospectTimeZones(phone,cache);
}
async function authorize(ctx,row,user,tenant,cfg,queryable=ctx.mysqlPool,dialing=false){
 const cache=cachedAccount(ctx,row),ev=currentEvidence(ctx,row),grant=V3.delegatedCallGrant(user,row,tenant,ctx.db?.users||[]);
 const prospectTimeZone=ev.cert?.prospectTimeZone||phoneTimeZone(V3.phone(row.phone),cache);
 const latest=ev.notes?.filter(n=>n&&(n.kind===V3.authKind||n.kind===V3.revokedKind))
  .sort((a,b)=>Date.parse(b.authorizedAt||0)-Date.parse(a.authorizedAt||0))[0];
 const scoped=V3.evaluate({account:row,user,tenantId:tenant,
  providerReady:cfg.configured,loggingReady:typeof ctx.recoveryRequired==='function'&&ctx.recoveryRequired()===false,
  enabled:cfg.enabled,now:new Date(),suppressed:V3.isSuppressed(row,cache),
  revoked:latest?.kind===V3.revokedKind,prospectTimeZone,staff:ctx.db?.users||[]});
 const reasons=[...(scoped.reasons||[])];
 if(!ev.notes)reasons.push('ACCOUNT_NOTES_UNREADABLE');
 if(grant&&(!cache||String(cache.assignedTo??cache.assigned_to??'')!==String(row.assigned_to)))reasons.push('ACCOUNT_ROUTING_CONTEXT_UNAVAILABLE');
 // Read helpfully cached flags as well as the live tenant phone matches. A
 // verification note is optional and cannot clear a suppression or a revocation.
 if(user?.role==='account_manager'){
  const worker=(ctx.db?.users||[]).find(u=>String(u.id)===String(user.id)&&
   Number(u.tenantId??u.tenant_id)===Number(tenant)&&u.role==='account_manager'&&u.active!==false);
  if(!worker)reasons.push('ACCOUNT_MANAGER_NOT_ACTIVE');
  let cleared=false;
  try{cleared=typeof ctx.academyCleared==='function'&&(await ctx.academyCleared(worker,queryable))===true}catch{}
  if(!cleared)reasons.push('ACADEMY_CERTIFICATION_REQUIRED');
  if(!cache)reasons.push('ACCOUNT_ROUTING_CONTEXT_UNAVAILABLE');
  if(cache&&(cache.preferredContactLanguage==='es'||['spanish_callback','callback_assigned'].includes(String(cache.salesQueueState||'')))){
   if(cache.salesQueueState!=='callback_assigned'||String(cache.salesCallbackAssignedTo||'')!==String(user.id)||!require('../enterprise/sbc-call-routing-v1.cjs').isSpanishApproved(worker))
    reasons.push('SPANISH_HANDOFF_REQUIRED');
   const due=Date.parse(String(cache.salesNextAttemptAt||''));
   if(Number.isFinite(due)&&due>Date.now())reasons.push('SPANISH_CALLBACK_NOT_DUE');
  }
 }
 if(!reasons.length){
  try{
   await policy.check(queryable,tenant,V3.phone(row.phone),{customerId:row.id,...phoneContext(ctx,dialing),interactive:user.role==='account_manager'});
  }catch(e){reasons.push(policyReason(e));}
 }
 const result=Object.freeze({...scoped,allowed:reasons.length===0,reasons});
 return {result,cert:result.allowed?{id:V3.callBinding(row,grant)}:null,notes:ev.notes};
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
 try{const v=row.meta_json,m=typeof v==='string'?JSON.parse(v):v;return m&&typeof m==='object'&&!Array.isArray(m)?m:null}catch{return null}
}
// Signed provider evidence only. A completed call does not identify who hung up.
const terminalStatuses=new Set(['completed','busy','failed','no-answer','canceled']);
function boundedInteger(value,max){
 const raw=String(value??'');if(!/^\d{1,10}$/.test(raw))return null;
 const n=Number(raw);return Number.isSafeInteger(n)&&n>=0&&n<=max?n:null;
}
function providerEvidence(meta,body,status,receivedAt){
 const raw=String(body.Timestamp??'');
 const parsed=raw.length<=100?Date.parse(raw):NaN;
 const at=Number.isFinite(parsed)?new Date(parsed).toISOString():receivedAt;
 const seq=boundedInteger(body.SequenceNumber,1000000);
 const last=Number.isSafeInteger(meta.providerSequence)?meta.providerSequence:null;
 const terminal=meta.status==='COMPLETED';
 const stage={initiated:'initiatedAt',ringing:'ringingAt','in-progress':'answeredAt'}[status];
 if(stage&&(!meta[stage]||at<meta[stage]))meta[stage]=at;
 if(terminal)return;
 if(!terminalStatuses.has(status)&&last!==null&&seq!==null&&seq<last)return;
 const rank={initiated:0,ringing:1,'in-progress':2};
 if(!terminalStatuses.has(status)&&rank[status]<rank[meta.providerStatus])return;
 if(seq!==null)meta.providerSequence=last===null?seq:Math.max(last,seq);
 meta.providerStatus=status;meta.lastProviderEventAt=receivedAt;
 if(terminalStatuses.has(status)){
  meta.status='COMPLETED';meta.endedAt=at;
  meta.durationSeconds=boundedInteger(body.CallDuration,604800);
  const sip=boundedInteger(body.SipResponseCode,699);
  meta.sipResponseCode=sip!==null&&sip>=100?sip:null;
  meta.providerErrorCode=boundedInteger(body.ErrorCode,99999999);
 }
}
function evidenceView(m){
 const duration=Number.isSafeInteger(m.durationSeconds)?m.durationSeconds:null;
 const connected=Boolean(m.answeredAt)||m.providerStatus==='completed';
 const outcome=m.status==='COMPLETED'?(m.providerStatus==='completed'?'connected_completed':
  ({busy:'busy','no-answer':'no_answer',failed:'provider_failed',canceled:'canceled'}[m.providerStatus]||'unknown')):
  (connected?'connected_in_progress':'pending');
 return {initiatedAt:m.initiatedAt||'',ringingAt:m.ringingAt||'',answeredAt:m.answeredAt||'',
  durationSeconds:duration,sipResponseCode:m.sipResponseCode??null,providerErrorCode:m.providerErrorCode??null,
  outcome,disconnectParty:'unknown',connected};
}
function validAttemptId(x){return /^ccv3_[a-f0-9]{32}$/.test(String(x||''));}
function signed(req,cfg){
 return V3.verifyTwilioForm(req,{authToken:cfg.authToken,
  origins:[cfg.origin],validateRequest:getTwilio()?.validateRequest});
}
function appendActivitySql(){return 'INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id) VALUES (?,?,?,?,?,?)'}
// Independent number permissions are tenant-scoped activity records, not customer records.
const MANUAL_TYPE='sbc_manual_number_permission_v1';
// An AM can dial a new business number directly. Existing revocations still
// apply. The owner and other voice surfaces retain their existing policy.
const manualEnabled=()=>{const flag=String(process.env.SBC_CALL_COMMAND_MANUAL_ENABLED??'').trim();return flag===''||flag==='1';};
// SBC's owner-designated internal audio test line is scoped to one tenant.
 // It does not grant access to, or attach the call to, a CRM customer.
const internalTestPhone=(tenant,phone)=>{
 const configuredTenant=Number(process.env.SBC_CALL_COMMAND_INTERNAL_TEST_TENANT_ID??'1');
 const configuredPhone=V3.phone(process.env.SBC_CALL_COMMAND_INTERNAL_TEST_PHONE??'+13054961065');
 return Number.isSafeInteger(configuredTenant)&&configuredTenant>0&&tenant===configuredTenant&&!!configuredPhone&&phone===configuredPhone;
};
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
async function manualAuthorize(ctx,conn,user,tenant,phone,cfg,dialing=false){
 const am=user?.role==='account_manager';
 const internalTest=am&&internalTestPhone(tenant,phone);
 const m=await manualRecord(conn,tenant,phone,dialing);
 const row={tenant_id:tenant,assigned_to:String(user?.id||''),phone,status:'Lead'};
 const cert=m?.revoked===false?m.cert:null;
 const enabled=cfg.enabled&&manualEnabled();
 const expiry=user?.expiresAt;
 if(expiry&&(!Number.isFinite(Date.parse(expiry))||Date.parse(expiry)<=Date.now()))
  return {allowed:false,reasons:['CALLER_NOT_AUTHORIZED']};
 if(m?.revoked===true)return {allowed:false,reasons:['OWNER_REVOCATION_ACTIVE']};
 // A keypad match may be outside the loaded page. Route it through the same
 // account policy without creating a contact or relying on the browser's list.
 if(am&&!internalTest){
  try{
   const matches=await policy.matchingAccounts(conn,tenant,phone,phoneContext(ctx,dialing));
   if(matches.length){
    const mine=matches.filter(a=>String(a.assigned_to)===String(user.id)&&V3.phone(a.phone)===phone);
    if(mine.length!==1)return {allowed:false,reasons:[mine.length?'USE_EXISTING_CONTACT':'ACCOUNT_NOT_ASSIGNED']};
    const existing=await account(conn,tenant,mine[0].id,dialing);
    if(!existing||V3.phone(existing.phone)!==phone)return {allowed:false,reasons:['CRM_PHONE_CHANGED']};
    const a=await authorize(ctx,existing,user,tenant,{...cfg,enabled},conn,dialing);
    return {...a.result,binding:a.cert?.id,customerId:String(existing.id)};
   }
  }catch(e){return {allowed:false,reasons:[policyReason(e)]};}
 }
 const scoped=V3.evaluate({account:row,user,tenantId:tenant,cert,requiresPermission:!am,
  prospectTimeZone:cert?.prospectTimeZone||phoneTimeZone(phone),
  providerReady:cfg.configured,loggingReady:typeof ctx.recoveryRequired==='function'&&ctx.recoveryRequired()===false,
  enabled,now:new Date()});
 const reasons=[...scoped.reasons];
 if(am){
  const worker=(ctx.db?.users||[]).find(u=>String(u.id)===String(user.id)&&Number(u.tenantId??u.tenant_id)===tenant&&u.role==='account_manager'&&u.active!==false);
  if(!worker)reasons.push('ACCOUNT_MANAGER_NOT_ACTIVE');
  let cleared=false;try{cleared=!!worker&&typeof ctx.academyCleared==='function'&&(await ctx.academyCleared(worker,conn))===true}catch{}
  if(!cleared)reasons.push('ACADEMY_CERTIFICATION_REQUIRED');
 }
 if(!reasons.length){
  try{await policy.check(conn,tenant,phone,{...phoneContext(ctx,dialing),interactive:am,independent:!internalTest});}
  catch(e){reasons.push(policyReason(e));}
 }
 // A stable, scoped binding is not evidence of consent or phone verification.
 return {allowed:reasons.length===0,reasons,customerId:null,binding:am?manualId(tenant,phone):cert?.id};
}
async function writeManualPermission(ctx,tenant,phone,record){
 return transaction(ctx.mysqlPool,async conn=>{
  const prior=await manualRecord(conn,tenant,phone,true);
  const id=manualId(tenant,phone);
  if(!record.revoked&&(await policy.matchingAccounts(conn,tenant,phone,phoneContext(ctx,true))).length)throw Error('USE_EXISTING_CONTACT');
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
    let recent;
    try{
     [recent]=await conn.query("SELECT id,meta_json FROM sbc_activities WHERE tenant_id=? AND activity_type=? AND "+field('actorId')+"=? AND ("+status+"='DIALING' OR ("+status+"='PREPARED' AND ("+expiry+" IS NULL OR "+expiry+">? OR "+expiry+" NOT REGEXP ?))) ORDER BY created_at DESC LIMIT 251 FOR UPDATE",[x.tenant,TYPE,String(user.id),new Date(now).toISOString(),utcPattern]);
    }catch(error){
     if(!policy.unsupportedExpression(error))throw error;
     // Older hosts may lack JSON extraction or reject mixed collations.
     // Never time-limit a DIALING attempt or silently truncate the search.
     const [rows]=await conn.query('SELECT id,meta_json FROM sbc_activities WHERE tenant_id=? AND activity_type=? ORDER BY created_at DESC LIMIT 10001 FOR UPDATE',[x.tenant,TYPE]);
     if(!Array.isArray(rows)||rows.length>10000)throw Error('CALL_SESSION_EVIDENCE_INCOMPLETE');
     recent=rows.filter(item=>{
      const m=parseAttempt(item);
      if(!m||!m.actorId)throw Error('CALL_SESSION_EVIDENCE_INCOMPLETE');
      return m.actorId===String(user.id)&&(m.status==='DIALING'||(m.status==='PREPARED'&&!(Date.parse(m.expiresAt)<=now)));
     });
    }
    if(!Array.isArray(recent)||recent.length>250)throw Error('CALL_SESSION_EVIDENCE_INCOMPLETE');
    let replay=null;
    for(const item of recent){
     const m=parseAttempt(item);if(!m||m.actorId!==String(user.id)||Number(m.tenantId)!==x.tenant)throw Error('CALL_SESSION_EVIDENCE_INCOMPLETE');
     if(m.status==='DIALING')throw Error('ANOTHER_CALL_SESSION_ACTIVE');
     if(m.status!=='PREPARED'||!Number.isFinite(Date.parse(m.expiresAt)))throw Error('CALL_SESSION_EVIDENCE_INCOMPLETE');
     if(Date.parse(m.expiresAt)<=now)continue;
     if(m.requestId===requestId&&m.customerId===id&&m.phone===phone&&m.authorizationId===authorizationId&&Boolean(m.manual)===manual&&!replay){
       if(!V3.matchesIdentity(x.tenant,user.id,m.identity))throw Error('CALL_SESSION_EVIDENCE_INCOMPLETE');
       if(m.identity!==identity){
        // Upgrade only the unused matching permit under the existing row lock.
        m.identity=identity;
        const [changed]=await conn.query('UPDATE sbc_activities SET meta_json=? WHERE tenant_id=? AND id=?',[JSON.stringify(m),x.tenant,item.id]);
        if(changed?.affectedRows!==1||x.ctx.recoveryRequired())throw Error('ATTEMPT_NOT_DURABLE');
       }
       replay={attemptId:item.id,identity,duplicate:true};continue;
      }
     throw Error('ANOTHER_CALL_SESSION_ACTIVE');
    }
    if(replay)return replay;
    const attemptId='ccv3_'+randomUUID().replace(/-/g,'');
    const createdAt=new Date().toISOString();
    const meta={customerId:id,tenantId:x.tenant,actorId:String(user.id),identity,
     requestId,phone,authorizationId,manual,
     createdAt,expiresAt:new Date(Date.now()+120000).toISOString(),status:'PREPARED'};
    const [inserted]=await conn.query(appendActivitySql(),[attemptId,TYPE,'SBC Call Command manual outbound attempt',
     JSON.stringify(meta),stamp(),x.tenant]);
    if(inserted?.affectedRows!==1||x.ctx.recoveryRequired())throw Error('ATTEMPT_NOT_DURABLE');
    return {attemptId,identity,duplicate:false};

}
function prepareFailure(res,error){
 if(error.message==='CALL_PREFLIGHT_DENIED')return res.status(403).json({ok:false,code:error.message,reasons:error.reasons});
 if(error.message==='ANOTHER_CALL_SESSION_ACTIVE')return fail(res,409,error.message);
 if(['ACCOUNT_NOT_ASSIGNED','ACCOUNT_NOT_FOUND','INVALID_ACCOUNT_ID','CRM_PHONE_CHANGED'].includes(error.message))return fail(res,403,error.message);
 return fail(res,503,'CALL_PREPARE_FAILED');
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
 // Phase 10: consolidate evidence; configuration and prior activity never certify live readiness.
 app.get(WEB+'/owner/production-readiness',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.user?.role!=='owner'||req.user.active===false)return fail(res,403,'OWNER_REQUIRED');
  const x=selectedContext(req,res,getContext);if(!x)return;
  let conn;try{
   conn=await x.ctx.mysqlPool.getConnection();
   const now=Date.now(),staff=x.ctx.db?.users,shifts=x.ctx.db?.settings?.v9?.timeEntries;
   if(!Array.isArray(staff)||!Array.isArray(shifts))throw Error('READINESS_SOURCE_UNAVAILABLE');
   const people=staff.filter(u=>Number(u.tenantId??u.tenant_id)===x.tenant&&u.role==='account_manager'&&u.active!==false);
   if(people.length>100)throw Error('READINESS_STAFF_LIMIT');
   const [accounts]=await conn.query('SELECT id,business_name,assigned_to,status,phone,follow_up,tenant_id FROM sbc_customers WHERE tenant_id=? ORDER BY id ASC LIMIT 5001',[x.tenant]);
   const cutoff=new Date(now-8*86400000).toISOString().slice(0,19).replace('T',' ');
   const [records]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? AND created_at>=? ORDER BY created_at DESC LIMIT 5001',[x.tenant,TYPE,cutoff]);
   if(!Array.isArray(records)||records.length>5000||!Array.isArray(accounts)||accounts.length>5000)throw Error('READINESS_COVERAGE_UNVERIFIED');
   const calls=records.map(r=>{const m=parseAttempt(r);if(!m||Number(r.tenant_id)!==x.tenant||Number(m.tenantId)!==x.tenant)throw Error('READINESS_CALL_SCOPE');return {...m,id:r.id};});
   const academy=Object.create(null);
   for(const u of people){try{academy[String(u.id)]=typeof x.ctx.academyCleared==='function'?(await x.ctx.academyCleared(u,conn))===true:null;}catch{academy[String(u.id)]=null;}}
   const writerReady=typeof x.ctx.recoveryRequired==='function'&&x.ctx.recoveryRequired()===false;
   let phone=null;try{const cfg=await runtimeSettings(x.ctx,conn),sdk=getTwilio();phone=V3.systemReadiness({cfg,databaseReady:true,loggingReady:writerReady,sdkReady:typeof sdk?.jwt?.AccessToken==='function'&&typeof sdk?.validateRequest==='function'});}catch{}
   let followupStatus='UNAVAILABLE';try{require('../enterprise/sbc-am-followup-v1.cjs').build({rows:accounts,customers:x.ctx.db?.customers,users:staff,tenantId:x.tenant,now});followupStatus='AVAILABLE';}catch{}
   const data=require('../enterprise/sbc-am-production-readiness-v1.cjs').assess({tenantId:x.tenant,now,staff,accounts,calls,shifts,academy,writerReady,automationEnabled:x.ctx.db?.settings?.automationEnabled===true,refillScope:process.env.SBC_RUNTIME_ROLE==='writer'?String(process.env.SBC_AM_AUTO_REPLENISH_SCOPE||'').split(',').map(s=>s.trim()):[],phone,followupStatus});
   return res.json({ok:true,data});
  }catch{return fail(res,503,'PRODUCTION_READINESS_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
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
   if(!callActor(x.ctx,req.user,row,x.tenant))return fail(res,403,'ACCOUNT_NOT_ASSIGNED');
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
    await policy.matchingAccounts(conn,x.tenant,phone,phoneContext(x.ctx,true));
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
    if(!callActor(x.ctx,req.user,row,x.tenant))throw Error('ACCOUNT_NOT_ASSIGNED');
    if(req.body.expectedPhone!==undefined&&V3.phone(req.body.expectedPhone)!==V3.phone(row.phone))throw Error('CRM_PHONE_CHANGED');
    const evaluation=await authorize(x.ctx,row,req.user,x.tenant,cfg,conn);
    if(!evaluation.result.allowed)throw Object.assign(Error('CALL_PREFLIGHT_DENIED'),{reasons:evaluation.result.reasons});
    return prepareAttempt(conn,x,req.user,identity,requestId,id,V3.phone(row.phone),evaluation.cert.id);
   },V3.legacyIdentityFor(x.tenant,req.user.id));
   // Token returned only AFTER the one-use server record committed.
   const token=V3.voiceToken(cfg,result.identity);
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,durable:true,attemptId:result.attemptId,token,expiresIn:V3.VOICE_TOKEN_TTL_SECONDS,
    duplicate:result.duplicate,manualOnly:true});
  }catch(e){return prepareFailure(res,e)}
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
    if(!a.allowed)throw Object.assign(Error('CALL_PREFLIGHT_DENIED'),{reasons:a.reasons});
    return prepareAttempt(conn,x,req.user,identity,requestId,a.customerId,phone,a.binding,true);
   },V3.legacyIdentityFor(x.tenant,req.user.id));
   const token=V3.voiceToken(cfg,result.identity);res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,durable:true,attemptId:result.attemptId,token,expiresIn:V3.VOICE_TOKEN_TTL_SECONDS,duplicate:result.duplicate,manualOnly:true});
  }catch(e){return prepareFailure(res,e)}
 });
 app.post(WEB+'/manual/history',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext);if(!x)return;
  const phone=V3.phone(req.body?.phone);if(!phone)return fail(res,400,'PHONE_INVALID');
  let conn;try{conn=await x.ctx.mysqlPool.getConnection();
   const [events]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? ORDER BY created_at DESC LIMIT 500',[x.tenant,TYPE]);
   const history=(events||[]).map(e=>({id:e.id,...parseAttempt(e)})).filter(m=>m.manual===true&&m.phone===phone&&Number(m.tenantId)===x.tenant&&(req.user.role==='owner'||m.actorId===String(req.user.id))).slice(0,25).map(m=>({attemptId:m.id,status:m.status,providerStatus:m.providerStatus||'',callSid:m.childCallSid||'',startedAt:m.startedAt||m.createdAt,endedAt:m.endedAt||'',...evidenceView(m)}));
   res.setHeader('Cache-Control','no-store');return res.json({ok:true,history,source:'SIGNED_TWILIO_AND_MYSQL'});
  }catch{return fail(res,503,'CALL_HISTORY_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 // Release only a caller's own unused preparation. A row lock serializes
 // cancellation with the signed webhook. A connected call cannot be cleared here.
 app.post(WEB+'/cancel-prepared',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext,true);if(!x)return;
  const {attemptId,requestId}=req.body||{};
  if(!validAttemptId(attemptId)||!/^[a-f0-9]{32}$/.test(String(requestId||'')))return fail(res,400,'INVALID_CANCEL_REQUEST');
  const identity=V3.identityFor(x.tenant,req.user.id);
  try{
   const canceled=await transaction(x.ctx.mysqlPool,async conn=>{
    const [rows]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE id=? AND activity_type=? LIMIT 1 FOR UPDATE',[attemptId,TYPE]);
    const meta=rows?.length===1&&parseAttempt(rows[0]);
    if(!meta||Number(rows[0].tenant_id)!==x.tenant||meta.tenantId!==x.tenant||meta.actorId!==String(req.user.id)||
       !V3.matchesIdentity(x.tenant,req.user.id,meta.identity)||meta.requestId!==requestId)throw Error('ATTEMPT_NOT_FOUND');
    if(meta.status!=='PREPARED'||meta.parentCallSid||meta.childCallSid||meta.startedAt)return false;
    meta.status='CANCELED';meta.endedAt=new Date().toISOString();
    const [out]=await conn.query('UPDATE sbc_activities SET meta_json=? WHERE tenant_id=? AND id=?',[JSON.stringify(meta),x.tenant,attemptId]);
    if(out?.affectedRows!==1||x.ctx.recoveryRequired())throw Error('CANCEL_NOT_DURABLE');
    return true;
   },V3.legacyIdentityFor(x.tenant,req.user.id));
   return res.json({ok:true,canceled});
  }catch(e){return e.message==='ATTEMPT_NOT_FOUND'?fail(res,404,'ATTEMPT_NOT_FOUND'):fail(res,503,'CANCEL_UNAVAILABLE');}
 });
 // Phase 8 consent attestation and coaching only: no audio transport or recording API.
 const QA=require('../enterprise/sbc-am-recording-qa-v1.cjs');
 function qaActor(x,req){
  const matches=(x.ctx.db?.users||[]).filter(u=>String(u.id)===String(req.user.id));
  const u=matches.length===1?matches[0]:null;
  if(!u||u.role!==req.user.role||u.active===false||Number(u.tenantId??u.tenant_id)!==x.tenant)throw Error('QA_SCOPE_DENIED');
  return u;
 }
 for(const kind of ['consent','review']){
  app.post(WEB+'/qa/:attemptId/'+kind,auth,async(req,res)=>{
   res.setHeader('Cache-Control','no-store');
   const x=selectedContext(req,res,getContext,true);if(!x)return;
   if(kind==='review'&&req.user.role!=='owner')return fail(res,403,'OWNER_REQUIRED');
   const id=String(req.params.attemptId||'');if(!validAttemptId(id))return fail(res,400,'INVALID_ATTEMPT_ID');
   let actor;try{actor=qaActor(x,req)}catch{return fail(res,403,'QA_SCOPE_DENIED')}
   try{
    const result=await transaction(x.ctx.mysqlPool,async conn=>{
     const [rows]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE id=? AND activity_type=? LIMIT 1 FOR UPDATE',[id,TYPE]);
     const m=rows?.length===1&&parseAttempt(rows[0]);
     if(!m||Number(rows[0].tenant_id)!==x.tenant||Number(m.tenantId)!==x.tenant)throw Error('QA_SCOPE_DENIED');
     const key=kind==='review'?'qaReview':'recordingQa';
     if(kind==='review'&&m.qaReview)throw Error('QA_REVIEW_ALREADY_SAVED');
     const input={attempt:m,actor,tenantId:x.tenant,body:req.body,now:new Date().toISOString()};
     const value=kind==='review'?QA.review(input):QA.transition(input);
     if(x.ctx.recoveryRequired())throw Error('QA_WRITE_LOCKED');
     if(value!==m[key]){
      m[key]=value;const [saved]=await conn.query('UPDATE sbc_activities SET meta_json=? WHERE tenant_id=? AND id=?',[JSON.stringify(m),x.tenant,id]);
      if(saved?.affectedRows!==1||x.ctx.recoveryRequired())throw Error('QA_SAVE_UNCONFIRMED');
     }
     return value;
    },'qa:'+x.tenant+':'+id);
    return res.json({ok:true,durable:true,recordingEnabled:false,audioAvailable:false,result});
   }catch(e){const code=String(e.message||'');return fail(res,code==='QA_SCOPE_DENIED'||code==='QA_ACTOR_DENIED'?403:code.startsWith('QA_')&&!['QA_SAVE_UNCONFIRMED','QA_WRITE_LOCKED'].includes(code)?409:503,code.startsWith('QA_')?code:'QA_SAVE_UNCONFIRMED')}
  });
 }
 app.get(WEB+'/owner/qa',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.user?.role!=='owner'||req.user.active===false)return fail(res,403,'OWNER_REQUIRED');
  const x=selectedContext(req,res,getContext);if(!x)return;
  if(!x.ctx.recoveryRequired||x.ctx.recoveryRequired())return fail(res,503,'QA_SOURCE_UNAVAILABLE');
  let conn;try{
   qaActor(x,req);conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? ORDER BY created_at DESC LIMIT 201',[x.tenant,TYPE]);
   if(!Array.isArray(rows))throw Error('QA_SOURCE_UNAVAILABLE');
   const items=rows.slice(0,200).map(row=>{
    const m=parseAttempt(row);if(!m||Number(row.tenant_id)!==x.tenant||Number(m.tenantId)!==x.tenant||!validAttemptId(row.id))throw Error('QA_SCOPE_DENIED');
    return {attemptId:row.id,actorId:String(m.actorId||''),createdAt:m.createdAt,status:m.status,consent:m.recordingQa||null,review:m.qaReview||null,audioAvailable:false};
   }).filter(m=>m.status==='COMPLETED'||m.consent);
   return res.json({ok:true,readOnly:true,recordingEnabled:false,audioAvailable:false,truncated:rows.length>200,items,disclosure:QA.DISCLOSURE});
  }catch{return fail(res,503,'QA_SOURCE_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 // Twilio signs every callback. This is the ONLY place that may return Dial.
 app.post(WEB+'/twiml',async(req,res)=>{
  const cfg=await runtimeSettings();
  if(!cfg.enabled||!cfg.configured||!signed(req,cfg))return fail(res,403,'VOICE_WEBHOOK_NOT_AUTHORIZED');
  const attemptId=String(req.body?.AttemptId||''),from=String(req.body?.From||'');
  if(!validAttemptId(attemptId)||!/^client:sbc(?:_cc_[1-9]\d*_[a-f0-9]{20}|-cc-[1-9]\d*-[a-f0-9]{20})$/.test(from)||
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
     if(!V3.phone(meta.phone))throw Error('CALL_PERMISSION_CHANGED');
     const a=await manualAuthorize(ctx,conn,user,Number(meta.tenantId),meta.phone,cfg,true);
     if(!a.allowed||a.customerId!==meta.customerId||!a.binding||a.binding!==meta.authorizationId)throw Error('CALL_PERMISSION_CHANGED');
    }else{
     const row=await account(conn,meta.tenantId,meta.customerId,true);
     if(!row||!callActor(ctx,user,row,meta.tenantId))throw Error('ACCOUNT_ROLE_CHANGED');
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
    const before=JSON.stringify(meta);
    const alreadyCompleted=meta.status==='COMPLETED';
    if(!alreadyCompleted)meta.childCallSid=callSid;
    providerEvidence(meta,req.body,providerStatus,new Date().toISOString());
    if(alreadyCompleted&&!meta.handoffPending&&before===JSON.stringify(meta))return;
    // A missing optional outbox must not roll back a signed end of call and
    // leave the AM locked in DIALING. A replay can retry the handoff.
    if(meta.status==='COMPLETED'&&(!alreadyCompleted||meta.handoffPending)){
     try{
      await handoffs.append(conn,Number(meta.tenantId),'call.completed',attemptId);
      delete meta.handoffPending;
     }catch(error){
      if(!['ER_NO_SUCH_TABLE','ER_BAD_FIELD_ERROR'].includes(error?.code))throw error;
      meta.handoffPending=true;
     }
    }
    const [updated]=await conn.query('UPDATE sbc_activities SET meta_json=? WHERE tenant_id=? AND id=?',
      [JSON.stringify(meta),meta.tenantId,attemptId]);
    if(updated?.affectedRows!==1||ctx.recoveryRequired())throw Error('CALL_STATUS_NOT_DURABLE');
   });
   return res.status(200).send('OK');
  }catch{return fail(res,503,'VOICE_STATUS_SAVE_UNCONFIRMED')}
 });
 // Read-only daily coaching rollup; UTC day of attempt creation, never an inferred sales total.
 app.get(WEB+'/owner/daily-review',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.user?.role!=='owner'||req.user.active===false)return fail(res,403,'OWNER_REQUIRED');
  const x=selectedContext(req,res,getContext);if(!x)return;let conn;
  const date=String(req.query?.date||new Date().toISOString().slice(0,10));
  const start=new Date(date+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(start.getTime())||start.toISOString().slice(0,10)!==date)return fail(res,400,'INVALID_REVIEW_DATE');
  const next=new Date(start.getTime()+86400000);
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const [rows]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? AND created_at>=? AND created_at<? ORDER BY created_at DESC LIMIT 5001',
    [x.tenant,TYPE,date+' 00:00:00',next.toISOString().slice(0,10)+' 00:00:00']);
   if(!Array.isArray(rows)||rows.length>5000)return fail(res,503,'REVIEW_COVERAGE_INCOMPLETE');
   const grouped=new Map();
   for(const row of rows){
    const m=parseAttempt(row);
    if(!m||Number(m.tenantId)!==x.tenant||Number(row.tenant_id)!==x.tenant||!m.actorId)return fail(res,503,'REVIEW_EVIDENCE_INVALID');
    if(!String(m.createdAt||'').startsWith(date))continue;
    if(!['DIALING','COMPLETED'].includes(m.status))continue;
    const id=String(m.actorId),v=evidenceView(m);
    const g=grouped.get(id)||{actorId:id,attempts:0,connected:0,completed:0,busy:0,noAnswer:0,failed:0,canceled:0,pending:0,knownDurationSeconds:0,durationKnownCount:0};
    g.attempts++;if(v.connected)g.connected++;
    if(m.status==='COMPLETED')g.completed++;else g.pending++;
    const key={busy:'busy',no_answer:'noAnswer',provider_failed:'failed',canceled:'canceled'}[v.outcome];if(key)g[key]++;
    if(v.durationSeconds!==null){g.knownDurationSeconds+=v.durationSeconds;g.durationKnownCount++;}
    grouped.set(id,g);
   }
   return res.json({ok:true,date,timeZone:'UTC',source:'SIGNED_TWILIO_AND_MYSQL',managers:[...grouped.values()]});
  }catch{return fail(res,503,'CALL_REVIEW_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 // Phase 7: regenerate daily owner evidence on read; never mutate records or payroll.
 app.get(WEB+'/owner/daily-report',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.user?.role!=='owner'||req.user.active===false)return fail(res,403,'OWNER_REQUIRED');
  const x=selectedContext(req,res,getContext);if(!x)return;
  if(!x.ctx.recoveryRequired||x.ctx.recoveryRequired())return fail(res,503,'REPORT_SOURCE_UNAVAILABLE');
  const Report=require('../enterprise/sbc-am-daily-report-v1.cjs');
  const now=Date.now(),date=String(req.query?.date||Report.day(now));let range;
  try{range=Report.bounds(date);if(date>Report.day(now))throw Error('FUTURE_REPORT');}catch{return fail(res,400,'INVALID_REPORT_DATE');}
  let conn;
  try{
   conn=await x.ctx.mysqlPool.getConnection();
   const sql='SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? AND created_at>=? AND created_at<? ORDER BY created_at DESC LIMIT 5001';
   const [calls]=await conn.query(sql,[x.tenant,TYPE,range.start,range.end]);
   const [manual]=await conn.query(sql,[x.tenant,'account_manual_interaction',range.start,range.end]);
   if(!Array.isArray(calls)||!Array.isArray(manual)||calls.length>5000||manual.length>5000)return fail(res,503,'REPORT_COVERAGE_INCOMPLETE');
   const decode=rows=>rows.map(row=>{const m=parseAttempt(row);if(!m||Number(row.tenant_id)!==x.tenant)throw Error('REPORT_EVIDENCE_INVALID');return {...m,id:String(row.id||'')};});
   const callRows=decode(calls).map(m=>({...m,...evidenceView(m)}));
   const manualRows=decode(manual);
   const shifts=x.ctx.db?.settings?.v9?.timeEntries;
   if(!Array.isArray(shifts)||!Array.isArray(x.ctx.db?.users))return fail(res,503,'REPORT_SHIFT_SOURCE_UNAVAILABLE');
   const report=Report.build({date,tenantId:x.tenant,users:x.ctx.db.users,calls:callRows,outcomes:manualRows,shifts,now});
   let current=null;
   if(date===Report.day(now)){
    current={date,followups:null,inventory:null};
    try{
     const [rows]=await conn.query('SELECT id,business_name,assigned_to,status,phone,follow_up,tenant_id,account_notes_json FROM sbc_customers WHERE tenant_id=? ORDER BY id ASC LIMIT 5001',[x.tenant]);
     if(!Array.isArray(rows)||rows.length>5000)throw Error('EMPLOYEE_CRM_COVERAGE_UNVERIFIED');
     const db=x.ctx.db;
     try{current.followups=require('../enterprise/sbc-am-followup-v1.cjs').build({rows,customers:db.customers,users:db.users,tenantId:x.tenant,now}).managers;}catch{}
     if(Array.isArray(db.callLogs)&&Array.isArray(db.customers)&&report.managers.length<=50){
      try{
       const supply=require('./account-portfolios-v1.cjs').portfolioSupply({rows,customers:db.customers,users:db.users,callLogs:db.callLogs,tenantId:x.tenant,now});
       const ids=new Set(report.managers.map(m=>m.id));
       if(supply.plans.length!==ids.size||supply.plans.some(p=>!ids.has(p.managerId)))throw Error('EMPLOYEE_CRM_COVERAGE_UNVERIFIED');
       current.inventory=supply.plans.map(p=>({managerId:p.managerId,usable:p.usable,lowWater:p.lowWater,shortfall:p.shortfall}));
      }catch{}
     }
    }catch{}
   }
   const exceptions=require('../enterprise/sbc-am-employee-exceptions-v1.cjs').review({report,current,now});
   let research=null;
   try{
    const [events]=await conn.query("SELECT id,tenant_id,user_id,meta_json,DATE_FORMAT(created_at,'%Y-%m-%d %H:%i:%s') AS created_at FROM sbc_audit_log WHERE tenant_id=? AND event_type='workforce_lead_created' ORDER BY created_at,id LIMIT 10001",[x.tenant]);
    const [customers]=await conn.query("SELECT id,tenant_id,status,business_name,email,source,notes,JSON_UNQUOTE(JSON_EXTRACT(IF(JSON_VALID(lead_intelligence_json),lead_intelligence_json,'{}'),'$.researchSubmittedBy')) AS submitted_by,DATE_FORMAT(created_at,'%Y-%m-%d %H:%i:%s') AS created_at FROM sbc_customers WHERE tenant_id=? ORDER BY id LIMIT 5001",[x.tenant]);
    research={events,customers};
   }catch{}
   const workforce=require('../enterprise/sbc-am-workforce-intelligence-v1.cjs').review({report,tenantId:x.tenant,users:x.ctx.db.users,research,now});
   if(x.ctx.recoveryRequired())return fail(res,503,'REPORT_SOURCE_UNAVAILABLE');
   return res.json({...report,exceptions,workforce});
  }catch{return fail(res,503,'DAILY_REPORT_UNAVAILABLE')}finally{try{conn?.release()}catch{}}
 });
 app.get(ROOT+'/:id/call-history',auth,async(req,res)=>{
  const x=selectedContext(req,res,getContext);if(!x)return;let conn;
  try{
   const id=safeId(req.params.id);
   conn=await x.ctx.mysqlPool.getConnection();
   const row=await account(conn,x.tenant,id);
   if(!row)return fail(res,404,'ACCOUNT_NOT_FOUND');
   const originalAccess=userAllowed(x.ctx,req,row,x.tenant);if(!originalAccess&&!V3.delegatedCallGrant(req.user,row,x.tenant,x.ctx.db?.users||[]))return fail(res,403,'ACCOUNT_NOT_ASSIGNED');
   const [events]=await conn.query('SELECT id,meta_json,tenant_id FROM sbc_activities WHERE tenant_id=? AND activity_type=? ORDER BY created_at DESC LIMIT 500',
      [x.tenant,TYPE]);
   const history=(events||[]).map(e=>({id:e.id,...parseAttempt(e)}))
    .filter(m=>m.customerId===id&&Number(m.tenantId)===Number(x.tenant)&&(originalAccess||m.actorId===String(req.user.id)))
    .slice(0,25).map(m=>({attemptId:m.id,status:m.status,providerStatus:m.providerStatus||'',
     parentCallSid:m.parentCallSid||'',callSid:m.childCallSid||'',
     startedAt:m.startedAt||m.createdAt,endedAt:m.endedAt||'',
     actorId:m.actorId,...evidenceView(m)}));
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,accountId:id,history,source:'SIGNED_TWILIO_AND_MYSQL'});
  }catch{return fail(res,503,'CALL_HISTORY_UNAVAILABLE')}
  finally{try{conn?.release()}catch{}}
 });
}
module.exports={register};
