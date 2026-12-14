'use strict';
// Unwired server-side runtime. Inject trusted server-owned controls, durable ledger,
// and authenticated provider adapters; never expose these arguments to HTTP clients.
const {latestSlot,publicationGate}=require('./sbc-social-command-policy-v1.cjs');
const {ACCOUNTS}=require('./sbc-social-command-ledger-v1.cjs');
const states=new Set(['SUBMITTING','UNKNOWN','ACCEPTED','PROCESSING','LIVE']);
const receipts=new Set(['ACCEPTED','PROCESSING','LIVE']);
const hasReceipt=x=>typeof x==='string'&&x.trim().length>0&&x.length<=255;
const enabled=c=>!!c&&c.owner==='native'&&c.legacyStopped===true&&c.zeroCostVerified===true&&c.incrementalCost===0&&c.receiptsMigrated===true&&c.writerReady===true&&c.activationApproved===true;
function safeDraft(d,c){
 if(!d||d.account!==ACCOUNTS[c]||d.ready!==true||typeof d.caption!=='string'||!d.caption.trim())return false;
 try{const u=new URL(d.url);if(u.origin!=='https://sbcmia.com'||u.username||u.password||u.pathname!=='/office-box.php'||u.searchParams.get('utm_campaign')!=='officebox_founding20'||u.searchParams.get('utm_source')!==c)return false;
 return c==='instagram'?d.format==='image'&&typeof d.asset==='string'&&new URL(d.asset).protocol==='https:':d.format==='text';}catch{return false;}
}
async function runSlot({plan,ledger,control,adapter,now=Date.now,execute=false}={}){
 const slot=latestSlot(now());
 if(!plan||plan.slot!==slot)return {status:'BLOCKED',reason:'NOT_LATEST_SLOT',slot,channels:{}};
 if(execute!==true)return {status:'DRY_RUN',slot,channels:Object.fromEntries(Object.keys(ACCOUNTS).map(c=>[c,{status:safeDraft(plan.channels?.[c],c)?'DRAFT_READY':'BLOCKED'}]))};
 if(!control||typeof control.withExclusivePublisher!=='function')return {status:'BLOCKED',reason:'LOCK_UNAVAILABLE',slot,channels:{}};
 // A production implementation must hold the durable global writer/cutover lock
 // for the entire callback, including all provider requests.
 return control.withExclusivePublisher(async()=>{
  if(!enabled(await control.read()))return {status:'BLOCKED',reason:'CUTOVER_UNVERIFIED',slot,channels:{}};
  async function one(channel,account){
   const blocked=reason=>({status:'BLOCKED',reason});
   async function verify(receipt,state){
    if(state==='LIVE')return {status:'LIVE',receiptId:receipt};
    try{const e=await adapter.readback({channel,account,receiptId:receipt});if(e?.independent===true&&e.state==='LIVE'&&e.accountId===account&&e.receiptId===receipt){const r=await ledger.verifyLive(slot,channel,account,receipt,e);if(r.updated===true)return {status:'LIVE',receiptId:receipt};}}catch{}
    return {status:state,receiptId:receipt,verification:'PENDING'};
   }
   let claim,knownReceipt;
   try{
    const c=await control.read();if(!enabled(c)||c.authorizedAccounts?.[channel]!==account)return blocked('ACCOUNT_OR_CUTOVER_UNVERIFIED');
    const old=await ledger.read(slot,channel,account);
    if(old)return receipts.has(old.state)&&hasReceipt(old.receipt_id)?await verify(old.receipt_id,old.state):{status:'UNKNOWN',reason:'EXISTING_RESERVATION'};
    const draft=plan.channels?.[channel];if(!safeDraft(draft,channel))return blocked('DRAFT_UNVERIFIED');
    const h=await adapter.history({slot,channel,account});
    const age=now()-h?.observedAt;
    if(h?.slot!==slot||h.accountId!==account||h.authenticated!==true||h.complete!==true||h.fresh!==true||h.confirmedMissing!==true||!Number.isFinite(age)||age<0||age>60000)return blocked('HISTORY_UNVERIFIED');
    if(latestSlot(now())!==slot)return blocked('SLOT_EXPIRED');
    claim=await ledger.claim(slot,channel,account);if(claim.claimed!==true)return blocked('CLAIM_NOT_ACQUIRED');
    const current=await control.read();
    const gate=publicationGate({...current,providerAuthorized:current.authorizedAccounts?.[channel]===account,historyFresh:now()-h.observedAt<=60000&&now()>=h.observedAt,historyComplete:true,confirmedMissing:true,atomicClaim:true,assetApproved:true,state:'NOT_SUBMITTED'});
    if(!enabled(current)||!gate.allowed||latestSlot(now())!==slot){await ledger.settle(slot,channel,account,claim.id,'UNKNOWN',null);return {status:'UNKNOWN',reason:'POST_CLAIM_GATE_CHANGED'};}
    const result=await adapter.submit({slot,channel,account,draft});
    // Instagram container creation is not a publication receipt. Adapters must
    // distinguish it from a successfully completed media_publish response.
    if(!['ACCEPTED','PROCESSING'].includes(result?.state)||!hasReceipt(result.receiptId)||result.containerOnly===true)throw Error('UNCONFIRMED_PROVIDER_RECEIPT');
    knownReceipt=result.receiptId;
    const settled=await ledger.settle(slot,channel,account,claim.id,result.state,result.receiptId);
    if(settled.updated!==true)return {status:'UNKNOWN',receiptId:result.receiptId,reason:'RECEIPT_PERSISTENCE_UNCONFIRMED'};
    return await verify(result.receiptId,result.state);
   }catch{
    if(claim?.claimed===true){if(!knownReceipt){try{await ledger.settle(slot,channel,account,claim.id,'UNKNOWN',null);}catch{}}return {status:'UNKNOWN',...(knownReceipt?{receiptId:knownReceipt}:{}),reason:'SUBMISSION_OR_STORAGE_UNCERTAIN'};}
    return blocked('HISTORY_OR_LEDGER_UNAVAILABLE');
   }
  }
  const channels=Object.fromEntries(await Promise.all(Object.entries(ACCOUNTS).map(async ([c,a])=>[c,await one(c,a)])));
  return {status:Object.values(channels).every(x=>x.status==='LIVE')?'COMPLETE':'INCOMPLETE',slot,channels};
 });
}
function summarizeDay(day,rows=[]){
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('DAY_REQUIRED');
 const unique=new Map();for(const r of rows){if(typeof r.slot_key!=='string'||r.slot_key.slice(0,10)!==day||!/^\d{4}-\d{2}-\d{2}\/(01|05|09|13|17|21):39$/.test(r.slot_key)||!Object.hasOwn(ACCOUNTS,r.channel)||ACCOUNTS[r.channel]!==r.account_id||!states.has(r.state))continue;const k=r.slot_key+'/'+r.channel;if(unique.has(k))throw Error('DUPLICATE_LEDGER_IDENTITY');unique.set(k,r);}
 const observed=[...unique.values()];return {day,expected:24,observed:observed.length,unobserved:24-observed.length,accepted:observed.filter(r=>receipts.has(r.state)&&hasReceipt(r.receipt_id)).length,live:observed.filter(r=>r.state==='LIVE'&&hasReceipt(r.receipt_id)).length,uncertain:observed.filter(r=>!receipts.has(r.state)||!hasReceipt(r.receipt_id)).length,metrics:{campaignSessions:null,qualifiedInterest:null,demos:null,paidSubscriptions:null,activatedAccounts:null,revenueCents:null}};
}
module.exports={runSlot,summarizeDay};
