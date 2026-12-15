'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const E=require('../enterprise/v56131-public-lead-enrichment');
const R=require('../enterprise/sbc-revenue-opportunity-v1.cjs');
const now=Date.parse('2026-12-12T20:00:00Z');
const lead=()=>({id:'lead1',tenantId:1,website:'',email:'owner@example.com',phone:'+13055550123',status:'Lead'});
function evidence(c,extra={}){return {source:'SBC_PUBLIC_WEB_ENRICHMENT_V56.13.1',checkedAt:new Date(now).toISOString(),inputBinding:R.binding(c),website:'',status:'SKIPPED',reachable:false,mail:{status:'MX_PRESENT',mailboxVerified:false},timezone:{hint:'America/New_York',verified:false,usableForCalling:false},signals:{},...extra};}
test('missing website record creates an internal research opportunity, not verified intent or contact permission',()=>{
 const c=lead(),r=R.score(c,evidence(c),now);assert.equal(r.tier,'RESEARCH_PRIORITY');assert.ok(r.reasons.includes('WEBSITE_RECORD_MISSING'));assert.ok(r.reasons.includes('MAIL_DOMAIN_ROUTES'));assert.equal(r.callingAuthorized,false);assert.equal(r.timezoneVerified,false);assert.equal(r.previewAuthorized,false);
});
test('failed DNS, redirect and unsafe URLs are not proof of a broken website or SSL',()=>{
 const c={...lead(),website:'https://example.com'};
 for(const status of ['UNREACHABLE','REDIRECT_REVIEW','UNSAFE_URL','DNS_ADDRESS_HELD']){const r=R.score(c,evidence(c,{website:c.website,status}),now);assert.equal(r.tier,'RESEARCH_REVIEW');assert.ok(!r.reasons.includes('WEBSITE_RECORD_MISSING'));assert.ok(!r.reasons.includes('BROKEN_SSL'));assert.equal(r.callingAuthorized,false);}
});
test('a stale or changed contact snapshot cannot produce a priority opportunity',()=>{
 const c=lead(),e=evidence(c);assert.equal(R.score(c,e,now+8*86400000).tier,'EVIDENCE_HELD');assert.equal(R.score({...c,email:'changed@example.com'},e,now).tier,'EVIDENCE_HELD');assert.equal(R.score({...c,tenantId:2},e,now).tier,'EVIDENCE_HELD');
});
test('DNC and terminal accounts stay suppressed regardless of score',()=>{
 for(const changes of [{doNotCall:true},{doNotContact:true},{optedOut:true},{salesQueueState:'retired'},{status:'Customer'}]){const c={...lead(),...changes};assert.equal(R.score(c,evidence(c),now).tier,'SUPPRESSED');}
});
test('enrichment integrates opportunity into existing detail and leaves routing state unchanged',async()=>{
 const c={...lead(),salesQueueState:'retry',salesNextAttemptAt:'2026-12-14T10:00:00Z'};
 await E.enrichCustomer(c,{resolveMx:async()=>[{priority:10,exchange:'mx.example.com'}]});
 assert.equal(c.leadIntelligence.enrichment.opportunity.tier,'RESEARCH_PRIORITY');assert.equal(c.salesQueueState,'retry');assert.equal(c.salesNextAttemptAt,'2026-12-14T10:00:00Z');assert.equal(c.callingAuthorized,undefined);
});
test('a verified HTTP response without a booking signal is not a claim of no booking service',()=>{
 const c={...lead(),website:'https://example.com'};
 const r=R.score(c,evidence(c,{status:'VERIFIED',website:c.website,reachable:true,httpStatus:200,signals:{hasBookingPath:false}}),now);
 assert.ok(r.reasons.includes('BOOKING_SIGNAL_NOT_FOUND'));assert.equal(r.callingAuthorized,false);assert.equal(r.previewAuthorized,false);
});

test('contact changes during a probe cannot attach or persist stale enrichment',async()=>{
 const c=lead();await assert.rejects(E.enrichCustomer(c,{resolveMx:async()=>{c.email='updated@example.com';return [{priority:10,exchange:'mx.example.com'}];}}),/ENRICHMENT_INPUT_CHANGED/);assert.equal(c.leadIntelligence,undefined);
});

test('ranking is tenant scoped, bounded, deterministic and rechecks suppression',()=>{
 const attach=(c,extra)=>({...c,leadIntelligence:{enrichment:evidence(c,extra)}});
 const first=attach({...lead(),id:'a'}),second=attach({...lead(),id:'b'}),foreign=attach({...lead(),id:'c',tenantId:2}),blocked=attach({...lead(),id:'d',doNotCall:true});
 const before=JSON.stringify([second,first,foreign,blocked]);const r=R.rank([second,first,foreign,blocked],1,{limit:1,now});assert.deepEqual(r.items.map(x=>x.leadId),['a']);assert.equal(r.eligible,2);assert.equal(r.dispatchAuthorized,false);assert.equal(JSON.stringify([second,first,foreign,blocked]),before);assert.throws(()=>R.rank([],0));
});


test('ranking holds ambiguous duplicate account identities instead of displaying two opportunities or selecting one copy',()=>{
 const attach=c=>({...c,leadIntelligence:{enrichment:evidence(c)}});
 const a=attach({...lead(),id:'a'}),b=attach({...lead(),id:'b'}),suppressed=attach({...a,doNotContact:true});
 const r=R.rank([a,b,suppressed],1,{limit:10,now});
 assert.deepEqual(r.items.map(x=>x.leadId),['b']);
 assert.equal(r.eligible,1);assert.equal(r.identityHolds,2);
 assert.equal(r.dispatchAuthorized,false);
});
test('test records, active phone holds and contradictory tenant evidence cannot rank as sales research',()=>{
 for(const changes of [{test:true},{isTestRecord:true},{status:'Bad Number'},{status:'Wrong Number'},{status:'Opt-out'},{status:'Suppressed'},{leadIntelligence:{phoneRecovery:{state:'HOLD'}}}]){
  const c={...lead(),...changes};assert.equal(R.score(c,evidence(c),now).tier,'SUPPRESSED',JSON.stringify(changes));
 }
 const c={...lead(),tenant_id:2};assert.equal(R.score(c,evidence(c),now).tier,'EVIDENCE_HELD');
 const x={...c,leadIntelligence:{enrichment:evidence(c)}};
 assert.equal(R.rank([x],1,{now}).eligible,0);
});
