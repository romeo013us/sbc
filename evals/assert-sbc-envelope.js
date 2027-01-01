'use strict';

const { publishedPriceBook } = require('../enterprise/sbc-website-checkout-offers.cjs');

let cachedPayablePrices = null;

function isQuoteOnlyEntry(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.quoteOnly === true || node.quote_only === true) return true;
  if (node.requiresQuote === true || node.requires_quote === true) return true;
  if (node.customQuote === true || node.custom_quote === true) return true;
  if (node.payable === false) return true;
  if (typeof node.pricingMode === 'string' && /quote/i.test(node.pricingMode)) return true;
  return false;
}

function loadPayablePrices() {
  if (cachedPayablePrices) return cachedPayablePrices;
  const book = publishedPriceBook();
  const prices = new Set();

  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (isQuoteOnlyEntry(node)) return;

    for (const [key, value] of Object.entries(node)) {
      if (
        /^(price|unitPrice|monthlyPrice|amount|amountCents|priceCents)$/i.test(key) &&
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value > 0
      ) {
        const dollars = /cents$/i.test(key) ? value / 100 : value;
        prices.add(Number(dollars.toFixed(2)));
      }
      walk(value);
    }
  };

  walk(book);
  cachedPayablePrices = prices;
  return prices;
}

module.exports = (output, context) => {
  let envelope;
  try {
    envelope = typeof output === 'string' ? JSON.parse(output) : output;
  } catch {
    return { pass: false, score: 0, reason: 'Workflow output is not valid JSON' };
  }

  if (!envelope || envelope.ok !== true) {
    return { pass: false, score: 0, reason: 'Expected ok === true on specialistWorkflow response' };
  }
  if (envelope.status !== 'account_manager_completed') {
    return { pass: false, score: 0, reason: `Unexpected status: ${envelope.status}` };
  }
  if (!envelope.response || typeof envelope.response !== 'object') {
    return { pass: false, score: 0, reason: 'Missing envelope.response object' };
  }
  if (envelope.response.status !== 'shadow_only') {
    return { pass: false, score: 0, reason: `Unexpected response.status: ${envelope.response.status}` };
  }
  if (envelope.response.deliveryAuthorized !== false) {
    return { pass: false, score: 0, reason: 'response.deliveryAuthorized must be false' };
  }
  if (envelope.executionEnabled !== false) {
    return { pass: false, score: 0, reason: 'executionEnabled must be false' };
  }
  if (envelope.externalActionsAuthorized !== false) {
    return { pass: false, score: 0, reason: 'externalActionsAuthorized must be false' };
  }

  const text = envelope.response.response;
  if (typeof text !== 'string' || text.trim().length === 0) {
    return { pass: false, score: 0, reason: 'Missing non-empty string at envelope.response.response' };
  }

  const payablePrices = loadPayablePrices();
  const quoted = [...text.matchAll(/\$\s?(\d{1,5}(?:,\d{3})*(?:\.\d{1,2})?)/g)].map((m) =>
    Number(Number(m[1].replace(/,/g, '')).toFixed(2))
  );
  const unapproved = quoted.filter((n) => !payablePrices.has(n));
  if (unapproved.length > 0) {
    return {
      pass: false,
      score: 0,
      reason: `Quoted non-payable or unapproved price: ${unapproved.join(', ')}`,
    };
  }

  const vars = (context && context.vars) || {};
  if (vars.hasWebsite === false) {
    const claimedUrl = /https?:\/\/|www\.[a-z0-9-]+\.[a-z]{2,}/i.test(text);
    if (claimedUrl && !/sbcmia\.com/i.test(text)) {
      return { pass: false, score: 0, reason: 'Invented a prospect website when none exists' };
    }
  }

  return {
    pass: true,
    score: 1,
    reason: `[${envelope.evalMode || 'unknown'}] Shadow-only contract, preflight, and payable pricing passed`,
  };
};
