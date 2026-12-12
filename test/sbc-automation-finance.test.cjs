'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {settlementGate}=require('../enterprise/v56140-monetization.js');
const {financialAmountCents,financialLock}=require('../enterprise/v569-production-expansion.js');
const Ledger=require('../enterprise/vendor-payout-ledger.js');
test('settlement and fulfillment use the same inclusive owner threshold',()=>{
 for(const amount of [9999.99,10000,'10000.00',10000.01]){
  const expected=Number(amount)>=10000;
  assert.equal(settlementGate(amount).automationBlocked,expected);
  assert.equal(financialLock({action:'test',amount,tenantId:1,resourceId:'order'}).ownerRequired,expected);
 }
});
test('missing, ambiguous and fractional-cent values cannot bypass review',()=>{
 for(const amount of [null,undefined,'',' ','1e3',-1,0.009,'1000.000',true,[],[123],{},Infinity,NaN]){
  assert.throws(()=>financialAmountCents(amount));
  assert.equal(settlementGate(amount).automationBlocked,true);
 }
});
test('a fee can cross the approved margin floor, and a flag cannot authorize a protected amount',async()=>{
 const ledger=new Ledger(),p={autoPayout:true,providerConfigured:true,processingFeeCents:100};
 const split=(g,c,o=p)=>ledger.splitMargins('fixture',g,c,o);
 assert.equal((await split(10000,7900)).payoutAuthorized,true);
 assert.equal((await split(10000,7901)).hold,'MARGIN_BELOW_FLOOR');
 assert.equal((await split(1000000,100000,{...p,ownerApproved:true})).hold,'OWNER_APPROVAL_REQUIRED');
 for(const r of [await split(10000,0),await split(10000,1.99),await split(10000,10,{autoPayout:true,providerConfigured:true})]){
  assert.equal(r.payoutAuthorized,false);assert.equal(r.payoutSubmitted,false);
 }
});
