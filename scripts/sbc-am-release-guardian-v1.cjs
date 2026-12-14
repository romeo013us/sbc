'use strict';
// Independent read-only identity check; never deploys or certifies a release.
const net=require('node:net');
const SHA=/^[a-f0-9]{40}$/;
function target(raw,host){
 const u=new URL(raw);
 if(typeof host!=='string'||!host.includes('.')||net.isIP(host)||u.hostname!==host||u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||host.endsWith('.localhost')||host.endsWith('.local'))throw Error('INVALID_TARGET');
 return u.origin;
}
async function checkRelease(config={},transport=globalThis.fetch){
 const checks={preview:'UNVERIFIED',published:'UNVERIFIED'};
 const result=()=>({schema:'SBC_AM_RELEASE_GUARDIAN_V1',status:Object.values(checks).every(v=>v==='MATCH')?'MATCH':'HOLD',checkedAt:new Date().toISOString(),checks,readOnly:true,productionCertified:false,aiCostCents:0});
 let preview,published;
 try{if(!SHA.test(config.expectedCommit||''))throw Error('INVALID_PIN');preview=target(config.previewUrl,config.previewHost);published=target(config.publishedUrl,config.publishedHost);if(preview===published)throw Error('TARGETS_NOT_DISTINCT');}catch{return result();}
 async function probe(origin){
  try{const r=await transport(origin+'/healthz',{method:'GET',credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(r?.status!==200)return 'UNAVAILABLE';
   const observed=r.headers?.get?.('x-sbc-source-commit');
   return !SHA.test(observed||'')?'UNVERIFIED':observed===config.expectedCommit?'MATCH':'MISMATCH';
  }catch{return 'UNAVAILABLE';}
 }
 [checks.preview,checks.published]=await Promise.all([probe(preview),probe(published)]);
 return result();
}
if(require.main===module){const e=process.env;checkRelease({expectedCommit:e.SBC_GATE_EXPECTED_SOURCE_COMMIT,previewUrl:e.SBC_PREVIEW_URL,previewHost:e.SBC_PREVIEW_ALLOWED_HOST,publishedUrl:e.SBC_PUBLISHED_URL,publishedHost:e.SBC_PUBLISHED_ALLOWED_HOST}).then(r=>{console.log(JSON.stringify(r,null,2));process.exitCode=r.status==='MATCH'?0:1;}).catch(()=>{console.error('SBC_RELEASE_GUARDIAN_FAILED');process.exitCode=1;});}
module.exports={checkRelease};
