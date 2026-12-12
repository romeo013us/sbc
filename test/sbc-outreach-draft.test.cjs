const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildDraft}=require('../enterprise/sbc-outreach-draft.cjs');
const lead={tenantId:'t1',name:'Example Roofing',email:'info@example.com',verified:true,suppressed:false,priorContactCleared:true,source:'research record',question:'Would a project gallery and quote form be useful?',kind:'launch'};
const config={tenantId:'t1',from:'info@sbcmia.com',senderVerified:true,postalAddress:'Verified business postal address',postalAddressVerified:true};
test('draft is scoped, short and contains one question and opt out',()=>{const d=buildDraft(lead,config);assert.equal(d.status,'draft');assert.equal(d.to,lead.email);assert.equal(d.body.match(/\?/g).length,1);assert.match(d.body,/reply STOP/);assert.match(d.body,/\$199/);});
test('fails closed for unknown verification, suppression or contact history',()=>{for(const field of ['verified','suppressed','priorContactCleared'])assert.throws(()=>buildDraft({...lead,[field]:undefined},config));assert.throws(()=>buildDraft({...lead,suppressed:true},config));});
test('blocks cross-tenant leads, unverified sender/address, and malformed CTA',()=>{assert.throws(()=>buildDraft({...lead,tenantId:'t2'},config));assert.throws(()=>buildDraft(lead,{...config,senderVerified:false}));assert.throws(()=>buildDraft(lead,{...config,postalAddressVerified:false}));assert.throws(()=>buildDraft({...lead,question:'Want a site? Can we call?'},config));});
