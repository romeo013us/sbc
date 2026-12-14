'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createProviderAdapter}=require('../sbc-social-command-adapter-v1.cjs');
const {campaignPlan}=require('../sbc-social-command-campaign-v1.cjs');
const now=Date.parse('2026-12-14T23:30:00Z'),slot='2026-12-14/17:39';
const config={metaVersion:'v27.0',linkedinVersion:'202608',googleParent:'accounts/104459649011622042222/locations/3970405300470441047'};
const plan=campaignPlan({now,destinationVerified:true,approvedOfficeBoxImage:{approved:true,officeBox:true,eligibilityVerified:true,url:'https://sbcmia.com/approved.jpg'}});
const opts={config,now:()=>now,getDraft:({channel})=>plan.channels[channel]};
test('empty provider history does not by itself authorize publication',async()=>{
 const a=createProviderAdapter({...opts,transport:{request:async()=>({body:{data:[]}})}});
 assert.equal((await a.history({channel:'facebook',account:plan.channels.facebook.account,slot})).confirmedMissing,false);
});
test('bounded pagination never invents missing status when incomplete',async()=>{
 const a=createProviderAdapter({...opts,confirmMissing:async()=>true,transport:{request:async()=>({body:{data:[],paging:{next:'opaque',cursors:{after:'same'}}}})}});
 const r=await a.history({channel:'facebook',account:plan.channels.facebook.account,slot});
 assert.equal(r.complete,false);assert.equal(r.confirmedMissing,false);
});
test('Google processing readback remains processing',async()=>{
 const channel='google_business_profile',account=plan.channels[channel].account,receiptId=config.googleParent+'/localPosts/123';
 const a=createProviderAdapter({...opts,transport:{request:async()=>({body:{localPosts:[{name:receiptId,state:'PROCESSING'}]}})}});
 const r=await a.readback({channel,account,receiptId});assert.equal(r.state,'PROCESSING');
});
test('Instagram container is never a publishing receipt',async()=>{
 const channel='instagram',account=plan.channels[channel].account;
 let calls=0;const a=createProviderAdapter({...opts,transport:{request:async()=>{calls++;return {body:{id:'123'}};}}});
 await assert.rejects(a.submit({slot,channel,account,draft:plan.channels[channel]}),/CONTAINER/);assert.equal(calls,0);
});
test('LinkedIn accepts only provider receipt header',async()=>{
 const channel='linkedin',account=plan.channels[channel].account;
 const a=createProviderAdapter({...opts,transport:{request:async()=>({status:201,body:{},receiptHeader:'urn:li:share:123'})}});
 assert.equal((await a.submit({slot,channel,account,draft:plan.channels[channel]})).receiptId,'urn:li:share:123');
});
test('Instagram publishes only after a finished container and returns the media id',async()=>{
 const channel='instagram',account=plan.channels[channel].account;let calls=0;
 const a=createProviderAdapter({...opts,transport:{request:async()=>({body:{id:++calls===1?'123':'456'}}),inspectContainer:async()=> 'FINISHED'}});
 assert.equal((await a.submit({slot,channel,account,draft:plan.channels[channel]})).receiptId,'456');assert.equal(calls,2);
});

test('pending Instagram media reuses the container and publishes exactly once after processing',async()=>{
 const channel='instagram',draft=plan.channels[channel],requests=[],checks=[],delays=[];
 const transport={
  request:async(_,r)=>{requests.push(r);return {body:{id:requests.length===1?'123':'456'}};},
  inspectContainer:async(_,id)=>{checks.push(id);return checks.length===1?'IN_PROGRESS':'FINISHED';}
 };
 const adapter=createProviderAdapter({...opts,transport,wait:async ms=>delays.push(ms)});
 assert.equal((await adapter.submit({slot,channel,account:draft.account,draft})).receiptId,'456');
 assert.deepEqual(checks,['123','123']);assert.equal(delays.length,1);
 assert.equal(requests.length,2);assert.deepEqual(requests[1].body,{creation_id:'123'});
});
test('terminal, stalled and out-of-slot containers never publish or create a second container',async()=>{
 const channel='instagram',draft=plan.channels[channel];
 for(const scenario of ['ERROR','EXPIRED','UNKNOWN','pending','rolled','late','boundary']){
  let calls=0,checks=0,clock=now;
  const transport={request:async()=>{calls++;return {body:{id:'123'}};},inspectContainer:async()=>{
   checks++;
   if(scenario==='late'){clock+=45000;return 'FINISHED';}
   if(scenario==='boundary')clock=Date.parse('2026-12-15T02:38:59.900Z');
   return ['pending','rolled','boundary'].includes(scenario)?'IN_PROGRESS':scenario;
  }};
  if(scenario==='boundary')clock=Date.parse('2026-12-15T02:38:59.800Z');
  const a=createProviderAdapter({...opts,transport,now:()=>clock,wait:async ms=>{clock+=scenario==='rolled'?45001:ms;}});
  await assert.rejects(a.submit({slot,channel,account:draft.account,draft}),/CONTAINER_NOT_READY/);
  assert.equal(calls,1);assert.equal(checks,scenario==='pending'?6:1);
 }
});
test('revoked publisher authority stops a pending container before another provider request',async()=>{
 const {createTransport}=require('../sbc-social-command-transport-v1.cjs');
 const channel='instagram',draft=plan.channels[channel],account=draft.account;
 let allowed=true;const methods=[];
 const transport=createTransport({now:()=>now,allowWrite:async()=>allowed,
  credential:async()=>({account,authorized:true,incrementalCost:0,token:require('node:crypto').randomUUID(),expiresAt:now+60000}),
  fetchImpl:async(_,o)=>{methods.push(o.method);return Response.json(o.method==='POST'?{id:'123'}:{status_code:'IN_PROGRESS'});}});
 const a=createProviderAdapter({...opts,transport,wait:async()=>{allowed=false;}});
 await assert.rejects(a.submit({slot,channel,account,draft}),/WRITE_NOT_AUTHORIZED/);
 assert.deepEqual(methods,['POST','GET']);
});
