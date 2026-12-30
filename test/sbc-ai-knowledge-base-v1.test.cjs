'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createKnowledgeBase } = require('../enterprise/sbc-ai-knowledge-base-v1.cjs');

const base = {
  id: 'sbc-offer-starter-v1',
  domain: 'sbc-offers',
  claimKey: 'business-starter-price',
  content: 'Business Starter is listed at $199.',
  source: 'enterprise/sbc-website-checkout-offers.cjs',
  sourceType: 'internal-code',
  owner: 'SBC',
  verifiedAt: '2026-12-27T12:00:00.000Z',
  effectiveFrom: '2026-12-27T00:00:00.000Z',
  effectiveTo: null,
  confidence: 1,
  status: 'approved',
  reviewIntervalDays: 30,
  version: 1
};
const now = '2026-12-27T13:00:00.000Z';

test('retrieves approved, current facts with full provenance', () => {
  const kb = createKnowledgeBase({ facts: [base] });
  const result = kb.retrieve({ query: 'starter price', domain: 'sbc-offers', now });
  assert.equal(result.facts.length, 1);
  assert.equal(result.facts[0].id, base.id);
  assert.equal(result.facts[0].source, base.source);
  assert.equal(result.facts[0].version, 1);
});

test('uses the current time when retrieval omits an explicit timestamp', () => {
  const fact = { ...base, verifiedAt: new Date().toISOString() };
  const kb = createKnowledgeBase({ facts: [fact] });
  const result = kb.retrieve({ query: 'starter' });
  assert.equal(result.facts.length, 1);
  assert.equal(result.facts[0].id, fact.id);
});

test('does not retrieve pending or rejected facts', () => {
  const kb = createKnowledgeBase({ facts: [
    { ...base, id: 'pending', status: 'pending' },
    { ...base, id: 'rejected', status: 'rejected' }
  ] });
  assert.equal(kb.retrieve({ query: 'starter', now }).facts.length, 0);
});

test('excludes facts past their review interval', () => {
  const kb = createKnowledgeBase({ facts: [{ ...base, verifiedAt: '2026-01-01T00:00:00.000Z', reviewIntervalDays: 7 }] });
  assert.equal(kb.retrieve({ query: 'starter', now }).facts.length, 0);
});

test('excludes facts outside their effective date window', () => {
  const kb = createKnowledgeBase({ facts: [{ ...base, effectiveTo: '2026-12-26T23:59:59.000Z' }] });
  assert.equal(kb.retrieve({ query: 'starter', now }).facts.length, 0);
});

test('flags conflicting active claims and withholds both from retrieval', () => {
  const kb = createKnowledgeBase({ facts: [
    base,
    { ...base, id: 'conflict-v2', content: 'Business Starter is listed at $299.', version: 2 }
  ] });
  const result = kb.retrieve({ query: 'starter', now });
  assert.equal(result.facts.length, 0);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].claimKey, base.claimKey);
});

test('verifies a uniquely supported claim by exact claim key', () => {
  const kb = createKnowledgeBase({ facts: [base] });
  assert.equal(kb.verifyClaim({ claimKey: base.claimKey, now }).status, 'verified');
});

test('returns unsupported when there is no approved evidence', () => {
  const kb = createKnowledgeBase({ facts: [] });
  assert.equal(kb.verifyClaim({ claimKey: 'unknown', now }).status, 'unsupported');
});

test('returns conflict rather than selecting one version arbitrarily', () => {
  const kb = createKnowledgeBase({ facts: [
    base,
    { ...base, id: 'conflict-v2', content: 'Business Starter is listed at $299.', version: 2 }
  ] });
  assert.equal(kb.verifyClaim({ claimKey: base.claimKey, now }).status, 'conflict');
});

