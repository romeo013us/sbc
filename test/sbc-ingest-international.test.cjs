'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const intake=require('../enterprise/v56131-lead-intake.js');
test('Unicode normalization retains distinct international companies and holds a malformed row with its source',()=>{
 const rows=['Cafe\u0301','Café','李氏维修','王氏维修','bad\uFFFDname',''].map(businessName=>({businessName,phone:'3055550100',email:'test@example.invalid',industry:'Service',city:'Miami'}));
 const {leads,counts}=intake.enrichRows(rows,{batchId:'fictional'});
 assert.equal(counts.duplicates,1);
 assert.deepEqual(leads.filter(r=>r.intakeDisposition==='CRM').map(r=>r.businessName),['Café','李氏维修','王氏维修']);
 assert.deepEqual(leads.filter(r=>r.intakeDisposition==='QUARANTINE').map(r=>[r.sourceRow,r.submittedFields.businessName]),[[5,'bad\uFFFDname'],[6,'']]);
 assert.equal(intake.mergeIntoCustomers([],leads.filter(r=>r.intakeDisposition==='QUARANTINE')).added,0);
});
