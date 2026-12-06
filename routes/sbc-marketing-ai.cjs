'use strict';
// SBC Marketing AI Bridge: separate from internal Connect 360 messaging.
// All business operations are fixed tenant, scoped, explicit and non-publishing.
const express=require('express'),{rateLimit}=require('express-rate-limit'),{randomBytes}=require('node:crypto');
const P=require('../enterprise/sbc-marketing-ai-policy.cjs');
const TABLE='sbc_marketing_ai_grants_v1';
const SCHEMA='CREATE TABLE IF NOT EXISTS '+TABLE+' (tenant_id BIGINT NOT NULL, grant_id VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, kind VARCHAR(12) NOT NULL, owner_id VARCHAR(120) NOT NULL, client_id VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, secret_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, payload JSON NOT NULL, expires_at DATETIME(3) NOT NULL, revoked_at DATETIME(3) NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY(tenant_id,grant_id), KEY sbc_ai_client(tenant_id,client_id,kind), KEY sbc_ai_expiry(tenant_id,expires_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
const BASE='/api/marketing/ai-connection',AUTH='/oauth/sbc-marketing/authorize',TOKEN_PATH='/oauth/sbc-marketing/token',META='/.well-known/oauth-protected-resource/mcp/sbc-marketing',MCP='/mcp/sbc-marketing';
const noCache=res=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');};
const challenge=res=>{res.setHeader('WWW-Authenticate','Bearer resource_metadata="'+P.ORIGIN+META+'"');return res.status(401).json({error:'authorization_required'});};
const sqlTime=ms=>new Date(ms).toISOString().slice(0,23).replace('T',' ');
const json=v=>typeof v==='string'?JSON.parse(v):v;
const err=(code,status=400)=>Object.assign(Error(code),{status});
const html=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function register(app,{auth,ownerOnly,tenantOf,corporateTenant,getPool,getData,canWrite,clock=Date.now}){
 const parse=express.json({limit:'24kb',strict:true}),form=express.urlencoded({extended:false,limit:'12kb',parameterLimit:16}),rate=rateLimit({windowMs:60000,limit:60,standardHeaders:'draft-7',legacyHeaders:false});
 const tenant=corporateTenant;
 const ownerId=req=>String(req.user?.id||'');
 const active=id=>P.activeOwner(getData()?.users,tenant,id);
 const owner=req=>req.user?.role==='owner'&&req.user.active!==false&&tenantOf(req)===tenant&&ownerId(req)&&active(ownerId(req));
 const origin=req=>req.headers.origin===P.ORIGIN;
 function pool(write=false){const p=getPool();if(!p)throw err('MARKETING_STORE_UNAVAILABLE',503);if(write&&canWrite()!==true)throw err('PUBLISHED_WRITER_REQUIRED',423);return p;}
 async function get(p,id,kind){const [rows]=await p.query('SELECT grant_id,owner_id,client_id,secret_hash,payload FROM '+TABLE+' WHERE tenant_id=? AND grant_id=? AND kind=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP(3) LIMIT 1',[tenant,id,kind]);return rows[0]||null;}
 async function put(p,{id,kind,owner,client,secret,payload={},ttl}){await p.query('INSERT INTO '+TABLE+' (tenant_id,grant_id,kind,owner_id,client_id,secret_hash,payload,expires_at) VALUES (?,?,?,?,?,?,?,?)',[tenant,id,kind,owner,client,P.hash(secret),JSON.stringify(payload),sqlTime(clock()+ttl)]);}
 async function consume(p,id,kind){const [r]=await p.query('UPDATE '+TABLE+' SET revoked_at=UTC_TIMESTAMP(3) WHERE tenant_id=? AND grant_id=? AND kind=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP(3)',[tenant,id,kind]);return r.affectedRows===1;}
 function wrap(fn){return async(req,res)=>{noCache(res);try{await fn(req,res);}catch(e){return res.status(e.status||503).json({ok:false,error:e.status?e.message:'SBC_MARKETING_AI_UNAVAILABLE'});}};}
 app.get(META,(req,res)=>{noCache(res);res.json({resource:P.RESOURCE,authorization_servers:[P.ORIGIN],scopes_supported:P.SCOPE.split(' '),bearer_methods_supported:['header'],resource_name:'SBC Marketing AI'});});
 app.get('/.well-known/oauth-authorization-server',(req,res)=>{noCache(res);res.json({issuer:P.ORIGIN,authorization_endpoint:P.ORIGIN+AUTH,token_endpoint:P.ORIGIN+TOKEN_PATH,response_types_supported:['code'],grant_types_supported:['authorization_code'],token_endpoint_auth_methods_supported:['client_secret_post','client_secret_basic'],code_challenge_methods_supported:['S256'],scopes_supported:P.SCOPE.split(' '),authorization_response_iss_parameter_supported:true});});
 app.get(BASE,auth,ownerOnly,wrap(async(req,res)=>{
  if(!owner(req))throw err('OWNER_SCOPE_REQUIRED',403);
  const p=pool();let rows;try{[rows]=await p.query('SELECT grant_id,created_at,expires_at FROM '+TABLE+' WHERE tenant_id=? AND owner_id=? AND kind=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP(3) ORDER BY created_at DESC LIMIT 20',[tenant,ownerId(req),'client']);}catch(e){if(e.code==='ER_NO_SUCH_TABLE')return res.json({ok:true,configured:false,clients:[],endpoint:P.RESOURCE});throw e;}
  res.json({ok:true,configured:true,clients:rows.map(r=>({id:r.grant_id,createdAt:r.created_at,expiresAt:r.expires_at})),endpoint:P.RESOURCE,canWrite:canWrite()===true});
 }));
 app.post(BASE+'/setup',auth,ownerOnly,parse,wrap(async(req,res)=>{
  if(!origin(req))throw err('OWNER_ORIGIN_REQUIRED',403);if(canWrite()!==true)throw err('PUBLISHED_WRITER_REQUIRED',423);if(!owner(req))throw err('OWNER_SCOPE_REQUIRED',403);
  if(req.body?.confirm!=='ENABLE SBC MARKETING AI')throw err('EXPLICIT_OWNER_SETUP_REQUIRED');
  const p=pool(true);
  // Explicit owner maintenance only. No boot DDL, arbitrary SQL, or destructive migration.
  // Validate the existing Content Studio schema BEFORE provisioning credentials.
  // Setup never creates a second content table or bypasses canonical schema ownership.
  try{await p.query('SELECT tenant_id,item_id,title,platform,offer,body,media_url,cta_url,cta,status,created_by,created_at,updated_at,scheduled_at FROM sbc_marketing_content WHERE tenant_id=? LIMIT 0',[tenant]);}
  catch(e){if(['ER_NO_SUCH_TABLE','ER_BAD_FIELD_ERROR'].includes(e.code))throw err('MARKETING_CONTENT_SCHEMA_REQUIRED',409);throw e;}
  await p.query(SCHEMA);
  const id='sbc-client-'+randomBytes(16).toString('hex'),secret=P.newOpaque();
  await put(p,{id,kind:'client',owner:ownerId(req),client:id,secret,ttl:90*86400000,payload:{redirect:P.REDIRECT,resource:P.RESOURCE,scope:P.SCOPE}});
  res.json({ok:true,clientId:id,clientSecret:secret,endpoint:P.RESOURCE,redirectUri:P.REDIRECT,expiresInDays:90,warning:'Copy once into trusted plugin configuration only. Do not share in chat.'});
 }));
 app.post(BASE+'/revoke',auth,ownerOnly,parse,wrap(async(req,res)=>{
  if(!origin(req)||!owner(req))throw err('OWNER_SCOPE_REQUIRED',403);
  if(!P.clientId(req.body?.clientId))throw err('INVALID_CLIENT');
  const p=pool(true);const [r]=await p.query('UPDATE '+TABLE+' SET revoked_at=UTC_TIMESTAMP(3) WHERE tenant_id=? AND client_id=? AND owner_id=? AND revoked_at IS NULL',[tenant,req.body.clientId,ownerId(req)]);
  res.json({ok:true,revoked:Number(r.affectedRows)>0});
 }));
 app.get(AUTH,rate,auth,ownerOnly,wrap(async(req,res)=>{
  if(!owner(req))throw err('OWNER_SCOPE_REQUIRED',403);let q;try{q=P.authorizeInput(req.query);}catch{throw err('INVALID_AUTHORIZATION_REQUEST');}
  const p=pool(true),client=await get(p,q.client_id,'client');if(!client||client.owner_id!==ownerId(req))throw err('CLIENT_NOT_AUTHORIZED',403);
  const nonce=P.newOpaque();await put(p,{id:P.hash(nonce),kind:'consent',owner:ownerId(req),client:q.client_id,secret:nonce,payload:q,ttl:5*60000});
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");res.setHeader('X-Frame-Options','DENY');
  res.type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SBC Marketing AI authorization</title><body style="background:#10233a;color:white;font:18px system-ui;margin:8%;max-width:660px"><h1>Authorize SBC Marketing AI</h1><p>Allow the configured ChatGPT plugin to read SBC marketing status and create new social-copy drafts. This does not allow publishing, email sending, CRM access, payments or approval changes.</p><p>Access expires in one hour. Revoke the connection in Marketing Hub at any time.</p><form action="'+AUTH+'" method="post"><input type="hidden" name="consent" value="'+html(nonce)+'"><button name="decision" value="approve" style="padding:14px">Authorize marketing access</button> <button name="decision" value="deny" style="padding:14px">Deny</button></form></body></html>');
 }));
 app.post(AUTH,rate,auth,ownerOnly,form,wrap(async(req,res)=>{
  if(!origin(req)||!owner(req)||!P.opaque(req.body?.consent))throw err('OWNER_CONSENT_REQUIRED',403);
  const p=pool(true),key=P.hash(req.body.consent),grant=await get(p,key,'consent');if(!grant||grant.owner_id!==ownerId(req))throw err('CONSENT_EXPIRED',403);
  const client=await get(p,grant.client_id,'client');if(!client||client.owner_id!==grant.owner_id)throw err('CLIENT_NOT_AUTHORIZED',403);
  const q=P.authorizeInput(json(grant.payload)),out=new URL(P.REDIRECT);out.searchParams.set('state',q.state);out.searchParams.set('iss',P.ORIGIN);
  if(!['approve','deny'].includes(req.body.decision)||!await consume(p,key,'consent'))throw err('CONSENT_EXPIRED',403);
  if(req.body.decision==='deny'){out.searchParams.set('error','access_denied');return res.redirect(303,out.href);}
  const code=P.newOpaque();await put(p,{id:P.hash(code),kind:'code',owner:grant.owner_id,client:grant.client_id,secret:code,payload:q,ttl:120000});out.searchParams.set('code',code);return res.redirect(303,out.href);
 }));
 app.post(TOKEN_PATH,rate,form,async(req,res)=>{
  noCache(res);try{
   const q=req.body||{};let cid=q.client_id,secret=q.client_secret;
   if(typeof req.headers.authorization==='string'&&req.headers.authorization.startsWith('Basic ')){if(cid||secret)throw Error('invalid_client');const raw=Buffer.from(req.headers.authorization.slice(6),'base64').toString('utf8'),i=raw.indexOf(':');if(i<0)throw Error('invalid_client');cid=decodeURIComponent(raw.slice(0,i));secret=decodeURIComponent(raw.slice(i+1));}
   if(!P.clientId(cid)||!P.opaque(secret))return res.status(401).json({error:'invalid_client'});
   const p=pool(true),client=await get(p,cid,'client');if(!client||client.secret_hash!==P.hash(secret)||!active(client.owner_id))return res.status(401).json({error:'invalid_client'});
   if(q.grant_type!=='authorization_code'||!P.opaque(q.code)||q.redirect_uri!==P.REDIRECT||q.resource!==P.RESOURCE)return res.status(400).json({error:'invalid_grant'});
   const key=P.hash(q.code),code=await get(p,key,'code');if(!code||code.client_id!==cid||code.owner_id!==client.owner_id)return res.status(400).json({error:'invalid_grant'});
   const a=P.authorizeInput(json(code.payload));if(P.pkce(q.code_verifier)!==a.code_challenge||!await consume(p,key,'code'))return res.status(400).json({error:'invalid_grant'});
   const token=P.newOpaque();await put(p,{id:P.hash(token),kind:'access',owner:client.owner_id,client:cid,secret:token,payload:{resource:P.RESOURCE,scope:P.SCOPE},ttl:3600000});
   res.json({access_token:token,token_type:'Bearer',expires_in:3600,scope:P.SCOPE});
  }catch{return res.status(400).json({error:'invalid_grant'});}
 });
 async function access(req){const token=P.bearer(req.headers.authorization);if(!token)return null;const p=pool(),g=await get(p,P.hash(token),'access');if(!g||!active(g.owner_id))return null;const a=json(g.payload);if(a.resource!==P.RESOURCE||a.scope!==P.SCOPE)return null;const client=await get(p,g.client_id,'client');if(!client||client.owner_id!==g.owner_id)return null;return g;}
 const result=(res,id,data)=>res.json({jsonrpc:'2.0',id,result:data});
 const rpcError=(res,id,code,message)=>res.json({jsonrpc:'2.0',id:id??null,error:{code,message}});
 const toolResult=(res,id,data,isError=false)=>result(res,id,{content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data,isError});
 app.get(MCP,(req,res)=>{noCache(res);return res.status(405).end();});
 app.post(MCP,rate,parse,async(req,res)=>{
  noCache(res);if(req.headers.origin&&req.headers.origin!==P.ORIGIN)return res.status(403).json({error:'origin_not_allowed'});
  const q=req.body,id=q?.id;
  if(!q||Array.isArray(q)||q.jsonrpc!=='2.0'||typeof q.method!=='string')return rpcError(res,id,-32600,'Invalid Request');
  if(q.method==='initialize')return result(res,id,{protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(q.params?.protocolVersion)?q.params.protocolVersion:'2025-11-25',capabilities:{tools:{listChanged:false}},serverInfo:{name:'sbc-marketing-ai',version:'1.0.0'},instructions:'Read marketing workflow evidence or create new social-copy drafts. Never publish, approve, schedule, send email or imply a sale.'});
  if(q.method.startsWith('notifications/')&&id===undefined)return res.status(202).end();
  if(q.method==='ping')return result(res,id,{});
  if(q.method==='tools/list')return result(res,id,{tools:P.tools});
  if(q.method!=='tools/call')return rpcError(res,id,-32601,'Method not found');
  try{
   const g=await access(req);if(!g)return challenge(res);
   const name=q.params?.name,args=q.params?.arguments??{},p=pool();
   if(!P.tools.some(t=>t.name===name))return rpcError(res,id,-32602,'Unknown tool');
   if(name==='sbc_create_marketing_draft'){
    if(!canWrite())throw err('PUBLISHED_WRITER_REQUIRED',423);
    let d;try{d=P.draftInput(args,g.owner_id,g.client_id);}catch{throw err('INVALID_DRAFT');}
    const actor='marketing-ai:'+g.owner_id;if(actor.length>120)throw err('INVALID_OWNER',403);
    // Never overwrite an existing record, even on retry or if owner already approved it.
    try{await p.query("INSERT INTO sbc_marketing_content(tenant_id,item_id,title,platform,offer,body,media_url,cta_url,cta,status,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'DRAFT',?,UTC_TIMESTAMP(),UTC_TIMESTAMP())",[tenant,d.id,d.title,d.platform,d.offer,d.body,d.mediaUrl,d.ctaUrl,d.cta,actor]);}catch(e){if(e.code!=='ER_DUP_ENTRY')throw e;}
    const [[row]]=await p.query('SELECT item_id,title,platform,offer,body,media_url,cta_url,cta,status,created_by FROM sbc_marketing_content WHERE tenant_id=? AND item_id=? LIMIT 1',[tenant,d.id]);
    if(!row||row.created_by!==actor||row.title!==d.title||row.platform!==d.platform||row.offer!==d.offer||row.body!==d.body||row.cta_url!==d.ctaUrl||row.cta!==d.cta||row.media_url!==d.mediaUrl)throw err('REQUEST_ID_CONFLICT_OR_DRAFT_EDITED',409);
    return toolResult(res,id,{ok:true,id:d.id,status:row.status,location:P.ORIGIN+'/',note:'Saved record in Marketing Hub. Nothing published or sent. Attach reviewed original-logo artwork and follow owner approval.'});
   }
   if(!args||Array.isArray(args)||typeof args!=='object'||Object.keys(args).length)throw err('INVALID_ARGUMENTS');
   if(name==='sbc_marketing_drafts'){
    const [rows]=await p.query("SELECT item_id,title,platform,offer,status,scheduled_at,updated_at FROM sbc_marketing_content WHERE tenant_id=? AND status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED','SCHEDULED') ORDER BY updated_at DESC LIMIT 25",[tenant]);
    return toolResult(res,id,{ok:true,records:rows,limit:25});
   }
   const [counts]=await p.query('SELECT status,COUNT(*) AS count FROM sbc_marketing_content WHERE tenant_id=? GROUP BY status',[tenant]);
   let receipts=null;try{const [rows]=await p.query('SELECT platform,COUNT(*) AS count FROM sbc_marketing_slot_receipts WHERE tenant_id=? AND day_et=? AND verified_at IS NOT NULL GROUP BY platform',[tenant,require('../enterprise/sbc-marketing-readback.cjs').businessDate(clock())]);receipts=rows;}catch(e){if(e.code!=='ER_NO_SUCH_TABLE')throw e;}
   return toolResult(res,id,{ok:true,asOf:new Date(clock()).toISOString(),workflowCounts:counts,verifiedReceiptsToday:receipts,writerReady:canWrite()===true,note:'Database records only; not live provider metrics or proof of sales.'});
  }catch(e){return toolResult(res,id,{ok:false,error:e.status?e.message:'MARKETING_DATA_UNAVAILABLE'},true);}
 });
}
module.exports={register,SCHEMA};
