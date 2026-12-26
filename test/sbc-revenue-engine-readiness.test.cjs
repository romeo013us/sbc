'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildRevenueEngineReadiness } = require('../enterprise/sbc-revenue-engine-readiness.cjs');
const route = require('../routes/sbc-revenue-engine-readiness.cjs');

const base = {
  env: {
    SBC_AUTOMATION_TENANT_ID: '1',
    SBC_REVENUE_AUTOPILOT_ENABLED: 'true',
    SBC_REVENUE_AUTOPILOT_BATCH: '5',
    SBC_REVENUE_AUTOPILOT_INTERVAL_MS: '600000',
    SBC_GOD_TIER_REVENUE_ENABLED: 'true',
    SBC_MESSAGING_OUTBOX_DISPATCH_ENABLED: '1',
    SBC_SMART_CHECKOUT_ENABLED: 'true'
  },
  writerReady: true,
  paused: false,
  runtimeRole: 'writer',
  squareConfigured: true,
  officeBoxCheckoutReady: true,
  officeBoxRevenueRouteRegistered: true,
  revenueAutopilotRuntime: { scheduled: true, workerLeader: true, lastAttemptAt: '2026-12-26T17:00:00.000Z', lastCycleAt: '2026-12-26T17:00:00.000Z', lastResult: { sent: 1 } },
  revenueReconciliationRuntime: { configured: true, scheduled: true, workerLeader: true, lastAttemptAt: '2026-12-26T17:00:00.000Z', lastCycleAt: '2026-12-26T17:00:00.000Z', lastResult: { processed: 2 } },
  organicCampaignsRegistered: true,
  gates: {}
};

test('reports configured workers as eligible only when writer and runtime gates permit', () => {
  const result = buildRevenueEngineReadiness(base);
  assert.equal(result.readOnly, true);
  assert.equal(result.checks.revenueAutopilot.gateEligible, true);
  assert.equal(result.checks.revenueAutopilot.execution, 'scheduled');
  assert.equal(result.checks.revenueAutopilot.runtime.workerLeader, true);
  assert.equal(result.checks.revenueAutopilot.runtime.lastResult.sent, 1);
  assert.match(result.checks.revenueAutopilot.firstTouchBehavior, /recorded consent/);
  assert.match(result.checks.revenueAutopilot.firstTouchBehavior, /email-only records are held for owner review/);
  assert.equal(result.checks.legacyFollowups.enabled, false);
  assert.equal(result.checks.legacyFollowups.status, 'held_for_review');
  assert.equal(result.checks.paidOrderReconciliation.gateEligible, true);
  assert.equal(result.checks.paidOrderReconciliation.execution, 'scheduled');
  assert.equal(result.checks.paidOrderReconciliation.runtime.workerLeader, true);
  assert.equal(result.checks.paidOrderReconciliation.runtime.lastResult.processed, 2);
  assert.equal(result.checks.outboundDispatch.policyEligible, true);
  assert.equal(result.checks.outboundDispatch.execution, 'not_verified');
  assert.equal(result.checks.smartCheckout.gateEligible, true);
  assert.equal(result.checks.officeBoxSubscriptionCheckout.gateEligible, true);
  assert.equal(result.checks.officeBoxSubscriptionCheckout.execution, 'not_verified');
  assert.equal(result.checks.officeBoxRevenueEvidence.routeRegistered, true);
  assert.match(result.checks.officeBoxRevenueEvidence.coverage, /direct Stripe subscriptions are not included/);
  assert.equal(result.checks.organicCampaigns.publishing, 'not_verified');
  assert.equal(result.productionActivationPerformed, false);
});

test('routine automation gate blocks paid-order reconciliation readiness', () => {
  const result = buildRevenueEngineReadiness({ ...base, gates: { routineAutomation: true } });
  assert.equal(result.checks.paidOrderReconciliation.gateEligible, false);
  assert.equal(result.checks.paidOrderReconciliation.status, 'blocked');
  assert(result.blockers.includes('REVENUE_RECONCILIATION_RUNTIME_GATE_BLOCKED'));
});

test('reports reconciliation as not scheduled until a worker leader owns its timer', () => {
  const result = buildRevenueEngineReadiness({ ...base, revenueReconciliationRuntime: { configured: true, scheduled: false, workerLeader: false } });
  assert.equal(result.checks.paidOrderReconciliation.execution, 'not_scheduled');
  assert.equal(result.checks.paidOrderReconciliation.runtime.workerLeader, false);
});

test('reports the autopilot as not scheduled when no worker leader owns it', () => {
  const result = buildRevenueEngineReadiness({ ...base, revenueAutopilotRuntime: { scheduled: false, workerLeader: false } });
  assert.equal(result.checks.revenueAutopilot.execution, 'not_scheduled');
  assert.equal(result.checks.revenueAutopilot.runtime.workerLeader, false);
});

test('fails closed when writer lease or recovery readiness is unavailable', () => {
  const result = buildRevenueEngineReadiness({ ...base, writerReady: false });
  for (const key of ['revenueAutopilot', 'paidOrderReconciliation', 'outboundDispatch']) {
    assert.equal(result.checks[key].gateEligible ?? result.checks[key].policyEligible, false);
    assert.equal(result.checks[key].status, 'blocked');
  }
  assert(result.blockers.includes('WRITER_GATE_NOT_READY'));
});

test('requires a valid tenant before autopilot is considered configured', () => {
  const result = buildRevenueEngineReadiness({ ...base, env: { ...base.env, SBC_AUTOMATION_TENANT_ID: '0' } });
  assert.equal(result.tenantConfigured, false);
  assert.equal(result.checks.revenueAutopilot.configured, false);
  assert(result.blockers.includes('AUTOMATION_TENANT_NOT_CONFIGURED'));
});

