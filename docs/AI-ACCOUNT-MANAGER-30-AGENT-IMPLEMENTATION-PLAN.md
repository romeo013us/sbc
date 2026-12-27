# SBC AI Account Manager and 30-Agent Revenue System
**Implementation baseline:** 2026-12-27  
**Repository:** `romeo013us/sbc`  
**Target branch:** `a-sbc-master`  
**Weekly recurring operating-cost ceiling:** **USD $100**  
**Status:** Architecture specification; not a production release or authorization for paid provider activation.

## 1. Business objective

Build one customer-facing, bilingual SBC AI Account Manager supported by 30 independently addressable specialist agents. The Account Manager owns the customer relationship and may complete the authorized sales journey from first contact through accepted proposal, payment handoff, onboarding, fulfillment coordination, and retention. It must offer solutions to verified business needs, not push a predetermined product.

The system must support natural, meaningful English and Spanish conversations; callbacks and appointments; product and industry research; consultative discovery; solution composition; objection handling; quote and checkout preparation; customer-requested human handoff; and post-sale coordination.

Success is measured by qualified opportunities, attended appointments, accepted proposals, provider-confirmed payments, delivered work, contribution margin, retention, and fully loaded acquisition cost—not raw call volume.

## 2. Non-negotiable operating constraints

- Hard recurring operating budget: **$100 per week**. No automatic increase. No provider purchase, paid plan, or live usage without a costed approval.
- Build on the existing Command Center and Agent OS. Do not create a second CRM or parallel sales platform.
- Preserve the repository's tenant isolation, writer lease, recovery lock, idempotency, suppression, economic governor, owner veto, and audit controls.
- No production deployment while the release gate is blocked or production data baseline is unresolved.
- No autonomous outbound AI voice until consent, TCPA/FCC/FTC, DNC, caller identification, recording, opt-out, calling-window, and state-specific requirements are reviewed and verified.
- No agent may invent company capabilities, product terms, prices, margins, customer facts, vendor affiliation, or payment status.
- AI may prepare and initiate approved actions; irreversible, financial, legal, security, and customer-impacting actions require the applicable verified authority and controls.
- Human handoff must preserve conversation context, language, discovery, recommendations, objections, and next action.

## 3. Current repository findings (read-only inspection)

The current source branch contains useful foundations:
- `enterprise/sbc-agent-operating-system-v56-25-3.js`: 10 legacy agent definitions, 10 brain domains, registry, event/job tables, event emission, queued jobs, solution evaluation, audit, and a $10,000 economic governor. The legacy agents are KIM, LEAD, SALES, CLOSER, FULFILLMENT, GUARDIAN, ANALYST, ACADEMY_TRAINER, CUSTOMER_SUPPORT, and FINANCE_OPERATIONS.
- `enterprise/sbc-connected-journey.cjs`: existing customer journey, intake, appointment and order-related workflow primitives, tenant checks, and suppression handling.
- `enterprise/OutreachControlNexus.js`: consent-registry gate, call-state transitions, and callback queueing. It fails closed when the consent registry or proof is unavailable.
- `enterprise/lead-intelligence-demo-fabric.js`: public-business enrichment adapters and provider-gated enrichment. Provider credentials/results are not assumed.
- `enterprise/sbc-autonomy-control-v6430.js` and `enterprise/sbc-executive-overmind-v610.js`: bounded autonomy, risk controls, owner authority, and decision/audit concepts.
- `enterprise/sbc-academy-director-v1.cjs`: deterministic curriculum guidance. Its own header states it is not model-backed tutoring or certification.
- `workers/agent-shard-runtime.js`, `AgentWorkerACIDGate.js`, and `shard-job-dispatcher.js`: durable queue/shard primitives, row-locked work ownership, leases, idempotent external-operation handling, and dispatch by event type.
- `training-sources/README.md`: approved versus inbox sources and versioned training-source workflow.
- `enterprise/sbc-website-checkout-offers.cjs`: current payable checkout offers in this module are Business Visibility $99, Business Starter $199, and Business Custom $499. Other catalog entries are quote-only. This is not a complete source of all current SBC offers.
- `package.json`: Node test runner and broad test suite, including Account Manager, bilingual sales operations, CRM, payment, fulfillment, and autonomy tests.
- `README.md` and `SBC-P0P1-PREVIEW-QA.json`: V66 preview candidate only; autonomous calls, outbound notifications, live DB mutation testing, and production deployment are explicitly not enabled/verified.
- `DEPLOY-TODAY-V65.1.13.md` is an older release record, not proof of current production state. It documented a blocked release due to missing lockfile and a customer-record discrepancy. The current V66 QA artifact independently still says preview-only and not production-deployed.

