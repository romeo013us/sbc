# SBC AI Account Manager Conversation Engine

## Current implementation

The Account Manager uses one customer-facing conversation coordinator. It does not start 30 concurrent model sessions. The coordinator routes each turn to a relevant, on-demand specialist sequence from the 30-agent registry and keeps specialist execution disabled unless a separately authorized workflow is built.

The current text conversation path includes:

- English, Spanish and mixed-language detection, with an explicit language preference when supplied.
- Consultative discovery prompts and industry playbooks treated as hypotheses, not facts.
- Server-derived CRM context and verified knowledge-base retrieval.
- On-demand specialist plans for first conversations, solution consulting, proposal/close intent and existing-customer growth.
- Evidence-gated response checks that reject unsupported prices, guarantees, fabricated urgency and unsupported partnership claims.
- A localized safe fallback when a generated answer fails those checks.
- Opt-out, wrong-party and human-handoff controls before model execution.
- No outbound voice, customer message delivery, checkout, payment or fulfillment execution.

## Owner-operated turn endpoints

- `POST /api/ai/account-manager/shadow`: one-turn owner test path. It requires explicit owner model approval and returns a draft response with `deliveryAuthorized:false`.
- `POST /api/ai/account-manager/conversation-turn`: persistent multi-turn owner test path. It additionally requires a verified conversation store, a server-derived tenant, a CRM customer and a conversation ID. It is owner-authenticated and does not send the response to the customer.

The conversation-turn endpoint deliberately returns 503 until the conversation-store migration has been applied, verified, and enabled. It must not silently pretend that a multi-turn conversation is durable when the store is unavailable.

## Provider and spend controls

Provider execution remains disabled by default. A live text model call requires approved credentials, explicit provider execution configuration, verified persistent spend-ledger schema, a valid shared ledger, token preflight, and an owner approval decision for the request. The common spend ledger enforces the $100 weekly maximum. No voice or carrier costs are enabled by this workflow.

## Validation

Run the repository's `npm run test:all` command and the focused AI workflow. The conversation tests cover response grounding, price and promise rejection, bilingual safe fallbacks, specialist sequence selection, opt-out and outbound suppression, tenant-scoped history, and turn idempotency.

## Not production enabled

No conversation schema migration is applied by this implementation. No provider credentials are configured by this implementation. No production deployment, outbound message delivery, outbound calling, payment or fulfillment action is authorized by this implementation.
