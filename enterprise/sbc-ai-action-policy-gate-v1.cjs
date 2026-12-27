'use strict';
const VERSION='1.1.0';
const ACTIONS=Object.freeze(['outreach','pricing_exception','checkout','payment','fulfillment_release','refund','account_changes']);
const POLICIES=Object.freeze({
 outreach:Object.freeze(['humanApproval','contactPermissionVerified','dncScreened','localCallWindowVerified','callerIdentityVerified']),
 pricing_exception:Object.freeze(['humanApproval','marginCheckPassed','priceChangeWithinApprovedBounds']),
 checkout:Object.freeze(['humanApproval','verifiedCustomerIntent','approvedOfferId','checkoutProviderReady']),
 payment:Object.freeze(['humanApproval','providerPaymentConfirmation','orderReference','amountCurrencyMatch']),
 fulfillment_release:Object.freeze(['humanApproval','providerPaymentConfirmation','orderStatusPaid','fulfillmentScopeVerified','idempotencyKey']),
 refund:Object.freeze(['humanApproval','providerRefundAuthorization','refundReason','originalPaymentReference']),
 account_changes:Object.freeze(['humanApproval','authenticatedCustomerRequest','changeScopeVerified'])
});
function clean(value,max=190){return typeof value==='string'?value.trim().slice(0,max):'';}
function fail(code,missing){return Object.freeze({ok:false,status:'held',code,missing:Object.freeze(missing||[]),executionAllowed:false});}
function validateScope(input){const tenantId=Number(input.tenantId),customerId=clean(input.customerId,128);return Number.isSafeInteger(tenantId)&&tenantId>0&&customerId?{tenantId,customerId}:null;}
function createSbcAiActionPolicyGate({loadApproval}={}){
 if(typeof loadApproval!=='function')throw new TypeError('A trusted server-side approval loader is required');
 async function evaluate(input={}){
  const action=clean(input.action,80);
  if(!ACTIONS.includes(action))return fail('ACTION_NOT_SUPPORTED');
  const scope=validateScope(input);if(!scope)return fail('VERIFIED_TENANT_CUSTOMER_SCOPE_REQUIRED');
  let approval=null;
  if(POLICIES[action].includes('humanApproval')){
   const reviewId=clean(input.reviewId,32);
   if(!/^\d+$/.test(reviewId))return fail('ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
   try{approval=await loadApproval({reviewId,tenantId:scope.tenantId,customerId:scope.customerId,action});}catch{return fail('APPROVAL_VERIFICATION_UNAVAILABLE');}
   if(!approval||String(approval.id)!==reviewId||approval.status!=='approved'||
    Number(approval.tenantId)!==scope.tenantId||clean(approval.customerId,128)!==scope.customerId||
    !approval.proposedPlan||approval.proposedPlan.action!==action||
    !Number.isFinite(Date.parse(approval.expiresAt))||Date.parse(approval.expiresAt)<=Date.now())return fail('ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
  }
  const evidence=input.evidence&&typeof input.evidence==='object'&&!Array.isArray(input.evidence)?input.evidence:{};
  const missing=POLICIES[action].filter(key=>key!=='humanApproval'&&evidence[key]!==true&&!(typeof evidence[key]==='string'&&evidence[key].trim()));
  if(missing.length)return fail('ACTION_EVIDENCE_INCOMPLETE',missing);
  if(action==='outreach'&&evidence.contactPermissionVerified!==true)return fail('CONTACT_PERMISSION_NOT_VERIFIED');
  if((action==='payment'||action==='fulfillment_release')&&evidence.providerPaymentConfirmation!==true)return fail('PROVIDER_PAYMENT_NOT_CONFIRMED');
  if(action==='refund'&&evidence.providerRefundAuthorization!==true)return fail('PROVIDER_REFUND_NOT_AUTHORIZED');
  return Object.freeze({ok:true,status:'ready_for_separately_gated_executor',action,tenantId:scope.tenantId,customerId:scope.customerId,
   approvalReviewId:approval?.id?String(approval.id):null,requiredEvidence:POLICIES[action],executionAllowed:false,
   policy:'Approval is loaded from trusted server-side storage and bound to this exact action, tenant and customer. This gate does not execute work; a separately controlled executor must revalidate current permissions, provider state, idempotency and operational limits immediately before action.'});
 }
 return Object.freeze({evaluate});
}
module.exports=Object.freeze({VERSION,ACTIONS,POLICIES,createSbcAiActionPolicyGate});
