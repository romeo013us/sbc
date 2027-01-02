'use strict';

function codedError(code, message = code) {
  const error = new Error(message);
  error.code = code;
  error.error = code;
  return error;
}

function requireString(value, code) {
  if (typeof value !== 'string' || !value.trim()) throw codedError(code);
  return value.trim();
}

function createRevenueSliceRunner({
  workerExecutionLayer,
  level2Repository,
  squareVerifier,
  liveCustomerActionsEnabled = false,
  fulfillmentDispatchEnabled = false,
} = {}) {
  if (liveCustomerActionsEnabled !== false || fulfillmentDispatchEnabled !== false) {
    throw codedError('SBC_LIVE_SLICE_ACTIONS_LOCKED');
  }
  if (!workerExecutionLayer || typeof workerExecutionLayer.execute !== 'function' ||
      !level2Repository || typeof level2Repository.preflightLevel2Action !== 'function' ||
      !squareVerifier || typeof squareVerifier.handleWebhook !== 'function') {
    throw codedError('SBC_REVENUE_SLICE_DEPS_REQUIRED');
  }

  async function runBilingualProposalDraft({ tenantId, locale, workerInput, level2Payload } = {}) {
    tenantId = requireString(tenantId, 'SBC_TENANT_REQUIRED');
    if (locale !== 'en' && locale !== 'es') throw codedError('SBC_UNSUPPORTED_LOCALE');
    if (!workerInput || typeof workerInput !== 'object' || Array.isArray(workerInput) ||
        !workerInput.request || !Array.isArray(workerInput.request.messages) ||
        workerInput.request.messages.length === 0) {
      throw codedError('SBC_WORKER_INPUT_REQUIRED');
    }
    const customerId = requireString(workerInput.customerId, 'SBC_CUSTOMER_REQUIRED');
    if (!level2Payload || typeof level2Payload !== 'object' ||
        level2Payload.tenant_id !== tenantId || level2Payload.customer_id !== customerId) {
      throw codedError('SBC_TENANT_OR_CUSTOMER_MISMATCH');
    }

    // This is a deterministic Level 2 preflight only. It does not create or consume
    // an approval, claim an execution, create a Square order, or authorize delivery.
    const preflightToken = await level2Repository.preflightLevel2Action(level2Payload);
    const languageInstruction = locale === 'es'
      ? 'Responde exclusivamente en español. Actúa como un asesor de cuentas de SBC: diagnostica las necesidades del negocio y prepara un borrador consultivo, claro y preciso.'
      : 'Respond exclusively in English. Act as an SBC account manager: diagnose the business needs and prepare a clear, precise consultative draft.';
    const existingSystem = typeof workerInput.request.system === 'string'
      ? workerInput.request.system.trim()
      : '';
    const draftResult = await workerExecutionLayer.execute({
      ...workerInput,
      tenantId,
      customerId,
      request: {
        ...workerInput.request,
        system: [existingSystem, languageInstruction].filter(Boolean).join('\n\n'),
      },
    });

    if (!draftResult || draftResult.executionEnabled !== false ||
        draftResult.externalActionsAuthorized !== false ||
        draftResult.state !== 'draft_for_human_review') {
      throw codedError('SBC_WORKER_DRAFT_NOT_FAIL_CLOSED');
    }

    return Object.freeze({
      tenantId,
      customerId,
      locale,
      level2State: 'preflight_only_pending_human_review',
      preflightToken,
      reviewStatus: 'draft_pending_human_review',
      outboundAuthorized: false,
      fulfillmentDispatchAuthorized: false,
      draftResult,
    });
  }

  async function ingestSignedSquareEvent({ rawBody, signatureHeader } = {}) {
    if ((!Buffer.isBuffer(rawBody) && typeof rawBody !== 'string') ||
        (Buffer.isBuffer(rawBody) ? rawBody.length === 0 : !rawBody) ||
        typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
      throw codedError('SBC_SQUARE_WEBHOOK_INPUT_REQUIRED');
    }
    const verifiedResult = await squareVerifier.handleWebhook({ rawBody, signatureHeader });
    if (!verifiedResult || typeof verifiedResult.state !== 'string') {
      throw codedError('SBC_SQUARE_VERIFIER_RESULT_INVALID');
    }

    // The verifier may transactionally insert a PENDING outbox row for a fully paid
    // order. This runner never dispatches it and never forwards the verifier's
    // unlockFulfillment signal to a caller.
    return Object.freeze({
      duplicate: verifiedResult.duplicate === true,
      eventId: typeof verifiedResult.eventId === 'string' ? verifiedResult.eventId : null,
      state: verifiedResult.state,
      ownerReviewRequired: verifiedResult.ownerReviewRequired === true,
      outboxStatus: verifiedResult.unlockFulfillment === true
        ? 'PENDING'
        : 'UNCHANGED_OR_NOT_CREATED',
      fulfillmentDispatchExecuted: false,
      fulfillmentDispatchAuthorized: false,
    });
  }

  return Object.freeze({ runBilingualProposalDraft, ingestSignedSquareEvent });
}

module.exports = Object.freeze({ createRevenueSliceRunner });
