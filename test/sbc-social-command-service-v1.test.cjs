'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compileDrafts,createSocialCommandService}=require('../sbc-social-command-service-v1.cjs');
const now=Date.parse('2026-12-14T23:30:00Z');
const contentEvidence={destination:{url:'https://sbcmia.com/office-box.php',verified:true,taggedLinksVerified:true,verifiedAt:now},mediaHistoryComplete:true,assets:[],usage:[]};
test('draft compilation uses verified destination and refuses unapproved Instagram media',()=>{
 const p=compileDrafts({now,content:contentEvidence});
 assert.equal(p.channels.facebook.ready,true);assert.equal(p.channels.instagram.ready,false);
 assert.equal(p.campaign,'officebox_founding20');assert.match(p.channels.facebook.caption,/personalized demonstration/i);
 const stale=compileDrafts({now,content:{...contentEvidence,destination:{...contentEvidence.destination,verifiedAt:now-86400001}}});
 assert.equal(stale.channels.facebook.ready,false);
});
test('no authority, no lock, no live writes; dry run is independent of database',async()=>{
 const service=createSocialCommandService({now:()=>now,loadContent:async()=>contentEvidence,pool:{getConnection:async()=>assert.fail('no database')},loadAuthority:async()=>({})});
 assert.equal((await service.run()).status,'DRY_RUN');
 assert.equal((await service.run({execute:true})).status,'BLOCKED');
});
test('expired activation approval cannot acquire a database lock',async()=>{
 const service=createSocialCommandService({now:()=>now,loadContent:async()=>contentEvidence,loadAuthority:async()=>({validUntil:now}),pool:{getConnection:async()=>assert.fail('no database')}});
 assert.equal((await service.run({execute:true})).status,'BLOCKED');
});
