'use strict';
const net=require('node:net'),http=require('node:http'),https=require('node:https');
const {Resolver}=require('node:dns/promises');
const MAX_BODY=256*1024;
function publicIPv4(ip){
 if(net.isIP(ip)!==4)return false;
 const [a,b,c]=ip.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0||(b===88&&c===99)))||(a===198&&(b===18||b===19||(b===51&&c===100)))||(a===203&&b===0&&c===113));
}
function domain(host){return typeof host==='string'&&host.length<=253&&!net.isIP(host)&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(host)&&!/(?:^|\.)(?:localhost|local|internal|home|lan|test|invalid|example|onion|arpa)$/i.test(host);}
function safeUrl(raw){try{const u=new URL(raw);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!u.port&&domain(u.hostname)&&u.href.length<=1000?u:null;}catch{return null;}}
const budget=n=>Number.isFinite(n)?Math.max(500,Math.min(12000,n)):8000;
async function dns(method,host,ms){const r=new Resolver({timeout:ms,tries:1});const timer=setTimeout(()=>r.cancel(),ms);try{return await r[method](host);}finally{clearTimeout(timer);}}
function request(u,ip,ms){return new Promise((resolve,reject)=>{
 const req=(u.protocol==='https:'?https:http).request(u,{method:'GET',agent:false,family:4,autoSelectFamily:false,lookup:(_host,_opts,cb)=>cb(null,ip,4),headers:{'User-Agent':'SBC-Public-Evidence/1','Accept-Encoding':'identity'},rejectUnauthorized:true},res=>{
  if(res.statusCode>=300&&res.statusCode<400){res.destroy();resolve({status:res.statusCode,html:''});return;}
  let size=0;const chunks=[];res.on('data',chunk=>{size+=chunk.length;if(size>MAX_BODY){req.destroy(Error('BODY_LIMIT'));return;}chunks.push(chunk);});res.on('end',()=>resolve({status:res.statusCode,html:Buffer.concat(chunks).toString('utf8')}));res.on('error',reject);
 });const timer=setTimeout(()=>req.destroy(Error('TIMEOUT')),ms);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end();
});}
async function websiteEvidence(raw,{timeoutMs=8000,resolve4,request:send=request}={}){
 const u=safeUrl(raw);if(!u)return {status:'UNSAFE_URL',reachable:false};const ms=budget(timeoutMs),started=Date.now();
 try{const ips=await (resolve4?resolve4(u.hostname):dns('resolve4',u.hostname,ms));if(!Array.isArray(ips)||!ips.length||ips.length>32||!ips.every(publicIPv4))return {status:'DNS_ADDRESS_HELD',reachable:false};const remaining=ms-(Date.now()-started);if(remaining<1)return {status:'UNREACHABLE',reachable:false};const r=await send(u,ips[0],remaining);return {status:r.status>=300&&r.status<400?'REDIRECT_REVIEW':'VERIFIED',httpStatus:r.status,reachable:r.status>=200&&r.status<300,html:r.html,finalUrl:u.origin+u.pathname};}catch{return {status:'UNREACHABLE',reachable:false};}
}
async function mailEvidence(email,{timeoutMs=8000,resolveMx}={}){
 const m=/^[^\s@]{1,64}@([^\s@]{1,253})$/.exec(String(email||'').trim().toLowerCase());if(!m||!domain(m[1]))return {status:'EMAIL_DOMAIN_UNVERIFIED',mailboxVerified:false};
 try{const rows=await (resolveMx?resolveMx(m[1]):dns('resolveMx',m[1],budget(timeoutMs)));const status=Array.isArray(rows)&&rows.length===1&&rows[0].priority===0&&['','.'].includes(rows[0].exchange)?'NULL_MX':Array.isArray(rows)&&rows.some(x=>Number.isInteger(x.priority)&&x.priority>=0&&x.exchange&&domain(x.exchange.replace(/\.$/,'')))?'MX_PRESENT':'MX_UNVERIFIED';return {status,mailboxVerified:false};}catch{return {status:'DNS_UNVERIFIED',mailboxVerified:false};}
}
const zones={'305':'America/New_York','786':'America/New_York','645':'America/New_York','212':'America/New_York','312':'America/Chicago','213':'America/Los_Angeles','310':'America/Los_Angeles','415':'America/Los_Angeles','206':'America/Los_Angeles','303':'America/Denver'};
function timezoneHint(phone){const m=/^\+1([2-9]\d{2})[2-9]\d{6}$/.exec(String(phone||'').replace(/[ ()-]/g,''));return {hint:m?zones[m[1]]||null:null,source:'LIMITED_NANP_AREA_CODE_HINT',verified:false,usableForCalling:false};}
module.exports={publicIPv4,safeUrl,websiteEvidence,mailEvidence,timezoneHint};
