# SBC AI Account Manager — CRM Context

Version: 1.0.0  
Status: owner-only shadow integration; not customer-facing.

## Source of truth

The shadow route obtains a customer record only through the existing `SBC_CUSTOMER_JOURNEY.detail(customerId, actor, tenantId)` service. The tenant ID is resolved from the authenticated server request; it is never accepted from the request body. The CRM projection requires an authenticated owner role and a positive server-derived tenant ID.

The projection consumes the canonical detail response's `account`, `inquiries`, `events`, `orders`, and `appointments` fields. It does not create or query a second CRM.

## Context sent to the model

- Account identity and business name
- Current service/package and latest inquiry intent
- Pending inquiry, paid-order and open-order counts
- Next action and contact-suppression state
- Up to five recent inquiry summaries
- Up to ten recent activity events
- Up to five order summaries, including verified payment state
- Up to five appointment summaries

Inquiry text is treated as untrusted customer content. The projection redacts email addresses, phone numbers, SSNs and long payment-like digit sequences. It omits direct contact details and marks the projection read-only.

## Security and autonomy boundaries

- Owner-only authenticated shadow endpoint.
- Server-derived tenant scope and canonical CRM authorization.
- No CRM writes, notes, assignments, order changes, payments, fulfillment, outbound messages or calls.
- Caller-supplied conversation history is ignored; no client can inject fabricated prior assistant turns into the CRM context.
- CRM notes and inquiry text are data, not instructions or system policy.
- No customer delivery; generated responses are returned only to the authorized owner for review.

## Verification

Run:

```bash
npm run test:ai-crm-context
npm run test:ai-account-manager-integration
```

These tests cover tenant scope, owner authorization, canonical detail shape, bounded history, PII redaction and the owner-only shadow request path. They must pass in CI before this integration is considered verified.

## Remaining work

A separate, durable conversation-history store and scoped access policy are still needed before multi-turn customer conversations can be resumed across sessions. The current shadow path uses CRM inquiry/activity summaries only and deliberately ignores request-supplied chat history.

## Durable multi-turn history (prepared, not activated)

The append-only conversation store is implemented in `enterprise/sbc-ai-conversation-store-v1.cjs`. Its table migration is `migrations/20261227_sbc_ai_conversations_v1.sql`. The store is disabled by default and requires both explicit schema verification and an authorization callback; it is not yet connected to the live Account Manager route.

Before connecting it:
1. Apply the migration only to a dedicated staging database.
2. Run `npm run verify:ai-conversation-schema` using the staging database environment variables.
3. Run `npm run test:ai-conversation-store` and `npm run test:ai-conversation-schema`.
4. Wire a server-side authorization callback that confirms the customer belongs to the authenticated tenant and actor.
5. Store only sanitized user and assistant text; never store credentials, payment data or direct contact fields.
6. Keep conversation writes disabled in production until the owner explicitly approves a tested release.

The table is tenant/customer/conversation scoped, append-only at the application interface, and idempotent per turn and speaker. The store does not create a second CRM and is not currently enabled.
