'use strict';
// SBC Call Command V3: bounded, human-initiated, server-authorized voice adapter.
// Does not itself place calls. All live Twilio webhooks must independently
// validate Twilio signatures AND the one-use durable attempt before returning Dial.
const {createHash}=require('node:crypto');
const {acceptedOrigins}=require('./v6619-signed-twilio-webhook');
const v2=require('./sbc-call-command-voice-preflight-v2.cjs');
const CallbackCoverage=require('./sbc-callback-coverage-v1.cjs');
const authKind='SBC_CALL_AUTH_V3',revokedKind='SBC_CALL_AUTH_V3_REVOKED';
function phone(value){return v2.phone(value)}
function authorizationRecord(notes,account,now=new Date()){
 if(!Array.isArray(notes)||!account||!phone(account.phone))return null;
 const records=notes.filter(x=>x&&(x.kind===authKind||x.kind===revokedKind))
  .sort((a,b)=>Date.parse(b.authorizedAt||0)-Date.parse(a.authorizedAt||0));
 if(!records.length||records[0].kind!==authKind)return null;
 const r=records[0];
 if(r.verificationRole==='account_manager'&&(!r.assignedManagerId||String(r.verifiedBy)!==String(r.assignedManagerId)||String(account.assigned_to??account.assignedTo??'')!==String(r.assignedManagerId)))return null;
 if(!r.verifiedBy||phone(r.phone)!==phone(account.phone)||r.phoneVerified!==true||
  r.dncChecked!==true||r.callingAuthorized!==true||r.consentOrLegalBasisVerified!==true)return null;
 const since=Date.parse(r.authorizedAt||''),expiry=Date.parse(r.expiresAt||'');
 if(!Number.isFinite(since)||!Number.isFinite(expiry)||since>now.getTime()+60000||
  expiry<=now.getTime()||expiry-since>8*86400000)return null;
 return r;
}
// CRM calling windows follow the customer's business location, never the worker's
// browser or server clock. For states that span zones require every possible
// local zone to be open; a partial location must not claim a precise zone.
const US_ZONES={
 E:'America/New_York',C:'America/Chicago',M:'America/Denver',P:'America/Los_Angeles',
 A:'America/Phoenix',K:'America/Anchorage',D:'America/Adak',H:'Pacific/Honolulu'
};
const STATE_ZONES=new Map();
for(const [zones,states] of [
 ['E','CT:Connecticut,DE:Delaware,DC:District of Columbia,GA:Georgia,ME:Maine,MD:Maryland,MA:Massachusetts,NH:New Hampshire,NJ:New Jersey,NY:New York,NC:North Carolina,OH:Ohio,PA:Pennsylvania,RI:Rhode Island,SC:South Carolina,VT:Vermont,VA:Virginia,WV:West Virginia'],
 ['C','AL:Alabama,AR:Arkansas,IL:Illinois,IA:Iowa,LA:Louisiana,MN:Minnesota,MS:Mississippi,MO:Missouri,OK:Oklahoma,WI:Wisconsin'],
 ['M','CO:Colorado,MT:Montana,NM:New Mexico,UT:Utah,WY:Wyoming'],
 ['P','CA:California,WA:Washington'],
 ['EC','FL:Florida,IN:Indiana,KY:Kentucky,MI:Michigan,TN:Tennessee'],
 ['CM','KS:Kansas,NE:Nebraska,ND:North Dakota,SD:South Dakota,TX:Texas'],
 ['MP','ID:Idaho,OR:Oregon,NV:Nevada'],['AM','AZ:Arizona'],['KD','AK:Alaska'],['H','HI:Hawaii']
])for(const state of states.split(',')){const [abbr,name]=state.split(':');const mapped=[...zones].map(z=>US_ZONES[z]);STATE_ZONES.set(abbr.toUpperCase(),mapped);STATE_ZONES.set(name.toUpperCase(),mapped);}
function zoneHour(now,tz){
 if(typeof tz!=='string'||!tz||tz.length>65)return -1;
 try{return Number(new Intl.DateTimeFormat('en-US',{timeZone:tz,hour:'2-digit',hourCycle:'h23'}).format(now))}catch{return -1}
}
function prospectTimeZones(number,record={}){
 const explicit=record?.prospectTimeZone;
 if(zoneHour(new Date(),explicit)>=0)return [explicit];
 if(!/^\+1\d{10}$/.test(String(number||'')))return [];
 const country=String(record?.country||record?.countryCode||'').trim().toUpperCase();
 if(country&&!['US','USA','UNITED STATES','UNITED STATES OF AMERICA','U.S.','U.S.A.'].includes(country))return [];
 const candidates=[];
 const add=value=>{const key=String(value||'').trim().toUpperCase();if(STATE_ZONES.has(key))candidates.push(...STATE_ZONES.get(key));};
 for(const value of [record?.region,record?.state,record?.stateCode,record?.address?.region,record?.address?.state])add(value);
 for(const value of [record?.address,record?.city]){
  if(typeof value!=='string')continue;
  const tail=value.trim().replace(/(?:,\s*|\s+)(?:United States(?: of America)?|U\.?S\.?A?\.?)$/i,'').trim();
  const match=tail.match(/(?:,\s*([A-Za-z ]+?)|\s+([A-Z]{2}))\s*(?:\d{5}(?:-\d{4})?)?$/);
  if(match)add(match[1]||match[2]);
 }
 if(candidates.length)return [...new Set(candidates)];
 // Preserve the existing known Eastern-number fallback, only if there is no
 // state evidence. Unknown numbers retain the conservative nationwide window.
 if(/^\+1(202|305|786|645|954|754|561|728|772|407|321|689|813|727|941|386|904|352)\d{7}$/.test(number))return [US_ZONES.E];
 return [];
}
function evaluate({account,user,tenantId,cert,providerReady=false,loggingReady=false,
 enabled=false,now=new Date(),suppressed=false,revoked=false,prospectTimeZone,requiresPermission=false,staff}={}){
 if(requiresPermission){
  const evidence=cert&&authorizationRecord([cert],account,now);
  const flags={phoneVerified:Boolean(evidence?.phoneVerified),dncChecked:Boolean(evidence?.dncChecked),
   callingAuthorized:Boolean(evidence?.callingAuthorized),consentOrLegalBasisVerified:Boolean(evidence?.consentOrLegalBasisVerified),
   prospectTimeZone:evidence?.prospectTimeZone,providerReady:Boolean(providerReady),durableLoggingReady:Boolean(loggingReady),doNotContact:Boolean(suppressed)};
  const result=v2.preflight({account,user,tenantId,flags,now}),reasons=[...result.reasons];
  if(!enabled)reasons.push('CALL_COMMAND_NOT_ENABLED');
  return Object.freeze({allowed:reasons.length===0,reasons,readOnly:true});
 }
 // Assigned CRM calls are manual business outreach. A phone in CRM does not
 // assert consent or DNC clearance; the durable suppression registry is checked
 // separately at readiness, preparation, and the signed provider callback.
 // When no researched time zone exists, use the narrow US-wide window.
 const zones=Array.isArray(prospectTimeZone)?prospectTimeZone:[prospectTimeZone];
 const hours=zones.map(tz=>zoneHour(now,tz));
 const hasZones=hours.length>0&&hours.every(hour=>hour>=0);
 const easternHour=zoneHour(now,US_ZONES.E);
 const reasons=[];
 if(!user||user.active===false||!['owner','account_manager'].includes(user.role)||!String(user.id||''))reasons.push('CALLER_NOT_AUTHORIZED');
 if(!Number.isSafeInteger(Number(tenantId))||Number(tenantId)<1||Number(account?.tenant_id)!==Number(tenantId))reasons.push('ACCOUNT_TENANT_MISMATCH');
 if(user?.role==='account_manager'&&String(account?.assigned_to||'')!==String(user.id)&&!delegatedCallGrant(user,account,tenantId,staff,now.getTime()))reasons.push('ACCOUNT_NOT_ASSIGNED');
 if(!phone(account?.phone))reasons.push('PHONE_INVALID');
 if(suppressed||isSuppressed(account))reasons.push('CONTACT_SUPPRESSED');
 if(hasZones?hours.some(hour=>hour<9||hour>=20):(easternHour<14||easternHour>=19))reasons.push('OUTSIDE_CALL_WINDOW');
 if(revoked)reasons.push('OWNER_REVOCATION_ACTIVE');
 if(!providerReady)reasons.push('VOICE_PROVIDER_NOT_READY');
 if(!loggingReady)reasons.push('CALL_LOG_NOT_READY');
 if(!enabled)reasons.push('CALL_COMMAND_NOT_ENABLED');
 return Object.freeze({allowed:reasons.length===0,reasons,readOnly:true});
}
function delegatedCallGrant(user,row,tenant,staff,now=Date.now()){
 const grant=CallbackCoverage.delegation(row,user,tenant,staff,now);return grant?.withinCallWindow?grant:null;
}
function callBinding(account,grant){
 const p=phone(account?.phone);
 if(!p)throw Error('PHONE_INVALID');
 return 'crm_'+createHash('sha256').update(JSON.stringify([account.tenant_id,account.id,account.assigned_to,p,...(grant?[grant.delegationId,grant.delegateId,grant.commitmentId]:[])])).digest('hex').slice(0,32);
}
function legacyIdentityFor(tenant,actorId){
 if(!Number.isSafeInteger(Number(tenant))||Number(tenant)<1||!String(actorId||''))throw Error('INVALID_IDENTITY');
 return 'sbc-cc-'+String(tenant)+'-'+createHash('sha256').update(String(actorId)).digest('hex').slice(0,20);
}
// Twilio Voice identities are restricted to letters, digits and underscores.
// Keep the old value for migration of unused permits and stable lock keys.
function identityFor(tenant,actorId){return legacyIdentityFor(tenant,actorId).replace(/-/g,'_');}
function matchesIdentity(tenant,actorId,identity){return identity===identityFor(tenant,actorId)||identity===legacyIdentityFor(tenant,actorId);}
function escapeXml(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));}
function dialXml({phone:destination,from,statusUrl}={}){
 const to=phone(destination),callerId=phone(from);
 if(!to||!callerId)throw Error('VALID_NUMBERS_REQUIRED');
 let status;try{status=new URL(statusUrl)}catch{throw Error('VALID_CALLBACK_REQUIRED')}
 if(status.protocol!=='https:'||status.username||status.password||status.hash)throw Error('HTTPS_CALLBACK_REQUIRED');
 return '<?xml version="1.0" encoding="UTF-8"?><Response><Dial callerId="'+escapeXml(callerId)+'">'+
  '<Number statusCallback="'+escapeXml(status.href)+'" statusCallbackMethod="POST" '+
  'statusCallbackEvent="initiated ringing answered completed">'+escapeXml(to)+'</Number></Dial></Response>';
}
const allowedWebhooks=new Set(['/api/v6606/crm/call-command/twiml',
 '/api/v6606/crm/call-command/status']);
