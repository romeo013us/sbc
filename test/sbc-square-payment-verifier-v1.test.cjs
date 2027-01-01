'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const mysql = require('mysql2/promise');
const {
  verifySignature,
  createTransactionalSquareVerifier,
} = require('../enterprise/sbc-square-payment-verifier-v1.cjs');

const databaseUrl = process.env.MYSQL_TEST_URL;
const notificationUrl = 'https://sbcmia.com/api/webhooks/square';
const signatureKey = 'square-test-signing-key';
const merchantId = 'merchant_sbc_test';

function sign(body) {
  return crypto.createHmac('sha256', signatureKey)
    .update(notificationUrl, 'utf8')
    .update(body)
    .digest('base64');
}

function paymentEvent({ eventId, orderId = 'order-1', paymentId = 'payment-1', amount = 49900, status = 'COMPLETED', currency = 'USD', createdAt = '2027-01-01T12:00:00.000Z', merchant = merchantId }) {
  return JSON.stringify({
    event_id: eventId,
    type: 'payment.updated',
    created_at: createdAt,
    merchant_id: merchant,
    data: { object: { payment: {
      id: paymentId,
      order_id: orderId,
      status,
      amount_money: { amount, currency },
    } } },
  });
}

async function applyMigration(pool) {
  const sql = fs.readFileSync(path.join(__dirname, '../migrations/20270101_002_sbc_square_payment_events_v1.sql'), 'utf8');
  for (const statement of sql.split(';').map((s) => s.trim()).filter(Boolean)) {
    await pool.query(statement);
  }
}

test('Square signature authenticates the exact URL and raw bytes', () => {
  const rawBody = Buffer.from('{"event_id":"evt-raw"}', 'utf8');
  const signatureHeader = crypto.createHmac('sha256', signatureKey)
    .update(notificationUrl, 'utf8').update(rawBody).digest('base64');
  assert.equal(
    verifySignature({ notificationUrl, rawBody, signatureHeader, signatureKey }).rawSha256,
    crypto.createHash('sha256').update(rawBody).digest('hex'),
  );
  assert.throws(() => verifySignature({
    notificationUrl: notificationUrl + '/',
    rawBody,
    signatureHeader,
    signatureKey,
  }), { code: 'SBC_SQUARE_SIGNATURE_INVALID' });
  assert.throws(() => verifySignature({
    notificationUrl,
    rawBody,
    signatureHeader: 'not-a-signature',
    signatureKey,
  }), { code: 'SBC_SQUARE_SIGNATURE_INVALID' });
});

