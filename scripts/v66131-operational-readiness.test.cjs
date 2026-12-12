'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {evaluate}=require('./v66131-operational-readiness.cjs');
const names=['cc_health','cc_ready','cc_api','cc_checkout_ui','cc_workforce_ui','cc_lorna_ui','cc_diag_direct','cc_diag_alias','office_health','office_api','office_i18n','office_locale_ui','public_sbc','public_reseller','active_reseller','reseller_domains','reseller_cart'];
const sha='a'.repeat(40), other='b'.repeat(40);
function fixture(){return {observedAtUtc:'2026-11-24T15:00:00Z',forbiddenOperationsPerformed:0,providerCharges:0,checks:names.map(name=>({name,status:'VERIFIED',http:name.startsWith('cc_diag')?404:200,reason:name.startsWith('cc_diag')?'DIAGNOSTIC_ROUTE_CLOSED':'PUBLIC_GET_OK',...(name==='cc_health'||name==='office_health'?{sourceCommit:sha}:{}),...(name==='public_sbc'?{siteBuild:'release-1',checkoutMode:'signed'}:{})}))};}
const opts={now:'2026-11-24T15:05:00Z',expected:{cc:sha,office:sha,site:'release-1'}};
test('public green does not hide 403 reseller cart',()=>{const e=fixture();Object.assign(e.checks.at(-1),{status:'UNVERIFIED',http:403});const r=evaluate(e,opts);assert.equal(r.publicSurface,'BLOCKED');assert(r.blockers.includes('reseller_cart:UNVERIFIED'));});
test('missing, duplicate, stale and future evidence fail closed',()=>{for(const alter of [e=>e.checks.pop(),e=>e.checks.push(e.checks[0]),e=>e.observedAtUtc='2026-11-23T15:00:00Z',e=>e.observedAtUtc='2026-11-25T15:00:00Z']){const e=fixture();alter(e);assert.equal(evaluate(e,opts).publicSurface,'BLOCKED');}});
test('a public health response with wrong build cannot establish release identity',()=>{const e=fixture();e.checks[0].sourceCommit=other;assert.equal(evaluate(e,opts).releaseIdentity,'MISMATCH');});
test('expected identities must be supplied independently',()=>{assert.equal(evaluate(fixture(),{now:opts.now}).releaseIdentity,'UNVERIFIED');});
test('all public checks and exact identities still cannot certify authenticated commerce',()=>{const r=evaluate(fixture(),opts);assert.equal(r.publicSurface,'VERIFIED');assert.equal(r.releaseIdentity,'VERIFIED');assert.equal(r.commercialReadiness,'UNVERIFIED');assert.equal(r.productionCertified,false);});
test('non-read-only evidence and false green diagnostic are rejected',()=>{const e=fixture();e.providerCharges=1;e.checks.find(x=>x.name==='cc_diag_direct').http=200;assert.equal(evaluate(e,opts).publicSurface,'BLOCKED');});

test('same-second Python microsecond receipt stays fresh with a Date evaluation clock',()=>{
 const e=fixture();e.observedAtUtc='2026-11-24T19:05:27.054217+00:00';
 const r=evaluate(e,{...opts,now:new Date('2026-11-24T19:05:27.114Z')});
 assert(!r.blockers.includes('EVIDENCE_TIMESTAMP_INVALID_OR_STALE'));
 assert.equal(r.publicSurface,'VERIFIED');
});
test('millisecond age boundaries remain strict; invalid clock types fail closed',()=>{
 const e=fixture();e.observedAtUtc='2026-11-24T15:00:00.500Z';
 for(const [now,allowed] of [
  [new Date('2026-11-24T15:00:00.499Z'),false],
  [new Date('2026-11-24T15:00:00.500Z'),true],
  [new Date('2026-11-24T16:00:00.500Z'),true],
  [new Date('2026-11-24T16:00:00.501Z'),false],
  [new Date(NaN),false],[0,false],[null,false]
 ]){
  assert.equal(evaluate(e,{...opts,now}).blockers.includes('EVIDENCE_TIMESTAMP_INVALID_OR_STALE'),!allowed,String(now));
 }
});
test('fixing fresh timestamp never certifies a blocked reseller cart or commerce',()=>{
 const e=fixture();e.observedAtUtc='2026-11-24T19:05:27.054217+00:00';
 Object.assign(e.checks.at(-1),{status:'UNVERIFIED',http:403});
 const r=evaluate(e,{...opts,now:new Date('2026-11-24T19:05:27.114Z')});
 assert.deepEqual(r.blockers,['reseller_cart:UNVERIFIED']);
 assert.equal(r.publicSurface,'BLOCKED');assert.equal(r.commercialReadiness,'UNVERIFIED');assert.equal(r.productionCertified,false);
});


test('readiness breaks public blockers down across all four systems without granting private workflow certification',()=>{
 const e=fixture();Object.assign(e.checks.at(-1),{status:'UNVERIFIED',http:403});
 const r=evaluate(e,opts);
 assert.deepEqual(r.publicSystems,{commandCenter:'VERIFIED',officeBox:'VERIFIED',storefront:'VERIFIED',reseller:'BLOCKED'});
 assert.equal(r.productionCertified,false);
 assert.deepEqual(Object.keys(r.workstationAcceptance).sort(),['accountManagement','fulfillment','humanResources','leadResearch','owner']);
 assert(Object.values(r.workstationAcceptance).every(x=>x==='UNVERIFIED'));
 assert.equal(r.publicSurface,'BLOCKED');
});
test('global stale or unsafe public evidence cannot verify any individual system',()=>{
 for(const mutate of [e=>e.observedAtUtc='2026-11-20T00:00:00Z',e=>e.providerCharges=1]){
  const e=fixture();mutate(e);const r=evaluate(e,opts);
  assert(Object.values(r.publicSystems).every(x=>x==='BLOCKED'));
  assert.equal(r.productionCertified,false);
 }
});
test('a single missing Command Center check does not falsely block healthy Office Box evidence',()=>{
 const e=fixture();e.checks=e.checks.filter(x=>x.name!=='cc_workforce_ui');
 const r=evaluate(e,opts);assert.equal(r.publicSystems.commandCenter,'BLOCKED');assert.equal(r.publicSystems.officeBox,'VERIFIED');
 assert.equal(r.workstationAcceptance.accountManagement,'UNVERIFIED');
});


test('release summary separates all four public systems and all five private workstations',()=>{
 const {formatSummary}=require('./v66131-operational-readiness.cjs');
 const e=fixture();Object.assign(e.checks.at(-1),{status:'UNVERIFIED',http:403});
 const r=evaluate(e,opts),summary=formatSummary(r);
 for(const name of ['Command Center','Office Box','Storefront'])assert(summary.includes('| '+name+' | VERIFIED |'),name);
 assert(summary.includes('| Reseller | BLOCKED |'));
 for(const name of ['Owner','Account Management','Lead Research','Fulfillment','Human Resources'])assert(summary.includes('| '+name+' | UNVERIFIED |'),name);
 assert(summary.includes('Production certified: **NO**'));
 assert(summary.includes('reseller_cart:UNVERIFIED'));
 assert(summary.includes('Commercial readiness: **UNVERIFIED**'));
 const clean=formatSummary(evaluate(fixture(),opts));
 assert(clean.includes('Production certified: **NO**'));
 assert(clean.includes('No public smoke blockers recorded.'));
});
