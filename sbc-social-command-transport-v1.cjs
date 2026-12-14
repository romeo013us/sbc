'use strict';
const {ACCOUNTS}=require('./sbc-social-command-ledger-v1.cjs');
const origins={facebook:'https://graph.facebook.com',instagram:'https://graph.facebook.com',linkedin:'https://api.linkedin.com',google_business_profile:'https://mybusiness.googleapis.com'};
function routeAllowed(channel,u,method){
 const account=ACCOUNTS[channel],path=u.pathname;
 if(channel==='facebook')return new RegExp('^/v[1-9][0-9]*\\.0/'+account+'/'+(method==='GET'?'published_posts':'feed')+'$').test(path);
 if(channel==='instagram')return new RegExp('^/v[1-9][0-9]*\\.0/'+account+'/'+(method==='GET'?'media':'(?:media|media_publish)')+'$').test(path);
 if(channel==='linkedin')return path==='/rest/posts';
 return /^\/v4\/accounts\/\d+\/locations\/3970405300470441047\/localPosts$/.test(path);
}
function createTransport({credential,allowWrite=async()=>false,fetchImpl=globalThis.fetch,now=Date.now}={}){
 if(typeof credential!=='function'||typeof fetchImpl!=='function')throw Error('TRANSPORT_CONFIGURATION_REQUIRED');
 return {async request(channel,request){
  if(!Object.hasOwn(ACCOUNTS,channel)||!request||!['GET','POST'].includes(request.method))throw Error('REQUEST_NOT_ALLOWED');
  const method=request.method,u=new URL(request.url);
  if(u.origin!==origins[channel]||u.username||u.password||u.hash||u.search||!routeAllowed(channel,u,method))throw Error('PROVIDER_ROUTE_NOT_ALLOWED');
  const queryKeys=new Set(['fields','limit','after','q','author','count','start','sortBy','pageSize','pageToken']);
  for(const [k,v] of Object.entries(request.query||{})){if(!queryKeys.has(k)||!['string','number'].includes(typeof v))throw Error('QUERY_NOT_ALLOWED');u.searchParams.set(k,String(v));}
  if(channel==='linkedin'&&method==='GET'&&(u.searchParams.get('author')!=='urn:li:organization:'+ACCOUNTS.linkedin||u.searchParams.get('q')!=='author'))throw Error('AUTHOR_REQUIRED');
  const c=await credential(channel);
  if(!c||c.account!==ACCOUNTS[channel]||c.authorized!==true||c.incrementalCost!==0||!Number.isFinite(c.expiresAt)||c.expiresAt<=now()||typeof c.token!=='string'||!/^[^\s]+$/.test(c.token))throw Error('CREDENTIAL_UNVERIFIED');
  if(channel==='google_business_profile'&&c.parent!==u.pathname.slice(4,-'/localPosts'.length))throw Error('GOOGLE_PARENT_UNVERIFIED');
  const headers={Authorization:'Bearer '+c.token,Accept:'application/json'};
  if(channel==='linkedin'){const version=request.headers?.['LinkedIn-Version'];if(typeof version!=='string'||!/^20\d{2}(0[1-9]|1[0-2])$/.test(version))throw Error('LINKEDIN_VERSION_REQUIRED');headers['LinkedIn-Version']=version;headers['X-Restli-Protocol-Version']='2.0.0';}
  const options={method,headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)};
  if(method==='POST'){
   if(await allowWrite({channel,account:c.account,path:u.pathname,request})!==true)throw Error('WRITE_NOT_AUTHORIZED');
   const body=request.body;if(!body||typeof body!=='object'||Array.isArray(body))throw Error('BODY_REQUIRED');
   if(channel==='linkedin'&&body.author!=='urn:li:organization:'+ACCOUNTS.linkedin)throw Error('AUTHOR_MISMATCH');
   if(channel==='facebook'||channel==='instagram'){headers['Content-Type']='application/x-www-form-urlencoded';options.body=new URLSearchParams(body).toString();}
   else{headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
  }
  let response;try{response=await fetchImpl(u.href,options);}catch{throw Error('PROVIDER_TRANSPORT_UNCERTAIN');}
  if(!response.ok)throw Error('PROVIDER_HTTP_'+response.status);
  const text=await response.text();if(text.length>2000000)throw Error('PROVIDER_RESPONSE_TOO_LARGE');
  let body={};if(text){try{body=JSON.parse(text);}catch{throw Error('PROVIDER_RESPONSE_INVALID');}}
  if(body.error||body.errors)throw Error('PROVIDER_ERROR');
  return {status:response.status,body,receiptHeader:response.headers.get('x-restli-id')};
 }};
}
module.exports={createTransport};
