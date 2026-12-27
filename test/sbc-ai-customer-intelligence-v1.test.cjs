'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const research=require('../enterprise/sbc-ai-customer-intelligence-v1.cjs');

test('research execution is disabled by default and performs no provider work',()=>{
 const adapter=research.createResearchAdapter();
 assert.equal(adapter.enabled,false);
 assert.equal(adapter.execute,undefined);
});
test('does not enable research providers from configuration flags without an owner execution gate',()=>{
 const adapter=research.createResearchAdapter({enabled:true,approved:true,executionGate:async()=>({enabled:true,approved:true}),provider:{search:async()=>({observations:[]})}});
 assert.equal(adapter.enabled,false);assert.equal(adapter.execute,undefined);
});
test('normalizes a business identity without inventing missing fields',()=>{
 const result=research.normalizeProspect({businessName:'  Miami Tile Co. ',location:'Miami, FL'});
 assert.equal(result.businessName,'Miami Tile Co.');
 assert.equal(result.location,'Miami, FL');
 assert.equal(result.website,null);
});
test('rejects missing business identity',()=>{
 assert.throws(()=>research.normalizeProspect({location:'Miami'}),/businessName is required/);
});
test('accepts only valid public http(s) source URLs',()=>{
 const brief=research.buildResearchBrief({prospect:{businessName:'Miami Tile'},observations:[{claim:'Has website',url:'javascript:alert(1)',observedAt:'2026-12-27T12:00:00Z',sourceType:'website',identityMatch:'high'}]});
 assert.equal(brief.verifiedFacts.length,0);
 assert.equal(brief.excludedObservations[0].reason,'invalid_source_url');
});
test('does not turn an unverified or weak identity match into a business fact',()=>{
 const brief=research.buildResearchBrief({prospect:{businessName:'Miami Tile'},observations:[{claim:'Offers tile installation',url:'https://example.com/about',observedAt:'2026-12-27T12:00:00Z',sourceType:'website',identityMatch:'low'}]});
 assert.equal(brief.verifiedFacts.length,0);
 assert.equal(brief.excludedObservations.length,1);
});
test('keeps verified observations traceable to URL and timestamp',()=>{
 const brief=research.buildResearchBrief({prospect:{businessName:'Miami Tile'},observations:[{claim:'Lists tile installation services',url:'https://miamitile.example/services',observedAt:'2026-12-27T12:00:00Z',sourceType:'website',identityMatch:'high',confidence:0.96}]});
 assert.equal(brief.verifiedFacts.length,1);
 assert.equal(brief.verifiedFacts[0].sourceUrl,'https://miamitile.example/services');
 assert.equal(brief.verifiedFacts[0].observedAt,'2026-12-27T12:00:00.000Z');
});
test('never claims a website is missing when no website check evidence exists',()=>{
 const brief=research.buildResearchBrief({prospect:{businessName:'Miami Tile'}});
 assert.equal(brief.websiteStatus,'not_assessed');
});
test('records explicit website absence only when a documented search was performed',()=>{
 const brief=research.buildResearchBrief({prospect:{businessName:'Miami Tile'},websiteCheck:{performed:true,found:false,checkedAt:'2026-12-27T12:00:00Z',sourceUrl:'https://directory.example/search?q=Miami+Tile',identityMatch:'high'}});
 assert.equal(brief.websiteStatus,'not_found_in_checked_sources');
});
test('labels hypotheses separately and never presents them as verified facts',()=>{
 const brief=research.buildResearchBrief({prospect:{businessName:'Miami Tile'},hypotheses:[{statement:'A clearer quote request may help convert visitors',basis:'No visible quote CTA on reviewed homepage'}]});
 assert.equal(brief.hypotheses.length,1);
 assert.equal(brief.verifiedFacts.length,0);
 assert.equal(brief.hypotheses[0].evidenceStatus,'hypothesis_requires_confirmation');
});
test('detects conflicting claims instead of choosing one silently',()=>{
 const observations=[
 {claim:'Hours: 8am-5pm',claimKey:'business_hours',url:'https://a.example/hours',observedAt:'2026-12-27T12:00:00Z',sourceType:'directory',identityMatch:'high'},
 {claim:'Hours: 9am-6pm',claimKey:'business_hours',url:'https://b.example/hours',observedAt:'2026-12-27T12:00:00Z',sourceType:'directory',identityMatch:'high'}
 ];
 const brief=research.buildResearchBrief({prospect:{businessName:'Miami Tile'},observations});
 assert.equal(brief.conflicts.length,1);
 assert.equal(brief.verifiedFacts.length,0);
});
test('rejects future, malformed, or stale observations outside the configured freshness window',()=>{
 const brief=research.buildResearchBrief({prospect:{businessName:'Miami Tile'},now:'2026-12-27T12:00:00Z',freshnessDays:30,observations:[{claim:'Still open',url:'https://miamitile.example',observedAt:'2026-10-01T12:00:00Z',sourceType:'website',identityMatch:'high'}]});
 assert.equal(brief.verifiedFacts.length,0);
 assert.equal(brief.excludedObservations[0].reason,'stale');
});
test('prepares relevant discovery questions and SBC fit candidates without claiming recommendation certainty',()=>{
 const brief=research.buildResearchBrief({prospect:{businessName:'Miami Tile',industry:'construction'},observations:[{claim:'Lists phone number',url:'https://miamitile.example/contact',observedAt:'2026-12-27T12:00:00Z',sourceType:'website',identityMatch:'high'}]});
 assert.ok(brief.discoveryQuestions.length>0);
 assert.ok(Array.isArray(brief.possibleSbcFit));
 assert.equal(brief.recommendationStatus,'requires_customer_discovery');
});
test('refuses to infer identity from name alone when an observation is marked ambiguous',()=>{
 const brief=research.buildResearchBrief({prospect:{businessName:'ABC Services',location:'Miami'},observations:[{claim:'Offers cleaning',url:'https://abc.example',observedAt:'2026-12-27T12:00:00Z',sourceType:'website',identityMatch:'ambiguous'}]});
 assert.equal(brief.verifiedFacts.length,0);
});