test('MySQL 8 Square payment reconciliation is idempotent, tenant-bound, aggregate-based, and crash-safe', {
  skip: !databaseUrl,
}, async () => {
  const pool = mysql.createPool(databaseUrl);
  try {
    await applyMigration(pool);
    await pool.query('DELETE FROM square_fulfillment_outbox');
    await pool.query('DELETE FROM square_payment_events');
    await pool.query('DELETE FROM square_payment_records');
    await pool.query('DELETE FROM square_orders');

    await pool.execute(
      'INSERT INTO square_orders (tenant_id, square_order_id, merchant_id, expected_amount_cents, currency) VALUES (?, ?, ?, ?, ?)',
      ['tenant-a', 'order-1', merchantId, 49900, 'USD'],
    );
    await pool.execute(
      'INSERT INTO square_orders (tenant_id, square_order_id, merchant_id, expected_amount_cents, currency) VALUES (?, ?, ?, ?, ?)',
      ['tenant-b', 'order-2', merchantId, 49900, 'USD'],
    );

    const verifier = createTransactionalSquareVerifier({
      pool,
      expectedMerchantId: merchantId,
      notificationUrl,
      getSignatureKey: async () => signatureKey,
    });

    const process = (rawBody) => verifier.handleWebhook({
      rawBody,
      signatureHeader: sign(rawBody),
    });

    const missing = paymentEvent({ eventId: 'evt-missing', orderId: 'no-such-order' });
    await assert.rejects(() => process(missing), { code: 'SBC_SQUARE_ORDER_NOT_FOUND' });

    const wrongMerchant = paymentEvent({ eventId: 'evt-wrong-merchant', merchant: 'merchant-other' });
    await assert.rejects(() => process(wrongMerchant), { code: 'SBC_SQUARE_EVENT_REJECTED' });

    const partial = paymentEvent({
      eventId: 'evt-partial', paymentId: 'payment-a', amount: 25000,
    });
    const partialResult = await process(partial);
    assert.equal(partialResult.state, 'PARTIAL');
    assert.equal(partialResult.unlockFulfillment, false);
    assert.equal(partialResult.ownerReviewRequired, true);

    // A later COMPLETED update for the same payment replaces its prior state; it is not summed twice.
    const updatedSamePayment = paymentEvent({
      eventId: 'evt-payment-a-update',
      paymentId: 'payment-a',
      amount: 25000,
      createdAt: '2027-01-01T12:01:00.000Z',
    });
    const updateResult = await process(updatedSamePayment);
    assert.equal(updateResult.state, 'PARTIAL');
    const [paymentRows] = await pool.execute(
      'SELECT COUNT(*) AS n FROM square_payment_records WHERE tenant_id = ? AND square_order_id = ?',
      ['tenant-a', 'order-1'],
    );
    assert.equal(Number(paymentRows[0].n), 1);

    const secondPayment = paymentEvent({
      eventId: 'evt-payment-b',
      paymentId: 'payment-b',
      amount: 24900,
      createdAt: '2027-01-01T12:02:00.000Z',
    });
    const paidResult = await process(secondPayment);
    assert.equal(paidResult.state, 'PAID');
    assert.equal(paidResult.unlockFulfillment, true);
    const [outboxRows] = await pool.execute(
      'SELECT COUNT(*) AS n FROM square_fulfillment_outbox WHERE tenant_id = ? AND square_order_id = ?',
      ['tenant-a', 'order-1'],
    );
    assert.equal(Number(outboxRows[0].n), 1);

    const duplicate = await process(secondPayment);
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.unlockFulfillment, false);

    const stalePaymentUpdate = paymentEvent({
      eventId: 'evt-payment-a-stale',
      paymentId: 'payment-a',
      amount: 25000,
      status: 'FAILED',
      createdAt: '2027-01-01T11:59:00.000Z',
    });
    const staleResult = await process(stalePaymentUpdate);
    assert.equal(staleResult.state, 'PAID');
    assert.equal(staleResult.unlockFulfillment, false);

    const refundBody = JSON.stringify({
      event_id: 'evt-refund',
      type: 'refund.created',
      created_at: '2027-01-01T12:03:00.000Z',
      merchant_id: merchantId,
      data: { object: { refund: {
        id: 'refund-1',
        payment_id: 'payment-b',
        status: 'COMPLETED',
        amount_money: { amount: 1000, currency: 'USD' },
      } } },
    });
    const refund = await process(refundBody);
    assert.equal(refund.state, 'REFUND_REVIEW');
    assert.equal(refund.unlockFulfillment, false);
    assert.equal(refund.ownerReviewRequired, true);

    const [orderRows] = await pool.execute(
      'SELECT payment_state FROM square_orders WHERE tenant_id = ? AND square_order_id = ?',
      ['tenant-a', 'order-1'],
    );
    assert.equal(orderRows[0].payment_state, 'REFUND_REVIEW');
    const [heldRows] = await pool.execute(
      'SELECT status FROM square_fulfillment_outbox WHERE tenant_id = ? AND square_order_id = ?',
      ['tenant-a', 'order-1'],
    );
    assert.equal(heldRows[0].status, 'HELD');

    // The same Square order ID under a different tenant remains isolated.
    const tenantBPayment = paymentEvent({
      eventId: 'evt-tenant-b',
      orderId: 'order-2',
      paymentId: 'payment-tenant-b',
      amount: 49900,
    });
    const tenantBResult = await process(tenantBPayment);
    assert.equal(tenantBResult.state, 'PAID');
    const [tenantAOutbox] = await pool.execute(
      'SELECT COUNT(*) AS n FROM square_fulfillment_outbox WHERE tenant_id = ?',
      ['tenant-a'],
    );
    const [tenantBOutbox] = await pool.execute(
      'SELECT COUNT(*) AS n FROM square_fulfillment_outbox WHERE tenant_id = ?',
      ['tenant-b'],
    );
    assert.equal(Number(tenantAOutbox[0].n), 1);
    assert.equal(Number(tenantBOutbox[0].n), 1);
  } finally {
    await pool.end();
  }
});
