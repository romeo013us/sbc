# SBC AI Specialist Recommendation Review Handoff

## Purpose

The specialist recommendation handoff converts a structured, untrusted model draft into a validated, owner-reviewable item. It does not execute work, contact a customer, authorize checkout, collect payment, or release fulfillment.

## Flow

1. The service authorizes tenant/customer scope and resolves CRM context server-side. Caller-supplied evidence, confirmed-need codes, and specialist plans are ignored. The caller supplies only a verified customer ID, stable source reference, idempotency key, and task/language hints.
2. The service requires both a server-side customer-scope authorizer and CRM context resolver. It verifies the resolved tenant/customer, confirmed-need codes, and evidence coverage before any model spend. It also checks its explicit enable flag, provider configuration, verified spend-ledger schema, knowledge base, review store, and owner execution gate. It builds the task-specific specialist sequence from the 30-agent registry and includes missing inputs in the review plan.
3. The service minimizes/redacts evidence before sending it to the model, routes the task through the approved model router, performs provider token preflight, and reserves/settles usage through the shared spend ledger.
4. The model candidate is parsed as strict JSON and passed to `sbc-ai-recommendation-validator-v1.cjs`.
5. The validator checks evidence references, verified status, required narrative fields, confidence/status enums, missing information, and offer eligibility against the deterministic current SBC solution-fit catalog. Current knowledge-base conflicts block the handoff.
6. `queueValidatedRecommendationForHumanReview` persists the validated recommendation to the Human Review Center.
7. An owner reviews the recommendation. Approval is only a review decision; each downstream action still requires its own authorization, current CRM/permission evidence, and applicable payment or fulfillment checks.

## Recommendation fields

- Customer situation and diagnosis
- References to verified evidence
- Candidate SBC offer(s) and fit rationale, only when confirmed needs map to the current offer catalog
- Alternatives, likely objections, and risks
- Missing information and confidence
- Task-specific 30-agent specialist sequence, stage states, and missing inputs
- Suggested next step

## Hard controls

- Unknown, missing, or unverified evidence cannot support a review-ready recommendation.
- Industry alone does not establish customer need.
- Model-suggested offer IDs are rejected unless the deterministic solution-fit engine returns that offer for the confirmed needs.
- Quote-only offers remain quote-only; review does not become checkout authorization.
- Every queued item requires human review.
- Execution, external actions, customer contact, checkout, payment, and fulfillment release remain false.
- The Human Review Center store must be enabled and schema-verified independently. It remains disabled by default until staging validation.
- The specialist recommendation service is exposed through the owner-only Account Manager endpoint `/api/ai/account-manager/specialist-recommendation` and the internal `recommendSpecialists` method. The endpoint remains separately disabled by default. Runtime context injects a server-side CRM scope authorizer and CRM context resolver built from the authenticated tenant and canonical Customer Journey reader; caller-supplied evidence and need codes are ignored. The current CRM projection does not yet contain a structured customer-confirmed-needs field, so the production resolver deliberately supplies no confirmed need codes. The model must therefore use discovery mode and cannot recommend an SBC offer until a future verified discovery record supplies an approved need code. Its model preference is independently configurable and defaults to a balanced model rather than inheriting a more expensive Account Manager model. No provider credentials or live paid model execution are configured by this code change.
- Provider calls require explicit service enablement, verified spend-ledger schema, a server owner execution approval, and the shared weekly budget gate.
- No outbound calling or customer messaging is enabled by this handoff.
- The shared AI spend ledger remains subject to the $100/week hard cap and owner approval gates.

## Acceptance tests

Run `npm run test:ai-human-review` to execute the human-review store, bridge, routes, schema verifier, dashboard, recommendation-validator, and guarded model-backed service regression tests. The same recommendation tests are included in `npm run test:all`.
