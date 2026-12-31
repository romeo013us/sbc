# SBC 30-Agent Production Readiness Scorecard

**Snapshot:** 2026-12-29  
**Repository:** `romeo013us/sbc`  
**Baseline branch:** `a-sbc-master`  
**Purpose:** Separate specialist definitions and simulated contract coverage from callable, integrated, safely executable, end-to-end certified agents.

## Executive result

The repository contains **30 registered specialist definitions** and a **30-scenario synthetic specialist matrix**. Each specialist is represented in a shared invocation-contract test that checks required context, declared outputs, allowed/prohibited actions, and fail-closed behavior.

That is meaningful foundation work, but it is not proof of 30 independently operating AI agents:

- The specialist orchestrator is explicitly **planning-only**: every plan and step sets `executionEnabled: false`; it does not invoke specialist models or perform work.
- The specialist execution-contract module validates evidence, output completeness, and approval state. It does not execute an agent.
- The Account Manager runtime and model/provider adapters provide a shared conversation/model capability, while the recommendation service generates a specialist recommendation for human review. These are not 30 separate specialist execution paths.
- Registry `knowledgeDomains` are metadata. Shared knowledge retrieval exists, but a verified per-specialist knowledge binding and execution path has not been established for all 30.
- The specialist matrix is synthetic contract/scenario coverage, not a live customer lifecycle test.

**Verified baseline counts**

| Measure | Verified count | Meaning |
|---|---:|---|
| Registered specialist definitions | 30 / 30 | All 30 exist in the registry |
| Synthetic specialist scenarios | 30 / 30 | One scenario is defined and tested per specialist |
| Generic invocation-contract coverage | 30 / 30 | Shared validator is exercised for each specialist |
| Dedicated callable specialist executors | 0 / 30 verified | No per-specialist executor was found in the audited specialist architecture |
| Independently production-certified specialists | 0 / 30 verified | No specialist has passed the full execution, integration, safety, and live-environment certification bar |

The last two counts mean **not verified in the audited architecture**, not that no related business workflow exists anywhere else in SBC.

## Readiness definitions

A specialist receives credit only when evidence supports the criterion:

1. **Defined** — registered with a stable ID, mission, inputs, outputs, capabilities, prohibited actions, and knowledge domains.
2. **Callable** — has an independently addressable runtime executor that can accept a typed task and return a typed result; a registry entry or plan is not enough.
3. **Contract-tested** — tests prove required inputs, output shape, provenance, permitted/prohibited actions, and fail-closed behavior.
4. **Knowledge-integrated** — retrieves current, approved, source-attributed facts relevant to that specialist's domain and preserves conflicts/staleness.
5. **Handoff-integrated** — receives and returns typed, provenance-preserving outputs through the lifecycle with missing-input and ownership handling.
6. **Safely executable** — execution is gated by tenant scope, consent/suppression, owner approval where required, spend reservation, idempotency, and durable audit evidence.
7. **End-to-end validated** — a realistic synthetic lifecycle proves the specialist's actual runtime path, not only a mock or plan.
8. **Production-certified** — staging/live environment evidence, operational monitoring, recovery behavior, owner acceptance, and regression gates are complete.

## Specialist inventory

All 30 rows below are verified as registry definitions and included in the synthetic scenario matrix. The generic invocation-contract test also iterates across the registry. No row is marked independently callable or production-certified because the audited architecture exposes a shared planning/validation path rather than a dedicated specialist executor.

