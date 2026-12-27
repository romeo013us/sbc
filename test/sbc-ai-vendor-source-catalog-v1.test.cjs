'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {getVendorSourceCatalog,createVendorKnowledgeFacts}=require('../enterprise/sbc-ai-vendor-source-catalog-v1.cjs');

test('registers official GoDaddy and VistaPrint sources by topic and source owner',()=>{
 const sources=getVendorSourceCatalog();
 assert.ok(sources.some(s=>s.vendor==='GoDaddy'&&s.url.includes('godaddy.com/help')));
 assert.ok(sources.some(s=>s.vendor==='VistaPrint'&&s.url.includes('vistaprint.com')));
 assert.ok(sources.every(s=>s.sourceType.startsWith('official_vendor_')));
});
test('vendor facts preserve URLs, verification dates and short review intervals',()=>{
 const facts=createVendorKnowledgeFacts({verifiedAt:'2026-12-27T12:00:00.000Z'});
 assert.ok(facts.length>=5);
 assert.ok(facts.every(f=>f.source.startsWith('https://')&&f.verifiedAt==='2026-12-27T12:00:00.000Z'));
 assert.ok(facts.every(f=>f.reviewIntervalDays<=14));
});
test('does not turn dynamic vendor prices or promotions into evergreen facts',()=>{
 const facts=createVendorKnowledgeFacts({verifiedAt:'2026-12-27T12:00:00.000Z'});
 assert.ok(facts.every(f=>!/(\$\d+\.\d{2}|sale price|promo code)/i.test(f.content)));
});
test('does not imply SBC is an authorized GoDaddy or VistaPrint partner',()=>{
 const facts=createVendorKnowledgeFacts({verifiedAt:'2026-12-27T12:00:00.000Z'});
 assert.ok(facts.every(f=>!/(authorized partner|official partner|reseller partnership)/i.test(f.content)));
});

test('includes domain DNS, Microsoft 365 and business-card reference facts',()=>{
 const facts=createVendorKnowledgeFacts({verifiedAt:'2026-12-27T12:00:00.000Z'});
 const claims=new Set(facts.map(f=>f.claimKey));
 assert.ok(claims.has('godaddy-dns-management'));
 assert.ok(claims.has('godaddy-microsoft365-dns'));
 assert.ok(claims.has('vistaprint-business-card-options'));
});
