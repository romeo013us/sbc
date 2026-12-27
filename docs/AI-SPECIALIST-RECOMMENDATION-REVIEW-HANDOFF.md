# SBC AI Specialist Recommendation Review Handoff

## Purpose

The specialist recommendation handoff converts a structured, untrusted model draft into a validated, owner-reviewable item. It does not execute work, contact a customer, authorize checkout, collect payment, or release fulfillment.

## Flow

1. The server obtains tenant-scoped CRM context and verified evidence. The caller must supply a verified customer ID, stable source reference, and idempotency key.
2. A specialist plan is created for the appropriate lifecycle task. Specialist routing is on demand; the 30 agents are not 30 continuously running model sessions.
3. A model candidate, when available through a separately enabled and approved provider path, is passed to `sbc-ai-recommendation-validator-v1.cjs`.
4. The validator checks evidence references, verified status, required narrative fields, confidence/status enums, missing information, and offer eligibility against the deterministic current SBC solution-fit catalog. Current knowledge-base conflicts block the handoff.
5. `queueValidatedRecommendationForHumanReview` persists the validated recommendation to the Human Review Center.
6. An owner reviews the recommendation. Approval is only a review decision; each downstream action still requires its own authorization, current CRM/permission evidence, and applicable payment or fulfillment checks.

## Recommendation fields

- Customer situation and diagnosis
- References to verified evidence
- Candidate SBC offer(s) and fit rationale, only when confirmed needs map to the current offer catalog
- Alternatives, likely objections, and risks
- Missing information and confidence
- Suggested next step

## Hard controls

- Unknown, missing, or unverified evidence cannot support a review-ready recommendation.
- Industry alone does not establish customer need.
- Model-suggested offer IDs are rejected unless the deterministic solution-fit engine returns that offer for the confirmed needs.
- Quote-only offers remain quote-only; review does not become checkout authorization.
- Every queued item requires human review.
- Execution, external actions, customer contact, checkout, payment, and fulfillment release remain false.
- The Human Review Center store must be enabled and schema-verified independently. It remains disabled by default until staging validation.
- No provider credentials, paid model execution, outbound calling, or customer messaging are enabled by this handoff.
- The shared AI spend ledger remains subject to the $100/week hard cap and owner approval gates.

## Acceptance tests

Run `npm run test:ai-human-review` to execute the human-review store, bridge, routes, schema verifier, dashboard, and recommendation-validator regression tests.
