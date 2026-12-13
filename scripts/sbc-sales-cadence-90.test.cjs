'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('../enterprise/sbc-call-routing-v1.cjs');
const S=require('../enterprise/integration/sbc-snapshot-tenants.cjs');
const first='2026-12-14T15:00:00Z',second='2026-12-15T15:00:00Z',third='2026-12-17T15:00:00Z';
const account=()=>({id:'a',tenantId:1,status:'Lead'});
const call=(id,at,outcome='No answer')=>({id,customerId:'a',tenantId:1,status:'completed',outcome,endedAt:at});
test('three distinct missed calls produce 24h then 48h cooldown and a retired nurture hold across restart',()=>{
 const c=account();R.routingUpdate(c,call('one',first),first);assert.equal(c.salesNextAttemptAt,'2026-12-15T15:00:00.000Z');
 R.routingUpdate(c,call('two',second,'Left voicemail'),second);assert.equal(c.salesNextAttemptAt,'2026-12-17T15:00:00.000Z');
 const restarted=account();S.restoreCallRouting({customers:[restarted],users:[]},S.captureCallRouting({customers:[c],users:[]}));
 R.routingUpdate(restarted,call('three',third),third);assert.equal(restarted.salesQueueState,'retired');assert.equal(restarted.salesCadenceState,'NURTURE');assert.equal(restarted.salesNextAttemptAt,'');assert.equal(R.eligibleForEnglish(restarted,[],1,new Date('2027-01-01')),false);
});
test('nonconsecutive replay, earlier event and missing id cannot create an extra strike',()=>{
 const c=account();R.routingUpdate(c,call('one',first),first);R.routingUpdate(c,call('two',second),second);const snapshot=structuredClone(c);
 for(const l of [call('one',first),call('older','2026-12-13T15:00:00Z'),call('',third)]){assert.equal(R.routingUpdate(c,l,third).changed,false);assert.deepEqual(c,snapshot);}
});
test('no missed-call retry can revive DNC, retired, or completed customer accounts',()=>{
 for(const patch of [{doNotContact:true},{salesQueueState:'retired'},{status:'Customer'}]){const c={...account(),...patch},before=structuredClone(c);assert.equal(R.routingUpdate(c,call('one',first),first).changed,false);assert.deepEqual(c,before);}
});
test('invalid persisted cadence history holds rather than scheduling another attempt',()=>{
 const c={...account(),salesCadenceAttemptIds:'not-json'};assert.equal(R.routingUpdate(c,call('one',first),first).changed,false);assert.equal(c.salesNextAttemptAt,undefined);
});