test('combined SBC knowledge library surfaces the unresolved Starter card-inclusion conflict',()=>{
  const {createInitialKnowledgeBase}=require('../enterprise/sbc-ai-knowledge-base-v1.cjs');
  const kb=createInitialKnowledgeBase({verifiedAt:now});
  const result=kb.retrieve({query:'cards',domain:'sbc-offers',now});
  assert.equal(result.facts.some(fact=>fact.claimKey==='sbc-starter-card-inclusion'),false);
  assert.ok(result.conflicts.some(conflict=>conflict.claimKey==='sbc-starter-card-inclusion'));
  assert.equal(kb.verifyClaim({claimKey:'sbc-starter-card-inclusion',now}).status,'conflict');
});

test('combined knowledge library preserves source verification timestamps unless explicitly reverified',()=>{
  const {createInitialKnowledgeBase,createSbcPolicyKnowledgeFacts}=require('../enterprise/sbc-ai-knowledge-base-v1.cjs');
  const kb=createInitialKnowledgeBase();
  const vendor=kb.verifyClaim({claimKey:'godaddy-web-hosting-nodejs',now:'2026-12-29T19:00:00.000Z'});
  assert.equal(vendor.status,'verified');
  assert.equal(vendor.evidence[0].verifiedAt,'2026-12-27T12:00:00.000Z');
  assert.equal(createSbcPolicyKnowledgeFacts()[0].verifiedAt,'2026-12-29T12:00:00.000Z');
  const refreshed=createInitialKnowledgeBase({verifiedAt:'2026-12-29T18:00:00.000Z'});
  assert.equal(refreshed.verifyClaim({claimKey:'godaddy-web-hosting-nodejs',now:'2026-12-29T19:00:00.000Z'}).evidence[0].verifiedAt,'2026-12-29T18:00:00.000Z');
});

test('rejects malformed facts without source or verification metadata', () => {
  assert.throws(() => createKnowledgeBase({ facts: [{ ...base, source: '' }] }), /source/i);
  assert.throws(() => createKnowledgeBase({ facts: [{ ...base, verifiedAt: null }] }), /verifiedAt/i);
});

test('validates date inputs and confidence bounds', () => {
  assert.throws(() => createKnowledgeBase({ facts: [{ ...base, confidence: 1.5 }] }), /confidence/i);
  assert.throws(() => createKnowledgeBase({ facts: [{ ...base, effectiveFrom: 'not-a-date' }] }), /date/i);
});

test('seeds the three payable SBC checkout offers and preserves quote-only status', () => {
  const { createSbcInitialKnowledgeBase } = require('../enterprise/sbc-ai-knowledge-base-v1.cjs');
  const kb = createSbcInitialKnowledgeBase({ verifiedAt: now });
  const starter = kb.verifyClaim({ claimKey: 'sbc-offer-starter', now });
  const advanced = kb.verifyClaim({ claimKey: 'sbc-offer-website-advanced', now });
  assert.equal(starter.status, 'verified');
  assert.match(starter.evidence[0].content, /"price":199/);
  assert.match(starter.evidence[0].content, /"action":"review"/);
  assert.match(advanced.evidence[0].content, /"price":799/);
  assert.match(advanced.evidence[0].content, /"action":"quote"/);
});

test('builds a combined initial SBC and official-vendor knowledge library',()=>{
  const { createInitialKnowledgeBase } = require('../enterprise/sbc-ai-knowledge-base-v1.cjs');
  const kb=createInitialKnowledgeBase({verifiedAt:now});
  assert.equal(kb.verifyClaim({claimKey:'sbc-offer-starter',now}).status,'verified');
  assert.equal(kb.verifyClaim({claimKey:'godaddy-web-hosting-nodejs',now}).status,'verified');
  assert.equal(kb.verifyClaim({claimKey:'vistaprint-flyer-spec-options',now}).status,'verified');
  const result=kb.retrieve({query:'Node.js',domain:'vendor-godaddy-hosting',now});
  assert.equal(result.facts.length,1);
  assert.match(result.facts[0].source,/godaddy.com/);
});