| # | Specialist ID | Lifecycle stage | Defined | Scenario + contract tests | Dedicated executor | Production certified |
|---:|---|---|---|---|---|---|
| 1 | MARKET_STRATEGIST | Market discovery | Yes | Yes | Not verified | No |
| 2 | ICP_SPECIALIST | Market discovery | Yes | Yes | Not verified | No |
| 3 | BUSINESS_DISCOVERY | Prospect research | Yes | Yes | Not verified | No |
| 4 | CONTACT_VERIFIER | Prospect research | Yes | Yes | Not verified | No |
| 5 | BUSINESS_RESEARCH | Prospect research | Yes | Yes | Not verified | No |
| 6 | LEAD_SCORER | Prospect research | Yes | Yes | Not verified | No |
| 7 | CAMPAIGN_PLANNER | Prospect research | Yes | Yes | Not verified | No |
| 8 | ACCOUNT_PREPARATION | Prospect research | Yes | Yes | Not verified | No |
| 9 | FIRST_CONTACT | First conversation | Yes | Yes | Not verified | No |
| 10 | ENGAGEMENT_MANAGER | First conversation | Yes | Yes | Not verified | No |
| 11 | NEEDS_DISCOVERY | First conversation | Yes | Yes | Not verified | No |
| 12 | QUALIFICATION | First conversation | Yes | Yes | Not verified | No |
| 13 | PROBLEM_DIAGNOSIS | First conversation | Yes | Yes | Not verified | No |
| 14 | COMPETITIVE_INTELLIGENCE | Solution consulting | Yes | Yes | Not verified | No |
| 15 | SOLUTION_ARCHITECT | Solution consulting | Yes | Yes | Not verified | No |
| 16 | VALUE_CONSULTANT | Solution consulting | Yes | Yes | Not verified | No |
| 17 | DEMONSTRATION | Solution consulting | Yes | Yes | Not verified | No |
| 18 | OBJECTION_RESOLUTION | Solution consulting | Yes | Yes | Not verified | No |
| 19 | PROPOSAL_BUILDER | Proposal and close | Yes | Yes | Not verified | No |
| 20 | FOLLOWUP_NEGOTIATION | Proposal and close | Yes | Yes | Not verified | No |
| 21 | CLOSING | Proposal and close | Yes | Yes | Not verified | No |
| 22 | PAYMENT_ORDER | Proposal and close | Yes | Yes | Not verified | No |
| 23 | CUSTOMER_ONBOARDING | Paid customer handoff | Yes | Yes | Not verified | No |
| 24 | FULFILLMENT_COORDINATOR | Paid customer handoff | Yes | Yes | Not verified | No |
| 25 | PRODUCTION | Paid customer handoff | Yes | Yes | Not verified | No |
| 26 | QUALITY_ASSURANCE | Paid customer handoff | Yes | Yes | Not verified | No |
| 27 | DELIVERY_ACCEPTANCE | Paid customer handoff | Yes | Yes | Not verified | No |
| 28 | CUSTOMER_SUCCESS | Customer growth | Yes | Yes | Not verified | No |
| 29 | RETENTION_RENEWAL | Customer growth | Yes | Yes | Not verified | No |
| 30 | EXPANSION_REFERRAL | Customer growth | Yes | Yes | Not verified | No |

## Shared architecture evidence

| Component | Verified capability | Readiness implication |
|---|---|---|
| `sbc-ai-specialist-registry-v1.cjs` | 30 immutable specialist definitions; input/output/action/knowledge metadata | Definition layer complete |
| `sbc-ai-specialist-orchestrator-v1.cjs` | Six lifecycle task routes and context-aware plans | Planning only; no agent invocation |
| `sbc-ai-specialist-execution-contract-v1.cjs` | Signed-context verification, output completeness, action allow/deny, approval-state checks | Safe invocation contract foundation; not an executor |
| `sbc-ai-specialist-scenario-matrix-v1.test.cjs` | 30 realistic synthetic scenarios, including English, Spanish, and mixed-language prompts | Scenario coverage exists; not live execution evidence |
| `sbc-ai-account-manager-runtime-v1.cjs` | Shared bilingual Account Manager conversation runtime, knowledge retrieval, and specialist handoff preparation | Shared runtime capability; specialist-level execution remains unproven |
| `sbc-ai-specialist-recommendation-service-v1.cjs` | Model-backed recommendation draft and human-review queue integration | Recommends a plan; does not execute specialist work |
| `sbc-ai-knowledge-base-v1.cjs` | Approved/pending/rejected sourced facts with freshness and provenance fields | Shared knowledge foundation; per-specialist retrieval mapping still needs proof |
| `sbc-ai-crm-context-v1.cjs` | Owner- and tenant-scoped, redacted CRM context read model | CRM context foundation; complete lifecycle write/handoff path not proven |
| `sbc-ai-spend-execution-v1.cjs` and model/provider adapters | Spend reservation, provider execution, actual-usage reconciliation, and guarded provider adapters | Shared model execution controls exist; they do not establish 30 agent executors |

## Lifecycle coverage still requiring proof

The following are the next implementation and certification gates:

- **Prospecting:** independently callable research, ICP, contact verification, scoring, campaign planning, and account-preparation tasks; sourced data freshness and suppression enforcement.
- **Conversation:** actual specialist routing within the shared bilingual Account Manager runtime; context continuity, language selection, and natural turn quality.
- **Consulting:** evidence-backed diagnosis, competitive comparison, solution fit, technical demonstration, objection handling, and verified catalog/pricing.
- **Closing and payment:** exact proposal acceptance, authorized checkout, provider-confirmed payment evidence, idempotent reconciliation, and no false paid state.
- **Fulfillment:** paid-order gate, complete onboarding packet, duplicate-safe work order, assigned production, QA release block, and acceptance/remediation.
- **Retention and growth:** account health, support triage, renewal terms, cancellation rights, customer permission, relevant expansion, and referral consent.

