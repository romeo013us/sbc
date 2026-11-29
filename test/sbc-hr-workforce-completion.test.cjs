'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),P=require('../enterprise/v66149-hr-workstation-policy.cjs');
test('HR policy exposes actual recorded cycles, not a blanket biweekly assumption',()=>{
 const model=P.overview({tenantId:1,users:[{id:'standard',name:'Standard',role:'account_manager',tenantId:1},{id:'legacy',name:'Legacy',role:'lead_researcher',tenantId:1},{id:'foreign',name:'Foreign',role:'account_manager',tenantId:2}],v9:{compensation:{standard:{payPeriod:'Biweekly',payRate:5},legacy:{payPeriod:'Weekly',payRate:4},foreign:{payPeriod:'Monthly'}}},actor:{role:'hr_manager'}});
 assert.equal(model.policy.accountManagerProposedPayCycle,'Biweekly');assert.equal(model.policy.signedTermsOverride,true);
 assert.equal(model.people.find(p=>p.id==='standard').payPeriod,'Biweekly');assert.equal(model.people.find(p=>p.id==='legacy').payPeriod,'Weekly');
 assert.equal(model.policy.automaticPersonnelAction,false);assert.equal(model.policy.earnedPayUnaffected,true);
 assert(!model.people.some(p=>p.id==='foreign'));assert(!model.policy.automaticTransfer);
});
test('duplicate or overlapping pay drafts cannot be submitted for the same tenant worker',()=>{
 const d={tenantId:1,workerId:'m1',periodStart:'2026-11-01',periodEnd:'2026-11-14',status:'Pending Owner Review'};
 const proposal={...d,periodStart:'2026-11-14',periodEnd:'2026-11-27'};
 assert.equal(P.overlapsDraft([d],proposal),true);
 assert.equal(P.overlapsDraft([{...d,status:'Owner Approved - Manual Transfer Required'}],proposal),true);
 assert.equal(P.overlapsDraft([{...d,status:'Owner Rejected'}],proposal),false);
 assert.equal(P.overlapsDraft([{...d,tenantId:2}],proposal),false);
 assert.equal(P.overlapsDraft([{...d,workerId:'m2'}],proposal),false);
 assert.equal(P.overlapsDraft([d],{...proposal,periodStart:'2026-11-15'}),false);
});