test('does not enable a provider without explicit approval and a research function',()=>{
 const adapter=research.createResearchAdapter({enabled:true,provider:{search:async()=>({observations:[]})}});
 assert.equal(adapter.enabled,false);
});
test('only invokes an explicitly approved provider adapter and normalizes its result',async()=>{
 const adapter=research.createResearchAdapter({enabled:true,approved:true,executionGate:async()=>({enabled:true,approved:true}),provider:{search:async()=>({observations:[{claim:'Lists tile services',url:'https://miamitile.example/services',observedAt:'2026-12-27T11:00:00Z',sourceType:'website',identityMatch:'high'}]})}});
 const result=await adapter.execute({prospect:{businessName:'Miami Tile'},now:'2026-12-27T12:00:00Z'});
 assert.equal(result.verifiedFacts.length,1);
});

test('sends only the minimum business research fields to the approved provider',async()=>{
 let received;
 const adapter=research.createResearchAdapter({enabled:true,approved:true,executionGate:async()=>({enabled:true,approved:true}),provider:{search:async input=>{received=input;return {observations:[]};}}});
 await adapter.execute({prospect:{businessName:'Miami Tile',location:'Miami',industry:'construction'},customerEmail:'private@example.com',contactPhone:'3055550100',now:'2026-12-27T12:00:00Z'});
 assert.deepEqual(Object.keys(received).sort(),['freshnessDays','now','prospect']);
 assert.equal(received.customerEmail,undefined);
 assert.equal(received.contactPhone,undefined);
});
test('caps the number of observations accepted from an approved provider',async()=>{
 const observations=Array.from({length:5},(_,i)=>({claim:'Fact '+i,url:'https://miamitile.example/'+i,observedAt:'2026-12-27T11:00:00Z',sourceType:'website',identityMatch:'high'}));
 const adapter=research.createResearchAdapter({enabled:true,approved:true,maxObservations:2,provider:{search:async()=>({observations})}});
 const brief=await adapter.execute({prospect:{businessName:'Miami Tile'},now:'2026-12-27T12:00:00Z'});
 assert.equal(brief.verifiedFacts.length,2);
});
test('fails closed when an approved provider search function is absent',()=>{
 const adapter=research.createResearchAdapter({enabled:true,approved:true,provider:{}});
 assert.equal(adapter.enabled,false);
 assert.equal(adapter.execute,undefined);
});


