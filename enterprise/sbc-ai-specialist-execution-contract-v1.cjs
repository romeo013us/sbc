'use strict';

const crypto = require('node:crypto');
const registry = require('./sbc-ai-specialist-registry-v1.cjs');
const contextEvidence = require('./sbc-ai-context-evidence-v1.cjs');
const CONTEXT_AUTHORITY = process.env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET
  ? contextEvidence.createContextEvidenceAuthority({ secret: process.env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET })
  : null;

const VERSION = '1.0.0';
const RESTRICTED_ACTIONS = new Set([
  'outreach', 'pricing_exception', 'checkout', 'payment',
  'fulfillment_release', 'refund', 'account_changes'
]);
const ACTION_CAPABILITIES = Object.freeze({
  outreach: ['initiate_approved_contact', 'schedule_permitted_callback'],
  checkout: ['create_approved_checkout'],
  payment: ['reconcile_provider_status'],
  fulfillment_release: ['route_work', 'perform_scoped_work', 'deliver_artifact'],
  pricing_exception: [],
  refund: [],
  account_changes: []
});

function hasEvidence(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).some(key => hasEvidence(value[key]));
  return true;
}

function hasVerifiedContext(value, contextScope = {}) {
  if (!CONTEXT_AUTHORITY || !contextScope || typeof contextScope !== 'object') return false;
  const verified = CONTEXT_AUTHORITY.verify(value, contextScope);
  return verified.valid === true && hasEvidence(verified.value);
}

function normalizeCorrelationId(value) {
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 120);
  return crypto.randomUUID();
}

/**
 * Creates a safe, auditable invocation decision. It never invokes an LLM,
 * provider, customer, payment API, or fulfillment system.
 */
function prepareSpecialistInvocation({
  specialistId, context = {}, proposedOutput = {},
  requestedAction = 'analysis', approval = null, correlationId, contextScope = {}
} = {}) {
  const agent = registry.getAgent(specialistId);
  if (!agent) throw new Error('Unknown specialist: ' + String(specialistId || ''));

  const traceId = normalizeCorrelationId(correlationId);
  const missingInputs = agent.inputs.filter(key => !hasVerifiedContext(context[key], contextScope));
  const missingOutputs = agent.outputs.filter(key => !hasEvidence(proposedOutput[key]));
  const action = String(requestedAction || 'analysis').trim().toLowerCase();
  const restricted = RESTRICTED_ACTIONS.has(action);
  const capabilities = restricted ? (ACTION_CAPABILITIES[action] || []) : [];
  const actionAllowed = action === 'analysis' || action === 'read_only' ||
    (restricted ? capabilities.some(capability => agent.allowedActions.includes(capability))
      : agent.allowedActions.includes(action));
  const approvalValid = Boolean(
    approval && typeof approval === 'object' &&
    typeof approval.actorId === 'string' && approval.actorId.trim() &&
    approval.scope === action &&
    typeof approval.approvalId === 'string' && approval.approvalId.trim() &&
    typeof approval.approvedAt === 'string' && !Number.isNaN(Date.parse(approval.approvedAt))
  );

  const blockers = [];
  let state = 'ready_for_human_review';
  if (missingInputs.length) {
    state = 'needs_context';
    blockers.push('required_context_missing');
  } else if (!actionAllowed) {
    state = 'action_not_permitted';
    blockers.push('action_not_in_specialist_contract');
  } else if (restricted && !approvalValid) {
    state = 'requires_human_approval';
    blockers.push('scoped_human_approval_missing');
  } else if (restricted && approvalValid) {
    state = 'approval_record_unverified';
    blockers.push('authoritative_approval_verification_unavailable');
  } else if (missingOutputs.length) {
    state = 'incomplete_output';
    blockers.push('required_output_missing');
  }

  if (missingOutputs.length && !blockers.includes('required_output_missing')) {
    blockers.push('required_output_missing');
  }

  return Object.freeze({
    version: VERSION, correlationId: traceId, specialistId: agent.id,
    specialistVersion: agent.version, state,
    missingInputs: Object.freeze(missingInputs),
    missingOutputs: Object.freeze(missingOutputs),
    blockers: Object.freeze(blockers),
    requestedAction: action, restrictedAction: restricted,
    approvalRecordPresent: restricted && actionAllowed && approvalValid && missingInputs.length === 0,
    humanApprovalVerified: false,
    approvalVerification: restricted ? 'not_performed_authoritative_owner_auth_required' : 'not_applicable',
    executionEnabled: false, externalActionsAuthorized: false,
    output: Object.freeze({ ...proposedOutput }),
    policy: 'Decision and handoff preparation only. No external action is executed by this module.'
  });
}

/** Build a traceable handoff without inventing missing data or executing work. */
function createSpecialistHandoff({ fromSpecialistId, toSpecialistId, correlationId, payload = {}, contextScope = {} } = {}) {
  const from = registry.getAgent(fromSpecialistId);
  const to = registry.getAgent(toSpecialistId);
  if (!from || !to) throw new Error('Handoff requires two registered specialists');
  const traceId = normalizeCorrelationId(correlationId);
  const missingPayload = to.inputs.filter(key => !hasVerifiedContext(payload[key], contextScope));
  return Object.freeze({
    version: VERSION, correlationId: traceId,
    fromSpecialistId: from.id, toSpecialistId: to.id,
    state: missingPayload.length ? 'handoff_needs_context' : 'handoff_ready_for_review',
    missingInputs: Object.freeze(missingPayload),
    payload: Object.freeze({ ...payload }), executionEnabled: false
  });
}

module.exports = Object.freeze({
  VERSION, RESTRICTED_ACTIONS, ACTION_CAPABILITIES, hasVerifiedContext,
  prepareSpecialistInvocation, createSpecialistHandoff
});
