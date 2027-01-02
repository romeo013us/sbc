'use strict';

function codedError(code, message = code) {
  const err = new Error(message);
  err.code = code;
  err.error = code;
  return err;
}

const CATALOG_VERSION = '2027-01';

const CANONICAL_PACKAGES = Object.freeze({
  pkg_starter_499: Object.freeze({
    package_id: 'pkg_starter_499',
    catalog_version: CATALOG_VERSION,
    currency: 'USD',
    amount_cents: 49900,
    discount_cents: 0,
    min_net_cents: 49900,
  }),
  pkg_growth_999: Object.freeze({
    package_id: 'pkg_growth_999',
    catalog_version: CATALOG_VERSION,
    currency: 'USD',
    amount_cents: 99900,
    discount_cents: 0,
    min_net_cents: 99900,
  }),
});

function resolveCanonicalPackage({ package_id, catalog_version = CATALOG_VERSION } = {}) {
  if (catalog_version !== CATALOG_VERSION) {
    throw codedError('SBC_CATALOG_VERSION_UNSUPPORTED');
  }
  if (typeof package_id !== 'string' || !Object.hasOwn(CANONICAL_PACKAGES, package_id)) {
    throw codedError('SBC_CATALOG_PACKAGE_UNKNOWN');
  }
  return CANONICAL_PACKAGES[package_id];
}

function validateProposalPricing({
  package_id,
  catalog_version = CATALOG_VERSION,
  currency,
  amount_cents,
  discount_cents,
} = {}) {
  const pkg = resolveCanonicalPackage({ package_id, catalog_version });
  if (currency !== pkg.currency) {
    throw codedError('SBC_CATALOG_CURRENCY_MISMATCH');
  }
  if (!Number.isSafeInteger(amount_cents) || amount_cents < pkg.amount_cents) {
    throw codedError('SBC_CATALOG_AMOUNT_INVALID');
  }
  if (!Number.isSafeInteger(discount_cents) || discount_cents < 0) {
    throw codedError('SBC_CATALOG_DISCOUNT_INVALID');
  }
  const netCents = amount_cents - discount_cents;
  if (netCents < pkg.min_net_cents) {
    throw codedError('SBC_CATALOG_PRICE_BELOW_FLOOR');
  }
  return Object.freeze({
    package_id: pkg.package_id,
    catalog_version: pkg.catalog_version,
    currency: pkg.currency,
    amount_cents,
    discount_cents,
    net_cents: netCents,
  });
}

module.exports = Object.freeze({
  CATALOG_VERSION,
  CANONICAL_PACKAGES,
  resolveCanonicalPackage,
  validateProposalPricing,
});
