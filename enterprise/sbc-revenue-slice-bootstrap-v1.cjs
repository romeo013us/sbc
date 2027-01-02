'use strict';

const { computeApprovalDigest } = require('./sbc-canonical-v1.cjs');
const { createHostFileKeyRing } = require('./sbc-host-keyring-v1.cjs');
const { createCredentialVault } = require('./sbc-credential-vault-v1.cjs');
const { createTransactionalSquareVerifier } = require('./sbc-square-payment-verifier-v1.cjs');

function codedError(code) {
  const error = new Error(code);
  error.code = code;
  error.error = code;
  return error;
}

function requireString(value, code) {
  if (typeof value !== 'string' || !value.trim()) throw codedError(code);
  return value.trim();
}

function createRevenueSliceBootstrap({
  pool,
  credentialStore,
  verifySpendReservation,
  level2Repository,
  humanReviewStore,
  keyFiles,
  forbiddenRoots,
  expectedUid,
  expectedMerchantId,
  notificationUrl,
  getSignatureKey,
} = {}) {
  if (!pool || !credentialStore || typeof verifySpendReservation !== 'function' ||
      !level2Repository || typeof level2Repository.createApprovedExecution !== 'function' ||
      typeof level2Repository.claimExecution !== 'function' ||
      !humanReviewStore || humanReviewStore.enabled !== true ||
      typeof humanReviewStore.list !== 'function') {
    throw codedError('SBC_BOOTSTRAP_DEPS_REQUIRED');
  }

  const keyRing = createHostFileKeyRing({
    versionToPathMap: keyFiles,
    forbiddenRoots,
    expectedUid,
  });
  const vault = createCredentialVault({
    store: credentialStore,
    keyRing,
    verifySpendReservation,
  });
  const squareVerifier = createTransactionalSquareVerifier({
    pool,
    expectedMerchantId,
    notificationUrl,
    getSignatureKey,
  });

  async function requirePersistedHumanApproval({
    reviewId, tenantId, customerId, actor, approvalId, executionId, payload, payloadSha256,
  }) {
    requireString(reviewId, 'SBC_HUMAN_REVIEW_ID_REQUIRED');
    requireString(customerId, 'SBC_HUMAN_REVIEW_CUSTOMER_REQUIRED');
    requireString(approvalId, 'SBC_L2_APPROVAL_ID_REQUIRED');
    requireString(executionId, 'SBC_L2_EXECUTION_ID_REQUIRED');
    if (!Number.isSafeInteger(tenantId) || tenantId < 1 ||
        !actor || actor.role !== 'owner' || !requireString(actor.id, 'SBC_HUMAN_REVIEW_OWNER_REQUIRED')) {
      throw codedError('SBC_HUMAN_REVIEW_SCOPE_REQUIRED');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
        String(payload.tenant_id) !== String(tenantId) ||
        payload.customer_id !== customerId || payload.execution_id !== executionId) {
      throw codedError('SBC_L2_HUMAN_REVIEW_BINDING_MISMATCH');
    }

    let approvedItems;
    try {
      approvedItems = await humanReviewStore.list({
        tenantId, customerId, actor, status: 'approved', limit: 100,
      });
    } catch (_) {
      throw codedError('SBC_HUMAN_REVIEW_READBACK_FAILED');
    }
    const item = Array.isArray(approvedItems)
      ? approvedItems.find((candidate) => String(candidate.id) === reviewId)
      : null;
    const binding = item && item.proposedPlan && item.proposedPlan.level2Execution;
    const expectedDigest = payloadSha256 || computeApprovalDigest(payload);

    if (!item || item.status !== 'approved' ||
        Number(item.tenantId) !== tenantId || String(item.customerId) !== customerId ||
        !binding || binding.approvalId !== approvalId ||
        binding.executionId !== executionId ||
        binding.payloadSha256 !== expectedDigest) {
      throw codedError('SBC_HUMAN_REVIEW_APPROVAL_REQUIRED');
    }
    return item;
  }

  async function createApprovedExecutionAfterHumanReview(input = {}) {
    const payloadSha256 = computeApprovalDigest(input.payload);
    await requirePersistedHumanApproval({ ...input, payloadSha256 });
    const createInput = {
      approvalId: input.approvalId,
      executionId: input.executionId,
      payload: input.payload,
      preflightToken: input.preflightToken,
      supervisorReservationId: input.supervisorReservationId,
      supervisorApprovalToken: input.supervisorApprovalToken,
      runtimeTtlMs: input.runtimeTtlMs,
    };
    if (input.now !== undefined) {
      createInput.now = input.now;
    }
    return level2Repository.createApprovedExecution(createInput);
  }

  async function claimExecutionAfterHumanReview(input = {}) {
    await requirePersistedHumanApproval(input);
    requireString(input.payloadSha256, 'SBC_L2_PAYLOAD_DIGEST_REQUIRED');
    if (input.payloadSha256 !== computeApprovalDigest(input.payload)) {
      throw codedError('SBC_L2_HUMAN_REVIEW_BINDING_MISMATCH');
    }
    return level2Repository.claimExecution({
      tenantId: String(input.tenantId),
      executionId: input.executionId,
      approvalId: input.approvalId,
      payloadSha256: input.payloadSha256,
    });
  }

  return Object.freeze({
    vault,
    squareVerifier,
    createApprovedExecutionAfterHumanReview,
    claimExecutionAfterHumanReview,
  });
}

module.exports = Object.freeze({ createRevenueSliceBootstrap });
