'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createSbcAiActionPolicyGate,ACTIONS}=require('../enterprise/sbc-ai-action-policy-gate-v1.cjs');
const approval=(params,overrides={})=>({id:params.reviewId,status:'approved',action:params.action,tenantId:params.tenantId,customerId:params.customerId,proposedPlan:{action:params.action},expiresAt:'2099-01-01T00:00:00.000Z',...overrides});
function gate(overrides={}){return createSbcAiActionPolicyGate({loadApproval:async params=>approval(params,overrides)});}
test('all supported actions are explicitly enumerated',()=>{assert.deepEqual(ACTIONS,['outreach','pricing_exception','checkout','payment','fulfillment_release','refund','account_changes']);});
test('unknown actions and unverified scope fail closed',async()=>{
 const g=gate();assert.equal((await g.evaluate({action:'send_money',tenantId:7,customerId:'c'})).code,'ACTION_NOT_SUPPORTED');
 assert.equal((await g.evaluate({action:'checkout',tenantId:0,customerId:'c'})).code,'VERIFIED_TENANT_CUSTOMER_SCOPE_REQUIRED');
});
test('approval is loaded server-side and must match exact action and scope',async()=>{
 const wrongAction=createSbcAiActionPolicyGate({loadApproval:async p=>approval(p,{proposedPlan:{action:'refund'}})});
 assert.equal((await wrongAction.evaluate({action:'fulfillment_release',tenantId:7,customerId:'customer-1',reviewId:'42'})).code,'ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
 const wrongCustomer=createSbcAiActionPolicyGate({loadApproval:async p=>approval(p,{customerId:'other'})});
 assert.equal((await wrongCustomer.evaluate({action:'fulfillment_release',tenantId:7,customerId:'customer-1',reviewId:'42'})).code,'ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
 const expired=createSbcAiActionPolicyGate({loadApproval:async p=>approval(p,{expiresAt:'2000-01-01T00:00:00Z'})});
 assert.equal((await expired.evaluate({action:'fulfillment_release',tenantId:7,customerId:'customer-1',reviewId:'42'})).code,'ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
});
test('approval lookup failures fail closed',async()=>{
 const g=createSbcAiActionPolicyGate({loadApproval:async()=>{throw Error('database unavailable');}});
 assert.equal((await g.evaluate({action:'checkout',tenantId:7,customerId:'customer-1',reviewId:'42'})).code,'APPROVAL_VERIFICATION_UNAVAILABLE');
});
test('missing outreach permission and suppression evidence hold outreach',async()=>{
 const result=await gate().evaluate({action:'outreach',tenantId:7,customerId:'customer-1',reviewId:'42',evidence:{dncScreened:true,localCallWindowVerified:true,callerIdentityVerified:true}});
 assert.equal(result.status,'held');assert.ok(result.missing.includes('contactPermissionVerified'));assert.equal(result.executionAllowed,false);
});
test('payment and fulfillment require provider-confirmed payment state',async()=>{
 const g=gate();
 const fulfillment=await g.evaluate({action:'fulfillment_release',tenantId:7,customerId:'customer-1',reviewId:'42',evidence:{orderStatusPaid:true,fulfillmentScopeVerified:true,idempotencyKey:'work-1'}});
 assert.equal(fulfillment.status,'held');assert.ok(fulfillment.missing.includes('providerPaymentConfirmation'));
 const payment=await g.evaluate({action:'payment',tenantId:7,customerId:'customer-1',evidence:{providerPaymentConfirmation:true,orderReference:'order-1',amountCurrencyMatch:true}});
 assert.equal(payment.code,'ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
});
test('fully evidenced action is only eligible for a separately gated executor',async()=>{
 const result=await gate().evaluate({action:'fulfillment_release',tenantId:7,customerId:'customer-1',reviewId:'42',evidence:{providerPaymentConfirmation:true,orderStatusPaid:true,fulfillmentScopeVerified:true,idempotencyKey:'work-1'}});
 assert.equal(result.ok,true);assert.equal(result.status,'ready_for_separately_gated_executor');assert.equal(result.executionAllowed,false);
});
test('refund requires provider authorization and action-specific owner approval',async()=>{
 const result=await gate().evaluate({action:'refund',tenantId:7,customerId:'customer-1',reviewId:'42',evidence:{providerRefundAuthorization:true,refundReason:'Duplicate order',originalPaymentReference:'pay-1'}});
 assert.equal(result.ok,true);assert.equal(result.executionAllowed,false);
});
