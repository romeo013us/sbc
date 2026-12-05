'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {publicationSlots,planInventory,resolvePublicationSlot}=require('../enterprise/sbc-creative-four-hour-plan.cjs');
const now=Date.parse('2026-12-05T15:20:00Z');
test('six daily slots per platform, 168 distinct future assignments',()=>{
 const slots=publicationSlots('2026-12-05');assert.equal(slots.length,24);assert.deepEqual([...new Set(slots.map(s=>s.slot))],['01','05','09','13','17','21']);
 const p=planInventory(now,[]);assert.equal(p.slots.length,168);assert.equal(new Set(p.slots.map(s=>s.key)).size,168);assert.ok(p.slots.every(s=>Date.parse(s.at)>now));for(const platform of ['facebook','instagram','linkedin','google'])assert.equal(p.slots.filter(s=>s.platform===platform).length,42);
});
test('legacy twice daily assets do not count toward future coverage',()=>{
 const p=planInventory(now,[{slot_key:'2026-12-05T22:00 America/New_York',state:'APPROVED'}]);assert.equal(p.approved,0);assert.equal(p.missing.length,168);
 const row=p.slots[0];const q=planInventory(now,[{slot_key:row.key,state:'APPROVED'}]);assert.equal(q.approved,1);assert.equal(q.missing.length,167);
});
test('claims are specific to channel and slot',()=>{
 const a=resolvePublicationSlot('2026-12-05','instagram','09'),b=resolvePublicationSlot('2026-12-05','facebook','09');assert.notEqual(a.key,b.key);assert.equal(a.at,b.at);assert.equal(resolvePublicationSlot('2026-12-05','instagram','AM'),undefined);assert.equal(resolvePublicationSlot('2026-12-05','other','09'),undefined);
});
