'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLifecycleQueue } = require('../enterprise/super-sbc-lifecycle.cjs');
const asOf='2026-12-06T00:00:00.000Z';
const base={tenantId:'sbc',customerId:'c1',ownerId:'am1',status:'active',marketingAllowed:true,doNotContact:false,openSupportIssue:false,products:[],renewals:[],deliveredAt:'2026-11-01T00:00:00.000Z'};
const run=(rows)=>buildLifecycleQueue(rows,{tenantId:'sbc',asOf});
test('renewals are prioritized over repeat order recommendations',()=>{
 const out=run([{...base,products:['website'],renewals:[{id:'r1',status:'active',dueAt:'2026-12-12T00:00:00.000Z'}]}]);
 assert.deepEqual(out.map(x=>x.type),['renewal_review']); assert.equal(out[0].ownerId,'am1');
});
test('open support problems take precedence over sales opportunities',()=>{
 assert.equal(run([{...base,openSupportIssue:true,products:['website']}])[0].type,'support_recovery');
});
test('suppression and unknown marketing eligibility prevent marketing recommendations',()=>{
 assert.deepEqual(run([{...base,products:['website'],doNotContact:true}]),[]);
 assert.deepEqual(run([{...base,products:['website'],marketingAllowed:undefined}]),[]);
});
test('foreign tenant records and conflicting duplicate customers are rejected',()=>{
 assert.throws(()=>run([{...base,tenantId:'other'}]),/tenant/);
 assert.throws(()=>run([base,{...base,ownerId:'am2'}]),/duplicate/);
});
test('only delivered active customers qualify for complementary product review',()=>{
 assert.equal(run([{...base,products:['website']}])[0].type,'cross_sell_review');
 assert.deepEqual(run([{...base,products:['website'],deliveredAt:null}]),[]);
 assert.deepEqual(run([{...base,products:['website'],status:'lost'}]),[]);
});
test('identical evidence is deduplicated and stable task IDs prevent repeated queue entries',()=>{
 const out=run([{...base,products:['website']},{...base,products:['website']}]);
 assert.equal(out.length,1); assert.equal(out[0].key,run([{...base,products:['website']}])[0].key);
});
test('malformed renewal evidence is rejected instead of silently ignored',()=>{
 assert.throws(()=>run([{...base,renewals:[{id:'r1',status:'active',dueAt:'invalid'}]}]),/date/);
});
