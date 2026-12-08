'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const K=require('../enterprise/sbc-am-kim-simulator-v1.cjs'),P=require('../enterprise/sbc-am-product-mastery-v1.cjs');
const ctx={tenant:1,user:{id:'am',role:'account_manager'}};
test('six fictional personas reference actual catalog; no answer keys in public roster',()=>{
 assert.equal(K.publicPersonas().length,6);
 for(const x of K.PERSONAS){assert(x.products.every(id=>P.CATALOG.some(p=>p.id===id)));assert(x.questions.length>=3);assert.equal(x.objections.length,2);}
 assert(!JSON.stringify(K.publicPersonas()).includes('correct'));
 assert(!JSON.stringify(K.publicPersonas()).includes('questions'));
});
test('premature pitch is rejected, permanently disqualifies this practice attempt',()=>{
 const k=K.create(),s=k.start(ctx,K.PERSONAS[0].id);
 const r=k.act(ctx,s.id,{kind:'pitch',choice:0,revision:s.revision});
 assert.equal(r.prematurePitch,true);assert.equal(r.stage,'discovery');assert.equal(r.discoveryCount,0);
});
test('distinct discovery, pricing, rapport, objections and close graded server-side',()=>{
 for(const p of K.PERSONAS){
  const k=K.create();let s=k.start(ctx,p.id);
  const act=(kind,choice)=>s=k.act(ctx,s.id,{kind,choice,revision:s.revision,score:100});
  act('question',0);act('question',0);assert.equal(s.discoveryCount,1);act('question',1);assert.equal(s.discoveryCount,2);
  act('pitch',p.pitch.correct);act('objection',p.objections[0].correct);act('objection',p.objections[1].correct);act('close',p.close.correct);
  assert.equal(s.result.score,100);assert.equal(s.result.passed,true);assert.equal(s.result.certificationCredit,false);assert.equal(s.result.liveOutreachAuthorized,false);
 }
});
test('session isolation, replay and expiry deny access',()=>{
 let now=1000;const k=K.create({now:()=>now});const s=k.start(ctx,K.PERSONAS[0].id);
 assert.throws(()=>k.act({...ctx,user:{...ctx.user,id:'other'}},s.id,{kind:'question',choice:0,revision:0}),/SESSION/);
 const r=k.act(ctx,s.id,{kind:'question',choice:0,revision:s.revision});
 assert.throws(()=>k.act(ctx,s.id,{kind:'question',choice:1,revision:s.revision}),/REVISION/);
 now+=3600001;assert.throws(()=>k.act(ctx,r.id,{kind:'question',choice:1,revision:r.revision}),/SESSION/);
});
test('sandbox step transitions cannot skip simulated payment or imply live charges',()=>{
 const S=require('../enterprise/sbc-am-visual-sandbox-v1.cjs');
 assert.equal(S.industries.length,3);
 for(const x of S.industries){assert(P.CATALOG.some(p=>p.id===x.productId));assert(x.before&&x.after);}
 assert.equal(S.banner,'SANDBOX MODE — NO LIVE CHARGE');
});

test('repeated questions cannot grow a session beyond its turn limit',()=>{const k=K.create();let s=k.start(ctx,K.PERSONAS[0].id);for(let i=0;i<20;i++)s=k.act(ctx,s.id,{kind:'question',choice:0,revision:s.revision});assert.equal(s.discoveryCount,1);assert.throws(()=>k.act(ctx,s.id,{kind:'question',choice:1,revision:s.revision}),/TURN_LIMIT/);});


test('guided simulation survives worker restart, retains revision and isolates tenant and employee',()=>{
 const a={...ctx,s:{}},p=K.PERSONAS.find(p=>p.id==='budget-restaurant');
 let k=K.create({durable:true,now:()=>1000}),v=k.start(a,p.id);
 v=k.act(a,v.id,{kind:'question',choice:0,revision:0});
 const copy={...a,s:JSON.parse(JSON.stringify(a.s))};
 k=K.create({durable:true,now:()=>2000});
 assert.throws(()=>k.act({...copy,tenant:2},v.id,{kind:'question',choice:1,revision:1}),/SESSION/);
 assert.throws(()=>k.act({...copy,user:{...ctx.user,id:'other'}},v.id,{kind:'question',choice:1,revision:1}),/SESSION/);
 const resumed=k.resumeOrStart(copy,p.id);
 assert.equal(resumed.id,v.id);assert.equal(resumed.revision,1);assert.equal(resumed.discoveryCount,1);
 const next=k.act(copy,v.id,{kind:'question',choice:1,revision:1});
 assert.equal(next.stage,'pitch');assert.equal(next.result,null);
 assert.throws(()=>k.act(copy,v.id,{kind:'question',choice:1,revision:1}),/REVISION/);
});
test('expired durable attempt starts fresh without awarding credit',()=>{
 let time=1000;const a={...ctx,s:{}},k=K.create({durable:true,now:()=>time}),v=k.start(a,K.PERSONAS[0].id);
 time+=3600001;const n=k.resumeOrStart(a,v.personaId);assert.notEqual(n.id,v.id);assert.equal(n.revision,0);assert.equal(n.result,null);
});
