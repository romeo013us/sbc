'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {quoteCart,nextTouch,referralCredit}=require('../enterprise/super-sbc-growth.cjs');
const catalog=[{id:'web',name:'Website',priceCents:19900,billing:'once'},{id:'cards',name:'Cards',priceCents:4900,billing:'once'},{id:'crm',name:'CRM',priceCents:4900,billing:'monthly'}];
const at='2026-12-06T15:00:00.000Z';
const lead={tenantId:'1',id:'lead1',email:'buyer@example.org',status:'Ready'};
const enrollment={tenantId:'1',leadId:'lead1',startedAt:'2026-12-01T15:00:00.000Z',sent:[{step:0,at:'2026-12-01T15:00:00.000Z'}],paused:false,replyAt:null};
const outreach={tenantId:'1',lead,enrollment,at,hasConsent:()=>true,providerReady:true,ownerEnabled:true};
test('multi-item quotes use trusted catalog, combine quantities and separate recurring charges',()=>{
 const q=quoteCart([{id:'web',qty:1},{id:'cards',qty:2},{id:'crm',qty:1},{id:'cards',qty:1}],catalog);
 assert.equal(q.oneTimeCents,34600);assert.equal(q.monthlyCents,4900);assert.equal(q.items.length,3);assert.equal(q.paymentCreated,false);
});
test('cart rejects client prices, unknown products and unavailable products',()=>{
 assert.throws(()=>quoteCart([{id:'web',qty:1,priceCents:1}],catalog));
 assert.throws(()=>quoteCart([{id:'unknown',qty:1}],catalog));
 assert.throws(()=>quoteCart([{id:'web',qty:1}],[{...catalog[0],active:false}]));
});
test('outreach schedules only the next due touch and requires manual approval',()=>{
 const r=nextTouch(outreach);assert.equal(r.step,1);assert.equal(r.action,'REVIEW');assert.equal(r.send,false);
});
test('reply, suppression, unknown permission or unavailable provider stop outreach',()=>{
 for(const patch of [{enrollment:{...enrollment,replyAt:at}},{lead:{...lead,doNotContact:true}},{hasConsent:()=>false},{providerReady:false},{ownerEnabled:false}])assert.equal(nextTouch({...outreach,...patch}).action,'HOLD');
});
test('cross-tenant and out-of-order history cannot schedule outreach',()=>{
 assert.throws(()=>nextTouch({...outreach,tenantId:'2'}));assert.throws(()=>nextTouch({...outreach,enrollment:{...enrollment,sent:[{step:1,at}]}}));
});
test('referral credit needs a verified paid order, elapsed hold and different parties',()=>{
 const args={tenantId:'1',order:{tenantId:'1',id:'o1',customerId:'buyer',paymentVerified:true,collectedCents:10000,refundedCents:1000,paidAt:'2026-10-01T00:00:00.000Z'},referral:{tenantId:'1',orderId:'o1',partnerId:'partner',customerId:'buyer',verified:true},rateBps:1000,at};
 assert.equal(referralCredit(args).creditCents,900);assert.equal(referralCredit(args).payoutCreated,false);
 assert.equal(referralCredit({...args,order:{...args.order,paymentVerified:false}}).creditCents,0);
 assert.equal(referralCredit({...args,referral:{...args.referral,partnerId:'buyer'}}).creditCents,0);
 assert.equal(referralCredit({...args,order:{...args.order,paidAt:'2026-12-01T00:00:00.000Z'}}).creditCents,0);
});
