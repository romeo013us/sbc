'use strict';

function enabled(value) {
  return String(value ?? '').trim().toLowerCase() === 'true';
}

function buildRevenueEngineReadiness(input = {}) {
  const env = input.env || {};
  const gates = input.gates || {};
  const tenantId = Number(env.SBC_AUTOMATION_TENANT_ID);
  const tenantConfigured = Number.isSafeInteger(tenantId) && tenantId > 0;
  const writerReady = input.writerReady === true;
  const paused = input.paused === true;

  const autopilotConfigured = enabled(env.SBC_REVENUE_AUTOPILOT_ENABLED) && tenantConfigured;
  const autopilotBlocked = !writerReady || paused || gates.revenueAutopilot === true || gates.routineAutomation === true || gates.autonomousOutreach === true;
  const reconciliationConfigured = enabled(env.SBC_GOD_TIER_REVENUE_ENABLED);
  const reconciliationBlocked = !writerReady || paused || gates.revenueReconciliation === true || gates.routineAutomation === true;
  const outboundConfigured = String(env.SBC_MESSAGING_OUTBOX_DISPATCH_ENABLED || '') === '1'
    && String(input.runtimeRole || '') === 'writer';
  const outboundBlocked = !writerReady || paused || gates.autonomousOutreach === true;
  const checkoutConfigured = enabled(env.SBC_SMART_CHECKOUT_ENABLED) && input.squareConfigured === true;
  const checkoutBlocked = gates.newCheckouts === true;

  const checks = {
    writer: { ready: writerReady, status: writerReady ? 'ready' : 'blocked' },
    revenueAutopilot: {
      configured: autopilotConfigured,
      firstTouchBehavior: 'Can send SMS only with recorded consent or queue a human call; email-only records are held for owner review.',
      gateEligible: autopilotConfigured && !autopilotBlocked,
      execution: input.revenueAutopilotRuntime?.scheduled === true ? 'scheduled' : 'not_scheduled',
      runtime: { workerLeader: input.revenueAutopilotRuntime?.workerLeader === true, lastAttemptAt: input.revenueAutopilotRuntime?.lastAttemptAt || null, lastCycleAt: input.revenueAutopilotRuntime?.lastCycleAt || null, lastBlockedReason: input.revenueAutopilotRuntime?.lastBlockedReason || '', lastErrorAt: input.revenueAutopilotRuntime?.lastErrorAt || null, lastErrorCode: input.revenueAutopilotRuntime?.lastErrorCode || '', lastResult: input.revenueAutopilotRuntime?.lastResult || null },
      status: !autopilotConfigured ? 'not_configured' : autopilotBlocked ? 'blocked' : 'eligible',
      intervalMs: Math.max(300000, Number(env.SBC_REVENUE_AUTOPILOT_INTERVAL_MS || 600000)),
      batchSize: Math.max(1, Math.min(10, Number(env.SBC_REVENUE_AUTOPILOT_BATCH || 5)))
    },
    legacyFollowups: {
      enabled: false,
      status: 'held_for_review',
      reason: 'LEGACY_MARKETING_FOLLOWUPS_HELD_FOR_REVIEW'
    },
    paidOrderReconciliation: {
      configured: reconciliationConfigured,
      gateEligible: reconciliationConfigured && !reconciliationBlocked,
      execution: input.revenueReconciliationRuntime?.scheduled === true ? (reconciliationConfigured ? 'scheduled' : 'scheduled_disabled') : 'not_scheduled',
      runtime: { workerLeader: input.revenueReconciliationRuntime?.workerLeader === true, intervalMs: input.revenueReconciliationRuntime?.intervalMs || null, lastAttemptAt: input.revenueReconciliationRuntime?.lastAttemptAt || null, lastCycleAt: input.revenueReconciliationRuntime?.lastCycleAt || null, lastBlockedReason: input.revenueReconciliationRuntime?.lastBlockedReason || '', lastErrorAt: input.revenueReconciliationRuntime?.lastErrorAt || null, lastErrorCode: input.revenueReconciliationRuntime?.lastErrorCode || '', lastResult: input.revenueReconciliationRuntime?.lastResult || null },
      status: !reconciliationConfigured ? 'not_configured' : reconciliationBlocked ? 'blocked' : 'eligible'
    },
    outboundDispatch: {
      configured: outboundConfigured,
      policyEligible: outboundConfigured && !outboundBlocked,
      execution: 'not_verified',
      status: !outboundConfigured ? 'not_configured' : outboundBlocked ? 'blocked' : 'eligible',
      note: 'Eligibility does not bypass per-recipient consent, suppression, or owner policies.'
    },
    smartCheckout: {
      configured: checkoutConfigured,
      gateEligible: checkoutConfigured && !checkoutBlocked,
      status: !checkoutConfigured ? 'not_configured' : checkoutBlocked ? 'blocked' : 'eligible'
    },
    officeBoxSubscriptionCheckout: {
      configured: input.officeBoxCheckoutReady === true,
      gateEligible: input.officeBoxCheckoutReady === true,
      execution: 'not_verified',
      status: input.officeBoxCheckoutReady === true ? 'eligible' : 'blocked',
      note: 'Customer must explicitly accept the monthly plan; Square provider readback and paid-order evidence remain required.'
    },
    officeBoxRevenueEvidence: {
      routeRegistered: input.officeBoxRevenueRouteRegistered === true,
      runtime: 'not_verified',
      coverage: 'Square production monthly checkout orders only; direct Stripe subscriptions are not included.'
    },
    organicCampaigns: {
      routeRegistered: input.organicCampaignsRegistered === true,
      publishing: 'not_verified',
      note: 'Route registration does not prove provider authorization or successful publishing.'
    }
  };

  const blockers = [];
  if (!writerReady) blockers.push('WRITER_GATE_NOT_READY');
  if (!tenantConfigured) blockers.push('AUTOMATION_TENANT_NOT_CONFIGURED');
  if (paused) blockers.push('AUTONOMY_PAUSED');
  if (gates.revenueAutopilot || gates.routineAutomation) blockers.push('REVENUE_AUTOPILOT_RUNTIME_GATE_BLOCKED');
  if (gates.revenueReconciliation || gates.routineAutomation) blockers.push('REVENUE_RECONCILIATION_RUNTIME_GATE_BLOCKED');
  if (gates.autonomousOutreach) blockers.push('AUTONOMOUS_OUTREACH_RUNTIME_GATE_BLOCKED');
  if (gates.newCheckouts) blockers.push('NEW_CHECKOUTS_RUNTIME_GATE_BLOCKED');

  return {
    ok: true,
    readOnly: true,
    generatedAt: input.generatedAt || new Date().toISOString(),
    tenantConfigured,
    paused,
    runtimeRole: String(input.runtimeRole || 'unknown'),
    checks,
    blockers: [...new Set(blockers)],
    productionActivationPerformed: false
  };
}

module.exports = { buildRevenueEngineReadiness, enabled };
