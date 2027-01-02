'use strict';

const { createOpenAIAdapter, createAnthropicAdapter } = require('./sbc-ai-provider-adapters-v1.cjs');

const VERSION = '1.0.0';
const LEVELS = new Set([1, 2, 3]);

function fail(code, message) {
  return Object.assign(new Error(message || code), { code });
}

function requiredString(value, name, max = 190) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new TypeError(name + ' is required');
  }
  return value.trim();
}

function createSbcAiWorkerExecutionLayer(config = {}) {
  const { ledger, credentialVault, humanReviewStore } = config;
  if (!ledger || !['reserve', 'commitUsage', 'release', 'freezeReservation'].every((name) => typeof ledger[name] === 'function')) {
    throw new TypeError('SBC_AI_WORKER_LEDGER_REQUIRED');
  }
  if (!credentialVault || typeof credentialVault.withSpendReservedCredential !== 'function') {
    throw new TypeError('SBC_AI_WORKER_CREDENTIAL_VAULT_REQUIRED');
  }
  if (!humanReviewStore || humanReviewStore.enabled !== true || typeof humanReviewStore.submit !== 'function') {
    throw new TypeError('SBC_AI_WORKER_HUMAN_REVIEW_REQUIRED');
  }
  if (typeof config.authorizeExecution !== 'function') {
    throw new TypeError('SBC_AI_WORKER_AUTHORITY_REQUIRED');
  }
  if (typeof config.resolveMaxChargeUsd !== 'function') {
    throw new TypeError('SBC_AI_WORKER_CHARGE_RESOLVER_REQUIRED');
  }
  if (typeof config.resolveReviewContext !== 'function') {
    throw new TypeError('SBC_AI_WORKER_REVIEW_CONTEXT_REQUIRED');
  }

  const factories = config.providerAdapterFactories || Object.freeze({
    openai: createOpenAIAdapter,
    anthropic: createAnthropicAdapter,
  });
  const fetchImpl = config.fetchImpl;

  async function execute(input = {}) {
    const tenantId = requiredString(input.tenantId, 'tenantId', 64);
    const customerId = requiredString(input.customerId, 'customerId', 128);
    const specialistId = requiredString(input.specialistId, 'specialistId', 80);
    const provider = requiredString(input.provider, 'provider', 32).toLowerCase();
    const model = requiredString(input.model, 'model', 100);
    const taskType = requiredString(input.taskType, 'taskType', 80);
    const idempotencyKey = requiredString(input.idempotencyKey, 'idempotencyKey');
    const sourceRef = requiredString(input.sourceRef, 'sourceRef', 190);
    const category = input.category === undefined ? 'model' : requiredString(input.category, 'category', 32);
    const requiredLevel = input.requiredLevel === undefined ? 1 : input.requiredLevel;
    if (!LEVELS.has(requiredLevel)) throw fail('SBC_AI_AUTHORITY_LEVEL_INVALID');
    if (!input.credential || typeof input.credential.credential_id !== 'string' ||
        !Number.isSafeInteger(input.credential.credential_version) || input.credential.credential_version < 1) {
      throw fail('SBC_AI_CREDENTIAL_REFERENCE_REQUIRED');
    }
    if (!input.request || typeof input.request !== 'object' || Array.isArray(input.request) ||
        !Array.isArray(input.request.messages) || input.request.messages.length === 0) {
      throw fail('SBC_AI_WORKER_REQUEST_INVALID');
    }

    const authority = await config.authorizeExecution(Object.freeze({
      tenantId, customerId, specialistId, provider, model, taskType,
      requiredLevel, action: 'model_execution',
    }));
    if (!authority || authority.enabled !== true || authority.approved !== true ||
        authority.tenantId !== tenantId || !LEVELS.has(authority.level) || authority.level < requiredLevel) {
      throw fail('SBC_AI_WORKER_EXECUTION_DENIED', 'Worker execution is not authorized at the required authority level.');
    }

    const maxChargeUsd = await config.resolveMaxChargeUsd(Object.freeze({
      tenantId, specialistId, provider, model, taskType, request: input.request,
    }));
    if (typeof maxChargeUsd !== 'number' || !Number.isFinite(maxChargeUsd) || maxChargeUsd <= 0) {
      throw fail('SBC_AI_WORKER_CHARGE_CEILING_INVALID');
    }

    const providerName = provider + ':' + model;
    const reservation = await ledger.reserve({
      tenantId, provider: providerName, category, maxChargeUsd, idempotencyKey,
      ...(input.now ? { now: input.now } : {}),
    });
    if (!reservation || typeof reservation.id !== 'string' || reservation.status !== 'reserved') {
      throw fail('SBC_AI_WORKER_RESERVATION_INVALID');
    }

    let providerGenerationStarted = false;
    let providerFailure = null;
    let generated;
    try {
      generated = await credentialVault.withSpendReservedCredential({
        reservation_id: reservation.id,
        reservation_idempotency_key: idempotencyKey,
        tenant_id: tenantId,
        credential_id: input.credential.credential_id,
        credential_version: input.credential.credential_version,
        provider_name: providerName,
        category,
      }, async (credentialBuffer) => {
        if (!Buffer.isBuffer(credentialBuffer) || credentialBuffer.length === 0) {
          throw fail('SBC_AI_WORKER_CREDENTIAL_INVALID');
        }
        const factory = factories[provider];
        if (typeof factory !== 'function') throw fail('SBC_AI_WORKER_PROVIDER_UNSUPPORTED');
        const adapter = factory({
          enabled: true,
          approved: true,
          apiKey: credentialBuffer.toString('utf8'),
          ...(fetchImpl ? { fetchImpl } : {}),
          executionGate: async (gateInput) => {
            const current = await config.authorizeExecution(Object.freeze({
              tenantId, customerId, specialistId, provider, model, taskType,
              requiredLevel, action: gateInput && gateInput.action ? gateInput.action : 'provider_execution',
            }));
            if (!current || current.enabled !== true || current.approved !== true ||
                current.tenantId !== tenantId || !LEVELS.has(current.level) || current.level < requiredLevel) {
              throw fail('SBC_AI_WORKER_EXECUTION_DENIED', 'Provider action is not authorized at the required authority level.');
            }
            return current;
          },
        });
        if (!adapter || adapter.enabled !== true ||
            typeof adapter.preflight !== 'function' || typeof adapter.execute !== 'function') {
          throw fail('SBC_AI_WORKER_PROVIDER_ADAPTER_UNAVAILABLE');
        }
        const request = Object.freeze({
          model, taskType,
          payload: Object.freeze({
            ...(typeof input.request.system === 'string' ? { system: input.request.system } : {}),
            messages: input.request.messages,
          }),
        });
        try {
          const preflight = await adapter.preflight(request);
          if (!preflight || preflight.provider !== provider || preflight.model !== model ||
              !Number.isFinite(preflight.maxChargeUsd) || preflight.maxChargeUsd <= 0 ||
              preflight.maxChargeUsd > maxChargeUsd) {
            throw fail('SBC_AI_WORKER_PREFLIGHT_EXCEEDS_RESERVATION');
          }
          providerGenerationStarted = true;
          return await adapter.execute(request, preflight);
        } catch (error) {
          providerFailure = error;
          throw error;
        }
      });
    } catch (error) {
      const definitelyNotCharged = providerFailure &&
        (providerFailure.definitelyNotCharged === true || providerFailure.providerOutcome === 'rejected');
      try {
        if (!providerGenerationStarted || definitelyNotCharged) {
          await ledger.release({ reservationId: reservation.id, reason: 'provider_not_charged' });
        } else {
          await ledger.freezeReservation({ reservationId: reservation.id, reason: 'provider_outcome_unknown' });
        }
      } catch (settlementError) {
        throw fail('SBC_AI_WORKER_FAILURE_SETTLEMENT_REQUIRED',
          'Worker execution failed and its reservation could not be safely settled: ' +
          String(settlementError && settlementError.code || settlementError && settlementError.message || 'unknown'));
      }
      throw error;
    }

    if (!generated || typeof generated.providerEventId !== 'string' || !generated.providerEventId ||
        typeof generated.actualCostUsd !== 'number' || !Number.isFinite(generated.actualCostUsd) ||
        !generated.output || typeof generated.output.text !== 'string' || !generated.output.text.trim()) {
      await ledger.freezeReservation({ reservationId: reservation.id, reason: 'provider_receipt_invalid' });
      throw fail('SBC_AI_WORKER_PROVIDER_RECEIPT_INVALID');
    }

    let usageEvent;
    try {
      usageEvent = await ledger.commitUsage({
        reservationId: reservation.id,
        providerEventId: generated.providerEventId,
        actualCostUsd: generated.actualCostUsd,
        ...(input.now ? { now: input.now } : {}),
      });
    } catch (error) {
      try {
        await ledger.freezeReservation({ reservationId: reservation.id, reason: 'usage_commit_uncertain' });
      } catch (_) {}
      throw error;
    }

    const reviewContext = await config.resolveReviewContext(Object.freeze({
      tenantId, customerId, specialistId, correlationId: input.correlationId || null,
    }));
    if (!reviewContext || !reviewContext.actor || reviewContext.actor.role !== 'owner' ||
        typeof reviewContext.actor.id !== 'string' || !reviewContext.actor.id.trim()) {
      throw fail('SBC_AI_WORKER_REVIEW_ACTOR_UNAVAILABLE', 'Usage was committed, but a trusted owner review context was unavailable.');
    }
    // Spend reservations use an opaque tenant key; persistent Human Review uses a numeric DB tenant ID.
    // Resolve this mapping server-side; never write the caller-supplied spend key into the DB tenant column.
    const reviewTenantId = reviewContext.reviewTenantId;
    if (!Number.isSafeInteger(reviewTenantId) || reviewTenantId <= 0) {
      throw fail('SBC_AI_WORKER_REVIEW_TENANT_UNAVAILABLE', 'Usage was committed, but a trusted database tenant mapping for Human Review was unavailable.');
    }

    const review = await humanReviewStore.submit({
      tenantId: reviewTenantId, customerId, actor: reviewContext.actor,
      idempotencyKey: 'sbc-worker-review:' + idempotencyKey,
      taskType: 'specialist_analysis',
      sourceRef,
      title: typeof reviewContext.title === 'string' && reviewContext.title.trim()
        ? reviewContext.title.trim().slice(0, 180) : 'AI specialist draft: ' + specialistId,
      recommendation: generated.output.text,
      rationale: 'Model-generated specialist draft. Treat as unverified until independently reviewed.',
      risk: ['low', 'medium', 'high', 'critical'].includes(reviewContext.risk) ? reviewContext.risk : 'medium',
      evidence: Array.isArray(reviewContext.evidence) ? reviewContext.evidence : [],
      proposedPlan: {
        specialistHandoff: {
          trustLevel: 'unverified_model_draft',
          specialistId,
          correlationId: input.correlationId || null,
          sourceRefs: Array.isArray(input.sourceRefs) ? input.sourceRefs : [sourceRef],
          executionEnabled: false,
          externalActionsAuthorized: false,
        },
      },
    });

    return Object.freeze({
      version: VERSION,
      specialistId,
      tenantId,
      customerId,
      reservationId: reservation.id,
      provider,
      model,
      usageEvent,
      review,
      state: review && (review.status === 'submitted' || review.status === 'already_submitted')
        ? 'draft_for_human_review' : 'review_submission_unconfirmed',
      executionEnabled: false,
      externalActionsAuthorized: false,
    });
  }

  return Object.freeze({ version: VERSION, enabled: true, execute });
}

module.exports = Object.freeze({ VERSION, createSbcAiWorkerExecutionLayer });
