# SBC AI Provider Adapters v1

Version: 1.0.0  
Status: server route wired on `a-sbc-master`; shadow-only, disabled by default, not deployed or provider-activated.

## Purpose

Provide guarded server-side text adapters for OpenAI Responses and Anthropic Messages. The adapters are designed to be injected into the existing model router; they do not create a second CRM or agent runtime.

## Guardrails

- Disabled unless `enabled: true`, `approved: true`, an API key, an injected fetch implementation, and an owner-approval callback are all supplied.
- Credentials are supplied by server runtime configuration only. Never commit API keys or expose them to browser code.
- Model IDs must exist in the approved catalog and belong to the selected provider.
- Owner approval is checked before token counting and again before generation.
- Token counting must succeed before generation. The generation request must match the exact preflighted request fingerprint.
- A 10% input-token reserve is added to the provider count to protect against small count/usage differences. Anthropic documents its count as an estimate; OpenAI documents its Responses count endpoint as exact for the submitted request.
- Maximum output tokens are fixed by server configuration (default 1,200; hard ceiling 4,096). Input is capped (default 32,000; hard ceiling 200,000).
- Tools, MCP, function calling, images, file inputs, realtime audio and agent loops are not supported in v1.
- Provider generation must run through `executeRoutedTask`, which reserves the computed maximum against the persistent shared MySQL spend ledger before generation, then settles the actual provider usage receipt.
- Missing usage, missing provider event ID, mismatched preflight, or ambiguous network outcome fails closed. Ambiguous generation outcomes freeze the reservation/week through the shared spend execution wrapper.
- The maximum reservation is computed using the standard published input/output rates and treats all input tokens as standard-rate input. This is conservative where cache discounts may apply. It excludes taxes and any non-token service charges.
- Token counting endpoints are documented as free by both providers. A count request does not generate a model response; the later generation request is billed separately.

## Provider API shape

### OpenAI

- Count: `POST https://api.openai.com/v1/responses/input_tokens`
- Generate: `POST https://api.openai.com/v1/responses`
- Auth: `Authorization: Bearer <OPENAI_API_KEY>`
- Generation uses `max_output_tokens` and `store: false`.

### Anthropic

- Count: `POST https://api.anthropic.com/v1/messages/count_tokens`
- Generate: `POST https://api.anthropic.com/v1/messages`
- Auth: `x-api-key: <ANTHROPIC_API_KEY>`
- Version header defaults to `2026-10-21`; it can be explicitly configured.
- Generation uses `max_tokens`.

## Standard adapter contract

Both adapters expose:

- `enabled`
- `preflight({ model, taskType, payload })` -> provider, model, input token count, safety-adjusted reserved input tokens, output cap, computed maximum charge, and request fingerprint.
- `execute(request, preflight)` -> normalized text output, actual token cost estimate from provider-reported usage, and stable provider event ID.

The router validates the durable ledger before invoking the adapter preflight, obtains the preflight maximum, reserves that maximum, then invokes generation and settles actual usage.

## Runtime status and activation requirements

No provider credentials are configured by this change. No paid inference calls have been made. The server now registers owner-only `GET /api/ai/account-manager/status`, `POST /api/ai/account-manager/shadow`, and `POST /api/ai/account-manager/benchmark` routes. The shadow route generates a response for owner review and never sends it to a customer. The benchmark route runs the 20 bilingual scenarios sequentially, stops on the first execution failure, records provider usage and leaves scoring for human review. These owner-only routes are a test harness: they do not yet load customer CRM records or connect to the public website chat, and they do not write conversation history back to the CRM. The runtime now retrieves approved SBC offers plus provenance-tagged GoDaddy and VistaPrint reference facts, and can include an explicitly selected industry playbook. It requires the exclusive writer runtime, persistent spend ledger, verified schema flag, server-side provider enablement flag, and explicit owner approval on each request. The default remains disabled. No database migration was applied and no production deployment was performed.

Before a controlled shadow pilot:
1. Confirm the owner-only execution approval callback and secure server environment injection.
2. Apply and verify the shared spend-ledger migrations in a staging database.
3. Wire both provider adapters into the model router in a server-only runtime.
4. Run bilingual benchmark scenarios in shadow mode, with a single explicitly approved provider and a strict per-call cap.
5. Reconcile provider usage against the ledger before enabling any customer-facing automation.

## Official references

- OpenAI token counting: https://developers.openai.com/api/docs/guides/token-counting
- OpenAI Responses API: https://developers.openai.com/api/docs/guides/text
- Anthropic token counting: https://platform.claude.com/docs/en/build-with-claude/token-counting
- Anthropic Messages API: https://platform.claude.com/docs/en/api/messages
- OpenAI pricing: https://developers.openai.com/api/docs/pricing
- Anthropic models and pricing: https://platform.claude.com/docs/en/about-claude/models

