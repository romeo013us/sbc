'use strict';

const crypto = require('node:crypto');

const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const capabilityTokens = new WeakSet();

function framePart(value) {
  const bytes = Buffer.from(String(value), 'utf8');
  return String(bytes.length) + ':' + bytes.toString('utf8');
}
function buildAad(meta) {
  return Buffer.from([
    'sbc.cred.aad.v1',
    framePart(meta.tenant_id),
    framePart(meta.credential_id),
    framePart(meta.credential_version),
    framePart(meta.encryption_key_version),
  ].join('\n') + '\n', 'utf8');
}
function safeError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}
function validateCredentialRef(meta, includeKeyVersion) {
  if (!meta || typeof meta !== 'object') throw new TypeError('SBC_CREDENTIAL_METADATA_REQUIRED');
  const fields = includeKeyVersion === true
    ? ['tenant_id', 'credential_id', 'encryption_key_version']
    : ['tenant_id', 'credential_id'];
  for (const key of fields) {
    if (typeof meta[key] !== 'string' || !meta[key].trim()) {
      throw new TypeError('SBC_CREDENTIAL_METADATA_INVALID:' + key);
    }
  }
  if (!Number.isSafeInteger(meta.credential_version) || meta.credential_version < 1) {
    throw new TypeError('SBC_CREDENTIAL_VERSION_INVALID');
  }
}
function createCredentialVault({ store, keyRing, verifySpendReservation } = {}) {
  if (!store || typeof store.insert !== 'function' || typeof store.findVersion !== 'function') {
    throw new TypeError('SBC_CREDENTIAL_STORE_UNAVAILABLE');
  }
  if (typeof keyRing !== 'function') throw new TypeError('SBC_CREDENTIAL_KEYRING_REQUIRED');
  if (typeof verifySpendReservation !== 'function') {
    throw new TypeError('SBC_SPEND_RESERVATION_VERIFIER_REQUIRED');
  }

  function copyMasterKey(version) {
    let supplied;
    try { supplied = keyRing(version); }
    catch (_) { throw safeError('SBC_CREDENTIAL_KEY_VERSION_UNAVAILABLE'); }
    if (!Buffer.isBuffer(supplied) || supplied.length !== KEY_BYTES) {
      throw safeError('SBC_CREDENTIAL_KEY_VERSION_UNAVAILABLE');
    }
    return Buffer.from(supplied);
  }

  async function putEncryptedCredential(meta, plaintext) {
    validateCredentialRef(meta, true);
    if (typeof plaintext !== 'string' || plaintext.length === 0) {
      throw new TypeError('SBC_CREDENTIAL_EMPTY_SECRET');
    }
    const key = copyMasterKey(meta.encryption_key_version);
    const nonce = crypto.randomBytes(NONCE_BYTES);
    const plainBytes = Buffer.from(plaintext, 'utf8');
    try {
      const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
      cipher.setAAD(buildAad(meta));
      const ciphertext = Buffer.concat([cipher.update(plainBytes), cipher.final()]);
      await store.insert({
        tenant_id: meta.tenant_id,
        credential_id: meta.credential_id,
        credential_version: meta.credential_version,
        encryption_key_version: meta.encryption_key_version,
        nonce_12: nonce,
        auth_tag_16: cipher.getAuthTag(),
        ciphertext,
        status: 'active',
      });
      return Object.freeze({
        tenant_id: meta.tenant_id,
        credential_id: meta.credential_id,
        credential_version: meta.credential_version,
        encryption_key_version: meta.encryption_key_version,
        status: 'active',
      });
    } catch (_) {
      throw safeError('SBC_CREDENTIAL_WRITE_FAILED');
    } finally {
      key.fill(0);
      plainBytes.fill(0);
    }
  }

  // The caller must be the provider adapter invoked from executeWithSpendLedger.
  // verifySpendReservation must read the authoritative MySQL row and fail closed.
  // The one-shot capability is minted and consumed entirely inside this boundary.
  async function withSpendReservedCredential(input, callback) {
    if (!input || !(
      (typeof input.reservation_id === 'string' && input.reservation_id) ||
      (typeof input.reservation_idempotency_key === 'string' && input.reservation_idempotency_key)
    )) {
      throw safeError('SBC_SPEND_RESERVATION_REQUIRED');
    }
    if (typeof callback !== 'function') throw new TypeError('SBC_CREDENTIAL_CALLBACK_REQUIRED');
    validateCredentialRef(input, false);

    let reservation;
    try {
      reservation = await verifySpendReservation({
        reservation_id: input.reservation_id || null,
        idempotency_key: input.reservation_idempotency_key || null,
        tenant_id: input.tenant_id,
        provider_name: input.provider_name || null,
        category: input.category || null,
      });
    } catch (_) {
      throw safeError('SBC_SPEND_RESERVATION_UNVERIFIED');
    }
    const reservationMatches = reservation && reservation.status === 'reserved' &&
      (input.reservation_id
        ? reservation.reservation_id === input.reservation_id
        : reservation.idempotency_key === input.reservation_idempotency_key) &&
      (!input.provider_name || reservation.provider === input.provider_name) &&
      (!input.category || reservation.category === input.category);
    if (!reservationMatches) throw safeError('SBC_SPEND_RESERVATION_REQUIRED');

    const capability = Object.freeze(Object.create(null));
    capabilityTokens.add(capability);

    let row;
    try {
      row = await store.findVersion(input.tenant_id, input.credential_id, input.credential_version);
    } catch (_) {
      throw safeError('SBC_CREDENTIAL_STORE_UNAVAILABLE');
    }
    if (!row) throw safeError('SBC_CREDENTIAL_NOT_FOUND');
    if (row.status !== 'active') {
      throw safeError(row.status === 'revoked' ? 'SBC_CREDENTIAL_REVOKED' : 'SBC_CREDENTIAL_DISABLED');
    }

    if (!capabilityTokens.has(capability)) throw safeError('SBC_CREDENTIAL_BYPASS_BLOCKED');
    capabilityTokens.delete(capability);

    const key = copyMasterKey(row.encryption_key_version);
    let plaintext;
    try {
      if (!Buffer.isBuffer(row.nonce_12) || row.nonce_12.length !== NONCE_BYTES ||
          !Buffer.isBuffer(row.auth_tag_16) || row.auth_tag_16.length !== TAG_BYTES ||
          !Buffer.isBuffer(row.ciphertext) || row.ciphertext.length === 0) {
        throw safeError('SBC_CREDENTIAL_RECORD_INVALID');
      }
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm', key, row.nonce_12, { authTagLength: TAG_BYTES },
      );
      decipher.setAAD(buildAad(row));
      decipher.setAuthTag(row.auth_tag_16);
      plaintext = Buffer.concat([decipher.update(row.ciphertext), decipher.final()]);
    } catch (_) {
      key.fill(0);
      throw safeError('SBC_CREDENTIAL_AUTH_FAILED');
    }

    try {
      return await callback(plaintext);
    } catch (_) {
      throw safeError('SBC_CREDENTIAL_CALLBACK_FAILED');
    } finally {
      key.fill(0);
      plaintext.fill(0);
    }
  }

  return Object.freeze({ putEncryptedCredential, withSpendReservedCredential });
}
module.exports = Object.freeze({ createCredentialVault, buildAad });