## Current isolated changes and dependencies

- PR #865, **Fix Account Manager research handoff output completeness**, was merged into `a-sbc-master` as part of commit `33735b6c7d09e0b4a35bd16674dc2dba14204abe` on 2026-12-29. Its test-clock correction is present in the baseline.
- PR #866, **Fix first-conversation specialist route alias**, was merged into `a-sbc-master` as part of commit `619e49abe8e612da281324ddc5bbf069c8f0d81e` on 2026-12-29. Its route correction is present in the baseline.
- PR #867, the scorecard documentation update, was merged as commit `765d8d8e2e729646ffbab8e399bb859ee3aca759`.
- PR #868, **Add guarded specialist analysis execution runtime**, merged into `a-sbc-master` on 2026-12-30 as merge commit `95e6551a41acdf2f89fa46a0e84ff52fc942895b`. The shared guarded runtime is now in the baseline, but Account Manager conversation-path integration and production enablement remain separate gates.
- Gate 3 downstream fencing remains isolated. No production schema migration or runtime wiring is included in the baseline scorecard.

## Acceptance rule

Do not raise a specialist's callable, integrated, executable, or production-certified status based on registry presence, a generated plan, a prompt, a mock, or a synthetic test alone. Promote a row only when the corresponding implementation and test evidence are linked and the required safety gates pass.


## Merged runtime progress — PR #868

The following shared-runtime implementation was merged into `a-sbc-master` on 2026-12-30 in commit `95e6551a41acdf2f89fa46a0e84ff52fc942895b`. It is **present in the baseline, but no new migration has been applied to a live database and no production execution is enabled**.

- A shared callable analysis runtime can address each of the 30 registered specialist IDs through one guarded executor contract. It requires signed tenant/customer-scoped context, uses the existing model router and spend/provider controls, validates each specialist's declared output schema, and returns review-only drafts. This is not 30 independently implemented executors.
- A planner-to-runtime orchestration runner resolves signed context separately for each specialist, computes per-specialist input availability, preserves lifecycle routing and stable correlation/idempotency, and skips specialists whose declared inputs are missing.
- Journey recording requires a trusted server-side subject-to-CRM customer resolver. It does not assume an internal subject ID is the CRM customer ID.
- An append-only application event interface and MySQL migration record journey planning, context resolution, successful context verification, analysis outcomes, specialist review submission, verified owner approval, and downstream handoff availability. Tenant, CRM customer, and correlation scope are retained; idempotency conflicts fail closed.
- Trust remains separated: context resolution is metadata; context verification is recorded only after the guarded runtime accepts signed evidence; model output remains `unverified_model_draft`; verified owner approval is a separate human-decision event and does not promote the draft into signed evidence.
- The journey schema verifier is read-only and checks required columns, InnoDB, the primary key, and the full composite idempotency index. The existing Human Review schema verifier was also strengthened to check its primary keys and tenant/customer idempotency uniqueness.
- The typed handoff contract preserves source specialist, target specialist, tenant/customer scope, correlation ID, source references, model provenance, and the unverified-draft trust level. It maps only output keys declared as target inputs and reports missing target inputs; it does not convert drafts into signed context evidence.
- The Human Review bridge links specialist drafts to journey events after submission and records verified approval and handoff availability. It requires a server-side subject-to-CRM customer mapping before writing or exposing the next-specialist draft.
- A verified default knowledge map now covers the existing six real SBC/vendor knowledge domains, including multi-domain GoDaddy retrieval. It maps only catalog/vendor logical domains with matching source facts; it does not invent mappings for industry research, customer history, consent, wholesale costs, SBC terms, fulfillment, or support.
- **Knowledge coverage remains a material gap:** 7 of 30 specialists have at least one declared logical domain mapped to an existing knowledge domain, and only 1 of 30 has every declared knowledge domain mapped. Missing domains remain explicitly unavailable; the map does not claim complete knowledge readiness.
- The shared analysis and journey components remain isolated from the live Account Manager conversation path. No CRM writes, outreach, payment, fulfillment, live provider calls, schema application, or deployment wiring is enabled by this runtime.

**Latest verified CI snapshot:** PR #868 head `ec0b43f3943287cbd225c17eeb649d433d09fcef` passed:
- `SBC Specialist Execution Contracts`: **256 tests passed, 0 failed**.
- `SBC AI Specialist Recommendation and Human Review`: passed.
- `SBC Production Gate 360`: passed.

PR #868 is merged. The 0/30 independently production-certified count remains unchanged. The shared callable analysis path and its passing CI are implementation progress, not staging/live certification or authorization to enable production execution.
