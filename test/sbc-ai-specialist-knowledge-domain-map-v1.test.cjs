'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createInitialKnowledgeBase}=require('../enterprise/sbc-ai-knowledge-base-v1.cjs');
const {SPECIALIST_KNOWLEDGE_DOMAIN_MAP}=require('../enterprise/sbc-ai-specialist-knowledge-domain-map-v1.cjs');

test('default specialist knowledge mappings point only to real approved knowledge domains',()=>{
 const domains=new Set(createInitialKnowledgeBase({verifiedAt:'2026-12-29T12:00:00.000Z'}).listDomains());
 for(const [logical,mapped] of Object.entries(SPECIALIST_KNOWLEDGE_DOMAIN_MAP)){
  const values=Array.isArray(mapped)?mapped:[mapped];
  assert.ok(values.length>0,logical+' must map to at least one real domain');
  for(const domain of values)assert.ok(domains.has(domain),logical+' maps to unknown domain '+domain);
 }
});

test('knowledge mappings and multi-domain values are immutable',()=>{
 assert.equal(Object.isFrozen(SPECIALIST_KNOWLEDGE_DOMAIN_MAP),true);
 assert.equal(Object.isFrozen(SPECIALIST_KNOWLEDGE_DOMAIN_MAP.godaddy_docs),true);
 assert.equal(Object.isFrozen(SPECIALIST_KNOWLEDGE_DOMAIN_MAP.official_vendor_docs),true);
});

test('catalog and vendor mappings do not pretend that policy, wholesale-cost, or industry research domains exist',()=>{
 assert.equal(SPECIALIST_KNOWLEDGE_DOMAIN_MAP.sbc_catalog,'sbc-offers');
 assert.equal(SPECIALIST_KNOWLEDGE_DOMAIN_MAP.godaddy_docs.includes('vendor-godaddy-email'),true);
 assert.equal(SPECIALIST_KNOWLEDGE_DOMAIN_MAP.vistaprint_docs,'vendor-vistaprint-print');
 assert.equal(Object.hasOwn(SPECIALIST_KNOWLEDGE_DOMAIN_MAP,'industry_research'),false);
 assert.equal(Object.hasOwn(SPECIALIST_KNOWLEDGE_DOMAIN_MAP,'vendor_costs'),false);
 assert.equal(Object.hasOwn(SPECIALIST_KNOWLEDGE_DOMAIN_MAP,'sbc_terms'),false);
});