function ledgerStub({rejectReserve=false}={}){
 const calls=[];
 return {calls,async reserve(input){calls.push({type:'reserve',input});if(rejectReserve)throw Object.assign(Error('Weekly AI spend cap would be exceeded'),{code:'SBC_AI_BUDGET_EXCEEDED'});return{id:'reservation-1'};},async commitUsage(input){calls.push({type:'commit',input});return{status:'committed'};},async release(input){calls.push({type:'release',input});return{status:'released'};},async freezeReservation(input){calls.push({type:'freeze',input});return{status:'frozen'};}};
}
test('blocks a paid research provider when shared ledger refuses reservation',async()=>{
 let called=false;const spendLedger=ledgerStub({rejectReserve:true});
 const adapter=research.createResearchAdapter({enabled:true,approved:true,executionGate:async()=>({enabled:true,approved:true}),costType:'paid',estimatedMaxCostUsd:1,spendLedger,provider:{search:async()=>{called=true;return{observations:[]};}}});
 await assert.rejects(()=>adapter.execute({prospect:{businessName:'Miami Tile'},idempotencyKey:'research-1',now:'2026-12-27T12:00:00Z'}),{code:'SBC_AI_BUDGET_EXCEEDED'});
 assert.equal(called,false);
});
test('requires durable shared ledger and maximum charge before paid research',async()=>{
 const adapter=research.createResearchAdapter({enabled:true,approved:true,executionGate:async()=>({enabled:true,approved:true}),costType:'paid',estimatedMaxCostUsd:1,provider:{search:async()=>({observations:[]})}});
 await assert.rejects(()=>adapter.execute({prospect:{businessName:'Miami Tile'},idempotencyKey:'research-1'}),/persistent shared spend ledger/);
 const withLedger=research.createResearchAdapter({enabled:true,approved:true,executionGate:async()=>({enabled:true,approved:true}),costType:'paid',spendLedger:ledgerStub(),provider:{search:async()=>({observations:[]})}});
 await assert.rejects(()=>withLedger.execute({prospect:{businessName:'Miami Tile'},idempotencyKey:'research-1'}),/estimatedMaxCostUsd/);
});
test('reserves and reconciles paid research usage through shared ledger',async()=>{
 const spendLedger=ledgerStub();
 const adapter=research.createResearchAdapter({enabled:true,approved:true,executionGate:async()=>({enabled:true,approved:true}),costType:'paid',estimatedMaxCostUsd:0.25,spendLedger,provider:{search:async()=>({observations:[],costUsd:0.20,providerEventId:'event-1'})}});
 const brief=await adapter.execute({prospect:{businessName:'Miami Tile'},idempotencyKey:'research-1',now:'2026-12-27T12:00:00Z'});
 assert.equal(brief.providerUsage.actualCostUsd,0.20);
 assert.equal(brief.providerUsage.authorized,true);
 assert.deepEqual(spendLedger.calls.map(x=>x.type),['reserve','commit']);
 assert.equal(spendLedger.calls[0].input.maxChargeUsd,0.25);
 assert.equal(spendLedger.calls[1].input.actualCostUsd,0.20);
});
test('releases paid research reservation when provider call fails',async()=>{
 const spendLedger=ledgerStub();
 const adapter=research.createResearchAdapter({enabled:true,approved:true,executionGate:async()=>({enabled:true,approved:true}),costType:'paid',estimatedMaxCostUsd:0.25,spendLedger,provider:{search:async()=>{throw Object.assign(Error('provider unavailable'),{definitelyNotCharged:true});}}});
 await assert.rejects(()=>adapter.execute({prospect:{businessName:'Miami Tile'},idempotencyKey:'research-1'}),/provider unavailable/);
 assert.deepEqual(spendLedger.calls.map(x=>x.type),['reserve','release']);
});

test('freezes shared weekly spend after an ambiguous research provider outcome',async()=>{
 const spendLedger=ledgerStub();
 const adapter=research.createResearchAdapter({enabled:true,approved:true,executionGate:async()=>({enabled:true,approved:true}),costType:'paid',estimatedMaxCostUsd:0.25,spendLedger,provider:{search:async()=>{throw Error('connection lost after provider request');}}});
 await assert.rejects(()=>adapter.execute({prospect:{businessName:'Miami Tile'},idempotencyKey:'research-ambiguous'}),/connection lost/);
 assert.deepEqual(spendLedger.calls.map(x=>x.type),['reserve','freeze']);
});
