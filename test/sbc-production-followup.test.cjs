'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../enterprise/sbc-production-followup.cjs');
const task={id:'production1',tenantId:1,customerId:'c1',production:{orderId:'order1',phase:'DELIVERY_RECORDED'}};
const owner={id:'owner1',role:'owner',tenantId:1,active:true},am={id:'am1',role:'account_manager',tenantId:1,active:true};
const at='2026-11-29T15:00:00Z';
test('delivery handoff is deterministic, owner fallback is safe, and assignment does not confer contact permission',()=>{
 const x=F.plan({task,owner,manager:am,now:at});
 assert.equal(x.assignedTo,'am1');assert.equal(x.customerId,'c1');assert.equal(x.status,'Open');assert.equal(x.dueAt,'2026-12-01T15:00:00.000Z');assert.equal(x.productionFollowUp.orderId,'order1');
 assert.equal(x.productionFollowUp.contactAuthorized,false);
 assert.equal(x.id,F.plan({task:{...task,id:'other-production'},owner,manager:am,now:at}).id);
 assert.equal(F.plan({task,owner,manager:{...am,tenantId:2},now:at}).assignedTo,'owner1');
 assert.equal(F.plan({task,owner,manager:null,now:at}).assignedTo,'owner1');
 assert.equal(F.plan({task,owner,manager:{...am,active:false},now:at}).assignedTo,'owner1');
 assert.equal(F.plan({task:{...task,customerId:''},owner,manager:am,now:at}),null);
});
test('only authoritative assigned accounts can display the internal follow-up and no contact authorization is exposed',()=>{
 const x=F.plan({task,owner,manager:am,now:at});
 assert.equal(F.forAccount([x],1,'c1','am1').length,1);
 assert.equal(F.forAccount([x],2,'c1','am1').length,0);
 assert.equal(F.forAccount([x],1,'c2','am1').length,0);
 assert.equal(F.forAccount([x],1,'c1','other').length,0);
 assert.equal(F.forAccount([{...x,status:'Completed'}],1,'c1','am1').length,0);
 assert.equal(F.forAccount([x],1,'c1','am1')[0].contactAuthorized,false);
});
