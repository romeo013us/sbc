'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildAiCrmContext}=require('../enterprise/sbc-ai-crm-context-v1.cjs');
const actor={id:'owner-1',role:'owner',tenantId:7};
function detailFixture(){return {ok:true,account:{customerId:'cust-9',businessName:'Miami Roofing Co',businessIdentitySource:'crm_business_name',city:'Miami',state:'FL',industry:'roofing',serviceSlug:'website-design',packageId:'website-custom',intent:'quote',pendingInquiries:2,paidOrders:1,openOrders:1,nextAction:'Verify inquiry and respond',contactSuppressed:false,updatedAt:'2026-12-27T10:00:00Z'},inquiries:[{id:91,serviceSlug:'website-design',packageId:'website-custom',intent:'quote',status:'Needs review',message:'We need a better website and more roofing leads.',at:'2026-12-26T10:00:00Z',contactVerified:true}],events:[{type:'inquiry_received',at:'2026-12-26T10:00:00Z'}],orders:[{product:'Business Custom',price:499,paymentVerified:false,status:'Quote pending'}],appointments:[{title:'Discovery call',startAt:'2026-12-28T15:00:00Z',status:'Scheduled'}]};}
test('projects authorized CRM history into bounded AI context without contact PII',()=>{
 const context=buildAiCrmContext({detail:()=>detailFixture(),customerId:'cust-9',actor,tenantId:7,now:()=>Date.parse('2026-12-27T12:00:00Z')});
 assert.equal(context.businessName,'Miami Roofing Co');assert.equal(context.businessIdentitySource,'crm_business_name');assert.equal(context.city,'Miami');assert.equal(context.state,'FL');assert.equal(context.industry,'roofing');assert.equal(context.inquiries[0].id,'91');assert.equal(context.inquiries[0].contactVerified,true);assert.equal(context.inquiries[0].message,'We need a better website and more roofing leads.');
 assert.equal(context.orders[0].paymentVerified,false);assert.equal(context.appointments[0].status,'Scheduled');
 assert.equal(context.contactDetailsIncluded,false);assert.equal(context.writeAuthorized,false);assert.equal(context.outboundAuthorized,false);
 assert.equal(JSON.stringify(context).includes('email'),false);assert.equal(JSON.stringify(context).includes('phone'),false);
});
test('preserves contact-name fallback provenance so downstream research can exclude it',()=>{
 const source=detailFixture();source.account.businessName='Jane Doe';source.account.businessIdentitySource='contact_name_fallback';
 const context=buildAiCrmContext({detail:()=>source,customerId:'cust-9',actor,tenantId:7});
 assert.equal(context.businessName,'Jane Doe');
 assert.equal(context.businessIdentitySource,'contact_name_fallback');
});
test('requires owner role and server-derived tenant context',()=>{
 assert.throws(()=>buildAiCrmContext({detail:()=>detailFixture(),customerId:'cust-9',actor:{role:'account_manager'},tenantId:7}),e=>e.code==='OWNER_REQUIRED');
 assert.throws(()=>buildAiCrmContext({detail:()=>detailFixture(),customerId:'cust-9',actor,tenantId:0}),e=>e.code==='TENANT_CONTEXT_REQUIRED');
});
test('does not guess when authorized CRM lookup returns no account',()=>{
 assert.throws(()=>buildAiCrmContext({detail:()=>null,customerId:'missing',actor,tenantId:7}),e=>e.code==='CRM_ACCOUNT_NOT_FOUND');
});
test('bounds history and sanitizes malformed timestamps',()=>{
 const source=detailFixture();source.inquiries=Array.from({length:20},(_,i)=>({message:'m'+i,at:'not-a-date'}));
 const context=buildAiCrmContext({detail:()=>source,customerId:'cust-9',actor,tenantId:7});
 assert.equal(context.inquiries.length,5);assert.equal(context.inquiries[0].message,'m15');assert.equal(context.inquiries[0].at,null);
});

test('redacts email addresses and phone numbers from customer-entered inquiry text',()=>{
 const source=detailFixture();source.inquiries[0].message='Call me at 305-555-0199 or owner@example.com';
 const context=buildAiCrmContext({detail:()=>source,customerId:'cust-9',actor,tenantId:7});
 assert.equal(context.inquiries[0].message,'Call me at [phone redacted] or [email redacted]');
});

test('passes server-derived tenant scope to canonical CRM detail reader',()=>{
 let received=null;
 buildAiCrmContext({detail:(id,who,tenant)=>{received={id,who,tenant};return detailFixture();},customerId:'cust-9',actor,tenantId:7});
 assert.deepEqual(received,{id:'cust-9',who:actor,tenant:7});
});
test('redacts SSNs and long payment-like digit sequences from inquiry text',()=>{
 const source=detailFixture();source.inquiries[0].message='SSN 123-45-6789 card 4111 1111 1111 1111';
 const context=buildAiCrmContext({detail:()=>source,customerId:'cust-9',actor,tenantId:7});
 assert.equal(context.inquiries[0].message,'SSN [ssn redacted] card [number redacted]');
});
