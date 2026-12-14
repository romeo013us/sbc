'use strict';
// Request descriptors only: never execute a request or load a credential here.
const {ACCOUNTS}=require('./sbc-social-command-ledger-v1.cjs');
function providerPlan(channel,draft,config={}){
 if(!Object.hasOwn(ACCOUNTS,channel)||!draft||draft.account!==ACCOUNTS[channel]||draft.ready!==true)throw Error('DRAFT_OR_ACCOUNT_NOT_AUTHORIZED');
 const link=new URL(draft.url);
 if(link.origin!=='https://sbcmia.com'||link.pathname!=='/office-box.php'||link.searchParams.get('utm_campaign')!=='officebox_founding20'||link.searchParams.get('utm_source')!==channel)throw Error('INVALID_CAMPAIGN_LINK');
 if(typeof draft.caption!=='string'||!draft.caption.trim())throw Error('CAPTION_REQUIRED');
 const account=draft.account;
 let plan;
 if(channel==='facebook'||channel==='instagram'){
  if(typeof config.metaVersion!=='string'||!/^v[1-9][0-9]*\.0$/.test(config.metaVersion))throw Error('VERIFIED_META_VERSION_REQUIRED');
  const base='https://graph.facebook.com/'+config.metaVersion+'/'+account;
  if(channel==='facebook')plan={history:{method:'GET',url:base+'/published_posts',query:{fields:'id,created_time,message'}},submit:{method:'POST',url:base+'/feed',body:{message:draft.caption,link:link.href}}};
  else{
   const asset=new URL(draft.asset);
   if(asset.protocol!=='https:'||asset.username||asset.password||draft.format!=='image')throw Error('ELIGIBLE_IMAGE_REQUIRED');
   plan={history:{method:'GET',url:base+'/media',query:{fields:'id,caption,timestamp,permalink'}},submit:{method:'POST',url:base+'/media',body:{image_url:asset.href,caption:draft.caption+' '+link.href}},publishEndpoint:base+'/media_publish',publishRequiresFinishedContainer:true,containerIsNotReceipt:true};
  }
 }else if(channel==='linkedin'){
  if(typeof config.linkedinVersion!=='string'||!/^20\d{2}(0[1-9]|1[0-2])$/.test(config.linkedinVersion))throw Error('VERIFIED_LINKEDIN_VERSION_REQUIRED');
  const author='urn:li:organization:'+account,url='https://api.linkedin.com/rest/posts',headers={'LinkedIn-Version':config.linkedinVersion,'X-Restli-Protocol-Version':'2.0.0'};
  plan={history:{method:'GET',url,headers,query:{q:'author',author}},submit:{method:'POST',url,headers,body:{author,commentary:draft.caption+' '+link.href,visibility:'PUBLIC',distribution:{feedDistribution:'MAIN_FEED',targetEntities:[],thirdPartyDistributionChannels:[]},lifecycleState:'PUBLISHED',isReshareDisabledByAuthor:false}}};
 }else{
  const parent=config.googleParent;
  if(typeof parent!=='string'||!/^accounts\/\d+\/locations\/3970405300470441047$/.test(parent))throw Error('VERIFIED_GOOGLE_PARENT_REQUIRED');
  const url='https://mybusiness.googleapis.com/v4/'+parent+'/localPosts';
  plan={history:{method:'GET',url},submit:{method:'POST',url,body:{languageCode:'en-US',topicType:'STANDARD',summary:draft.caption,callToAction:{actionType:'LEARN_MORE',url:link.href}}}};
 }
 return {...plan,channel,account,draftOnly:true,requiresAuthenticatedPagination:true,requiresSeparateReadback:true};
}
module.exports={providerPlan};
