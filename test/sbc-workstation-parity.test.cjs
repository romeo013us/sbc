'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const audit=require('../enterprise/sbc-workstation-parity.cjs');
const row=(id,phone='')=>({id,phone,tenant_id:1,assigned_to:'jm'});
const cache=(id,phone='',extra={})=>({id,phone,tenantId:1,assignedTo:'jm',...extra});
const run=(rows,customers)=>audit({rows,customers,tenantId:1,managerId:'jm'});
test('owner phone present but SQL empty is a discrepancy, not a research task',()=>{
 const result=run([row('a')],[cache('a','3055550101')]);
 assert.equal(result.accounts[0].status,'SQL_PHONE_MISSING');assert.equal(result.counts.SQL_PHONE_MISSING,1);
 assert.equal(result.readOnly,true);assert.equal(result.callingAuthorized,false);
 assert.ok(!JSON.stringify(result).includes('3055550101'));
});
test('matching normalized values, genuine blanks, and conflicting values are distinct',()=>{
 const result=run([row('a','3055550101'),row('b'),row('c','3055550102')],[cache('a','+1 (305) 555-0101'),cache('b'),cache('c','3055550103')]);
 assert.deepEqual(result.accounts.map(x=>x.status),['MATCH','BOTH_EMPTY','PHONE_CONFLICT']);
});
test('missing cache, invalid numbers, duplicate cache and wrong assignment are not treated as genuine blanks',()=>{
 const result=run([row('a'),row('b','123'),row('c'),row('d')],[cache('b'),cache('c'),cache('c'),cache('d','3055550101',{assignedTo:'other'})]);
 assert.deepEqual(result.accounts.map(x=>x.status),['CACHE_UNAVAILABLE','SQL_PHONE_INVALID','CACHE_AMBIGUOUS','ASSIGNMENT_MISMATCH']);
});
test('foreign tenant data never supplies a phone and invalid SQL scope fails closed',()=>{
 assert.equal(run([row('a')],[cache('a','3055550101',{tenantId:2})]).accounts[0].status,'CACHE_UNAVAILABLE');
 assert.throws(()=>run([{...row('a'),tenant_id:2}],[]),/PARITY_SCOPE/);
 assert.throws(()=>run([{...row('a'),assigned_to:'other'}],[]),/PARITY_SCOPE/);
});

test('entire assigned portfolio with missing SQL phones escalates a possible system incident, not mass research',()=>{
 const rows=Array.from({length:25},(_,i)=>row('lead'+i));
 const data=run(rows,rows.map(r=>cache(r.id,'3055550101')));
 assert.equal(data.health.status,'OWNER_RECONCILIATION_REQUIRED');
 assert.equal(data.health.allPhonesUnavailable,true);
 assert.equal(data.health.phoneFieldsMissingOrInvalid,25);
 assert.equal(data.health.ownerReviewCount,25);
 assert.equal(data.health.researchCandidates,0);
});
test('matching records with isolated genuinely blank phones can be reviewed for research',()=>{
 const data=run([row('a','3055550101'),row('b')],[cache('a','3055550101'),cache('b')]);
 assert.equal(data.health.status,'CONTACT_REVIEW_REQUIRED');
 assert.equal(data.health.researchCandidates,1);
 assert.equal(data.health.ownerReviewCount,0);
});

test('parity accepts a complete portfolio above the former 500-account ceiling',()=>{const rows=Array.from({length:501},(_,i)=>row('lead'+i));const data=run(rows,rows.map(r=>cache(r.id)));assert.equal(data.total,501);assert.equal(data.potentiallyTruncated,false);});
