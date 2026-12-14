'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {publicationKey,createLedger,SCHEMA}=require('../sbc-social-command-ledger-v1.cjs');
const {campaignPlan}=require('../sbc-social-command-campaign-v1.cjs');
const slot='2026-12-14/17:39', account='1473280249199334';
test('one immutable publication identity per account and slot',()=>{
 assert.deepEqual(publicationKey(slot,'facebook',account),[slot,'facebook',account]);
 assert.throws(()=>publicationKey(slot,'facebook','wrong'));
 assert.throws(()=>publicationKey('2026-12-14/18:39','facebook',account));
 assert.throws(()=>publicationKey('2026-02-30/17:39','facebook',account));
 assert.match(SCHEMA,/PRIMARY KEY\s*\(slot_key, channel, account_id\)/i);
});
test('claim never overwrites a prior reservation or receipt',async()=>{
 const entries=new Set();
 const db={execute:async(sql,args)=>{
   assert.match(sql,/^INSERT INTO /);
   const k=JSON.stringify(args.slice(0,3));
   if(entries.has(k))throw Object.assign(new Error('duplicate'),{code:'ER_DUP_ENTRY'});
   entries.add(k);return [{affectedRows:1}];
 }};
 const ledger=createLedger(db);
 const a=await ledger.claim(slot,'facebook',account);
 const b=await ledger.claim(slot,'facebook',account);
 assert.equal(a.claimed,true);assert.equal(b.claimed,false);
});
test('uncertain submission can never be recorded as live without receipt',async()=>{
 const ledger=createLedger({execute:async()=>{throw Error('must not write')}});
 await assert.rejects(ledger.settle(slot,'facebook',account,'x','LIVE',''));
 await assert.rejects(ledger.settle(slot,'facebook',account,'x','NOT_SUBMITTED',''));
});
test('only latest scheduled slot gets campaign plan; IG requires approved visual',()=>{
 const p=campaignPlan({now:'2026-12-14T23:12:00Z',destinationVerified:true});
 assert.equal(p.slot,slot);assert.equal(p.campaign,'officebox_founding20');
 assert.equal(p.channels.instagram.ready,false);
 assert.equal(p.channels.facebook.ready,true);
 assert.match(p.channels.facebook.url,/utm_campaign=officebox_founding20/);
 assert.equal(campaignPlan({now:'2026-12-14T23:12:00Z'}).channels.facebook.ready,false);
});
