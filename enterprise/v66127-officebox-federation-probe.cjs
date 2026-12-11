'use strict';
/* SBC V66.127: owner-invoked, zero-charge, read-only signed federation proof.
 * Existing Office Box POST /api/sbc/activation-status is read-only. An
 * impossible synthetic correlation must return an AUTHENTICATED not-found,
 * never a paid activation or provider receipt. No new Office Box route needed.
 */
const crypto=require('node:crypto');
const {baseUrl}=require('./v66112-officebox-postcommit.cjs');
const fail=(code,status=503)=>Object.assign(new Error(code),{code,status});
async function probe({origin,secret,transport=fetch,at=Date.now(),nonce=crypto.randomBytes(12).toString('hex')}={}){
 if(typeof transport!=='function')throw fail('OFFICEBOX_PROBE_TRANSPORT_UNAVAILABLE');
 // Match the established Office Box execution bridge: deployments may keep a
 // dedicated federation secret separate from the general SBC webhook key.
 const signingSecret=String(process.env.OFFICE_BOX_WEBHOOK_SECRET||secret||'');
 if(signingSecret.length<32)throw fail('OFFICEBOX_PROBE_SIGNING_NOT_CONFIGURED');
 if(!/^[a-f0-9]{24}$/.test(String(nonce||'')))throw fail('OFFICEBOX_PROBE_NONCE_INVALID');
 // Inherits Command Center's restricted HTTPS origin policy, preventing SSRF.
 // Production exposes a dedicated public Office Box origin. Prefer it when
 // present; the older SBC_OFFICE_BOX_URL may point at an internal/preview
 // address that is unreachable from the published Command Center runtime.
 const publicOrigin=String(process.env.SBC_OFFICE_BOX_PUBLIC_URL||'').trim();
 const target=baseUrl(publicOrigin||origin)+'/api/sbc/activation-status';
 const timestamp=String(Math.floor(at/1000));
 if(!/^\d{10}$/.test(timestamp))throw fail('OFFICEBOX_PROBE_CLOCK_INVALID');
 const payload={schema:'sbc.office-box.activation-lookup.v1',
  correlationId:'sbc_probe_'+nonce,customerId:'sbc_probe_customer_'+nonce,
  orderId:'sbc_probe_order_'+nonce,plan:'business',capabilityProbe:'briefing-v1'};
 const raw=JSON.stringify(payload);
 const signature=crypto.createHmac('sha256',signingSecret)
  .update(timestamp+'.').update(raw).digest('hex');
 let response,reply;
 try{
  response=await transport(target,{method:'POST',redirect:'error',cache:'no-store',
   headers:{'content-type':'application/json','x-sbc-timestamp':timestamp,
    'x-sbc-signature-v2':'sha256='+signature},
   // Return a controlled diagnostic before GoDaddy/Cloudflare's request
   // gateway can replace it with a generic 502 page.
   body:raw,signal:AbortSignal.timeout(4000)});
  reply=await response.json();
 }catch{throw fail('OFFICEBOX_PROBE_TRANSPORT_FAILED',502)}
 // 404 from a non-existent route is NOT proof. This exact JSON comes from
 // Office Box only after the HMAC has passed signature/timestamp verification.
 if(response?.status!==404||reply?.ok!==false||reply?.error!=='ACTIVATION_NOT_FOUND')
  throw fail(response?.status===401?'OFFICEBOX_PROBE_SIGNATURE_REJECTED':
   'OFFICEBOX_PROBE_SIGNED_ACK_UNVERIFIED',502);
 const cap=reply.briefingCapability;
 const briefingCapability=cap?.schema==='sbc.office-box.briefing.v1'&&cap.nonce===nonce&&cap.delivery==='on_open'&&cap.scope==='tenant_aggregate'&&cap.execution==='read_only'?'advertised_v1':'unverified';
 const dailyReviewAction=briefingCapability==='advertised_v1'&&cap.dailyReviewAction==='owner_confirmed'?'advertised_owner_confirmed':'unverified';
 const dailyReviewSchedule=dailyReviewAction==='advertised_owner_confirmed'&&cap.dailyReviewSchedule==='opt_in_local_0800'?'advertised_opt_in':'unverified';
 return Object.freeze({ok:true,authenticated:true,readOnly:true,briefingCapability,dailyReviewAction,dailyReviewSchedule,
  chargeAmount:0,providerRequests:0,activationCreated:false,tenantCreated:false,
  entitlementChanged:false,ack:'ACTIVATION_NOT_FOUND',
  meaning:'Live signed transport works; purchase/activation and recurring provider remain separately unverified'});
}
module.exports={probe};
