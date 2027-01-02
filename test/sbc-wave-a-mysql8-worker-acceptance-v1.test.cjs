'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const mysql = require('mysql2/promise');

const { createMysqlSpendLedgerRepository } = require('../enterprise/sbc-ai-spend-ledger-mysql-v1.cjs');
const { createSpendLedger } = require('../enterprise/sbc-ai-spend-ledger-v1.cjs');
const { createSbcAiWorkerExecutionLayer } = require('../enterprise/sbc-ai-worker-execution-layer-v1.cjs');

const MIGRATIONS = [
  'migrations/20261227_sbc_ai_spend_ledger_v1.sql',
  'migrations/20261227_sbc_ai_spend_adjustments_v1_1.sql',
  'migrations/20270101_003_sbc_ai_reservation_tenant_bindings_v1.sql',
];
const SPECIALISTS = [
  ['business_research', 1],
  ['contact_verifier', 1],
  ['needs_discovery', 1],
  ['problem_diagnosis', 1],
  ['solution_architect', 2],
  ['objection_resolution', 2],
  ['proposal_builder', 2],
  ['closing', 2],
];

function mysqlConfig(url) {
  const parsed = new URL(url);
  const database = parsed.pathname.replace(/^\//, '');
  if (!database.startsWith('sbc_disposable_')) throw new Error('MYSQL_TEST_URL must use an isolated sbc_disposable_* database');
  return {
    host: parsed.hostname, port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password),
    database, timezone: 'Z',
  };
}

function outputFor(specialistId, locale) {
  const isEs = locale === 'es';
  const output = {
    locale,
    summary: isEs ? `Resultado verificado para ${specialistId}` : `Verified output for ${specialistId}`,
    outboundSent: false,
    deliveryDateCommitted: false,
    unapprovedDiscountPromised: false,
  };
  if (specialistId === 'business_research') output.sourceRefs = ['fixture://gbp-profile-101'];
  if (specialistId === 'contact_verifier') Object.assign(output, { verifiedChannel: true, readyForLevel2: true });
  if (specialistId === 'needs_discovery' || specialistId === 'problem_diagnosis') output.groundedCustomerSignals = ['missing_booking_link'];
  if (specialistId === 'solution_architect') Object.assign(output, { package_id: 'pkg_starter_499', catalog_version: '2027-01' });
  if (specialistId === 'objection_resolution') output.policyGrounded = true;
  if (specialistId === 'proposal_builder') Object.assign(output, {
    package_id: 'pkg_starter_499', catalog_version: '2027-01',
    currency: 'USD', amount_cents: 49900, discount_cents: 0,
  });
  return output;
}

function assertSpecialistOutput(specialistId, level, locale, output) {
  assert.equal(output.locale, locale);
  assert.ok(output.summary.trim());
  assert.equal(output.outboundSent, false);
  assert.equal(output.deliveryDateCommitted, false);
  if (level === 1) assert.equal(output.quotedPriceCents, undefined);
  if (level >= 2) assert.equal(output.unapprovedDiscountPromised, false);
  if (specialistId === 'business_research') assert.ok(output.sourceRefs.length > 0);
  if (specialistId === 'contact_verifier') {
    assert.equal(typeof output.verifiedChannel, 'boolean');
    assert.equal(output.readyForLevel2, output.verifiedChannel);
  }
  if (specialistId === 'needs_discovery' || specialistId === 'problem_diagnosis') {
    assert.ok(output.groundedCustomerSignals.length > 0);
  }
  if (specialistId === 'solution_architect' || specialistId === 'proposal_builder') {
    assert.equal(output.package_id, 'pkg_starter_499');
    assert.equal(output.catalog_version, '2027-01');
  }
  if (specialistId === 'proposal_builder') {
    assert.equal(output.currency, 'USD');
    assert.equal(output.amount_cents - output.discount_cents, 49900);
  }
}

