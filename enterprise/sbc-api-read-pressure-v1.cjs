'use strict';
// Only known, read-only workspace endpoints can use the verified-session quota.
// Public routes, login, writes, unknown paths and invalid sessions retain the IP quota.
const READS=new Set([
 '/api/hr/overview','/api/hr/sales-compensation','/api/hr/drafts','/api/v9/onboarding','/api/sbc/academy-am/v1/owner/roster',
 '/api/v6606/crm/account-portfolios/mine','/api/v6606/crm/account-portfolios/followup-queue',
 '/api/me','/api/bootstrap','/api/settings','/api/message-templates','/api/v9/time/status',
 '/api/owner/recovery/status','/api/fantastic4/autonomous/toggle',
 '/api/owner/sales-command/commercial-execution','/api/owner/sales-command/workforce/readiness',
 '/api/owner/sales-command/readiness','/api/owner/autonomy360/status',
 '/api/owner/autonomy360/business-events','/api/owner/autonomy360/runtime',
 '/api/owner/sales-command/overview','/api/owner/sales-command/workforce/academy',
 '/api/sbc/academy-am/v1/window','/api/training','/api/training/courses/sbc-account-manager-mastery-20261122'
]);
function eligible(req){const path=String(req.originalUrl||'').split('?')[0];return req.method==='GET'&&(READS.has(path)||/^\/api\/v6606\/crm\/account-portfolios\/[A-Za-z0-9_.:-]{1,80}\/(?:history|call-history|call-readiness|call-preflight)$/.test(path)||/^\/api\/hr\/employees\/[A-Za-z0-9_-]{1,120}$/.test(path));}
function create({publicLimit,precheckLimit,sessionUser,hasCredential,clock=Date.now,windowMs=900000,max=1200,capacity=10000}){
 if(![publicLimit,precheckLimit,sessionUser,hasCredential,clock].every(f=>typeof f==='function')||!Number.isSafeInteger(windowMs)||windowMs<1000||!Number.isSafeInteger(max)||max<1||!Number.isSafeInteger(capacity)||capacity<1)throw Error('API_PRESSURE_CONFIG_INVALID');
 const buckets=new Map(),verified=new WeakMap();
 function identity(u){
  if(!u||u.active===false||u.role==='demo'||!u.id)return null;
  const tenant=Number(u.tenantId);const id=String(u.id);
  if(!Number.isSafeInteger(tenant)||tenant<1||id.length>120||!id.length)return null;
  if(u.expiresAt&&Number.isFinite(new Date(u.expiresAt).valueOf())&&new Date(u.expiresAt).getTime()<=clock())return null;
  return JSON.stringify([tenant,id]);
 }
 function reject(req,res,seconds){
  res.setHeader('Retry-After',String(seconds));res.setHeader('Cache-Control','no-store');
  return res.status(429).json({error:'SBC API rate limit reached. Try again later.',code:'SBC_API_RATE_LIMIT',retryAfterSeconds:seconds,requestId:req.requestId||null});
 }
 function count(req,res,key,next){
  const t=clock();let b=buckets.get(key);
  if(!b||t>=b.until){
   if(buckets.size>=capacity){for(const [k,x] of buckets)if(t>=x.until)buckets.delete(k);}
   if(buckets.size>=capacity&&!buckets.has(key))return reject(req,res,Math.ceil(windowMs/1000));
   b={used:0,until:t+windowMs};buckets.set(key,b);
  }
  if(b.used>=max)return reject(req,res,Math.max(1,Math.ceil((b.until-t)/1000)));
  b.used++;return next();
 }
 function middleware(req,res,next){
  if(!eligible(req)||!hasCredential(req))return publicLimit(req,res,next);
  // An IP ceiling applies BEFORE session lookup, including forged cookies.
  return precheckLimit(req,res,err=>{
   if(err)return next(err);
   Promise.resolve().then(()=>sessionUser(req)).catch(()=>null).then(u=>{
    const key=identity(u);
    if(!key)return publicLimit(req,res,next);
    return count(req,res,key,()=>{verified.set(req,u);next();});
   }).catch(next);
  });
 }
 function consume(req){const u=verified.get(req);verified.delete(req);return u||null;}
 return {middleware,consume};
}
module.exports={create,eligible};
