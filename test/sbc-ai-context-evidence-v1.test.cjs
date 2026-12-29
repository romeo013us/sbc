'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createContextEvidenceAuthority}=require('../enterprise/sbc-ai-context-evidence-v1.cjs');
const secret=['test','context','evidence','secret','with','at','least','32','bytes'].join('-');
const scope={tenantId:4,subjectId:'customer-4'};
test('signed context evidence verifies only in its tenant and customer scope',()=>{
 const authority=createContextEvidenceAuthority({secret,now:()=>Date.parse('2026-12-28T03:00:00Z')});
 const envelope=authority.issue({...scope,sourceRef:'crm-inquiry:44',sourceType:'customer_inquiry',value:{need:'website'}});
 assert.equal(authority.verify(envelope,scope).valid,true);
 assert.equal(authority.verify(envelope,{...scope,tenantId:5}).valid,false);
 assert.equal(authority.verify(envelope,{...scope,subjectId:'customer-5'}).valid,false);
 assert.equal(authority.verify(envelope,{}).valid,false);
});
test('caller-edited claims and forged verified flags are not evidence',()=>{
 const authority=createContextEvidenceAuthority({secret,now:()=>Date.parse('2026-12-28T03:00:00Z')});
 const envelope=authority.issue({...scope,sourceRef:'crm:44',sourceType:'crm_record',value:{business:'Example'}});
 assert.equal(authority.verify({...envelope,payload:{...envelope.payload,value:{business:'Forged'}}},scope).valid,false);
 assert.equal(authority.verify({verified:true,sourceRef:'caller',value:'forged'},scope).valid,false);
});
test('expired, future-dated and unsigned evidence fails closed',()=>{
 const authority=createContextEvidenceAuthority({secret,now:()=>Date.parse('2026-12-28T03:00:00Z'),maxAgeMs:60000});
 const envelope=authority.issue({...scope,sourceRef:'crm:45',sourceType:'crm_record',value:'valid'});
 const expired=createContextEvidenceAuthority({secret,now:()=>Date.parse('2026-12-28T04:00:00Z'),maxAgeMs:60000});
 assert.equal(expired.verify(envelope,scope).valid,false);
 assert.equal(authority.verify({...envelope,signature:'00'},scope).valid,false);
});
test('issuer rejects missing secret, invalid scope and oversized context',()=>{
 assert.throws(()=>createContextEvidenceAuthority({secret:''}),/SECRET_REQUIRED/);
 const authority=createContextEvidenceAuthority({secret});
 assert.throws(()=>authority.issue({sourceRef:'x',sourceType:'test',value:'x'}),/SCOPE_REQUIRED/);
 assert.throws(()=>authority.issue({...scope,sourceRef:'x',sourceType:'test',value:'x'.repeat(40000)}),/TOO_LARGE/);
});