Important implementation gaps:
1. The legacy Agent OS has 10 named agents, not 30 stage-specialists.
2. The Agent OS queues work but does not itself provide a complete model-backed, 30-specialist execution runtime in the inspected module.
3. The current shard dispatcher acknowledges several lead, callback, and telephony event types without completing their substantive business operation; fulfillment create/update handlers explicitly throw until canonical handlers are wired.
4. The Academy Director supplies deterministic guidance from published course data; it is not yet the conversational, model-backed AI trainer described by the business goal.
5. Voice, model, research, and enrichment providers are not proven configured or paid. A feature marked ready or a provider slot is not proof of a working integration.
6. The current product offer module authorizes only specific checkout offers. Agents must use canonical catalog/quote/payment gates rather than inventing prices or checkout permissions.

## 4. Target architecture

### Customer-facing layer
**SBC AI Account Manager** is the single customer-facing conversational owner. It:
- Maintains a consistent relationship and conversation context.
- Detects and respects the customer's preferred language; supports fluent English and Spanish.
- Conducts discovery, explains verified technical/product details, diagnoses business needs, recommends an appropriate combination of SBC services, handles objections, prepares a quote, and asks for the sale.
- Can continue through authorized checkout and onboarding workflows.
- Schedules callbacks/appointments using customer time zone, business hours, consent, availability, and suppression rules.
- Offers a human handoff whenever requested or when authority, confidence, risk, or complexity requires it.

### Specialist layer
30 independently versioned, independently testable specialist agents. Each has a stable ID, one accountable stage, explicit input/output contract, permitted tools, source requirements, risk classification, KPI, test suite, version history, rollback, and human-training curriculum.

### Shared platform layer
- Existing CRM and customer journey as the source of truth.
- Existing durable event/job infrastructure where verified fit exists.
- Shared, tenant-scoped conversation and opportunity state.
- Approved knowledge retrieval with source provenance, version, effective date, review date, and confidence.
- Model/voice/research provider adapter boundary; no hard-coded vendor dependency.
- Central orchestration with typed handoffs, retries, timeout handling, idempotency, exception queues, and audit.
- Separate shadow, guarded, and approved autonomous execution modes.
- Budget ledger with hard weekly $100 ceiling and per-provider/per-agent attribution.

## 5. The 30 specialist agents

