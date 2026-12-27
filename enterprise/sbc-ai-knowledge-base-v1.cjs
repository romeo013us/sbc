'use strict';

const { publishedPriceBook } = require('./sbc-website-checkout-offers.cjs');

const REQUIRED = ['id', 'domain', 'claimKey', 'content', 'source', 'sourceType', 'owner', 'verifiedAt', 'confidence', 'status', 'reviewIntervalDays', 'version'];
const ALLOWED_STATUS = new Set(['approved', 'pending', 'rejected']);

function validDate(value, field, optional = false) {
  if (optional && (value === null || value === undefined || value === '')) return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new TypeError(field + ' must be a valid date');
  return parsed;
}

function validateFact(fact) {
  if (!fact || typeof fact !== 'object' || Array.isArray(fact)) throw new TypeError('fact must be an object');
  for (const field of REQUIRED) {
    if (fact[field] === undefined || fact[field] === null || fact[field] === '') {
      throw new TypeError(field + ' is required');
    }
  }
  for (const field of ['id', 'domain', 'claimKey', 'content', 'source', 'sourceType', 'owner', 'status']) {
    if (typeof fact[field] !== 'string' || !fact[field].trim()) throw new TypeError(field + ' must be a non-empty string');
  }
  if (!ALLOWED_STATUS.has(fact.status)) throw new TypeError('status must be approved, pending, or rejected');
  if (typeof fact.confidence !== 'number' || fact.confidence < 0 || fact.confidence > 1) {
    throw new TypeError('confidence must be between 0 and 1');
  }
  if (!Number.isInteger(fact.reviewIntervalDays) || fact.reviewIntervalDays < 1) {
    throw new TypeError('reviewIntervalDays must be a positive integer');
  }
  if (!Number.isInteger(fact.version) || fact.version < 1) throw new TypeError('version must be a positive integer');
  validDate(fact.verifiedAt, 'verifiedAt');
  validDate(fact.effectiveFrom, 'effectiveFrom', true);
  validDate(fact.effectiveTo, 'effectiveTo', true);
  return Object.freeze({ ...fact });
}

function isCurrent(fact, nowMs) {
  if (fact.status !== 'approved') return false;
  const verifiedAt = Date.parse(fact.verifiedAt);
  if (verifiedAt > nowMs) return false;
  if (nowMs > verifiedAt + fact.reviewIntervalDays * 86400000) return false;
  if (fact.effectiveFrom && nowMs < Date.parse(fact.effectiveFrom)) return false;
  if (fact.effectiveTo && nowMs > Date.parse(fact.effectiveTo)) return false;
  return true;
}

function createKnowledgeBase({ facts = [] } = {}) {
  if (!Array.isArray(facts)) throw new TypeError('facts must be an array');
  const validated = facts.map(validateFact);
  const ids = new Set();
  for (const fact of validated) {
    if (ids.has(fact.id)) throw new TypeError('duplicate fact id: ' + fact.id);
    ids.add(fact.id);
  }

  function currentFacts(now = new Date().toISOString()) {
    const nowMs = validDate(now, 'now');
    return validated.filter(fact => isCurrent(fact, nowMs));
  }

  function analyze(factsNow) {
    const groups = new Map();
    for (const fact of factsNow) {
      if (!groups.has(fact.claimKey)) groups.set(fact.claimKey, []);
      groups.get(fact.claimKey).push(fact);
    }
    const conflicts = [];
    const usable = [];
    for (const [claimKey, group] of groups) {
      const distinctContent = new Set(group.map(item => item.content));
      if (distinctContent.size > 1) {
        conflicts.push({ claimKey, domain: group[0].domain, factIds: group.map(item => item.id) });
      } else {
        usable.push(...group);
      }
    }
    return { usable, conflicts };
  }

  return Object.freeze({
    retrieve({ query = '', domain, now } = {}) {
      if (typeof query !== 'string') throw new TypeError('query must be a string');
      if (domain !== undefined && typeof domain !== 'string') throw new TypeError('domain must be a string');
      const { usable, conflicts } = analyze(currentFacts(now));
      const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
      const factsFound = usable.filter(fact => {
        if (domain && fact.domain !== domain) return false;
        const haystack = [fact.domain, fact.claimKey, fact.content].join(' ').toLowerCase();
        return terms.length === 0 || terms.some(term => haystack.includes(term));
      });
      return { facts: factsFound, conflicts: conflicts.filter(item => !domain || item.domain === domain) };
    },

    verifyClaim({ claimKey, now } = {}) {
      if (typeof claimKey !== 'string' || !claimKey.trim()) throw new TypeError('claimKey is required');
      const current = currentFacts(now).filter(fact => fact.claimKey === claimKey);
      const { usable, conflicts } = analyze(current);
      const conflict = conflicts.find(item => item.claimKey === claimKey);
      if (conflict) return { status: 'conflict', claimKey, evidence: [], conflict };
      const evidence = usable.filter(fact => fact.claimKey === claimKey);
      if (!evidence.length) return { status: 'unsupported', claimKey, evidence: [] };
      return { status: 'verified', claimKey, evidence };
    },

    listDomains() {
      return [...new Set(validated.map(fact => fact.domain))].sort();
    }
  });
}

function createSbcInitialKnowledgeFacts({ verifiedAt = new Date().toISOString() } = {}) {
  return publishedPriceBook().map(offer => ({
    id: 'sbc-public-offer-' + offer.id + '-v1',
    domain: 'sbc-offers',
    claimKey: 'sbc-offer-' + offer.id,
    content: JSON.stringify({
      name: offer.name,
      price: offer.price,
      action: offer.action,
      description: offer.description,
      features: offer.features,
      checkoutUrl: offer.url
    }),
    source: 'enterprise/sbc-website-checkout-offers.cjs',
    sourceType: 'internal-code',
    owner: 'SBC',
    verifiedAt,
    effectiveFrom: null,
    effectiveTo: null,
    confidence: 1,
    status: 'approved',
    reviewIntervalDays: 30,
    version: 1,
    sourceNote: 'Derived from the publishedPriceBook projection; quote-only offers are explicitly marked action=quote.'
  }));
}

function createSbcInitialKnowledgeBase({ verifiedAt = new Date().toISOString() } = {}) {
  return createKnowledgeBase({ facts: createSbcInitialKnowledgeFacts({ verifiedAt }) });
}

function createInitialKnowledgeBase({ verifiedAt = new Date().toISOString() } = {}) {
  const { createVendorKnowledgeFacts } = require('./sbc-ai-vendor-source-catalog-v1.cjs');
  return createKnowledgeBase({
    facts: [
      ...createSbcInitialKnowledgeFacts({ verifiedAt }),
      ...createVendorKnowledgeFacts({ verifiedAt })
    ]
  });
}

module.exports = { createKnowledgeBase, createSbcInitialKnowledgeBase, createSbcInitialKnowledgeFacts, createInitialKnowledgeBase, validateFact };
