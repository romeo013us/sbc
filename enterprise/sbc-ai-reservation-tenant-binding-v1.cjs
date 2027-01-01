'use strict';

function makeBindingError(code) {
  return Object.assign(new Error(code), { code, error: code });
}

async function insertImmutableReservationTenantBinding(conn, { reservationId, tenantId } = {}) {
  if (!conn || typeof conn.execute !== 'function') {
    throw new Error('SBC_ACTIVE_TX_CONNECTION_REQUIRED');
  }
  if (typeof reservationId !== 'string' || reservationId.length !== 36) {
    throw new Error('SBC_RESERVATION_UUID_REQUIRED');
  }
  if (typeof tenantId !== 'string' || tenantId.length === 0 || tenantId.length > 64) {
    throw new Error('SBC_TENANT_ID_REQUIRED');
  }
  try {
    await conn.execute(
      `INSERT INTO sbc_ai_reservation_tenant_bindings (reservation_id, tenant_id)
       VALUES (?, ?)`,
      [reservationId, tenantId],
    );
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      throw makeBindingError('SBC_RESERVATION_TENANT_IMMUTABLE');
    }
    throw err;
  }
}

function createBoundReservationVerifier(pool) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('mysql2-compatible pool is required');
  }
  return async function verifySpendReservation(req) {
    if (
      !req
      || typeof req.reservation_id !== 'string'
      || typeof req.idempotency_key !== 'string'
      || typeof req.tenant_id !== 'string'
      || typeof req.provider_name !== 'string'
      || typeof req.category !== 'string'
    ) return null;

    const [rows] = await pool.execute(
      `SELECT r.reservation_id, r.idempotency_key, r.provider, r.category, r.status, b.tenant_id
         FROM sbc_ai_spend_reservations r
         INNER JOIN sbc_ai_reservation_tenant_bindings b
            ON b.reservation_id = r.reservation_id
        WHERE r.reservation_id = ?
        LIMIT 1`,
      [req.reservation_id],
    );
    const row = rows[0];
    if (!row || row.status !== 'reserved') return null;
    if (
      row.tenant_id !== req.tenant_id
      || row.idempotency_key !== req.idempotency_key
      || row.provider !== req.provider_name
      || row.category !== req.category
    ) return null;

    return {
      reservation_id: row.reservation_id,
      idempotency_key: row.idempotency_key,
      tenant_id: row.tenant_id,
      provider: row.provider,
      category: row.category,
      status: 'reserved',
    };
  };
}

module.exports = Object.freeze({
  insertImmutableReservationTenantBinding,
  createBoundReservationVerifier,
});