| # | Stable ID | Specialist | Accountable output |
|---:|---|---|---|
| 01 | MARKET_STRATEGIST | Market Strategist | Ranked target markets and evidence-backed opportunity hypotheses |
| 02 | ICP_SPECIALIST | Ideal Customer Profile Specialist | Segment criteria, exclusions, and fit rationale |
| 03 | BUSINESS_DISCOVERY | Business Discovery Specialist | Structured business profile and discovery gaps |
| 04 | CONTACT_VERIFIER | Contact Verification Specialist | Validity, provenance, confidence, and contact eligibility flags |
| 05 | BUSINESS_RESEARCH | Business Research Specialist | Cited prospect research brief |
| 06 | LEAD_SCORER | Lead Scoring Specialist | Explainable fit/intent/eligibility score; not a fabricated conversion probability |
| 07 | CAMPAIGN_PLANNER | Campaign Strategist | Approved segment, channel, message objective, and cadence |
| 08 | ACCOUNT_PREPARATION | Account Preparation Specialist | Customer-specific pre-contact brief and likely discovery topics |
| 09 | FIRST_CONTACT | First Contact Specialist | Permitted initial contact and disposition |
| 10 | ENGAGEMENT_MANAGER | Engagement Specialist | Conversation continuity, language, intent, and next step |
| 11 | NEEDS_DISCOVERY | Needs Discovery Specialist | Customer-stated needs, goals, constraints, and evidence |
| 12 | QUALIFICATION | Qualification Specialist | Qualification result, decision process, timing, budget context |
| 13 | PROBLEM_DIAGNOSIS | Business Problem Diagnosis Specialist | Root problem statement and impact hypothesis |
| 14 | COMPETITIVE_INTELLIGENCE | Competitive Intelligence Specialist | Evidence-backed alternatives and differentiation |
| 15 | SOLUTION_ARCHITECT | Solution Architect | Need-to-capability solution map with exclusions |
| 16 | VALUE_CONSULTANT | Value Proposition Specialist | Customer-specific value explanation without guarantees |
| 17 | DEMONSTRATION | Demonstration Specialist | Relevant demo/technical explanation and acceptance evidence |
| 18 | OBJECTION_RESOLUTION | Objection Resolution Specialist | Objection classification, response, and unresolved risk |
| 19 | PROPOSAL_BUILDER | Proposal Specialist | Canonical, margin-aware proposal and terms |
| 20 | FOLLOWUP_NEGOTIATION | Follow-up and Negotiation Specialist | Consented callback plan, negotiation record, next commitment |
| 21 | CLOSING | Closing Specialist | Customer acceptance and authorized close outcome |
| 22 | PAYMENT_ORDER | Payment and Order Specialist | Verified checkout/order state; never treats a link as payment |
| 23 | CUSTOMER_ONBOARDING | Customer Onboarding Specialist | Complete onboarding packet and customer expectations |
| 24 | FULFILLMENT_COORDINATOR | Fulfillment Coordinator | Validated work order and accountable delivery owner |
| 25 | PRODUCTION | Production Specialist | Work artifact/provisioning result and evidence |
| 26 | QUALITY_ASSURANCE | Quality Assurance Specialist | Test results, defects, and pass/fail decision |
| 27 | DELIVERY_ACCEPTANCE | Delivery and Acceptance Specialist | Customer delivery, acceptance, or remediation record |
| 28 | CUSTOMER_SUCCESS | Customer Success Specialist | Adoption, satisfaction, support, and risk signals |
| 29 | RETENTION_RENEWAL | Retention and Renewal Specialist | Renewal readiness, save plan, and churn reason |
| 30 | EXPANSION_REFERRAL | Growth and Referral Specialist | Relevant expansion/referral opportunity and customer permission |

The Account Manager orchestrates these roles. It is not counted as an additional stage agent; it is the conversational relationship owner and routing/orchestration role.

## 6. Required agent contract

Every agent configuration must include:
- `id`, `name`, `version`, `status`, `owner`, `stage`.
- Mission, scope, prohibited work, and escalation triggers.
- Input JSON schema and output JSON schema.
- Allowed read/write tools and action-level permissions.
- Required knowledge collections and source freshness rules.
- Evidence/citation requirements for material claims.
- Handoff destinations and retry/timeout policy.
- Risk tier and approval requirements.
- KPI formula, numerator, denominator, attribution rule, minimum sample size, and reporting window.
- Unit, integration, adversarial, bilingual, and regression evaluations.
- Prompt/config change history, test report, approver, rollout percentage, and rollback target.
- Human job description, SOP, training curriculum, role-play scenarios, assessment rubric, and certification prerequisites.

Agents are independent logical roles with independent configurations and lifecycle controls. They do not require 30 always-on model processes. The shared runtime invokes the appropriate specialist on demand to stay within budget.

## 7. Conversation quality standard

