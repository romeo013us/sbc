# SBC AI Specialist Recommendation Review Handoff

## Purpose

The specialist recommendation handoff converts a structured, untrusted model draft into a validated, owner-reviewable item. It does not execute work, contact a customer, authorize checkout, collect payment, or release fulfillment.

## Flow

1. The service authorizes tenant/customer scope and resolves CRM context server-side. Caller-supplied evidence, confirmed-need codes, and specialist plans are ignored. The caller supplies a verified customer ID, idempotency key, and task/language hints; the server derives the source reference from the CRM customer scope.
2. The owner dashboard exposes a verified customer discovery panel. It loads existing CRM inquiries through `/api/ai/account-manager/customer-inquiries`, displays the server-resolved inquiry text, and permits need confirmation only when the CRM inquiry is marked contact-verified. An owner can confirm need codes against a specific verified CRM inquiry through `/api/ai/account-manager/confirm-customer-needs`. The route reads the inquiry from the canonical Customer Journey CRM; it does not accept caller-supplied evidence text. Active need confirmations can be listed through `/api/ai/account-manager/customer-needs` and revoked through `/api/ai/account-manager/revoke-customer-needs`. Confirmations and revocations are append-only events in `sbc_ai_customer_need_events`.
3. The service requires both a server-side customer-scope authorizer and CRM context resolver. It verifies the resolved tenant/customer, confirmed-need codes, and evidence coverage before any model spend. It also checks its explicit enable flag, provider configuration, verified spend-ledger schema, knowledge base, review store, and owner execution gate. It builds the task-specific specialist sequence from the 30-agent registry and includes missing inputs in the review plan.
4. The service minimizes/redacts evidence before sending it to the model, routes the task through the approved model router, performs provider token preflight, and reserves/settles usage through the shared spend ledger.
5. The model candidate is parsed as strict JSON and passed to `sbc-ai-recommendation-validator-v1.cjs`.
6. The validator checks evidence references, verified status, required narrative fields, confidence/status enums, missing information, and offer eligibility against the deterministic current SBC solution-fit catalog. Current knowledge-base conflicts block the handoff.
7. `queueValidatedRecommendationForHumanReview` persists the validated recommendation to the Human Review Center.
8. An owner reviews the recommendation. Approval is only a review decision; each downstream action still requires its own authorization, current CRM/permission evidence, and applicable payment or fulfillment checks.

## Owner dashboard operation

- The dashboard offers a no-cost specialist preview using verified server-resolved CRM evidence. It displays confirmed needs, deterministic solution-fit results, the task-specific specialist sequence, and missing context. This preview does not call a model, create a review item, or write to CRM.
- A separate **Generate AI-enriched recommendation** action is available only after active owner-confirmed needs are loaded for the same CRM customer. Changing the customer ID invalidates the loaded state and disables both generation actions until inquiries and needs are reloaded.
- Before a paid model call, the owner must explicitly confirm the one-time action in the browser. The request carries `approveModelExecution=true`; the server independently checks the authenticated owner, feature gates, provider readiness, CRM scope, and owner execution gate. A browser confirmation is not a substitute for server authorization.
- The owner can select English or Spanish. The selected language is sent to the model-backed recommendation service; customer-facing narrative fields must follow that language.
- The dashboard reads `/api/ai/account-manager/status` and displays specialist-recommendation readiness and its blocking reason. A disabled service remains visibly locked; the dashboard does not activate credentials, migrations, or provider execution.
- Recommendation retries reuse the same idempotency key after an uncertain response. Changing the customer resets that key, preventing a retry from silently creating a second billable request for the same attempt.
- Successful model output is validated and submitted to the Human Review Center. The dashboard refreshes the pending queue. Provider model and usage metadata are shown when returned; no recommendation is sent to a customer.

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
- The specialist recommendation service is exposed through the owner-only Account Manager endpoint `/api/ai/account-manager/specialist-recommendation` and the internal `recommendSpecialists` method. The owner discovery panel uses `/api/ai/account-manager/customer-inquiries`, `/api/ai/account-manager/confirm-customer-needs`, `/api/ai/account-manager/customer-needs`, and `/api/ai/account-manager/revoke-customer-needs`. The customer-need evidence store is disabled by default and requires both `SBC_AI_CUSTOMER_NEED_EVIDENCE_ENABLED=true` and `SBC_AI_CUSTOMER_NEED_EVIDENCE_SCHEMA_VERIFIED=true`; neither is configured by this code change. Its migration is not applied. Once separately enabled after staging verification, only an owner can confirm approved need codes against an existing CRM inquiry whose contact is verified. The runtime then resolves active owner-confirmed need events server-side. Without active confirmations, the model remains in discovery mode and cannot recommend an SBC offer. Caller-supplied evidence, need codes, and specialist plans are ignored. The specialist model preference is independently configurable and defaults to a balanced model rather than inheriting a more expensive Account Manager model. No provider credentials or live paid model execution are configured by this code change.
- Provider calls require explicit service enablement, verified spend-ledger schema, a server owner execution approval, and the shared weekly budget gate.
- No outbound calling or customer messaging is enabled by this handoff.
- The shared AI spend ledger remains subject to the $100/week hard cap and owner approval gates.

## Acceptance tests

Run `npm run test:ai-human-review` to execute the customer-need evidence store and schema verifier, CRM context projection, human-review store/bridge/routes/dashboard, recommendation validator, and guarded model-backed service regression tests. The same core tests are included in `npm run test:all`.