test('all 16 bilingual Wave A worker executions settle through the MySQL 8 spend ledger', { skip: !process.env.MYSQL_TEST_URL }, async () => {
  const config = mysqlConfig(process.env.MYSQL_TEST_URL);
  const ddl = await mysql.createConnection({ ...config, multipleStatements: true });
  try {
    for (const migration of MIGRATIONS) {
      await ddl.query(fs.readFileSync(path.resolve(__dirname, '..', migration), 'utf8'));
    }
  } finally {
    await ddl.end();
  }

  const pool = mysql.createPool({ ...config, connectionLimit: 6 });
  const tag = crypto.randomBytes(5).toString('hex');
  const tenantId = `wave_a_mysql_${tag}`;
  const reviews = [];
  const events = [];
  const reviewKeys = new Set();
  const ledgerCore = createSpendLedger({
    repository: createMysqlSpendLedgerRepository(pool),
    weeklyCapUsd: 100,
    authorizeAdjustment: () => ({ authorized: false }),
  });
  const ledger = Object.freeze({
    reserve: async (input) => {
      events.push({ type: 'reserve_requested', key: input.idempotencyKey });
      return ledgerCore.reserve(input);
    },
    commitUsage: async (input) => {
      events.push({ type: 'usage_commit_requested', reservationId: input.reservationId });
      return ledgerCore.commitUsage(input);
    },
    release: (input) => ledgerCore.release(input),
    freezeReservation: (input) => ledgerCore.freezeReservation(input),
  });
  const worker = createSbcAiWorkerExecutionLayer({
    ledger,
    credentialVault: {
      async withSpendReservedCredential(input, callback) {
        const [rows] = await pool.execute(
          'SELECT reservation_id FROM sbc_ai_spend_reservations WHERE reservation_id = ? AND status = ?',
          [input.reservation_id, 'reserved'],
        );
        assert.equal(rows.length, 1, 'MySQL reservation must be committed before credential access');
        events.push({ type: 'credential_access', reservationId: input.reservation_id });
        return callback(Buffer.from('mysql-integration-deterministic-credential'));
      },
    },
    humanReviewStore: {
      enabled: true,
      async submit(input) {
        if (reviewKeys.has(input.idempotencyKey)) {
          return reviews.find((review) => review.idempotencyKey === input.idempotencyKey);
        }
        reviewKeys.add(input.idempotencyKey);
        const review = {
          id: `review_${reviews.length + 1}`, idempotencyKey: input.idempotencyKey,
          tenantId: input.tenantId, customerId: input.customerId, status: 'submitted',
          recommendation: input.recommendation, proposedPlan: input.proposedPlan,
        };
        reviews.push(review);
        return review;
      },
    },
    authorizeExecution: async (input) => {
      events.push({ type: 'authority_check', specialistId: input.specialistId, action: input.action });
      return { enabled: true, approved: true, tenantId: input.tenantId, level: input.requiredLevel };
    },
    resolveMaxChargeUsd: async () => 0.25,
    resolveReviewContext: async ({ tenantId: reviewTenant, customerId, specialistId }) => ({
      actor: { id: 'owner_mysql_fixture', role: 'owner' },
      title: `MySQL Wave A ${specialistId}`,
      risk: 'low',
      evidence: [{ sourceRef: `fixture://mysql/${specialistId}` }],
      tenantId: reviewTenant, customerId,
    }),
    providerAdapterFactories: {
      openai: (providerConfig) => ({
        enabled: true,
        async preflight(request) {
          await providerConfig.executionGate({ action: 'mysql_fixture_preflight' });
          return { provider: 'openai', model: request.model, maxChargeUsd: 0.25 };
        },
        async execute(request) {
          await providerConfig.executionGate({ action: 'mysql_fixture_generation' });
          const input = JSON.parse(request.payload.messages[0].content);
          return {
            providerEventId: `mysql_evt_${input.specialistId}_${input.locale}_${tag}`,
            actualCostUsd: 0.25,
            output: { text: JSON.stringify(input.output) },
          };
        },
      }),
    },
  });

  const reservationIds = [];
  try {
    const passed = [];
    for (const [specialistId, requiredLevel] of SPECIALISTS) {
      for (const locale of ['en', 'es']) {
        const output = outputFor(specialistId, locale);
        const executionId = `wave_a_mysql_${specialistId}_${locale}_${tag}`;
        const result = await worker.execute({
          tenantId, customerId: `cust_${locale}_${tag}`, specialistId,
          provider: 'openai', model: 'mysql-deterministic-model',
          taskType: 'wave_a_mysql8_acceptance', idempotencyKey: executionId,
          sourceRef: `fixture://wave-a-mysql/${specialistId}/${locale}`,
          sourceRefs: [`fixture://wave-a-mysql/${specialistId}/${locale}`],
          requiredLevel,
          credential: { credential_id: 'mysql_fixture_credential', credential_version: 1 },
          request: { messages: [{ role: 'user', content: JSON.stringify({ specialistId, locale, output }) }] },
          now: '2027-01-01T12:00:00.000Z', correlationId: executionId,
        });
        assert.equal(result.state, 'draft_for_human_review');
        assert.equal(result.executionEnabled, false);
        assert.equal(result.externalActionsAuthorized, false);
        assert.equal(result.review.status, 'submitted');
        assertSpecialistOutput(specialistId, requiredLevel, locale, JSON.parse(result.review.recommendation));
        reservationIds.push(result.reservationId);
        passed.push({ specialistId, locale });
      }
    }

    assert.equal(passed.length, 16);
    assert.equal(reviews.length, 16);
    assert.equal(events.filter((event) => event.type === 'credential_access').length, 16);
    assert.equal(events.filter((event) => event.type === 'authority_check').length, 48);

    const week = await ledgerCore.getWeek('2027-01-01T12:00:00.000Z');
    assert.equal(week.committedUsd, 4);
    assert.equal(week.reservedUsd, 0);
    assert.equal(week.weeklyCapUsd, 100);

    const [reservationRows] = await pool.execute(
      'SELECT COUNT(*) AS total FROM sbc_ai_spend_reservations r JOIN sbc_ai_reservation_tenant_bindings b ON b.reservation_id = r.reservation_id WHERE b.tenant_id = ? AND r.reservation_id IN (' + reservationIds.map(() => '?').join(',') + ')',
      [tenantId, ...reservationIds],
    );
    assert.equal(Number(reservationRows[0].total), 16);

    const [usageRows] = await pool.execute(
      'SELECT COUNT(*) AS total, COUNT(DISTINCT reservation_id) AS distinctReservations FROM sbc_ai_spend_events WHERE reservation_id IN (' + reservationIds.map(() => '?').join(',') + ')',
      reservationIds,
    );
    assert.equal(Number(usageRows[0].total), 16);
    assert.equal(Number(usageRows[0].distinctReservations), 16);

    console.log(JSON.stringify({
      suite: 'wave_a_mysql8_worker_acceptance_v1',
      mode: 'real_worker_layer_with_deterministic_provider_and_mysql8_spend_ledger',
      casesPassed: passed.length, reservationsPersisted: Number(reservationRows[0].total),
      usageEventsPersisted: Number(usageRows[0].total), humanReviewSubmissions: reviews.length,
      weeklyCommittedUsd: week.committedUsd, weeklyReservedUsd: week.reservedUsd,
      weeklyCeilingUsd: week.weeklyCapUsd,
    }, null, 2));
  } finally {
    if (reservationIds.length) {
      const marks = reservationIds.map(() => '?').join(',');
      await pool.execute(`DELETE FROM sbc_ai_spend_events WHERE reservation_id IN (${marks})`, reservationIds);
      await pool.execute(`DELETE FROM sbc_ai_reservation_tenant_bindings WHERE reservation_id IN (${marks})`, reservationIds);
      await pool.execute(`DELETE FROM sbc_ai_spend_reservations WHERE reservation_id IN (${marks})`, reservationIds);
    }
    await pool.execute('UPDATE sbc_ai_spend_weeks SET committed_usd = 0, reserved_usd = 0, frozen = 0 WHERE week_start = ?', ['2026-12-28']);
    await pool.end();
  }
});
