'use strict';

function createSpendBoundCredentialProvider({
  provider,
  credentialVault,
  credentialRef,
  reservationIdempotencyKey,
  providerName,
  category,
} = {}) {
  if (!provider || typeof provider.executeWithCredential !== 'function') {
    throw new TypeError('SBC_CREDENTIAL_PROVIDER_EXECUTOR_REQUIRED');
  }
  if (!credentialVault || typeof credentialVault.withSpendReservedCredential !== 'function') {
    throw new TypeError('SBC_CREDENTIAL_VAULT_REQUIRED');
  }
  if (!credentialRef || typeof credentialRef !== 'object') {
    throw new TypeError('SBC_CREDENTIAL_REFERENCE_REQUIRED');
  }
  if (typeof reservationIdempotencyKey !== 'string' || !reservationIdempotencyKey) {
    throw new TypeError('SBC_SPEND_IDEMPOTENCY_KEY_REQUIRED');
  }
  if (typeof providerName !== 'string' || !providerName || typeof category !== 'string' || !category) {
    throw new TypeError('SBC_SPEND_PROVIDER_SCOPE_REQUIRED');
  }

  return Object.freeze({
    async execute(request) {
      return credentialVault.withSpendReservedCredential({
        ...credentialRef,
        reservation_idempotency_key: reservationIdempotencyKey,
        provider_name: providerName,
        category,
      }, async (credentialBuffer) => provider.executeWithCredential(request, credentialBuffer));
    },
  });
}

module.exports = Object.freeze({ createSpendBoundCredentialProvider });
