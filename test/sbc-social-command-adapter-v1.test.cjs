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
