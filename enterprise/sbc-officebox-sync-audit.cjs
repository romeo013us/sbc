'use strict';
// Audit only. Neither Square nor Office Box provisioning/entitlement writers are called.
const {createHash,createHmac,randomBytes}=require('node:crypto');
const {baseUrl,skuFor,parseNotes}=require('./v66112-officebox-postcommit.cjs');
const {PLANS}=require('./v6674-officebox-v2-handoff.cjs');
const id=v=>typeof v==='string'&&/^[A-Za-z0-9._:-]{6,80}$/.test(v);
const empty=()=>({examined:0,excluded:0,activated:0,pending:0,expired:0,held:0,externalCalls:0});
async function audit({pool,tenant,origin,secret,clock=Date.now,canRead,transport=globalThis.fetch,cursor='',limit=10,entitlementReadback=false}={}){
 const gate=()=>{if(typeof canRead!=='function'||canRead()!==true)throw Error('SYNC_GATE_CLOSED');};gate();
 if(!pool||typeof pool.query!=='function'||!Number.isSafeInteger(tenant)||tenant<1||typeof secret!=='string'||secret.length<32||typeof transport!=='function'||!Number.isSafeInteger(limit)||limit<1||limit>20||(cursor!==''&&!id(cursor)))throw Error('SYNC_CONFIGURATION_REQUIRED');
 let target;try{const u=new URL(origin);target=baseUrl(origin);if(u.pathname!=='/'||u.origin!==target)throw Error('invalid');}catch{throw Error('SYNC_CONFIGURATION_REQUIRED');}
 const at=clock();if(!Number.isSafeInteger(at)||at<1e12||at>=1e13)throw Error('SYNC_CONFIGURATION_REQUIRED');
 const [rows]=await pool.query("SELECT id,customer_id,product,status,notes FROM sbc_orders WHERE tenant_id=? AND UPPER(status) IN ('PAID','COMPLETED') AND BINARY id > BINARY ? ORDER BY BINARY id LIMIT ?",[tenant,cursor,limit+1]);gate();
 if(!Array.isArray(rows)||rows.length>limit+1||rows.some((r,i)=>!id(r?.id)||r.id<=(i?rows[i-1].id:cursor)||!['PAID','COMPLETED'].includes(String(r.status).toUpperCase())))throw Error('SYNC_PAGE_UNVERIFIED');
 const totals=empty(),page=rows.slice(0,limit);
 const ent={requested:true,storedActive:0,storedInactive:0,storedPeriodExpired:0,reviewRequired:0,providerLiveVerified:false};
 for(const r of page){
  gate();totals.examined++;
  const n=parseNotes(r.notes),sku=skuFor(n),plan=PLANS[sku];
  if(n.sbcLaunchQa||n.launchQaOwnerCreated===true||/launch qa|\$1 test/i.test(String(r.product||''))){totals.excluded++;continue;}
  if(!plan){
   if(/office\s*box/i.test(String(r.product||'')))totals.held++;else totals.excluded++;
   continue;
  }
  if(!id(r.customer_id)||!id(n.squarePaymentId)||!id(n.squareOrderId)||String(n.squarePaymentStatus||'').toUpperCase()!=='PAID'){totals.held++;continue;}
  const correlationId='sbc_officebox_'+createHash('sha256').update(r.id+'|'+n.squarePaymentId).digest('hex').slice(0,24);
  const payload={schema:'sbc.office-box.activation-lookup.v1',correlationId,customerId:r.customer_id,orderId:r.id,plan};
  if(entitlementReadback===true){payload.entitlementProbe='readback-v1';payload.entitlementNonce=randomBytes(12).toString('hex');}
  const raw=JSON.stringify(payload),timestamp=String(Math.floor(clock()/1000));
  if(!/^\d{10}$/.test(timestamp))throw Error('SYNC_CONFIGURATION_REQUIRED');
  const signature=createHmac('sha256',secret).update(timestamp+'.').update(raw).digest('hex');
  let response,reply;try{
   gate();totals.externalCalls++;
   response=await transport(target+'/api/sbc/activation-status',{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json','x-sbc-timestamp':timestamp,'x-sbc-signature-v2':'sha256='+signature},body:raw,signal:AbortSignal.timeout(4000)});
   reply=await response.json();
  }catch{gate();totals.held++;continue;}
  gate();
  const d=reply?.data;
  if(response.status!==200||response.ok!==true||reply?.ok!==true||d?.schema!=='sbc.office-box.activation-status.v1'||d.correlationId!==correlationId||d.customerId!==r.customer_id||d.orderId!==r.id||d.plan!==plan){totals.held++;continue;}
  if(d.status==='ACTIVATED'&&/^tenant_[a-f0-9]{16}$/.test(d.tenantId||'')&&d.expiresAt===undefined){
   totals.activated++;
   if(entitlementReadback===true){
    const e=d.entitlementReadback,verified=Date.parse(e?.verifiedAt);
    const valid=e?.schema==='sbc.office-box.entitlement-readback.v1'&&e.nonce===payload.entitlementNonce&&e.storedEvidenceVerified===true&&e.providerLiveVerified===false&&Number.isFinite(verified)&&verified>=0&&verified<=clock();
    if(valid&&e.state==='STORED_ACTIVE'&&e.accessPolicyAllowsWrite===true)ent.storedActive++;
    else if(valid&&e.state==='STORED_INACTIVE'&&e.accessPolicyAllowsWrite===false)ent.storedInactive++;
    else if(valid&&e.state==='STORED_PERIOD_EXPIRED'&&e.accessPolicyAllowsWrite===false)ent.storedPeriodExpired++;
    else ent.reviewRequired++;
   }
   continue;
  }
  const expiry=Date.parse(d.expiresAt);
  if(d.tenantId===undefined&&Number.isFinite(expiry)){
   if(d.status==='INVITATION_PENDING'&&expiry>clock()){totals.pending++;continue;}
   if(d.status==='INVITATION_EXPIRED'&&expiry<=clock()){totals.expired++;totals.held++;continue;}
  }
  totals.held++;
 }
 gate();
 return {schema:1,...totals,...(entitlementReadback===true?{entitlementReadback:ent}:{}),completePage:rows.length<=limit,nextCursor:rows.length>limit?page[page.length-1].id:null,checkedAt:new Date(clock()).toISOString(),readOnly:true,inventoryVerified:false,entitlementsVerified:false,paymentProviderVerified:false,productionCertified:false,activationCreated:false};
}
module.exports={audit};
