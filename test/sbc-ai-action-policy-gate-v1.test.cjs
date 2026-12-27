'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {evaluateSbcAiActionGate,ACTIONS}=require('../enterprise/sbc-ai-action-policy-gate-v1.cjs');
const approval=(action='fulfillment_release',overrides={})=>({status:'approved',action,tenantId:7,customerId:'customer-1',reviewId:'42',expiresAt:'2099-01-01T00:00:00.000Z',...overrides});
test('all supported actions are explicitly enumerated',()=>{assert.deepEqual(ACTIONS,['outreach','pricing_exception','checkout','payment','fulfillment_release','refund','account_changes']);});
test('unknown actions and unverified scope fail closed',()=>{
 assert.equal(evaluateSbcAiActionGate({action:'send_money',tenantId:7,customerId:'c'}).code,'ACTION_NOT_SUPPORTED');
 assert.equal(evaluateSbcAiActionGate({action:'checkout',tenantId:0,customerId:'c'}).code,'VERIFIED_TENANT_CUSTOMER_SCOPE_REQUIRED');
});
test('an approval for another action or customer cannot authorize this action',()=>{
 assert.equal(evaluateSbcAiActionGate({action:'fulfillment_release',tenantId:7,customerId:'customer-1',humanApproval:approval('refund')}).code,'ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
 assert.equal(evaluateSbcAiActionGate({action:'fulfillment_release',tenantId:7,customerId:'other',humanApproval:approval()}).code,'ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
 assert.equal(evaluateSbcAiActionGate({action:'fulfillment_release',tenantId:7,customerId:'customer-1',humanApproval:approval('fulfillment_release',{expiresAt:'2000-01-01T00:00:00Z'})}).code,'ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
});
test('missing outreach permission and suppression evidence hold outreach',()=>{
 const result=evaluateSbcAiActionGate({action:'outreach',tenantId:7,customerId:'customer-1',humanApproval:approval('outreach'),evidence:{dncScreened:true,localCallWindowVerified:true,callerIdentityVerified:true}});
 assert.equal(result.status,'held');assert.ok(result.missing.includes('contactPermissionVerified'));assert.equal(result.executionAllowed,false);
});
test('payment and fulfillment require provider-confirmed payment state',()=>{
 const humanApproval=approval('fulfillment_release');
 const fulfillment=evaluateSbcAiActionGate({action:'fulfillment_release',tenantId:7,customerId:'customer-1',humanApproval,evidence:{orderStatusPaid:true,fulfillmentScopeVerified:true,idempotencyKey:'work-1'}});
 assert.equal(fulfillment.status,'held');assert.ok(fulfillment.missing.includes('providerPaymentConfirmation'));
 const payment=evaluateSbcAiActionGate({action:'payment',tenantId:7,customerId:'customer-1',evidence:{providerPaymentConfirmation:true,orderReference:'order-1',amountCurrencyMatch:true}});
 assert.equal(payment.code,'ACTION_SPECIFIC_HUMAN_APPROVAL_REQUIRED');
});
test('fully evidenced action is only eligible for a separately gated executor',()=>{
 const result=evaluateSbcAiActionGate({action:'fulfillment_release',tenantId:7,customerId:'customer-1',humanApproval:approval(),evidence:{providerPaymentConfirmation:true,orderStatusPaid:true,fulfillmentScopeVerified:true,idempotencyKey:'work-1'}});
 assert.equal(result.ok,true);assert.equal(result.status,'ready_for_separately_gated_executor');assert.equal(result.executionAllowed,false);
});
test('refund requires provider authorization and an action-specific owner approval',()=>{
 const result=evaluateSbcAiActionGate({action:'refund',tenantId:7,customerId:'customer-1',humanApproval:approval('refund'),evidence:{providerRefundAuthorization:true,refundReason:'Duplicate order',originalPaymentReference:'pay-1'}});
 assert.equal(result.ok,true);assert.equal(result.executionAllowed,false);
});
