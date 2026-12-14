'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {latestSlot, publicationGate}=require('../sbc-social-command-policy-v1.cjs');
const ready={incrementalCost:0,state:'NOT_SUBMITTED',owner:'native',legacyStopped:true,zeroCostVerified:true,providerAuthorized:true,historyFresh:true,historyComplete:true,confirmedMissing:true,atomicClaim:true,assetApproved:true};
test('Miami latest elapsed slot only, including previous day and DST',()=>{
 assert.equal(latestSlot('2026-12-14T23:12:00Z'),'2026-12-14/17:39');
 assert.equal(latestSlot('2026-12-14T05:10:00Z'),'2026-12-13/21:39');
 assert.equal(latestSlot('2026-07-14T17:39:00Z'),'2026-07-14/13:39');
});
test('default is blocked, every prerequisite must be true',()=>{
 assert.equal(publicationGate({}).allowed,false);
 for(const key of Object.keys(ready)) assert.equal(publicationGate({...ready,[key]:undefined}).allowed,false,key);
 assert.equal(publicationGate(ready).allowed,true);
});
test('accepted, processing and ambiguous submissions cannot retry',()=>{
 for(const state of ['ACCEPTED','PROCESSING','LIVE','UNKNOWN','SUBMITTING']) assert.equal(publicationGate({...ready,state}).allowed,false,state);
 assert.equal(publicationGate({...ready,receiptId:'prior'}).allowed,false);
});
test('unknown or positive incremental cost is blocked',()=>{
 for(const incrementalCost of [undefined,null,1,-1,'0',NaN]) assert.equal(publicationGate({...ready,incrementalCost}).allowed,false);
});