// Twilio's two provider POSTs do not carry an employee browser session.
// This only dispatches the form to the route, which MUST verify the signature
// over the exact URL + body and bind the durable attempt before any effect.
function isVoiceWebhookRequest(req){
 return req?.method==='POST'&&allowedWebhooks.has(req.path)&&
  /^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(String(req.headers?.['content-type']||''))&&
  typeof req.headers?.['x-twilio-signature']==='string'&&!!req.headers['x-twilio-signature'].trim();
}
function verifyTwilioForm(req,{authToken,origins,validateRequest}={}){
 const url=String(req?.originalUrl||req?.url||'');
 let pathname;try{pathname=new URL(url,'https://example.invalid').pathname}catch{return false}
 if(!allowedWebhooks.has(pathname)||typeof validateRequest!=='function'||!authToken||
  !String(req?.headers?.['content-type']||'').toLowerCase().startsWith('application/x-www-form-urlencoded')||
  !req?.body||typeof req.body!=='object'||Array.isArray(req.body))return false;
 const sig=String(req.headers?.['x-twilio-signature']||'');
 if(!sig)return false;
 try{return acceptedOrigins(origins||[]).some(origin=>validateRequest(String(authToken),sig,origin+url,req.body)===true)}
 catch{return false}
}
function settings(env=process.env){
 const get=(a,b)=>String(env[a]||env[b]||'').trim();
 const origin=acceptedOrigins([env.SBC_PUBLIC_URL,env.SBC_APP_URL])[0]||'';
 const accountSid=get('TWILIO_ACCOUNT_SID','SBC_TWILIO_ACCOUNT_SID');
 const apiKeySid=get('TWILIO_API_KEY_SID','TWILIO_API_KEY_SID');
 const apiKeySecret=get('TWILIO_API_KEY_SECRET','TWILIO_API_KEY_SECRET');
 const appSid=get('SBC_CALL_COMMAND_TWIML_APP_SID','SBC_CALL_COMMAND_TWIML_APP_SID');
 const callerId=phone(get('TWILIO_PHONE_NUMBER','SBC_TWILIO_FROM'));
 const authToken=get('TWILIO_AUTH_TOKEN','SBC_TWILIO_AUTH_TOKEN');
 // Normal operation is ready when the dedicated provider configuration is
 // complete. An explicit emergency stop still overrides readiness, and
 // malformed switch values never accidentally authorize dialing.
 const missingSettings=Object.entries({
  SBC_PUBLIC_URL:!!origin,TWILIO_ACCOUNT_SID:/^AC[0-9a-f]{32}$/i.test(accountSid),
  TWILIO_API_KEY_SID:/^SK[0-9a-f]{32}$/i.test(apiKeySid),TWILIO_API_KEY_SECRET:!!apiKeySecret,
  SBC_CALL_COMMAND_TWIML_APP_SID:/^AP[0-9a-f]{32}$/i.test(appSid),
  TWILIO_PHONE_NUMBER:!!callerId,TWILIO_AUTH_TOKEN:!!authToken
 }).filter(([,valid])=>!valid).map(([key])=>key);
 const configured=missingSettings.length===0;
 const flag=String(env.SBC_CALL_COMMAND_V3_ENABLED??'').trim();
 const activationState=flag==='0'?'PAUSED_BY_OWNER':flag!==''&&flag!=='1'?'INVALID_SETTING':
  !configured?'PROVIDER_SETUP_REQUIRED':'CONFIGURED';
 return {origin,accountSid,apiKeySid,apiKeySecret,appSid,callerId,authToken,configured,
  enabled:activationState==='CONFIGURED',activationState,missingSettings};
}
// A dedicated application may be stored in the server-owned vault instead of
// consuming another hosting environment slot. Never fall back to legacy Voice.
async function runtimeSettings(readDedicatedSid,env=process.env){
 const explicit=String(env.SBC_CALL_COMMAND_TWIML_APP_SID||'').trim();
 let sid=explicit;
 if(!sid&&typeof readDedicatedSid==='function'){
  try{sid=String(await readDedicatedSid()||'').trim()}catch{sid=''}
 }
 const legacy=String(env.TWILIO_TWIML_APP_SID||'').trim();
 if(sid&&legacy&&sid.toLowerCase()===legacy.toLowerCase())sid='';
 return settings({...env,SBC_CALL_COMMAND_TWIML_APP_SID:sid});
}
// Owner-triggered provisioning only. Reuse an exact match, never update or
// repurpose a legacy application, and never place a call during setup.
async function ensureDedicatedApp(cfg,{request=fetch,legacySid='',beforeCreate=()=>{}}={}){
 if(!cfg?.origin||!/^AC[0-9a-f]{32}$/i.test(cfg.accountSid)||!cfg.authToken||
  cfg.missingSettings?.some(key=>key!=='SBC_CALL_COMMAND_TWIML_APP_SID'))throw Error('PROVIDER_CREDENTIALS_REQUIRED');
 const friendly='SBC Call Command V3',voiceUrl=cfg.origin+'/api/v6606/crm/call-command/twiml';
 const endpoint='https://api.twilio.com/2010-04-01/Accounts/'+encodeURIComponent(cfg.accountSid)+'/Applications.json';
 const valid=a=>a&&/^AP[0-9a-f]{32}$/i.test(a.sid)&&a.account_sid===cfg.accountSid&&
  a.friendly_name===friendly&&a.voice_url===voiceUrl&&a.voice_method==='POST'&&
  a.voice_caller_id_lookup===false&&a.public_application_connect_enabled===false&&!a.voice_fallback_url&&
  ![].concat(legacySid).some(s=>s&&String(a.sid).toLowerCase()===String(s).toLowerCase());
 const json=async(url,method,body)=>{
  let response;
  try{response=await request(url,{method,redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{Authorization:'Basic '+Buffer.from(cfg.accountSid+':'+cfg.authToken).toString('base64'),Accept:'application/json',
    ...(body?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(body?{body}:{})});}
  catch{throw Error('PROVIDER_APP_NETWORK_UNAVAILABLE');}
  if(!response||typeof response.ok!=='boolean')throw Error('PROVIDER_APP_RESPONSE_INVALID');
  if(!response.ok){
   if([401,403].includes(response.status))throw Error('PROVIDER_APP_AUTH_REJECTED');
   if(response.status===429)throw Error('PROVIDER_APP_RATE_LIMITED');
   throw Error('PROVIDER_APP_REQUEST_FAILED');
  }
  try{return await response.json();}catch{throw Error('PROVIDER_APP_RESPONSE_INVALID');}
 };
 const list=await json(endpoint+'?'+new URLSearchParams({FriendlyName:friendly,PageSize:'50'}),'GET');
 if(!Array.isArray(list?.applications)||list.next_page_uri!==null)throw Error('PROVIDER_APP_COVERAGE_UNVERIFIED');
 if(list.applications.length>0){
  if(list.applications.length!==1||!valid(list.applications[0]))throw Error('PROVIDER_APP_CONFLICT');
  return list.applications[0].sid;
 }
 await beforeCreate();
 const created=await json(endpoint,'POST',new URLSearchParams({FriendlyName:friendly,VoiceUrl:voiceUrl,
  VoiceMethod:'POST',VoiceCallerIdLookup:'false',PublicApplicationConnectEnabled:'false'}).toString());
 if(!valid(created))throw Error('PROVIDER_APP_CREATION_UNVERIFIED');
 return created.sid;
}
// Configuration-only diagnostic: neither a provider probe nor a call permit.
function systemReadiness({cfg=settings(),databaseReady=false,sdkReady=false,loggingReady=false}={}){
 const holds=[];
 if(!cfg.configured)holds.push('PROVIDER_SETUP_REQUIRED');
 if(cfg.activationState==='PAUSED_BY_OWNER'||cfg.activationState==='INVALID_SETTING')holds.push(cfg.activationState);
 if(databaseReady!==true)holds.push('MYSQL_UNAVAILABLE');
 if(sdkReady!==true)holds.push('VOICE_SDK_UNAVAILABLE');
 if(loggingReady!==true)holds.push('CALL_LOG_NOT_READY');
 return {status:holds.length?'BLOCKED':'CONFIGURATION_READY',readOnly:true,callingAuthorized:false,liveProviderVerified:false,
  activationState:cfg.activationState,missingSettings:[...cfg.missingSettings],databaseReady:databaseReady===true,sdkReady:sdkReady===true,loggingReady:loggingReady===true,holds};
}
// Each human-initiated call receives a fresh token. Keep its lifetime separate
// from the short, single-use server-side dial preparation; never reuse a token.
const VOICE_TOKEN_TTL_SECONDS=3600;
function voiceToken(cfg,identity,twilio=require('twilio')){
 if(!cfg?.configured)throw Error('VOICE_NOT_CONFIGURED');
 if(!/^[A-Za-z0-9_]{1,121}$/.test(String(identity||'')))throw Error('VOICE_IDENTITY_INVALID');
 const AccessToken=twilio.jwt.AccessToken;
 const jwt=new AccessToken(cfg.accountSid,cfg.apiKeySid,cfg.apiKeySecret,
  {identity,ttl:VOICE_TOKEN_TTL_SECONDS});
 jwt.addGrant(new AccessToken.VoiceGrant({
  outgoingApplicationSid:cfg.appSid,incomingAllow:false
 }));
 return jwt.toJwt();
}
function parseNotes(row){
 try{const value=row?.account_notes_json;const x=Array.isArray(value)?value:value?JSON.parse(value):[];return Array.isArray(x)?x:null}
 catch{return null}
}
function isSuppressed(row,cached){
 return ['do not call','do not contact','dnc','opt out','opt-out','unsubscribe','unsubscribed','lost','bad number','wrong number','invalid number','deleted','archived','duplicate','closed','suppressed','blocked']
  .includes(String(row?.status||'').trim().toLowerCase())||
  cached?.doNotContact===true||cached?.doNotCall===true||cached?.salesSuppressed===true||cached?.isSuppressed===true||cached?.optedOut===true;
}
function validateActor(user,row,tenant,staff){
 if(!user||user.active===false||!['owner','account_manager'].includes(user.role)||
  Number(row?.tenant_id)!==Number(tenant))return false;
 if(user.role==='owner')return true;
 return String(row?.assigned_to||'')===String(user.id||'')&&
  Array.isArray(staff)&&staff.some(s=>String(s.id)===String(user.id)&&
    Number(s.tenantId??s.tenant_id)===Number(tenant)&&s.role==='account_manager'&&s.active!==false);
}
module.exports=Object.freeze({authorizationRecord,evaluate,prospectTimeZones,callBinding,identityFor,legacyIdentityFor,matchesIdentity,dialXml,
 isVoiceWebhookRequest,verifyTwilioForm,settings,runtimeSettings,ensureDedicatedApp,systemReadiness,voiceToken,VOICE_TOKEN_TTL_SECONDS,parseNotes,isSuppressed,validateActor,delegatedCallGrant,phone,
 authKind,revokedKind});
