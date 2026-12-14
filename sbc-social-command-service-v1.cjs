'use strict';
// Server-side integration point. No automatic startup, scheduler, DDL or HTTP write route.
const {campaignPlan}=require('./sbc-social-command-campaign-v1.cjs');
const {selectMedia}=require('./sbc-social-command-media-v1.cjs');
const {createLedger,ACCOUNTS}=require('./sbc-social-command-ledger-v1.cjs');
const {withPublisherLock}=require('./sbc-social-command-cutover-v1.cjs');
const {createTransport}=require('./sbc-social-command-transport-v1.cjs');
const {createProviderAdapter}=require('./sbc-social-command-adapter-v1.cjs');
const {latestSlot}=require('./sbc-social-command-policy-v1.cjs');
const {runSlot,summarizeDay}=require('./sbc-social-command-runtime-v1.cjs');
const {campaignReport}=require('./sbc-social-command-reporting-v1.cjs');
const {cutoverPreview}=require('./sbc-social-command-launch-v1.cjs');
const industries=[
 ['barbers and salons','appointment inquiries, service information and follow-ups'],
 ['restaurants','catering inquiries, booking records and customer requests'],
 ['automotive businesses','vehicle inquiries, estimate follow-ups and service requests'],
 ['contractors','estimate requests, project notes and scheduled work'],
 ['local retailers','customer questions, product inquiries and next actions'],
 ['independent service businesses','customer history, open requests and follow-up dates']
];
function compileDrafts({now,content={}}={}){
 const d=content.destination||{};
 const verified=d.url==='https://sbcmia.com/office-box.php'&&d.verified===true&&d.taggedLinksVerified===true&&Number.isFinite(d.verifiedAt)&&now>=d.verifiedAt&&now-d.verifiedAt<=86400000;
 const media=selectMedia({assets:content.assets,usage:content.usage,now,historyComplete:content.mediaHistoryComplete,continuityApproved:content.continuityApproved});
 const plan=campaignPlan({now,destinationVerified:verified,approvedOfficeBoxImage:media});
 const day=Date.parse(plan.slot.slice(0,10)+'T00:00:00Z')/86400000;
 const [industry,workflow]=industries[((day%industries.length)+industries.length)%industries.length];
 if(plan.theme==='industry_workflow')for(const c of Object.values(plan.channels))c.caption='For '+industry+': map how you handle '+workflow+'. Identify where information gets lost. Request a personalized Office Box demonstration or express interest in Founding 20.';
 plan.media=media;
 return plan;
}
function createSocialCommandService({pool,loadContent=async()=>({}),loadAuthority=async()=>({}),readCredential,confirmMissing=async()=>false,config={},now=Date.now,fetchImpl,loadDailyLedger,loadCommercialEvidence}={}){
 function ready(a){return !!a&&Number.isFinite(a.validUntil)&&a.validUntil>now()&&a.owner==='native'&&a.legacyStopped===true&&a.receiptsMigrated===true&&a.writerReady===true&&a.activationApproved===true&&a.zeroCostVerified===true&&cutoverPreview({evidence:a.evidence,incrementalCost:a.incrementalCost}).ready===true;}
 async function preview(){return compileDrafts({now:now(),content:await loadContent()});}
 return {
 preview,
 async ownerEvidence({ownerAuthorized,day,period}={}){
  if(ownerAuthorized!==true)throw Error('OWNER_REQUIRED');
  const plan=await preview(),authority=await loadAuthority();
  let publication={};if(typeof loadDailyLedger==='function'){const evidence=await loadDailyLedger(day);if(evidence?.authenticated===true&&evidence.complete===true&&evidence.day===day&&Array.isArray(evidence.rows))publication=summarizeDay(day,evidence.rows);}
  const data=typeof loadCommercialEvidence==='function'?await loadCommercialEvidence(period):{};
  const campaign=campaignReport({period,now:now(),traffic:data?.traffic,crm:data?.crm,commercial:data?.commercial});
  return {ownerAuthorized:true,day,publication,campaign,draft:plan,readiness:cutoverPreview({evidence:authority?.evidence,incrementalCost:authority?.incrementalCost})};
 },
 async run({execute=false}={}){
  const plan=await preview();
  if(execute!==true)return runSlot({plan,now});
  if(!ready(await loadAuthority())||typeof pool?.getConnection!=='function'||typeof readCredential!=='function')return {status:'BLOCKED',reason:'ACTIVATION_UNVERIFIED',slot:plan.slot};
  try{return await withPublisherLock(pool,async connection=>{
   const ledger=createLedger(connection),adjudicated=new Map();
   async function read(){
    const [rows]=await connection.execute("SELECT IS_USED_LOCK('sbc_social_command_publisher_v1') = CONNECTION_ID() AS value");
    const authority=await loadAuthority();
    return rows[0]?.value===1&&ready(authority)?authority:{};
   }
   const control={read,withExclusivePublisher:async fn=>fn()};
   const transport=createTransport({credential:readCredential,fetchImpl,now,allowWrite:async({channel,account})=>{
    const authority=await read(),observedAt=adjudicated.get(channel);
    if(!ready(authority)||authority.authorizedAccounts?.[channel]!==account||latestSlot(now())!==plan.slot||!Number.isFinite(observedAt)||now()<observedAt||now()-observedAt>60000)return false;
    const row=await ledger.read(plan.slot,channel,account);
    return row?.state==='SUBMITTING'&&!row.receipt_id;
   }});
   const adapter=createProviderAdapter({transport,config,now,confirmMissing:async evidence=>{
    if(ACCOUNTS[evidence.channel]!==evidence.account||evidence.slot!==plan.slot||await confirmMissing(evidence)!==true)return false;
    adjudicated.set(evidence.channel,evidence.observedAt);return true;
   }});
   return await runSlot({plan,ledger,control,adapter,now,execute:true});
  });}catch{return {status:'INCOMPLETE',reason:'PUBLISHER_LOCK_OR_STORAGE_UNCERTAIN',slot:plan.slot};}
 }
 };
}
module.exports={compileDrafts,createSocialCommandService};
