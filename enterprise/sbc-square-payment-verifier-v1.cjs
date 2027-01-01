'use strict';

const crypto = require('node:crypto');

function codedError(code) {
  const error = new Error(code);
  error.code = code;
  error.error = code;
  return error;
}

function verifySignature({ notificationUrl, rawBody, signatureHeader, signatureKey }) {
  if (typeof notificationUrl !== 'string' || notificationUrl.length === 0 ||
      (!Buffer.isBuffer(rawBody) && typeof rawBody !== 'string') ||
      (typeof signatureKey !== 'string' && !Buffer.isBuffer(signatureKey)) ||
      signatureKey.length === 0 ||
      typeof signatureHeader !== 'string' ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(signatureHeader.trim())) {
    throw codedError('SBC_SQUARE_SIGNATURE_INVALID');
  }

  const rawBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
  const expected = crypto.createHmac('sha256', signatureKey)
    .update(notificationUrl, 'utf8')
    .update(rawBuf)
    .digest();
  const provided = Buffer.from(signatureHeader.trim(), 'base64');

  if (provided.length !== expected.length || !crypto.timingSafeEqual(expected, provided)) {
    throw codedError('SBC_SQUARE_SIGNATURE_INVALID');
  }

  return {
    rawBuf,
    rawSha256: crypto.createHash('sha256').update(rawBuf).digest('hex'),
  };
}

function toMysqlUtcDatetime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw codedError('SBC_SQUARE_EVENT_TIMESTAMP_INVALID');
  return date.toISOString().slice(0, 23).replace('T', ' ');
}

function parseEvent(rawBuf) {
  let event;
  try {
    event = JSON.parse(rawBuf.toString('utf8'));
  } catch (_) {
    throw codedError('SBC_SQUARE_EVENT_JSON_INVALID');
  }
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    throw codedError('SBC_SQUARE_EVENT_JSON_INVALID');
  }

  const eventId = typeof event.event_id === 'string' ? event.event_id : '';
  const eventType = typeof event.type === 'string' ? event.type : '';
  const merchantId = typeof event.merchant_id === 'string' ? event.merchant_id : '';
  const object = event.data && event.data.object && typeof event.data.object === 'object'
    ? event.data.object
    : {};
  const refund = object.refund || null;
  const payment = object.payment || null;
  const kind = refund || eventType.startsWith('refund.') ? 'REFUND' : 'PAYMENT';
  const source = kind === 'REFUND' ? refund : payment;

  if (!eventId || eventId.length > 128 || !eventType || eventType.length > 64 ||
      !merchantId || merchantId.length > 64 || !source || typeof source !== 'object') {
    throw codedError('SBC_SQUARE_EVENT_REJECTED');
  }

  const orderId = typeof source.order_id === 'string' ? source.order_id : '';
  const paymentId = kind === 'PAYMENT'
    ? (typeof source.id === 'string' ? source.id : '')
    : (typeof source.payment_id === 'string' ? source.payment_id : '');
  const money = source.amount_money && typeof source.amount_money === 'object'
    ? source.amount_money
    : {};
  const amountCents = money.amount;
  const currency = typeof money.currency === 'string' ? money.currency.toUpperCase() : '';
  const status = typeof source.status === 'string' ? source.status : '';
  const eventCreatedAt = toMysqlUtcDatetime(event.created_at);

  if ((!orderId && kind !== 'REFUND') || orderId.length > 128 || !paymentId || paymentId.length > 128 ||
      !Number.isSafeInteger(amountCents) || amountCents < 0 ||
      !/^[A-Z]{3}$/.test(currency) || !status || status.length > 32) {
    throw codedError('SBC_SQUARE_EVENT_REJECTED');
  }

  return {
    eventId,
    eventType,
    merchantId,
    orderId,
    paymentId,
    kind,
    amountCents,
    currency,
    status,
    eventCreatedAt,
  };
}

