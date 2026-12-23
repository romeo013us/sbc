'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {replenishmentPlan,portfolioSupply}=require('../routes/account-portfolios-v1.cjs');
const now=Date.parse('2026-12-14T18:00:00Z');
function fixture(n=50,stock=2500){
 const users=Array.from({length:n},(_,i)=>({id:'m'+String(i).padStart(2,'0'),tenantId:1,role:'account_manager',active:true}));
 const customers=Array.from({length:stock+n*5},(_,i)=>({id:'c'+String(i).padStart(5,'0'),tenantId:1,assignedTo:i<n*5?users[Math.floor(i/5)].id:'',status:'Lead',phone:'+1305555'+String(i%10000).padStart(4,'0'),preferredContactLanguage:'en',verificationStatus:'Verified'}));
 const rows=customers.map(c=>({id:c.id,tenant_id:1,assigned_to:c.assignedTo,status:c.status,phone:c.phone,account_notes_json:'[]'}));
 return {rows,customers,users,callLogs:[],tenantId:1,now};
}
test('50 managers share one inventory count with bounded read-side work',()=>{const a=fixture(),r=portfolioSupply(a);assert.equal(r.plans.length,50);assert.equal(r.eligibleUnassigned,2500);assert(r.plans.every(p=>p.usable===5&&p.capacity===null));assert.equal(r.readOnly,true);assert.equal(r.assignmentAuthorized,false);});
test('batch summary agrees with original per-manager policy',()=>{const a=fixture(4,100);a.customers[0].doNotCall=true;a.customers[1].preferredContactLanguage='es';a.rows[2].account_notes_json=JSON.stringify([{source:'MANUAL_MANAGER_REPORTED',outcome:'NO_ANSWER',createdAt:new Date(now-60000).toISOString()}]);const r=portfolioSupply(a);for(const m of r.plans){const p=replenishmentPlan({...a,managerId:m.managerId});for(const k of ['usable','capacity','lowWater','target'])assert.equal(m[k],p[k]);}});
test('restricted, mismatched, same-day and future-followup stock never becomes eligible',()=>{const a=fixture(1,5);a.customers[5].doNotCall=true;a.customers[6].phone='+13055550001';a.rows[7].follow_up='2026-12-15';a.rows[8].account_notes_json=JSON.stringify([{outcome:'NO_ANSWER',createdAt:new Date(now-60000).toISOString()}]);a.customers[9].preferredContactLanguage='es';assert.equal(portfolioSupply(a).eligibleUnassigned,0);});
test('tenant mismatch, duplicate CRM row and oversized snapshot fail closed',()=>{const a=fixture(1,5);for(const rows of [[...a.rows,{...a.rows[0]}],[...a.rows,{...a.rows[0],id:'foreign',tenant_id:2}],fixture(1,5000).rows])assert.throws(()=>portfolioSupply({...a,rows}));});
test('foreign cache and conflicting tenant fields never count as stock',()=>{const a=fixture(1,2);a.customers[5].tenantId=2;a.customers[6].tenant_id=2;assert.equal(portfolioSupply(a).eligibleUnassigned,0);});
test('strict roster limit and portfolio capacity',()=>{assert.throws(()=>portfolioSupply(fixture(51,1)));const a=fixture(1,450);for(const c of a.customers)c.assignedTo='m00';for(const r of a.rows)r.assigned_to='m00';assert.equal(portfolioSupply(a).plans[0].capacity,null);});

test('shared census indexes unrelated call history rather than rescanning it for every lead',()=>{
 const a=fixture(4,100);let reads=0;
 a.callLogs=Array.from({length:1000},(_,i)=>({get customerId(){reads++;return 'unrelated'+i;},tenantId:1,status:'completed',outcome:'No answer',endedAt:new Date(now-60000).toISOString()}));
 a.callLogs.push({customerId:a.customers[20].id,tenantId:1,status:'completed',outcome:'No answer',endedAt:new Date(now-60000).toISOString()});
 const r=portfolioSupply(a);
 assert.equal(r.eligibleUnassigned,99);
 assert(reads<10000,'unrelated history must be indexed, not rescanned per lead');
});
test('shared census preserves provider retry and tenant routing decisions',()=>{
 const a=fixture(2,10);
 a.callLogs=[{customerId:a.customers[10].id,tenantId:1,status:'completed',outcome:'No answer',endedAt:new Date(now-60000).toISOString()},{customerId:a.customers[11].id,tenantId:2,status:'completed',outcome:'Do Not Call',endedAt:new Date(now-60000).toISOString()}];
 assert.equal(portfolioSupply(a).eligibleUnassigned,9);
});
