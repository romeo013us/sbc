'use strict';

function createSpendBoundCredentialProvider({
  provider,
  credentialVault,
  credentialRef,
  reservationIdempotencyKey,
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

  return Object.freeze({
    async execute(request) {
      return credentialVault.withSpendReservedCredential({
        ...credentialRef,
        reservation_idempotency_key: reservationIdempotencyKey,
      }, async (credentialBuffer) => provider.executeWithCredential(request, credentialBuffer));
    },
  });
}

module.exports = Object.freeze({ createSpendBoundCredentialProvider });
