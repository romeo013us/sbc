'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const mysql = require('mysql2/promise');

const { createMysqlSpendLedgerRepository } = require('../enterprise/sbc-ai-spend-ledger-mysql-v1.cjs');
const { createSpendLedger } = require('../enterprise/sbc-ai-spend-ledger-v1.cjs');
const { createCredentialVault } = require('../enterprise/sbc-credential-vault-v1.cjs');
const { createTransactionalSquareVerifier } = require('../enterprise/sbc-square-payment-verifier-v1.cjs');
const { createBoundReservationVerifier } = require('../enterprise/sbc-ai-reservation-tenant-binding-v1.cjs');

const MIGRATIONS = Object.freeze([
  'migrations/20261227_sbc_ai_spend_ledger_v1.sql',
  'migrations/20261227_sbc_ai_spend_adjustments_v1_1.sql',
  'sql/sbc-ai-settlement-telemetry-v1.sql',
  'migrations/20270101_001_sbc_authority_and_credentials_v1.sql',
  'migrations/20270101_002_sbc_square_payment_events_v1.sql',
  'migrations/20270101_003_sbc_ai_reservation_tenant_bindings_v1.sql',
]);

test('canonical MySQL 8 ledger reserve/release, tenant-bound vault, 30x$4 cap, and Square outbox', async () => {
  const parsed = new URL(process.env.MYSQL_TEST_URL);
  const connConfig = {
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ''),
    timezone: 'Z',
  };

  const ddlConn = await mysql.createConnection({ ...connConfig, multipleStatements: true });
  try {
    for (const rel of MIGRATIONS) {
      await ddlConn.query(fs.readFileSync(path.resolve(rel), 'utf8'));
    }
  } finally {
    await ddlConn.end();
  }

  const pool = mysql.createPool({ ...connConfig, connectionLimit: 8 });
  const repository = createMysqlSpendLedgerRepository(pool);
  const ledger = createSpendLedger({
    repository,
    weeklyCapUsd: 100,
    authorizeAdjustment: () => false,
  });

  const tenantId = `sbc_can_${crypto.randomBytes(4).toString('hex')}`;
  const wrongTenantId = `sbc_other_${crypto.randomBytes(4).toString('hex')}`;
  const orderId = `sq_ord_${crypto.randomBytes(4).toString('hex')}`;
  const provider = 'openai';
  const category = 'model';
  const keyFile = process.env.SBC_MASTER_KEY_FILE_K1;

  const store = {
    async insert(row) {
      await pool.execute(
        `INSERT INTO provider_credentials (
           tenant_id, credential_id, credential_version, encryption_key_version,
           nonce_12, auth_tag_16, ciphertext, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          row.tenant_id,
          row.credential_id,
          row.credential_version,
          row.encryption_key_version,
          row.nonce_12,
          row.auth_tag_16,
          row.ciphertext,
          row.status || 'active',
        ],
      );
    },
    async findVersion(tId, credId, credVer) {
      const [rows] = await pool.execute(
        `SELECT tenant_id, credential_id, credential_version, encryption_key_version,
                nonce_12, auth_tag_16, ciphertext, status
           FROM provider_credentials
          WHERE tenant_id = ? AND credential_id = ? AND credential_version = ?
          LIMIT 1`,
        [tId, credId, credVer],
      );
      return rows[0] || null;
    },
  };

  const verifySpendReservation = createBoundReservationVerifier(pool);

  const vault = createCredentialVault({
    store,
    keyRing: (ver) => (ver === 'k1' ? fs.readFileSync(keyFile) : null),
    verifySpendReservation,
  });

  const credMeta = {
    tenant_id: tenantId,
    credential_id: 'canonical_dummy_check',
    credential_version: 1,
    encryption_key_version: 'k1',
  };
  const dummySecret = `sbc-dummy-${crypto.randomBytes(8).toString('hex')}`;
  const authIdem = `idem_auth_${tenantId}`;

  try {
    await vault.putEncryptedCredential(credMeta, dummySecret);

    // 1. Reserve a credential-authorized amount and record test-harness tenant ownership.
    const reservation = await ledger.reserve({
      maxChargeUsd: 1,
      idempotencyKey: authIdem,
      provider,
      category,
      tenantId,
    });
    assert.ok(reservation && reservation.id);

    const vaultInput = {
      reservation_id: reservation.id,
      reservation_idempotency_key: authIdem,
      tenant_id: tenantId,
      credential_id: credMeta.credential_id,
      credential_version: credMeta.credential_version,
      provider_name: provider,
      category,
    };

    // 2. Positive control: active, correctly bound reservation decrypts the expected secret.
    const decryptedMatches = await vault.withSpendReservedCredential(vaultInput, async (secret) => {
      const text = Buffer.isBuffer(secret) ? secret.toString('utf8') : String(secret);
      return text === dummySecret;
    });
    assert.equal(decryptedMatches, true);

    // 3. A wrong tenant must be rejected without invoking the credential callback.
    let wrongTenantInvoked = false;
    await assert.rejects(
      () =>
        vault.withSpendReservedCredential(
          { ...vaultInput, tenant_id: wrongTenantId },
          async () => {
            wrongTenantInvoked = true;
            throw new Error('WRONG_TENANT_MUST_NOT_DECRYPT');
          },
        ),
      (err) => err && err.message !== 'WRONG_TENANT_MUST_NOT_DECRYPT',
    );
    assert.equal(wrongTenantInvoked, false);

    // 3a. Ownership is durably persisted and immutable.
    const [bindingRows] = await pool.execute(
      'SELECT tenant_id FROM sbc_ai_reservation_tenant_bindings WHERE reservation_id = ?',
      [reservation.id],
    );
    assert.equal(bindingRows.length, 1);
    assert.equal(bindingRows[0].tenant_id, tenantId);
    await assert.rejects(
      () => repository.transaction((tx) => tx.bindReservationToTenant({
        reservationId: reservation.id,
        tenantId: wrongTenantId,
      })),
      (err) => err && err.code === 'SBC_RESERVATION_TENANT_IMMUTABLE',
    );
    const [bindingAfterConflict] = await pool.execute(
      'SELECT tenant_id FROM sbc_ai_reservation_tenant_bindings WHERE reservation_id = ?',
      [reservation.id],
    );
    assert.equal(bindingAfterConflict[0].tenant_id, tenantId);

    // 3b. A failure after both inserts rolls both rows back.
    const rollbackReservationId = crypto.randomUUID();
    const rollbackIdempotencyKey = `rollback_${tenantId}`;
    await assert.rejects(
      () => repository.transaction(async (tx) => {
        await tx.lockWeek(reservation.weekStart);
        await tx.insertReservation({
          id: rollbackReservationId,
          idempotencyKey: rollbackIdempotencyKey,
          provider,
          category,
          weekStart: reservation.weekStart,
          maxChargeUsd: 1,
          status: 'reserved',
          createdAt: new Date().toISOString(),
          tenantId,
        });
        throw new Error('FORCE_ATOMIC_ROLLBACK');
      }),
      /FORCE_ATOMIC_ROLLBACK/,
    );
    const [rollbackRows] = await pool.execute(
      'SELECT COUNT(*) AS count FROM sbc_ai_spend_reservations WHERE reservation_id = ?',
      [rollbackReservationId],
    );
    const [rollbackBindingRows] = await pool.execute(
      'SELECT COUNT(*) AS count FROM sbc_ai_reservation_tenant_bindings WHERE reservation_id = ?',
      [rollbackReservationId],
    );
    assert.equal(Number(rollbackRows[0].count), 0);
    assert.equal(Number(rollbackBindingRows[0].count), 0);

    // 4. Release and verify the persisted reservation state.
    await ledger.release({ reservationId: reservation.id });
    const [releasedRows] = await pool.execute(
      'SELECT status, week_start FROM sbc_ai_spend_reservations WHERE reservation_id = ?',
      [reservation.id],
    );
    assert.equal(releasedRows.length, 1);
    assert.equal(releasedRows[0].status, 'released');
    const resolvedWeekStart = releasedRows[0].week_start;

    // 5. The same valid authorization input must now fail because the DB row is released.
    let callbackInvoked = false;
    await assert.rejects(
      () =>
        vault.withSpendReservedCredential(vaultInput, async () => {
          callbackInvoked = true;
          throw new Error('RELEASED_RESERVATION_MUST_NOT_DECRYPT');
        }),
      (err) => err && err.message !== 'RELEASED_RESERVATION_MUST_NOT_DECRYPT',
    );
    assert.equal(callbackInvoked, false);

    // 6. Verify an empty week baseline before the 30-way $4 concurrency test.
    const [beforeWeek] = await pool.execute(
      'SELECT CAST(reserved_usd AS CHAR) AS reserved_usd_text FROM sbc_ai_spend_weeks WHERE week_start = ?',
      [resolvedWeekStart],
    );
    assert.equal(beforeWeek.length, 1);
    assert.equal(beforeWeek[0].reserved_usd_text, '0.00000000');

    const prefix = `conc_${tenantId}`;
    const settled = await Promise.allSettled(
      Array.from({ length: 30 }, (_, idx) =>
        ledger.reserve({
          maxChargeUsd: 4,
          idempotencyKey: `${prefix}_${idx}`,
          provider,
          category,
          tenantId,
        }),
      ),
    );
    const accepted = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    const rejected = settled.filter((r) => r.status === 'rejected');

    let remainingRows = null;
    let reservedUsdText = null;
    try {
      if (accepted.length !== 25 || rejected.length !== 5) {
        console.error(
          'CONCURRENCY_DIAGNOSTIC',
          JSON.stringify(
            rejected.map((r) => ({
              code: r.reason && r.reason.code,
              errno: r.reason && r.reason.errno,
              message: r.reason && r.reason.message,
            })),
            null,
            2,
          ),
        );
      }
      assert.equal(accepted.length, 25);
      assert.equal(rejected.length, 5);
      for (const fail of rejected) {
        assert.equal(fail.reason && fail.reason.code, 'SBC_AI_BUDGET_EXCEEDED');
      }

      const [weekRows] = await pool.execute(
        'SELECT CAST(reserved_usd AS CHAR) AS reserved_usd_text FROM sbc_ai_spend_weeks WHERE week_start = ?',
        [resolvedWeekStart],
      );
      assert.equal(weekRows.length, 1);
      reservedUsdText = weekRows[0].reserved_usd_text;
      assert.equal(reservedUsdText, '100.00000000');
    } finally {
      for (const item of accepted) {
        await ledger.release({ reservationId: item.id });
        await pool.execute('DELETE FROM sbc_ai_spend_events WHERE reservation_id = ?', [item.id]);
        await pool.execute('DELETE FROM sbc_ai_reservation_tenant_bindings WHERE reservation_id = ?', [item.id]);
        await pool.execute('DELETE FROM sbc_ai_spend_reservations WHERE reservation_id = ?', [item.id]);
      }
      await pool.execute('DELETE FROM sbc_ai_spend_events WHERE reservation_id = ?', [reservation.id]);
      await pool.execute('DELETE FROM sbc_ai_reservation_tenant_bindings WHERE reservation_id = ?', [reservation.id]);
      await pool.execute('DELETE FROM sbc_ai_spend_reservations WHERE reservation_id = ?', [reservation.id]);
      const [left] = await pool.execute(
        'SELECT COUNT(*) AS cnt FROM sbc_ai_spend_reservations WHERE idempotency_key LIKE ?',
        [`${prefix}_%`],
      );
      remainingRows = Number(left[0].cnt);
      assert.equal(remainingRows, 0);
    }

    // 7. Verify Square signature, duplicate delivery idempotency, and refund HELD transition.
    const merchantId = process.env.SQUARE_SANDBOX_MERCHANT_ID;
    const notificationUrl = process.env.SQUARE_SANDBOX_NOTIFICATION_URL;
    const signatureKey = process.env.SQUARE_SANDBOX_SIGNATURE_KEY;
    const verifier = createTransactionalSquareVerifier({
      pool,
      expectedMerchantId: merchantId,
      notificationUrl,
      getSignatureKey: async () => signatureKey,
    });
    const sendSigned = (payload) => {
      const rawBody = JSON.stringify(payload);
      const signatureHeader = crypto
        .createHmac('sha256', signatureKey)
        .update(notificationUrl, 'utf8')
        .update(rawBody, 'utf8')
        .digest('base64');
      return verifier.handleWebhook({ rawBody, signatureHeader });
    };

    await pool.execute(
      `INSERT INTO square_orders (tenant_id, square_order_id, merchant_id, expected_amount_cents, currency, payment_state)
       VALUES (?, ?, ?, 49900, 'USD', 'UNPAID')`,
      [tenantId, orderId, merchantId],
    );
    const full = {
      event_id: `evt_full_${orderId}`,
      type: 'payment.updated',
      merchant_id: merchantId,
      created_at: '2027-01-01T19:00:00.000Z',
      data: {
        object: {
          payment: {
            id: `pay_${orderId}`,
            order_id: orderId,
            status: 'COMPLETED',
            amount_money: { amount: 49900, currency: 'USD' },
          },
        },
      },
    };
    await sendSigned(full);
    await sendSigned(full);
    let [outbox] = await pool.execute(
      'SELECT status FROM square_fulfillment_outbox WHERE tenant_id = ? AND square_order_id = ?',
      [tenantId, orderId],
    );
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].status, 'PENDING');

    await sendSigned({
      event_id: `evt_ref_${orderId}`,
      type: 'refund.created',
      merchant_id: merchantId,
      created_at: '2027-01-01T19:00:01.000Z',
      data: {
        object: {
          refund: {
            id: `ref_${orderId}`,
            payment_id: `pay_${orderId}`,
            status: 'COMPLETED',
            amount_money: { amount: 49900, currency: 'USD' },
          },
        },
      },
    });
    [outbox] = await pool.execute(
      'SELECT status FROM square_fulfillment_outbox WHERE tenant_id = ? AND square_order_id = ?',
      [tenantId, orderId],
    );
    assert.equal(outbox[0].status, 'HELD');

    console.log(
      JSON.stringify(
        {
          activeDecryptMatched: decryptedMatches,
          wrongTenantInvoked,
          releasedStatus: releasedRows[0].status,
          callbackInvoked,
          weekStart: resolvedWeekStart,
          acceptedCount: accepted.length,
          rejectedCount: rejected.length,
          reserved_usd_text: reservedUsdText,
          remainingRows,
          squareOutboxAfterRefund: outbox[0].status,
        },
        null,
        2,
      ),
    );
  } finally {
    await pool.execute(
      'DELETE FROM provider_credentials WHERE tenant_id = ? AND credential_id = ?',
      [tenantId, credMeta.credential_id],
    );
    await pool.execute('DELETE FROM square_fulfillment_outbox WHERE tenant_id = ?', [tenantId]);
    await pool.execute('DELETE FROM square_payment_events WHERE tenant_id = ?', [tenantId]);
    await pool.execute('DELETE FROM square_payment_records WHERE tenant_id = ?', [tenantId]);
    await pool.execute('DELETE FROM square_orders WHERE tenant_id = ?', [tenantId]);
    await pool.end();
  }
});