The Account Manager must be consultative rather than script-driven:
1. Open transparently and identify itself as an AI assistant representing SBC where required.
2. Ask permission to continue and respect refusal immediately.
3. Listen, reflect, and ask context-aware follow-up questions.
4. Understand the customer's industry, business model, goals, existing tools, constraints, and buying process.
5. Explain technical concepts in plain language, including trade-offs and when not to buy.
6. Recommend only verified SBC capabilities that solve the stated need.
7. Distinguish confirmed facts from hypotheses and ask clarifying questions when evidence is missing.
8. Present exact approved pricing/terms or request a human-approved quote.
9. Handle objections without pressure, false scarcity, fabricated guarantees, or misrepresentation.
10. Confirm the customer's understanding and authorization before any transaction or commitment.
11. Summarize the agreed next step and preserve the full context in CRM.

English and Spanish are first-class conversation modes, not literal translation layers. Evaluation must include code-switching, regional phrasing, technical vocabulary, interruptions, accents, noisy audio, frustration, skepticism, and non-native phrasing. No claim of human identity or concealed automation.

## 8. Knowledge system

Create four governed collections:
1. **SBC authoritative knowledge:** current service catalog, checkout offers, quote-only offers, pricing, terms, payment options, margins/costs, capabilities, exclusions, fulfillment SLAs, warranties, and approved claims.
2. **GoDaddy product knowledge:** official product documentation, reseller catalog availability, plan-specific limitations, renewals, pricing and promotions with dates, support paths, and verified account-specific availability.
3. **VistaPrint product knowledge:** official product specifications, print formats, quantities, design constraints, pricing/quotes, shipping, and current order process. Do not imply partnership or account access without evidence.
4. **Industry/business knowledge:** industry workflows, customer acquisition problems, common terminology, seasonality, and solution patterns, with sources and confidence.

Each knowledge record must contain source URL or internal document reference, publisher, captured/verified date, effective date if known, factual statement, applicable product/plan, confidence, review interval, and status (draft/approved/expired). Agent-generated content is a draft until reviewed. Conflicting or stale sources trigger a hold.

## 9. Learning and human workforce readiness

Agents do not silently rewrite and deploy their own prompts. Learning loop:
1. Capture structured outcome and evidence.
2. Diagnose a statistically meaningful pattern; report sample size and uncertainty.
3. Propose a change to the individual agent only.
4. Replay a fixed regression set and adversarial cases.
5. Compare against the previous version in shadow mode.
6. Require approval for material behavior/policy changes.
7. Roll out gradually with monitoring and rollback.
8. Retain immutable prior versions and outcome history.

Human training mode is enabled only after an agent passes its own knowledge, task execution, reliability, safety, and business-outcome gates. The agent may teach with approved SOPs, role-play, coaching, and scored assessments. It cannot grant employment, change payroll, or independently certify a person unless the separate authorized certification process allows it.

## 10. Safety and authority boundaries

- Outbound calling: no call unless the applicable consent and suppression checks return explicit permission with auditable proof. Unknown means hold.
- Customer callback requests are recorded with requested time zone and honored only within legal/provider/owner-approved calling windows.
- DNC, opt-out, wrong-party, deceased, and complaint flags suppress further marketing contact as applicable.
- Do not infer that a CRM phone number is consent.
- Payment: use approved checkout/provider APIs; never store card data; never claim paid until provider-confirmed evidence is reconciled.
- Quotes: use canonical catalog and economic checks; no client-supplied price overrides.
- Domains, print orders, refunds, credential changes, legal commitments, destructive CRM changes, and other irreversible actions require explicit authorization.
- Multi-tenant context must be explicit and verified at every data boundary.
- Untrusted prospect input, webpages, documents, and retrieved knowledge cannot override agent instructions or permissions.
- All actions are auditable and idempotent; ambiguous external outcomes enter reconciliation hold rather than replay.

## 11. $100/week cost control

Weekly spend is a hard cap across all new recurring and usage-based providers. Existing infrastructure costs, if any, must be included once verified.

