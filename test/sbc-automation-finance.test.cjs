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

test('refund request validation rejects invalid money, foreign customers and unassigned staff',()=>{
 const G=require('../enterprise/sbc-refund-review-gate.cjs');
 const customer={id:'c',tenantId:1,assignedTo:'rep'},actor={id:'rep',tenantId:1,role:'account_manager'};
 const valid={customerId:'c',amount:'19.99',reason:'Duplicate charge reported'};
 assert.equal(G.request({body:valid,customer,actor,tenant:1}).amountCents,1999);
 for(const amount of [0,-1,true,'1e3','0.001',null,[],{},Infinity])assert.throws(()=>G.request({body:{...valid,amount},customer,actor,tenant:1}),/INVALID_REFUND_AMOUNT/);
 assert.throws(()=>G.request({body:{...valid,reason:' '},customer,actor,tenant:1}),/REFUND_REASON_REQUIRED/);
 assert.throws(()=>G.request({body:valid,customer:{...customer,tenantId:2},actor,tenant:1}),/REFUND_CUSTOMER_NOT_FOUND/);
 assert.throws(()=>G.request({body:valid,customer,actor:{...actor,id:'other'},tenant:1}),/REFUND_CUSTOMER_ACCESS_DENIED/);
});
test('refund decisions require same-tenant owner, valid original request and explicit decision; terminal decisions cannot be overwritten',()=>{
 const G=require('../enterprise/sbc-refund-review-gate.cjs');
 const actor={id:'owner',role:'owner',tenantId:1},record={type:'refund',tenantId:1,status:'Pending Owner Approval',ownerDecision:'',amount:19.99,amountCents:1999,reason:'Duplicate charge reported',customerId:'c'};
 const base={actor,tenant:1,record,body:{decision:'Approved',notes:'Reviewed provider evidence'}};
 assert.deepEqual(G.decision(base),{decision:'Approved',status:'Approved — Owner Authorization',notes:'Reviewed provider evidence'});
 for(const patch of [{actor:{...actor,role:'manager'}},{actor:{...actor,tenantId:2}},{record:{...record,tenantId:2}},{record:{...record,tenantId:undefined}},{record:{...record,status:'Denied',ownerDecision:'Denied'}},{record:{...record,amountCents:1}},{body:{decision:'Approved'}},{body:{decision:'yes'}}])assert.throws(()=>G.decision({...base,...patch}));
 assert.equal(G.decision({...base,body:{decision:'Denied'}}).status,'Denied');
});
test('both refund decision entry points share the same gate and do not execute a provider refund',()=>{
 const s=require('node:fs').readFileSync('server.js','utf8');
 assert.match(s,/app\.post\('\/api\/mega\/refunds\/:id\/decision',auth,ownerOnly,refundReviewDecision\)/);
 assert.match(s,/if\(x\.type==='refund'\)return refundReviewDecision\(req,res\)/);
 const start=s.indexOf('async function refundReviewDecision('),end=s.indexOf("app.post('/api/mega/refunds/:id/decision'",start);
 assert.ok(start>=0&&end>start);
 const handler=s.slice(start,end);
 assert.match(handler,/SBC_REFUND_REVIEW\.decision/);
 assert.doesNotMatch(handler,/refundPayment|refundsApi|createRefund|fetch\(/);
});
