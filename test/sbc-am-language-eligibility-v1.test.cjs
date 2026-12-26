'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {queueEvidence}=require('../routes/account-portfolios-v1.cjs');

const now=Date.parse('2026-12-25T17:00:00-05:00');
function fixture(language,extra={}){
 const row={id:'language-fixture',tenant_id:5,assigned_to:'',status:'Lead',phone:'2025550101',follow_up:null,account_notes_json:'[]'};
 const customer={id:row.id,tenantId:5,assignedTo:'',status:'Lead',phone:row.phone,verificationStatus:'Verified',preferredContactLanguage:language,...extra};
 return {row,customer};
}

test('AM call eligibility does not block blank or non-Spanish language values',()=>{
 for(const language of ['', 'unknown', 'en', 'fr', 'pt', 'ht']){
  const {row,customer}=fixture(language);
  const result=queueEvidence(row,customer,[],5,now);
  assert.equal(result.eligible,true,JSON.stringify({language,result}));
 }
});

test('AM call eligibility ignores pending language research when language is blank or non-Spanish',()=>{
 for(const language of ['', 'unknown', 'fr']){
  const {row,customer}=fixture(language,{salesLanguageReviewPending:true});
  const result=queueEvidence(row,customer,[],5,now);
  assert.equal(result.eligible,true,JSON.stringify({language,result}));
 }
});

test('confirmed Spanish and Spanish callback queue remain excluded from the English AM queue',()=>{
 const spanish=fixture('es');
 assert.deepEqual(queueEvidence(spanish.row,spanish.customer,[],5,now),{eligible:false,reason:'ROUTING_HOLD'});
 const callback=fixture('',{salesQueueState:'spanish_callback'});
 assert.deepEqual(queueEvidence(callback.row,callback.customer,[],5,now),{eligible:false,reason:'ROUTING_HOLD'});
});

test('DNC and invalid phone protections remain in force regardless of language',()=>{
 const dnc=fixture('');
 assert.equal(queueEvidence(dnc.row,{...dnc.customer,doNotCall:true},[],5,now).reason,'CONTACT_RESTRICTED');
 const invalid=fixture('fr');
 assert.equal(queueEvidence({...invalid.row,phone:'123'},invalid.customer,[],5,now).reason,'PHONE_RESEARCH_REQUIRED');
});

test('Spanish language variants remain excluded from the English AM queue',()=>{
 for(const language of ['es-MX','es_ES','Spanish','Spanish-MX','español','espanol']){
  const {row,customer}=fixture(language);
  const result=queueEvidence(row,customer,[],5,now);
  assert.deepEqual(result,{eligible:false,reason:'ROUTING_HOLD'},language);
 }
});
