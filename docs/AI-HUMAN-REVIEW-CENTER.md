# SBC AI Human Review Center

Version: 1.0.0

## Purpose
The Human Review Center is a durable, tenant/customer-scoped queue for AI recommendations that need human judgment. Each item records a task type, source reference, recommendation, rationale, risk level, missing information, evidence and a structured proposed plan.

## Human decisions
An authorized owner can set a pending item to:
- `approved`
- `rejected`
- `needs_information`

Rejection and information requests require a note. Decisions are recorded in a separate audit table. Only pending items can be decided; the row is locked during the decision transaction.

**Approval is not execution authorization.** The response explicitly returns `actionExecuted: false` and `requiresSeparateAuthorization: true`. Customer outreach, payment, checkout, fulfillment, refunds and account changes continue to require their own action-specific controls.

## Security and operating boundaries
- Disabled unless both `enabled: true` and `schemaVerified: true` are supplied.
- Requires an injected authorization callback and an owner actor.
- Tenant and customer scope must come from trusted server context, never from client-provided scope.
- Idempotent submissions are unique within tenant/customer scope and reject reuse with different content.
- Expired items are marked expired when a human attempts to decide them; they cannot be approved after expiry.
- Review data is size-bounded; evidence and proposed plans are structured JSON.
- Listing is tenant/customer scoped, status-filtered and bounded to 100 records.
- No model provider, network, telephony or external action is invoked by this module.
- The migration is not applied automatically. Run the read-only schema verifier against staging after a separately approved migration.

## Files
- `enterprise/sbc-ai-human-review-store-v1.cjs`
- `enterprise/sbc-ai-human-review-routes-v1.cjs`
- `enterprise/sbc-ai-human-review-bridge-v1.cjs`
- `public/sbc-ai-human-review-center-v1.js` and its `browser_public` mirror
- `migrations/20261227_sbc_ai_human_reviews_v1.sql`
- `scripts/sbc-ai-human-review-schema-verify.cjs`
- `test/sbc-ai-human-review-store-v1.test.cjs`


## Owner dashboard
The owner dashboard renders a review panel with pending recommendations, evidence, missing information, proposed specialist plans, and source references. It supports separate filters for pending, approved, rejected, needs-information and expired records; only pending items expose decision controls. Decision history displays the recorded status, timestamp and note.

## Owner API routes
The server registers owner-only routes:
- `GET /api/ai/human-review/status`
- `POST /api/ai/human-review/automation/plan` (owner-triggered, bounded planning of pending automation events into review items; no execution)
- `GET /api/ai/human-review/items?status=pending` (tenant-wide owner queue)
- `GET /api/ai/human-review/items?customerId=<verified CRM customer>&status=pending` (customer-scoped queue)
- `POST /api/ai/human-review/decision`

The route layer resolves the customer through the existing tenant-scoped CRM context loader and derives the tenant from the authenticated request. It ignores client-supplied tenant/customer scope for persistence. The queue remains disabled unless both `SBC_AI_HUMAN_REVIEW_ENABLED=true` and `SBC_AI_HUMAN_REVIEW_SCHEMA_VERIFIED=true` are deliberately configured after the migration is applied and the read-only staging schema verifier succeeds. Do not set these flags merely to bypass schema validation.
