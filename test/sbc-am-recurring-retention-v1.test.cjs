'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {review}=require('../enterprise/sbc-am-recurring-retention-v1.cjs');
const now=Date.parse('2026-12-14T18:00:00Z'),tenantId=1;
const customer={id:'c',tenantId:1,businessName:'Business'};
const renewal={id:'r',tenant_id:1,customer_id:'c',service:'Hosting',due_date:'2026-12-20',amount:'49.99',status:'Upcoming'};
const order={id:'o',tenant_id:1,customer_id:'c',customer_name:'Business',product:'Office Box Starter',status:'Pending',price:'49.00',notes:JSON.stringify({officeBoxSku:'OFFICE_BOX_STARTER',monthlyCheckout:{plan:'starter',amount:4900,cadence:'MONTHLY',currency:'USD',environment:'production',customerId:'c'}})};
const base={tenantId,now,customers:[customer],renewals:[renewal],orders:[order]};
test('renewals due within 7 days are obligations, not MRR or collected sales',()=>{const r=review(base);assert.equal(r.renewals.dueWithin7,1);assert.equal(r.renewals.dueWithin30Cents,4999);assert.equal(r.verifiedMrrCents,null);assert.equal(r.paymentAuthorized,false);});
test('overdue, far future, completed and unknown statuses are distinct',()=>{const r=review({...base,renewals:[{...renewal,due_date:'2026-12-13'},{...renewal,id:'r2',due_date:'2027-03-01'},{...renewal,id:'r3',status:'Renewed'},{...renewal,id:'r4',status:'Pending'}]});assert.equal(r.renewals.overdue,1);assert.equal(r.renewals.later,1);assert.equal(r.renewals.closed,1);assert.equal(r.renewals.held,1);});
test('Office Box monthly checkout intent is not active subscription or collected revenue',()=>{const r=review(base);assert.equal(r.officeBox.checkoutPending,1);assert.equal(r.officeBox.providerVerifiedActive,null);assert.equal(r.verifiedMrrCents,null);});
test('duplicate Office Box purchase history and legacy order require review',()=>{const r=review({...base,orders:[order,{...order,id:'o2',status:'Paid',notes:'{}'}]});assert.equal(r.officeBox.review,2);assert.equal(r.officeBox.checkoutPending,0);});
test('cross-tenant rows and duplicate identities fail closed; missing customer held',()=>{assert.throws(()=>review({...base,renewals:[{...renewal,tenant_id:2}]}));assert.throws(()=>review({...base,renewals:[renewal,renewal]}));const r=review({...base,customers:[]});assert.equal(r.renewals.held,1);assert.equal(r.officeBox.review,1);});
test('invalid monetary values and synthetic customers excluded from totals',()=>{const r=review({...base,renewals:[{...renewal,amount:'49.999'}]});assert.equal(r.renewals.held,1);assert.equal(r.renewals.dueWithin30Cents,0);const q=review({...base,customers:[{...customer,isTest:true}]});assert.equal(q.renewals.excluded,1);assert.equal(q.officeBox.excluded,1);});
test('a paid or failed checkout record does not certify current billing period',()=>{for(const status of ['Paid','Failed']){const r=review({...base,orders:[{...order,status}]});assert.equal(r.officeBox.review,1);assert.equal(r.officeBox.providerVerifiedActive,null);}});

test('SQL test names and sandbox monthly checkout never enter commercial review',()=>{for(const o of [{...order,customer_name:'SBC INTERNAL QA Test'},{...order,notes:JSON.stringify({officeBoxSku:'OFFICE_BOX_STARTER',monthlyCheckout:{environment:'sandbox'}})}])assert.equal(review({...base,orders:[o]}).officeBox.excluded,1);});

test('Contacted stays on the schedule and an unknown renewal amount never displays as free',()=>{
 const unknown={...renewal,status:'Contacted',amount:'0.00',notes:JSON.stringify({sbcRenewal:{kind:'SBC_RENEWAL_V1',renewalAmountCents:null,amountVerifiedForRenewal:false}})};
 for(const renewals of [[unknown, {...renewal,id:'other'}],[{...renewal,id:'other'},unknown]]){
  const r=review({...base,renewals}).renewals;
  assert.equal(r.dueWithin7,2);assert.equal(r.pricingReview,1);assert.equal(r.dueWithin30Cents,null);
  assert.equal(r.items.find(i=>i.renewalId==='r').amountCents,null);
 }
 const overdue=review({...base,renewals:[{...renewal,status:'Contacted',due_date:'2026-12-12'}]}).renewals;
 assert.equal(overdue.overdue,1);assert.equal(overdue.overdueCents,4999);
});
test('sandbox history does not conceal a pending production checkout',()=>{
 const sandbox={...order,id:'sandbox',notes:JSON.stringify({monthlyCheckout:{environment:'sandbox'}})};
 const r=review({...base,orders:[order,sandbox]}).officeBox;
 assert.equal(r.checkoutPending,1);assert.equal(r.excluded,1);assert.equal(r.review,0);
});
