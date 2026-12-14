'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {providerPlan}=require('../sbc-social-command-provider-contract-v1.cjs');
const {campaignPlan}=require('../sbc-social-command-campaign-v1.cjs');
const plan=campaignPlan({now:'2026-12-14T23:12:00Z',destinationVerified:true,approvedOfficeBoxImage:{approved:true,officeBox:true,eligibilityVerified:true,url:'https://sbcmia.com/example-approved.jpg'}});
const config={metaVersion:'v27.0',linkedinVersion:'202608',googleParent:'accounts/104459649011622042222/locations/3970405300470441047'};
test('four official API routes, no credential or network side effects',()=>{
 const fb=providerPlan('facebook',plan.channels.facebook,config);
 const ig=providerPlan('instagram',plan.channels.instagram,config);
 const li=providerPlan('linkedin',plan.channels.linkedin,config);
 const gbp=providerPlan('google_business_profile',plan.channels.google_business_profile,config);
 assert.match(fb.history.url,/published_posts/);
 assert.match(fb.submit.url,/\/feed$/);
 assert.match(ig.submit.url,/\/media$/);
 assert.equal(ig.publishRequiresFinishedContainer,true);
 assert.equal(li.submit.body.author,'urn:li:organization:146995513');
 assert.match(gbp.submit.url,/\/localPosts$/);
 assert.equal(gbp.submit.body.callToAction.actionType,'LEARN_MORE');
 for(const p of [fb,ig,li,gbp]) assert.equal(p.draftOnly,true);
});
test('missing configuration or account mismatch cannot produce a plan',()=>{
 assert.throws(()=>providerPlan('facebook',plan.channels.facebook,{}));
 assert.throws(()=>providerPlan('facebook',{...plan.channels.facebook,account:'123'},config));
 assert.throws(()=>providerPlan('google_business_profile',plan.channels.google_business_profile,{...config,googleParent:'accounts/1/locations/2'}));
 assert.throws(()=>providerPlan('instagram',{...plan.channels.instagram,ready:false},config));
 assert.throws(()=>providerPlan('facebook',{...plan.channels.facebook,url:'https://example.com'},config));
});
