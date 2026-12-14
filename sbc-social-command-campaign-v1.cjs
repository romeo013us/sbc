'use strict';
const {latestSlot}=require('./sbc-social-command-policy-v1.cjs');
const {ACCOUNTS}=require('./sbc-social-command-ledger-v1.cjs');
const destination='https://sbcmia.com/office-box.php';
const themes=Object.freeze({
 '01:39':['founder_invitation','We are building the Office Box Founding 20 initiative with a goal of welcoming 20 initial paying businesses. Explore whether Office Box fits your operations.'],
 '05:39':['buyer_pain','If customer information lives in several places, start by writing down one consistent process for recording inquiries and next actions. Explore Office Box for your workflow.'],
 '09:39':['workspace','Before selecting business software, ask to see the actual workspace and check whether its features fit your day-to-day needs. Explore Office Box in a personalized demonstration.'],
 '13:39':['industry_workflow','Contractors: map your process from inquiry to estimate to scheduled work. Identify where information is lost and discuss that workflow in an Office Box demonstration.'],
 '17:39':['demo_invitation','Bring a real business workflow to a personalized Office Box demonstration. Explore whether it fits your needs and express interest in Founding 20.'],
 '21:39':['owner_question','Which part of managing your business would you most like to organize: customer information, follow-ups or job records? Bring that question to an Office Box demonstration.']
});
function campaignPlan({now,destinationVerified=false,approvedOfficeBoxImage=null}={}){
 const slot=latestSlot(now),time=slot.slice(11),[theme,body]=themes[time],channels={};
 // Draft only. An approval object is not proof of verification: caller must validate
 // asset provenance, provider eligibility and destination before using any plan.
 const image=approvedOfficeBoxImage;
 const eligibleImage=!!(image&&image.approved===true&&image.officeBox===true&&image.eligibilityVerified===true&&typeof image.url==='string'&&/^https:\/\//.test(image.url));
 for(const [channel,account] of Object.entries(ACCOUNTS)){
  const format=channel==='instagram'?'image':'text';
  const url=new URL(destination);
  url.searchParams.set('utm_source',channel);
  url.searchParams.set('utm_medium',channel==='google_business_profile'?'organic_local':'organic_social');
  url.searchParams.set('utm_campaign','officebox_founding20');
  url.searchParams.set('utm_content',time.replace(':','')+'_'+theme+'_'+format);
  const blockers=[];
  if(destinationVerified!==true)blockers.push('DESTINATION_UNVERIFIED');
  if(channel==='instagram'&&!eligibleImage)blockers.push('OFFICE_BOX_VISUAL_UNVERIFIED');
  channels[channel]={account,format,ready:blockers.length===0,blockers,url:url.toString(),caption:body+' Request a personalized demonstration or express interest in Founding 20.',asset:format==='image'&&eligibleImage?image.url:null};
 }
 return {slot,theme,campaign:'officebox_founding20',draftOnly:true,channels};
}
module.exports={campaignPlan};
