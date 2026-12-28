'use strict';

const crypto = require('node:crypto');
const registry = require('./sbc-ai-specialist-registry-v1.cjs');

const VERSION = '1.0.0';
const RESTRICTED_ACTIONS = new Set([
  'outreach', 'pricing_exception', 'checkout', 'payment',
  'fulfillment_release', 'refund', 'account_changes'
]);

function hasEvidence(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

function normalizeCorrelationId(value) {
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 120);
  return crypto.randomUUID();
}

/**
 * Creates a safe, auditable invocation decision. This module does not call an
 * LLM, provider, customer, payment API, or fulfillment system.
 */
function prepareSpecialistInvocation({
  specialistId,
  context = {},
  proposedOutput = {},
  requestedAction = 'analysis',
  approval = null,
  correlationId
} = {}) {
  const agent = registry.getAgent(specialistId);
  if (!agent) throw new Error('Unknown specialist: ' + String(specialistId || ''));

  const traceId = normalizeCorrelationId(correlationId);
  const missingInputs = agent.inputs.filter(key => !hasEvidence(context[key]));
  const missingOutputs = agent.outputs.filter(key => !hasEvidence(proposedOutput[key]));
  const action = String(requestedAction || 'analysis').trim().toLowerCase();
  const actionAllowed = action === 'analysis' || action === 'read_only' ||
    agent.allowedActions.includes(action);
  const restricted = RESTRICTED_ACTIONS.has(action);
  const approvalValid = Boolean(
    approval && typeof approval === 'object' &&
    typeof approval.actorId === 'string' && approval.actorId.trim() &&
    approval.scope === action &&
    typeof approval.approvalId === 'string' && approval.approvalId.trim() &&
    typeof approval.approvedAt === 'string' && !Number.isNaN(Date.parse(approval.approvedAt))
  );

  let state = 'ready_for_human_review';
  const blockers = [];
  if (missingInputs.length) {
    state = 'needs_context';
    blockers.push('required_context_missing');
  }
  if (!actionAllowed) {
    state = 'action_not_permitted';
    blockers.push('action_not_in_specialist_contract');
  }
  if (restricted && !approvalValid) {
    state = 'requires_human_approval';
    blockers.push('scoped_human_approval_missing');
  }
  if (missingOutputs.length && state === 'ready_for_human_review') {
    state = 'incomplete_output';
    blockers.push('required_output_missing');
  }

  return Object.freeze({
    version: VERSION,
    correlationId: traceId,
    specialistId: agent.id,
    specialistVersion: agent.version,
    state,
    missingInputs: Object.freeze(missingInputs),
    missingOutputs: Object.freeze(missingOutputs),
    blockers: Object.freeze(blockers),
    requestedAction: action,
    restrictedAction: restricted,
    humanApprovalVerified: restricted && approvalValid,
    executionEnabled: false,
    externalActionsAuthorized: false,
    output: Object.freeze({ ...proposedOutput }),
    policy: 'Decision and handoff preparation only. No external action is executed by this module.'
  });
}

/** Build a traceable handoff without inventing missing data or executing work. */
function createSpecialistHandoff({ fromSpecialistId, toSpecialistId, correlationId, payload = {} } = {}) {
  const from = registry.getAgent(fromSpecialistId);
  const to = registry.getAgent(toSpecialistId);
  if (!from || !to) throw new Error('Handoff requires two registered specialists');
  const traceId = normalizeCorrelationId(correlationId);
  const missingPayload = to.inputs.filter(key => !hasEvidence(payload[key]));
  return Object.freeze({
    version: VERSION,
    correlationId: traceId,
    fromSpecialistId: from.id,
    toSpecialistId: to.id,
    state: missingPayload.length ? 'handoff_needs_context' : 'handoff_ready_for_review',
    missingInputs: Object.freeze(missingPayload),
    payload: Object.freeze({ ...payload }),
    executionEnabled: false
  });
}

module.exports = Object.freeze({
  VERSION,
  RESTRICTED_ACTIONS,
  prepareSpecialistInvocation,
  createSpecialistHandoff
});