test('respects autonomy pause and per-engine runtime gates', () => {
  const result = buildRevenueEngineReadiness({
    ...base,
    paused: true,
    gates: { revenueAutopilot: true, revenueReconciliation: true, autonomousOutreach: true, newCheckouts: true }
  });
  for (const key of ['revenueAutopilot', 'paidOrderReconciliation', 'outboundDispatch', 'smartCheckout']) {
    assert.equal(result.checks[key].gateEligible ?? result.checks[key].policyEligible, false);
  }
  const outreachBlocked = buildRevenueEngineReadiness({ ...base, gates: { autonomousOutreach: true } });
  assert.equal(outreachBlocked.checks.revenueAutopilot.gateEligible, false);
  assert.equal(outreachBlocked.checks.revenueAutopilot.status, 'blocked');
  assert(result.blockers.includes('AUTONOMY_PAUSED'));
  assert(result.blockers.includes('NEW_CHECKOUTS_RUNTIME_GATE_BLOCKED'));
});

test('does not treat checkout as configured without Square readiness', () => {
  const result = buildRevenueEngineReadiness({ ...base, squareConfigured: false });
  assert.equal(result.checks.smartCheckout.configured, false);
  assert.equal(result.checks.smartCheckout.gateEligible, false);
});

test('does not treat messaging as configured outside the writer role', () => {
  const result = buildRevenueEngineReadiness({ ...base, runtimeRole: 'preview' });
  assert.equal(result.checks.outboundDispatch.configured, false);
  assert.equal(result.checks.outboundDispatch.policyEligible, false);
});

test('bounds autopilot batch size and interval', () => {
  const result = buildRevenueEngineReadiness({
    ...base,
    env: { ...base.env, SBC_REVENUE_AUTOPILOT_BATCH: '99', SBC_REVENUE_AUTOPILOT_INTERVAL_MS: '1' }
  });
  assert.equal(result.checks.revenueAutopilot.batchSize, 10);
  assert.equal(result.checks.revenueAutopilot.intervalMs, 300000);
});

test('never exposes environment values or tenant identifiers', () => {
  const result = buildRevenueEngineReadiness(base);
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes('SBC_AUTOMATION_TENANT_ID'), false);
  assert.equal(serialized.includes('"1"'), false);
  assert.equal(serialized.includes('SBC_SMART_CHECKOUT_ENABLED'), false);
});

test('route is owner-gated and serves a no-store read-only snapshot', () => {
  const routes = {};
  const app = { get: (path, ...handlers) => { routes[path] = handlers; } };
  const auth = () => {};
  const ownerOnly = () => {};
  route.register(app, { auth, ownerOnly, getSnapshot: () => base });
  assert.equal(routes['/api/sbc/revenue-engine/readiness'][0], auth);
  assert.equal(routes['/api/sbc/revenue-engine/readiness'][1], ownerOnly);
  let payload, cache;
  const res = {
    setHeader: (name, value) => { if (name === 'Cache-Control') cache = value; },
    json: value => { payload = value; }
  };
  routes['/api/sbc/revenue-engine/readiness'][2]({}, res);
  assert.equal(cache, 'no-store');
  assert.equal(payload.readOnly, true);
});

test('Revenue Autopilot pulse honors the autonomous outreach kill switch', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = server.indexOf('const revenueAutopilotPulse=async()=>');
  const end = server.indexOf('const revenueAutopilotEnabled=', start);
  assert(start >= 0 && end > start);
  assert.match(server.slice(start, end), /RUNTIME_GATE\.blocked\('AUTONOMOUS_OUTREACH'\)/);
});

test('paid-order reconciliation pulse honors autonomy, runtime, writer, and recovery gates', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = server.indexOf('const godTierRevenuePulse=async()=>');
  const end = server.indexOf('godTierRevenuePulse(); sbcBackgroundTimers.push', start);
  assert(start >= 0 && end > start);
  const pulse = server.slice(start, end);
  assert.match(pulse, /db\.fantastic4\?\.autonomous\?\.paused/);
  assert.match(pulse, /RUNTIME_GATE\.blocked\('REVENUE_RECONCILIATION'\)/);
  assert.match(pulse, /RUNTIME_GATE\.blocked\('ROUTINE_AUTOMATION'\)/);
  assert.match(pulse, /!sbcWriterLeaseReady\|\|MYSQL_RECOVERY_REQUIRED/);
});

test('server registers both the runtime readiness endpoint and Office Box evidence endpoint', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /routes\/sbc-revenue-engine-readiness\.cjs'\)\.register/);
  assert.match(server, /enterprise\/sbc-officebox-revenue360\.cjs'\)\.register/);
  assert.match(server, /officeBoxCheckoutReady:/);
});


test('Sales Command exposes an owner-visible, read-only Revenue Engine readiness panel', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'sbc-sales-command.html'), 'utf8');
  const script = fs.readFileSync(path.join(__dirname, '..', 'public', 'sbc-revenue-engine-readiness.js'), 'utf8');
  assert.match(html, /id="sbcRevenueEngineReadiness"/);
  assert.match(html, /sbc-revenue-engine-readiness\.js/);
  assert.match(script, /\/api\/sbc\/revenue-engine\/readiness/);
  assert.match(script, /data\.readOnly\s*!==\s*true/);
  assert.match(script, /textContent/);
  assert.match(script, /lastBlockedReason/);
  assert.match(script, /lastErrorCode/);
  assert.match(script, /Last blocked:/);
  assert.match(script, /Last error:/);
  assert.doesNotMatch(script, /fetch\([^)]*,\s*\{[^}]*method:\s*['"]POST['"]/s);
});
