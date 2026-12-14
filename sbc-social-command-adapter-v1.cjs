'use strict';
const {ACCOUNTS}=require('./sbc-social-command-ledger-v1.cjs');
const {providerPlan}=require('./sbc-social-command-provider-contract-v1.cjs');
const {latestSlot}=require('./sbc-social-command-policy-v1.cjs');
const idOK=x=>typeof x==='string'&&x.length>0&&x.length<=255;
function createProviderAdapter({transport,config={},now=Date.now,wait=require("node:timers/promises").setTimeout,confirmMissing=async()=>false}={}){
 if(typeof transport?.request!=='function')throw Error('TRANSPORT_REQUIRED');
 function accountCheck(channel,account){if(!Object.hasOwn(ACCOUNTS,channel)||ACCOUNTS[channel]!==account)throw Error('ACCOUNT_MISMATCH');}
 function historyRequest(channel,account){
  accountCheck(channel,account);
  if(channel==='facebook'||channel==='instagram'){
   if(!/^v[1-9][0-9]*\.0$/.test(config.metaVersion||''))throw Error('META_VERSION_REQUIRED');
   return {method:'GET',url:'https://graph.facebook.com/'+config.metaVersion+'/'+account+'/'+(channel==='facebook'?'published_posts':'media'),query:{fields:channel==='facebook'?'id,created_time,message':'id,caption,timestamp,permalink',limit:100}};
  }
  if(channel==='linkedin'){
   if(!/^20\d{2}(0[1-9]|1[0-2])$/.test(config.linkedinVersion||''))throw Error('LINKEDIN_VERSION_REQUIRED');
   return {method:'GET',url:'https://api.linkedin.com/rest/posts',headers:{'LinkedIn-Version':config.linkedinVersion},query:{q:'author',author:'urn:li:organization:'+account,count:100,start:0}};
  }
  if(!/^accounts\/\d+\/locations\/3970405300470441047$/.test(config.googleParent||''))throw Error('GOOGLE_PARENT_REQUIRED');
  return {method:'GET',url:'https://mybusiness.googleapis.com/v4/'+config.googleParent+'/localPosts',query:{pageSize:100}};
 }
 async function scan(channel,account){
  const request=historyRequest(channel,account),records=[],seen=new Set();
  let complete=false;
  for(let i=0;i<10;i++){
   const r=await transport.request(channel,request),b=r.body;
   if(!b||typeof b!=='object')throw Error('INVALID_HISTORY');
   const rows=channel==='linkedin'?b.elements:channel==='google_business_profile'?(b.localPosts??[]):b.data;
   if(!Array.isArray(rows))throw Error('INVALID_HISTORY_ROWS');
   records.push(...rows);
   let next=null;
   if(channel==='google_business_profile'){
    if(b.nextPageToken){if(typeof b.nextPageToken!=='string')break;next=b.nextPageToken;request.query.pageToken=next;}else{complete=true;break;}
   }else if(channel==='linkedin'){
    const paging=b.paging;
    if(!paging||typeof paging!=='object')break;
    const start=request.query.start;
    const hasNext=Array.isArray(paging.links)&&paging.links.some(x=>x.rel==='next');
    if(!hasNext&&((Number.isSafeInteger(paging.total)&&start+rows.length>=paging.total)||rows.length<request.query.count)){complete=true;break;}
    if(!rows.length)break;
    next=String(start+rows.length);request.query.start=Number(next);
   }else{
    if(!b.paging?.next){complete=true;break;}
    next=b.paging.cursors?.after;if(typeof next!=='string'||!next)break;
    request.query.after=next;
   }
   if(seen.has(next))break;seen.add(next);
  }
  return {records,complete};
 }
 return {
 async history({channel,account,slot}){
  const observedAt=now(),result=await scan(channel,account);
  // A bounded provider list cannot independently prove absence of a post.
  // Require the cutover reconciliation service to adjudicate this slot too.
  const confirmedMissing=result.complete&&latestSlot(now())===slot&&await confirmMissing({channel,account,slot,records:result.records,observedAt})===true;
  return {slot,accountId:account,complete:result.complete,fresh:now()-observedAt<=60000,authenticated:true,observedAt,confirmedMissing};
 },
 async submit({slot,channel,account,draft}){
  accountCheck(channel,account);
  if(latestSlot(now())!==slot)throw Error('SLOT_EXPIRED');
  const p=providerPlan(channel,draft,config);
  if(channel==='instagram'&&typeof transport.inspectContainer!=='function')throw Error('CONTAINER_INSPECTION_REQUIRED');
  const r=await transport.request(channel,p.submit);
  let receiptId,state='ACCEPTED';
  if(channel==='instagram'){
   const container=r.body?.id;if(!/^\d+$/.test(container||''))throw Error('CONTAINER_ID_REQUIRED');
   // Poll only the original reservation. Neither creation nor publication is retried.
   const started=now();
   const inWindow=()=>{
    const time=now();
    return time>=started&&time-started<45000&&latestSlot(time)===slot;
   };
   let finished=false;
   for(const delay of [0,1500,3000,5000,8000,10000]){
    if(!inWindow()||now()-started+delay>=45000)break;
    if(delay)await wait(delay);
    if(!inWindow())break;
    const status=await transport.inspectContainer(channel,container,config.metaVersion);
    if(status==='FINISHED'){finished=true;break;}
    if(status!=='IN_PROGRESS')break;
   }
   if(!finished||!inWindow())throw Error('CONTAINER_NOT_READY');
   const published=await transport.request(channel,{method:'POST',url:p.publishEndpoint,body:{creation_id:container}});
   receiptId=published.body?.id;
   if(receiptId===container)throw Error('CONTAINER_IS_NOT_RECEIPT');
  }else if(channel==='linkedin'){
   if(r.status!==201||!/^urn:li:(share|ugcPost):\d+$/.test(r.receiptHeader||''))throw Error('LINKEDIN_RECEIPT_REQUIRED');receiptId=r.receiptHeader;
  }else if(channel==='google_business_profile'){
   receiptId=r.body?.name;if(!idOK(receiptId)||!receiptId.startsWith(config.googleParent+'/localPosts/'))throw Error('GOOGLE_RECEIPT_MISMATCH');
   state=r.body?.state==='PROCESSING'?'PROCESSING':'ACCEPTED';
  }else{receiptId=r.body?.id;if(typeof receiptId!=='string'||!receiptId.startsWith(account+'_'))throw Error('FACEBOOK_RECEIPT_MISMATCH');}
  if(!idOK(receiptId))throw Error('RECEIPT_REQUIRED');
  return {state,receiptId};
 },
 async readback({channel,account,receiptId}){
  accountCheck(channel,account);if(!idOK(receiptId))throw Error('RECEIPT_REQUIRED');
  const result=await scan(channel,account);
  const row=result.records.find(r=>(channel==='google_business_profile'?r.name:r.id)===receiptId);
  let state='UNKNOWN';
  if(row){
   if(channel==='google_business_profile'&&receiptId.startsWith(config.googleParent+'/localPosts/'))state=row.state==='LIVE'?'LIVE':row.state==='PROCESSING'?'PROCESSING':'UNKNOWN';
   else if(channel==='linkedin'&&row.author==='urn:li:organization:'+account&&row.lifecycleState==='PUBLISHED')state='LIVE';
   else if(channel==='facebook'&&receiptId.startsWith(account+'_'))state='LIVE';
   else if(channel==='instagram')state='LIVE';
  }
  return {independent:true,state,receiptId,accountId:account};
 }
 };
}
module.exports={createProviderAdapter};
