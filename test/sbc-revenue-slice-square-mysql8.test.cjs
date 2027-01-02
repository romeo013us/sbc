'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const mysql = require('mysql2/promise');

const { createRevenueSliceBootstrap } = require('../enterprise/sbc-revenue-slice-bootstrap-v1.cjs');

test(
  'bootstrap squareVerifier transitions UNPAID -> PARTIAL -> PENDING outbox -> HELD on refund in MySQL 8',
  { skip: !process.env.MYSQL_TEST_URL },
  async (t) => {
    const parsed = new URL(process.env.MYSQL_TEST_URL);
    const dbName = parsed.pathname.startsWith('/') ? parsed.pathname.slice(1) : parsed.pathname;
    assert.ok(dbName.startsWith('sbc_disposable_'), 'Refusing to run against non-disposable database');

    const connConfig = {
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: dbName,
      timezone: 'Z',
    };

    const ddlConn = await mysql.createConnection({ ...connConfig, multipleStatements: true });
    try {
      await ddlConn.query(
        fs.readFileSync(path.resolve('migrations/20270101_002_sbc_square_payment_events_v1.sql'), 'utf8'),
      );
    } finally {
      await ddlConn.end();
    }

    const pool = mysql.createPool({ ...connConfig, connectionLimit: 4 });
    const forbiddenRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sbc-square-mysql-'));
    t.after(async () => {
      await pool.end();
      fs.rmSync(forbiddenRoot, { recursive: true, force: true });
    });

    const merchantId = 'merch_sandbox';
    const notificationUrl = 'https://sbcmia.com';
    const signatureKey = 'sandbox-webhook-sig-key';
    const tenantId = `sbc_sq_${crypto.randomBytes(4).toString('hex')}`;
    const orderId = `sq_ord_${crypto.randomBytes(4).toString('hex')}`;

    const bootstrap = createRevenueSliceBootstrap({
      pool,
      credentialStore: { insert: async () => {}, findVersion: async () => null },
      verifySpendReservation: async () => null,
      level2Repository: {
        createApprovedExecution: async () => {},
        claimExecution: async () => {},
      },
      humanReviewStore: { enabled: true, list: async () => [] },
      keyFiles: {},
      forbiddenRoots: [forbiddenRoot],
      expectedMerchantId: merchantId,
      notificationUrl,
      getSignatureKey: async () => signatureKey,
    });

    const sendSigned = (payload) => {
      const rawBody = JSON.stringify(payload);
      const signatureHeader = crypto.createHmac('sha256', signatureKey)
        .update(notificationUrl, 'utf8')
        .update(rawBody, 'utf8')
        .digest('base64');
      return bootstrap.squareVerifier.handleWebhook({ rawBody, signatureHeader });
    };

    try {
      await pool.execute(
        `INSERT INTO square_orders
          (tenant_id, square_order_id, merchant_id, expected_amount_cents, currency, payment_state)
         VALUES (?, ?, ?, 49900, 'USD', 'UNPAID')`,
        [tenantId, orderId, merchantId],
      );

      await sendSigned({
        event_id: `evt_part_${orderId}`,
        type: 'payment.updated',
        merchant_id: merchantId,
        created_at: '2027-01-02T02:25:01.000Z',
        data: {
          object: {
            payment: {
              id: `pay_1_${orderId}`,
              order_id: orderId,
              status: 'COMPLETED',
              amount_money: { amount: 20000, currency: 'USD' },
            },
          },
        },
      });

      let [orders] = await pool.execute(
        'SELECT payment_state FROM square_orders WHERE tenant_id = ? AND square_order_id = ?',
        [tenantId, orderId],
      );
      assert.equal(orders[0].payment_state, 'PARTIAL');
      let [outbox] = await pool.execute(
        'SELECT status FROM square_fulfillment_outbox WHERE tenant_id = ? AND square_order_id = ?',
        [tenantId, orderId],
      );
      assert.equal(outbox.length, 0);

      const fullPayload = {
        event_id: `evt_full_${orderId}`,
        type: 'payment.updated',
        merchant_id: merchantId,
        created_at: '2027-01-02T02:25:02.000Z',
        data: {
          object: {
            payment: {
              id: `pay_2_${orderId}`,
              order_id: orderId,
              status: 'COMPLETED',
              amount_money: { amount: 29900, currency: 'USD' },
            },
          },
        },
      };
      await sendSigned(fullPayload);
      const duplicateResult = await sendSigned(fullPayload);
      assert.equal(duplicateResult.duplicate, true);

      [orders] = await pool.execute(
        'SELECT payment_state FROM square_orders WHERE tenant_id = ? AND square_order_id = ?',
        [tenantId, orderId],
      );
      assert.equal(orders[0].payment_state, 'PAID');
      [outbox] = await pool.execute(
        'SELECT status FROM square_fulfillment_outbox WHERE tenant_id = ? AND square_order_id = ?',
        [tenantId, orderId],
      );
      assert.equal(outbox.length, 1);
      assert.equal(outbox[0].status, 'PENDING');

      await sendSigned({
        event_id: `evt_ref_${orderId}`,
        type: 'refund.created',
        merchant_id: merchantId,
        created_at: '2027-01-02T02:25:03.000Z',
        data: {
          object: {
            refund: {
              id: `ref_1_${orderId}`,
              payment_id: `pay_2_${orderId}`,
              status: 'COMPLETED',
              amount_money: { amount: 29900, currency: 'USD' },
            },
          },
        },
      });
      [orders] = await pool.execute(
        'SELECT payment_state FROM square_orders WHERE tenant_id = ? AND square_order_id = ?',
        [tenantId, orderId],
      );
      assert.equal(orders[0].payment_state, 'REFUND_REVIEW');
      [outbox] = await pool.execute(
        'SELECT status FROM square_fulfillment_outbox WHERE tenant_id = ? AND square_order_id = ?',
        [tenantId, orderId],
      );
      assert.equal(outbox.length, 1);
      assert.equal(outbox[0].status, 'HELD');
    } finally {
      await pool.execute('DELETE FROM square_fulfillment_outbox WHERE tenant_id = ?', [tenantId]);
      await pool.execute('DELETE FROM square_payment_events WHERE tenant_id = ?', [tenantId]);
      await pool.execute('DELETE FROM square_payment_records WHERE tenant_id = ?', [tenantId]);
      await pool.execute('DELETE FROM square_orders WHERE tenant_id = ?', [tenantId]);
    }
  },
);
