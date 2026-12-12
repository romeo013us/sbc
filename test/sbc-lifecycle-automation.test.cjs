'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {rules,createSweep}=require('../enterprise/sbc-lifecycle-automation.cjs');
const events=require('../enterprise/sbc-automation-events.cjs');
test('ten distinct lifecycle rules use registered internal handoff topics and fixed tenant sources',()=>{
 assert.equal(rules.length,10);assert.equal(new Set(rules.map(x=>x.type)).size,10);
 for(const r of rules){assert.match(r.type,/^lifecycle\./);assert.equal(events.envelope(7,r.type,'fixture_001').tenant,7);assert.match(r.condition,/tenant_id|updated_at|valid_until|price|due_date|lease_until/);assert(Object.isFrozen(r));}
});
test('bounded sweep rotates fairly across all ten rules and backpressure lowers work',async()=>{
 const selected=[],pool={};const sweep=createSweep({scan:async(p,t,g,rs,batch)=>{assert.equal(p,pool);assert.equal(t,7);selected.push([rs[0].type,batch]);return 1;}});
 for(let i=0;i<5;i++){const r=await sweep(pool,7,()=>true,{throttled:true});assert.equal(r.created,2);assert.equal(r.eligible,2);assert.equal(r.remaining,0);assert.equal(r.held,0);}
 assert.deepEqual(selected.map(x=>x[0]),rules.map(x=>x.type));assert(selected.every(x=>x[1]===1));
 const r=await sweep(pool,7,()=>true,{});assert.equal(r.eligible,5);assert(selected.slice(10).every(x=>x[1]===2));
});
test('one failing rule does not starve later rules and failures remain visible',async()=>{
 const seen=[];const sweep=createSweep({scan:async(p,t,g,rs)=>{seen.push(rs[0].type);if(seen.length===1)throw Error('secret SQL');return 1;}});
 const r=await sweep({},7,()=>true,{});assert.equal(r.created,4);assert.equal(r.held,1);assert.equal(r.eligible,5);assert.equal(seen.length,5);assert(!JSON.stringify(r).includes('secret'));
});
test('closed writer does not scan and loss of writer prevents subsequent rule execution',async()=>{
 let allowed=true,calls=0;const sweep=createSweep({scan:async()=>{calls++;allowed=false;return 1;}});
 await assert.rejects(sweep({},7,()=>false,{}),/WRITER_CLOSED/);assert.equal(calls,0);
 await assert.rejects(sweep({},7,()=>allowed,{}),/WRITER_CLOSED/);assert.equal(calls,1);
});
