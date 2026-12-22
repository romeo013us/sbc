'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {preview}=require('../enterprise/sbc-website-payment-options-draft.cjs');
test('fixed amounts sum to canonical one-time price with exact cent rounding and no extra charge',()=>{
 for(const [id,amount] of [['starter',19900],['website-custom',49900],['website-advanced',79900],['website-growth',99900],['quickstart',9900]])for(const n of [4,6]){
  const p=preview(id,n);assert.equal(p.totalCents,amount);assert.equal(p.oneTime.amountCents,amount);assert.equal(p.installment.payments.length,n);assert.equal(p.installment.payments.reduce((sum,x)=>sum+x.amountCents,0),amount);assert.equal(p.installment.automaticBilling,false);assert.equal(p.customerOfferApproved,false);assert.equal(p.providerPaymentCreated,false);assert.equal(p.care.separateOptionalRecurringService,true);assert.equal(p.quoteOnly,true);
 }
 assert.deepEqual(preview('starter',6).installment.payments.map(x=>x.amountCents),[3317,3317,3317,3317,3316,3316]);
 assert.deepEqual(preview('website-custom',6).installment.payments.map(x=>x.amountCents),[8317,8317,8317,8317,8316,8316]);
 assert.deepEqual(preview('starter').installment.payments.map(x=>x.amountCents),[4975,4975,4975,4975]);assert.throws(()=>preview('quickstart',3),/INVALID/);for(const n of [0,2,3,5,12])assert.throws(()=>preview('starter',n),/INVALID/);
});
test('Account Manager allowlist exposes only a read-only payment preview, not owner assignment',()=>{
 const policy=require('../enterprise/sbc-account-manager-role-gate-v2.cjs');
 const u={id:'jm',role:'account_manager',active:true};
 assert.equal(policy.allowAccountManager(u,'GET','/api/v6606/crm/account-portfolios/website-payment-preview'),true);
 assert.equal(policy.allowAccountManager(u,'POST','/api/v6606/crm/account-portfolios/website-payment-preview'),false);
 assert.equal(policy.allowAccountManager(u,'GET','/api/v6606/crm/account-portfolios/smart-batch-preview'),false);
 assert.equal(policy.allowAccountManager(u,'POST','/api/v6606/crm/account-portfolios/assign-batch'),false);
});