function createTransactionalSquareVerifier({
  pool,
  expectedMerchantId,
  notificationUrl,
  getSignatureKey,
} = {}) {
  if (!pool || typeof pool.getConnection !== 'function') {
    throw new TypeError('SBC_SQUARE_MYSQL_POOL_REQUIRED');
  }
  if (typeof expectedMerchantId !== 'string' || !expectedMerchantId ||
      expectedMerchantId.length > 64) {
    throw new TypeError('SBC_SQUARE_MERCHANT_ID_REQUIRED');
  }
  if (typeof notificationUrl !== 'string' || !notificationUrl) {
    throw new TypeError('SBC_SQUARE_NOTIFICATION_URL_REQUIRED');
  }
  if (typeof getSignatureKey !== 'function') {
    throw new TypeError('SBC_SQUARE_SIGNATURE_KEY_PROVIDER_REQUIRED');
  }

  async function handleWebhook({ rawBody, signatureHeader } = {}) {
    const signatureKey = await getSignatureKey();
    const verified = verifySignature({
      notificationUrl,
      rawBody,
      signatureHeader,
      signatureKey,
    });
    const event = parseEvent(verified.rawBuf);

    if (event.merchantId !== expectedMerchantId) {
      throw codedError('SBC_SQUARE_EVENT_REJECTED');
    }

    const connection = await pool.getConnection();
    let transactionOpen = false;
    try {
      await connection.beginTransaction();
      transactionOpen = true;

      let orders;
      if (event.kind === 'REFUND' && !event.orderId) {
        const [mappedOrders] = await connection.execute(
          `SELECT o.tenant_id, o.square_order_id, o.merchant_id, o.expected_amount_cents,
                  o.currency, o.payment_state
             FROM square_payment_records p
             JOIN square_orders o
               ON o.tenant_id = p.tenant_id AND o.square_order_id = p.square_order_id
            WHERE p.square_payment_id = ? AND o.merchant_id = ?
            FOR UPDATE`,
          [event.paymentId, expectedMerchantId],
        );
        orders = mappedOrders;
      } else {
        const [foundOrders] = await connection.execute(
          `SELECT tenant_id, square_order_id, merchant_id, expected_amount_cents,
                  currency, payment_state
             FROM square_orders
            WHERE merchant_id = ? AND square_order_id = ?
            FOR UPDATE`,
          [expectedMerchantId, event.orderId],
        );
        orders = foundOrders;
      }
      if (!Array.isArray(orders) || orders.length !== 1) {
        throw codedError('SBC_SQUARE_ORDER_NOT_FOUND');
      }
      const order = orders[0];

      if (String(order.merchant_id) !== event.merchantId ||
          String(order.currency).toUpperCase() !== event.currency) {
        throw codedError('SBC_SQUARE_ORDER_MISMATCH');
      }

      try {
        await connection.execute(
          `INSERT INTO square_payment_events (
             event_id, tenant_id, square_order_id, square_payment_id,
             event_kind, payment_status, amount_cents, currency,
             event_created_at_utc, raw_body_sha256
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            event.eventId,
            order.tenant_id,
            order.square_order_id,
            event.paymentId,
            event.kind,
            event.status,
            event.amountCents,
            event.currency,
            event.eventCreatedAt,
            verified.rawSha256,
          ],
        );
      } catch (insertError) {
        if (insertError && insertError.code === 'ER_DUP_ENTRY') {
          const [existingRows] = await connection.execute(
            'SELECT raw_body_sha256 FROM square_payment_events WHERE event_id = ?',
            [event.eventId],
          );
          if (Array.isArray(existingRows) && existingRows.length === 1) {
            await connection.rollback();
            transactionOpen = false;
            if (existingRows[0].raw_body_sha256 !== verified.rawSha256) {
              throw codedError('SBC_SQUARE_EVENT_ID_COLLISION');
            }
            return Object.freeze({
              duplicate: true,
              eventId: event.eventId,
              state: String(order.payment_state),
              unlockFulfillment: false,
              ownerReviewRequired: false,
            });
          }
        }
        throw insertError;
      }

      if (event.kind === 'REFUND') {
        await connection.execute(
          `UPDATE square_orders
              SET payment_state = 'REFUND_REVIEW'
            WHERE tenant_id = ? AND square_order_id = ?`,
          [order.tenant_id, order.square_order_id],
        );
        await connection.execute(
          `UPDATE square_fulfillment_outbox
              SET status = 'HELD'
            WHERE tenant_id = ? AND square_order_id = ? AND status = 'PENDING'`,
          [order.tenant_id, order.square_order_id],
        );
        await connection.commit();
        transactionOpen = false;
        return Object.freeze({
          duplicate: false,
          eventId: event.eventId,
          state: 'REFUND_REVIEW',
          unlockFulfillment: false,
          ownerReviewRequired: true,
        });
      }

      const [existingPayments] = await connection.execute(
        `SELECT square_order_id, event_created_at_utc
           FROM square_payment_records
          WHERE tenant_id = ? AND square_payment_id = ?
          FOR UPDATE`,
        [order.tenant_id, event.paymentId],
      );
      if (Array.isArray(existingPayments) && existingPayments.length === 1 &&
          existingPayments[0].square_order_id !== order.square_order_id) {
        throw codedError('SBC_SQUARE_PAYMENT_ORDER_MISMATCH');
      }

      await connection.execute(
        `INSERT INTO square_payment_records (
           tenant_id, square_payment_id, square_order_id, payment_status,
           amount_cents, currency, event_created_at_utc
         ) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           payment_status = IF(VALUES(event_created_at_utc) >= event_created_at_utc, VALUES(payment_status), payment_status),
           amount_cents = IF(VALUES(event_created_at_utc) >= event_created_at_utc, VALUES(amount_cents), amount_cents),
           currency = IF(VALUES(event_created_at_utc) >= event_created_at_utc, VALUES(currency), currency),
           event_created_at_utc = GREATEST(event_created_at_utc, VALUES(event_created_at_utc))`,
        [
          order.tenant_id,
          event.paymentId,
          order.square_order_id,
          event.status,
          event.amountCents,
          event.currency,
          event.eventCreatedAt,
        ],
      );

      const [sumRows] = await connection.execute(
        `SELECT COALESCE(SUM(amount_cents), 0) AS paid_cents
           FROM square_payment_records
          WHERE tenant_id = ? AND square_order_id = ? AND payment_status = 'COMPLETED'`,
        [order.tenant_id, order.square_order_id],
      );
      const paidCents = Number(sumRows[0] && sumRows[0].paid_cents || 0);
      const expectedCents = Number(order.expected_amount_cents);
      if (!Number.isSafeInteger(paidCents) || !Number.isSafeInteger(expectedCents)) {
        throw codedError('SBC_SQUARE_AMOUNT_OUT_OF_RANGE');
      }

      let state;
      let ownerReviewRequired = false;
      let unlockFulfillment = false;

      if (order.payment_state === 'REFUND_REVIEW') {
        state = 'REFUND_REVIEW';
        ownerReviewRequired = true;
      } else if (paidCents > expectedCents) {
        state = 'OVERPAID_REVIEW';
        ownerReviewRequired = true;
      } else if (paidCents === expectedCents) {
        state = 'PAID';
        const [outboxResult] = await connection.execute(
          `INSERT IGNORE INTO square_fulfillment_outbox
             (tenant_id, square_order_id, status)
           VALUES (?, ?, 'PENDING')`,
          [order.tenant_id, order.square_order_id],
        );
        unlockFulfillment = Number(outboxResult && outboxResult.affectedRows || 0) === 1;
      } else if (paidCents > 0) {
        state = 'PARTIAL';
        ownerReviewRequired = true;
      } else {
        state = 'UNPAID';
      }

      await connection.execute(
        'UPDATE square_orders SET payment_state = ? WHERE tenant_id = ? AND square_order_id = ?',
        [state, order.tenant_id, order.square_order_id],
      );
      if (state !== 'PAID') {
        await connection.execute(
          `UPDATE square_fulfillment_outbox
              SET status = 'HELD'
            WHERE tenant_id = ? AND square_order_id = ? AND status = 'PENDING'`,
          [order.tenant_id, order.square_order_id],
        );
      }
      await connection.commit();
      transactionOpen = false;

      return Object.freeze({
        duplicate: false,
        eventId: event.eventId,
        state,
        paidAmountCents: paidCents,
        expectedAmountCents: expectedCents,
        unlockFulfillment,
        ownerReviewRequired,
      });
    } catch (error) {
      if (transactionOpen) {
        try { await connection.rollback(); } catch (_) {}
      }
      throw error;
    } finally {
      connection.release();
    }
  }

  return Object.freeze({ handleWebhook });
}

module.exports = Object.freeze({
  verifySignature,
  createTransactionalSquareVerifier,
});
