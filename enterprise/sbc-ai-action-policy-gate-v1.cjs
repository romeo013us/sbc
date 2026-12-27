'use strict';
const VERSION='1.0.0';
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
function fail(code){return Object.freeze({ok:false,status:'held',code,executionAllowed:false});}
function evaluateSbcAiActionGate(input={}){
 const action=clean(input.action,80);
 if(!ACTIONS.includes(action))return fail('ACTION_NOT_SUPPORTED');
 const tenantId=Number(input.tenantId),customerId=clean(input.customerId,128);
 if(!Number.isSafeInteger(tenantId)||tenantId<=0||!customerId)return fail('VERIFIED_TENANT_CUSTOMER_SCOPE_REQUIRED');
 const approval=input.humanApproval;
 if(POLICIES[action].includes('humanApproval')){
  if(!approval||approval.status!=='approved'||approval.action!==action||
    Number(approval.tenantId)!==tenantId||clean(approval.customerId,128)!==customerId||
    !clean(approval.reviewId,32)||!Number.isFinite(Date.parse(approval.expiresAt))||
    Date.parse(approval.expiresAt)<=Date.now())return fail('ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
 }
 const evidence=input.evidence&&typeof input.evidence==='object'&&!Array.isArray(input.evidence)?input.evidence:{};
 const missing=POLICIES[action].filter(key=>key!=='humanApproval'&&evidence[key]!==true&&!(typeof evidence[key]==='string'&&evidence[key].trim()));
 if(missing.length)return Object.freeze({ok:false,status:'held',code:'ACTION_EVIDENCE_INCOMPLETE',missing:Object.freeze(missing),executionAllowed:false});
 if(action==='outreach'&&evidence.contactPermissionVerified!==true)return fail('CONTACT_PERMISSION_NOT_VERIFIED');
 if(action==='payment'&&evidence.providerPaymentConfirmation!==true)return fail('PROVIDER_PAYMENT_NOT_CONFIRMED');
 if(action==='fulfillment_release'&&evidence.providerPaymentConfirmation!==true)return fail('PROVIDER_PAYMENT_NOT_CONFIRMED');
 if(action==='refund'&&evidence.providerRefundAuthorization!==true)return fail('PROVIDER_REFUND_NOT_AUTHORIZED');
 return Object.freeze({ok:true,status:'ready_for_separately_gated_executor',action,tenantId,customerId,
  approvalReviewId:approval?.reviewId||null,requiredEvidence:POLICIES[action],executionAllowed:false,
  policy:'This evaluator does not execute work. A separately controlled executor must revalidate current permissions, provider state, idempotency and operational limits immediately before action.'});
}
module.exports=Object.freeze({VERSION,ACTIONS,POLICIES,evaluateSbcAiActionGate});
