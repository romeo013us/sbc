'use strict';

function unwrap(result) {
  return Array.isArray(result) ? result[0] : result;
}
function codedError(ErrorCtor, code, message = code) {
  const err = new ErrorCtor(message);
  err.code = code;
  err.error = code;
  return err;
}

function createMysqlCredentialStore({ pool } = {}) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('SBC_CREDENTIAL_MYSQL_POOL_REQUIRED');
  }

  async function queryOne(sql, params) {
    const rows = unwrap(await pool.execute(sql, params || []));
    return Array.isArray(rows) ? (rows[0] || null) : null;
  }

  async function insert(record) {
    await pool.execute(
      'INSERT INTO provider_credentials ' +
      '(tenant_id,credential_id,credential_version,encryption_key_version,nonce_12,auth_tag_16,ciphertext,status) ' +
      'VALUES (?,?,?,?,?,?,?,?)',
      [
        record.tenant_id, record.credential_id, record.credential_version,
        record.encryption_key_version, record.nonce_12, record.auth_tag_16,
        record.ciphertext, record.status,
      ],
    );
  }

  async function findVersion(tenantId, credentialId, credentialVersion) {
    const row = await queryOne(
      'SELECT tenant_id,credential_id,credential_version,encryption_key_version,' +
      'nonce_12,auth_tag_16,ciphertext,status ' +
      'FROM provider_credentials WHERE tenant_id=? AND credential_id=? AND credential_version=? LIMIT 1',
      [tenantId, credentialId, credentialVersion],
    );
    return row || null;
  }

  async function verifySpendReservation({
    reservation_id, idempotency_key, provider_name, category,
  }) {
    const providerFilter = provider_name ? ' AND provider=?' : '';
    const categoryFilter = category ? ' AND category=?' : '';
    const filters = [];
    if (provider_name) filters.push(provider_name);
    if (category) filters.push(category);
    if (reservation_id) {
      return queryOne(
        "SELECT reservation_id,idempotency_key,status,provider,category FROM sbc_ai_spend_reservations " +
        "WHERE reservation_id=? AND status='reserved'" + providerFilter + categoryFilter + ' LIMIT 1',
        [reservation_id, ...filters],
      );
    }
    if (idempotency_key) {
      return queryOne(
        "SELECT reservation_id,idempotency_key,status,provider,category FROM sbc_ai_spend_reservations " +
        "WHERE idempotency_key=? AND status='reserved'" + providerFilter + categoryFilter + ' LIMIT 1',
        [idempotency_key, ...filters],
      );
    }
    return null;
  }

  async function setStatus({ tenantId, credentialId, credentialVersion, status }) {
    if (!['active', 'disabled', 'revoked'].includes(status)) {
      throw codedError(TypeError, 'SBC_CREDENTIAL_STATUS_INVALID');
    }
    const [result] = await pool.execute(
      'UPDATE provider_credentials SET status=?, revoked_at_utc=' +
      "CASE WHEN ?='revoked' THEN COALESCE(revoked_at_utc,CURRENT_TIMESTAMP(3)) ELSE revoked_at_utc END " +
      'WHERE tenant_id=? AND credential_id=? AND credential_version=?',
      [status, status, tenantId, credentialId, credentialVersion],
    );
    return Object.freeze({ affectedRows: Number(result && result.affectedRows || 0), status });
  }

  return Object.freeze({
    insert,
    findVersion,
    verifySpendReservation,
    setStatus,
    disable: (input) => setStatus({ ...input, status: 'disabled' }),
    revoke: (input) => setStatus({ ...input, status: 'revoked' }),
    activate: (input) => setStatus({ ...input, status: 'active' }),
  });
}

module.exports = Object.freeze({ createMysqlCredentialStore });