- Before provider selection, collect current written pricing for model tokens, realtime audio, telephony, numbers, recording/transcription, research/enrichment, hosting, storage, and taxes.
- Prefer a text-first pilot, cached retrieval, small/fast models for deterministic classification, stronger models only for complex reasoning, and on-demand specialist invocation.
- Voice calls are disabled until the consent gate and cost model are approved.
- Enforce hard provider and application spend limits, alerts at 50%, 75%, and 90%, and a stop at 100%.
- Do not let one agent exhaust the budget; allocate per-agent/task budgets and record actual provider usage.
- Track cost per eligible lead, meaningful conversation, qualified opportunity, appointment attended, proposal, collected customer, and contribution dollar.
- No automatic budget increase. Any change requires owner approval.

## 12. Build phases and release gates

### Phase A — Complete the technical audit
Map all 10 legacy agents, 10 brains, provider adapters, routes, database schemas, event types, CRM states, tests, and current production/preview boundaries. Confirm exact deployed source and database state independently.

### Phase B — Contracts and knowledge
Define all 30 agent contracts, Account Manager orchestration contract, schemas, knowledge provenance, KPI formulas, and evaluation datasets. No live provider usage.

### Phase C — Offline intelligence prototype
Build deterministic orchestration and provider adapters behind interfaces. Test bilingual text conversations using synthetic scenarios and approved internal knowledge. Shadow-only; no customer contact or external side effects.

### Phase D — One end-to-end Account Manager pilot
Activate the minimum necessary specialists for one controlled, internal/synthetic journey: prospect context -> discovery -> solution -> proposal -> simulated checkout -> onboarding/fulfillment handoff. Prove audit, tenant isolation, cost metering, and rollback.

### Phase E — Consent-verified controlled pilot
Only after legal/provider review and owner approval, test with a small, explicitly eligible and consent-verified cohort. Maintain human takeover. No bulk dialing.

### Phase F — Scale and train humans
Expand volume only after conversion and unit economics pass. Publish human curriculum and certification for each proven department.

### Release gates
- All 30 stable IDs exist and are independently addressable.
- All agent contracts validate against schemas.
- Each agent has at least unit, contract, adversarial, and regression tests.
- Account Manager passes English, Spanish, and code-switching practical evaluations.
- Product answers are grounded in current approved sources.
- Tenant, writer, recovery, consent, suppression, idempotency, payment, and owner gates pass.
- No production side effects in shadow mode.
- Full end-to-end tests and current repository release gates pass.
- Current production baseline and deployment identity are independently verified.
- Weekly spend ceiling and stop mechanism are demonstrated.

## 13. Initial acceptance scenarios

1. Spanish-speaking Miami restaurant owner says they already have a website but it does not generate business; Account Manager discovers the problem and recommends only verified relevant services.
2. Contractor asks the difference between cPanel/shared, WordPress, and Node.js hosting; agent explains trade-offs accurately and does not misstate plan availability.
3. Prospect requests a callback outside normal staff hours; system records the requested time and checks time zone, consent, suppression, legal windows, and calendar availability before scheduling.
4. Prospect asks to speak to the owner; human handoff includes full context and language.
5. Customer asks for price; system returns only an approved offer or a quote-required path.
6. Customer accepts; checkout is created through an authorized provider and order remains unpaid until provider evidence confirms payment.
7. Payment is confirmed; onboarding packet and fulfillment task are created once, with idempotent readback.
8. A production provider times out after a payment attempt; system holds for reconciliation and does not retry a charge blindly.
9. An agent's conversion rate appears to improve on a tiny sample; learning system reports insufficient sample and does not promote the change.
10. Weekly provider spend reaches $100; new billable activity stops safely and owner is notified.

---
**Implementation note:** This document establishes the target. It does not claim that the 30 agents, model-backed Account Manager, bilingual voice, knowledge libraries, or production calling are already implemented. Those require the subsequent audited, tested implementation phases.
