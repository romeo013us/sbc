# SBC Automation 200

The engineering target is **9.88 / 10** across ten equally weighted categories. No live score has been awarded. Open **Dashboard → Executive Command 360 → SBC Automation 200** in the owner workspace for observed counts and exceptions. Refresh the briefing to recheck the data.

See [Native automation operations](SBC-Native-Automation.md) for the 33 review checks, reply handling, research limits and release verification.

## Scope of this candidate

**Candidate** identifies an implemented rule with a test in the revenue and reliability workflow. **Partial** identifies a tested subset, including existing controls. **Deferred** identifies a consequential action left inactive in this change. **Unassessed** means this release has no mapped proof for the requirement. Existing functionality may still be present. Check the actual workflow result for the release commit before relying on any linked test.

| Division | Total | Candidate | Partial | Deferred | Unassessed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lead Intake & CRM Routing | 15 | 2 | 9 | 0 | 4 |
| Sales Pipeline & Dialer Operations | 15 | 2 | 5 | 0 | 8 |
| Order Fulfillment & Provisioning | 20 | 1 | 4 | 1 | 14 |
| Billing & Financial Controls | 15 | 0 | 10 | 1 | 4 |
| Messaging 360 & Communications | 15 | 1 | 9 | 0 | 5 |
| System Reliability & Governance | 20 | 1 | 10 | 0 | 9 |
| Call Command & Voice Authorization | 15 | 1 | 3 | 3 | 8 |
| Print, Reseller & Vendor Fulfillment | 15 | 1 | 5 | 0 | 9 |
| Financial Fortress | 15 | 1 | 3 | 2 | 9 |
| Lead Enrichment & Data Hygiene | 15 | 1 | 3 | 1 | 10 |
| Client Portal, Retention & Academy | 15 | 0 | 1 | 1 | 13 |
| Enterprise Security & Self-Healing | 25 | 2 | 10 | 0 | 13 |
| **Program** | **200** | **13** | **72** | **9** | **106** |

Wave 2 adds six rule-based review topics to the minute worker, bounded to two candidates per topic (one under backpressure). Source records are rechecked under transaction lock; each internal handoff is deduplicated by tenant, topic and record. This is candidate source scope, not a passing CI or production claim.

Wave 3 adds owner CSV schema and classification rules, canonical contact formatting and duplicate review, and maps five existing sales, delivery and portal behaviors to their specific test evidence. A preview is not permission to contact. Wave 2 and Wave 3 scope is combined here; live acceptance remains separate.

Wave 4 adds three internal checkout exception review topics (failed, stale pending, and unresolved reconciliation) mapped to two partial requirements. Stored provider evidence must be checked before any payment or outreach action. Candidate only.

Wave 5 adds four bounded supplier and fulfillment exception review topics. The worker does not place supplier orders, change fulfillment states, authorize substitutions or contact customers. Coverage is partial pending supplier integration and production validation.

Wave 6 adds upcoming and overdue non-domain renewal review rules keyed by record and due date. A corrected or advanced due date has a new identity, and the exact date is rechecked under lock. It also maps the existing seven-day post-delivery review coverage. No renewal, payment, price increase or customer message is executed automatically.

## Operating the five foundations

1. **Business events.** The existing MySQL revenue broker stores a tenant, topic and stable reference. One transaction records the local result and the pending handoff. Consumers lock and revalidate the event before writing an internal activity. A handoff records a request for review. It does not prove the receiving team completed the work.
2. **Durable execution.** Both Square receipt recovery and new ingress enter one billing queue. The permitted database writer claims one attempt at a time. The production deployment still requires a single authorized application writer. Separate notifications for the same order are serialized there. Duplicate event IDs with conflicting content require investigation.
3. **Financial controls.** Compare held receipts with Square, the order, the recorded capture and any prior fulfillment before deciding what to do. Never resend a charge to troubleshoot a hold. Vendor checks require integer cents, known cost and fee, at least 20% margin after fees and separate owner review at or above $10,000.
4. **Recovery.** Only a failed pre-action Square lookup can retry automatically. After eight failed attempts, review the job. A ten-minute expired claim stays held. Unknown commits never trigger a blind replay. The minute worker routes committed events before looking for new stale records. Subsequent cycles deliver new alerts. Review alerts are keyed once per record and topic.
5. **Independent checks.** [Candidate CI](../.github/workflows/sbc-95-revenue-reliability.yml) checks six job results and the evidence index. [Promotion](../scripts/verify-promotion-ci.cjs) separately checks workflow results against the source and base revisions. CI also stages a package. A passing run cannot set a production score.

## Before production

- Confirm the staged revision matches the intended GitHub head. Take and verify a separate restore point. Keep the previous release available. Do not reset customer, Academy, or billing records.
- In an isolated preview, verify writer authority, the event broker, the existing consent and suppression tables, Connect indexes, strict SQL mode and the heartbeat. Missing data is shown as unavailable. Inspect holds before attempting recovery. If a migration is needed, use the existing reviewed process.
- Reconcile real Square settlement evidence with the owner. Verify authorized test-number dialing, suppression, revocation, the per-number cap, and carrier outcomes in a controlled environment. No provider charges, supplier orders, real calls or outreach are part of the synthetic tests.
- Review authenticated dashboard evidence after deployment. If the worker stalls or duplicate work appears, pause the affected lane, preserve receipts, revert the application to the previous verified package and reconcile pending records before resuming. A browser refresh is not a retry.
- Test impact under representative load and review customer-facing policy, spend limits and signed provider responses. The dashboard reports counts as of its last refresh. Unread Connect counts cover the tenant. Portal counts cover the oldest unresolved customer request per account. Neither counts SMS or external email.

## Evidence register

### 1. Lead Intake & CRM Routing

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 001 | Webhook Signature Verification | Partial | Square receipt and signature path. Other providers need separate checks. | [test](../test/sbc-square-webhook-receipt.test.cjs) |
| 002 | Phone & Email Normalization | Partial | Detects noncanonical phone formatting and surrounding email whitespace; queues Research review, does not rewrite contact or consent data. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 003 | Instant Deduplication | Partial | Detects potential duplicate tenant-scoped normalized phone or email matches and queues review. No automatic merge. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 004 | Vertical Auto-Tagging | Partial | Owner CSV imports classify a single recognizable business-name vertical, preserve explicit industry, and leave ambiguous names unclassified; other intake paths not changed. | [test](../scripts/v66164-owner-csv-1000.test.cjs) |
| 005 | Round-Robin / Rule Assignment | Partial | Checks assignment ownership against CRM before the Sales handoff. No new reassignment algorithm. | [test](../test/sbc-autonomy-business-events.test.cjs) |
| 006 | Instant SMS/Email Acknowledgment | Unassessed | — | — |
| 007 | Bad-Data Quarantine | Partial | Counts records with neither usable phone nor email. No quarantine moves. | [test](../test/sbc-automation-scorecard.test.cjs) |
| 008 | Lead Source Attribution | Partial | Flags missing lead source for Research. Does not invent attribution. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 009 | Stale Lead Re-Queue | Candidate | Queue one Research review per new lead unchanged over four hours. Recheck under lock. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 010 | Timezone Lookup by Area Code | Unassessed | — | — |
| 011 | Do-Not-Call (DNC) Auto-Suppression | Partial | Blocks matching suppression records before dialing. Does not add a STOP ingestion service. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 012 | Lead Scoring by Rules | Partial | Tests existing rule-based lead quality and verification. Product and page weights remain separate. | [test](../scripts/v66137-research-brief-nextday.test.cjs) |
| 013 | Hot-Lead Webhook Ping | Unassessed | — | — |
| 014 | CSV Import Schema Gate | Candidate | Owner CSV structured-row gate rejects malformed rows and conflicting aliases before SQL. Existing CSV parser, 1000-row cap and rollback tests remain required. | [test](../scripts/v66164-owner-csv-1000.test.cjs) |
| 015 | Lost-Lead Cool-Down Timer | Unassessed | — | — |

### 2. Sales Pipeline & Dialer Operations

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 016 | Auto-Stage Progression | Unassessed | — | — |
| 017 | Call Disposition Triggers | Partial | A signed completion triggers internal Sales review. No callback or SMS sends. | [test](../test/sbc-call-command-live-v3-routes.test.cjs) |
| 018 | 3-Strike Cadence Engine | Unassessed | — | — |
| 019 | Calendar No-Show Recovery | Partial | Existing daily action queue flags elapsed meetings for staff review; does not infer a no-show or automatically contact the customer. | [test](../test/sbc-sales-p0p1.test.cjs) |
| 020 | Quote Expiration Timer | Candidate | A sent quote past its recorded validity date generates one internal Sales review; no automatic price or status changes. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 021 | Proposal Viewed Alert | Unassessed | — | — |
| 022 | Deposit-to-Deal Won | Unassessed | — | — |
| 023 | Commission Ledger Entry | Partial | Existing owner-attested credit ledger and signed monthly terms; statement close, approval and external payment attestation now recheck exact capture time, unique provider order/payment/link identities and reversal status. No automatic credits or payouts. | [test](../scripts/sbc-sales-approval-recheck.test.cjs) |
| 024 | Pipeline Bottleneck Alert | Candidate | Queue one Sales review for a sent proposal unchanged over five days. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 025 | Academy 360 Gate | Partial | Checks the phone permission certificate and revocation. Inbound claiming is separate. | [test](../test/sbc-call-command-live-v3.test.cjs) |
| 026 | Daily Call Quota Counter | Unassessed | — | — |
| 027 | Auto-Generated SOW/Contract | Unassessed | — | — |
| 028 | Upsell Eligibility Flag | Partial | Existing verified research-gap offer recommendations require scope and pricing review; no buying intent or profit inferred. | [test](../test/sbc-sales-p0p1.test.cjs) |
| 029 | Referral Link Generator | Unassessed | — | — |
| 030 | Win/Loss Reason Enforcement | Unassessed | — | — |

### 3. Order Fulfillment & Provisioning

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 031 | Order-to-Task Reconciliation | Partial | Tests the verified paid-order recovery lane. Provider-to-task production proof still required. | [test](../test/sbc-autonomy-runtime.test.cjs) |
| 032 | Entitlement State Machine | Unassessed | — | — |
| 033 | Automated Onboarding Packet | Unassessed | — | — |
| 034 | Intake Form Reminder Loop | Unassessed | — | — |
| 035 | WordPress Blueprint Cloning | Unassessed | — | — |
| 036 | Subdomain Auto-Provisioning | Unassessed | — | — |
| 037 | SSL Certificate Verification | Unassessed | — | — |
| 038 | Dynamic Sitemap Generation | Unassessed | — | — |
| 039 | Demo Data Isolation Lock | Unassessed | — | — |
| 040 | Credential Vault Encryption | Unassessed | — | — |
| 041 | QA Smoke-Test Runner | Partial | Checks application assets and routing. Per-customer site acceptance remains open. | [test](../scripts/v6624-static-assets.test.cjs) |
| 042 | Client Approval Timer | Deferred | Keep explicit client approval before publishing. | — |
| 043 | Go-Live DNS Cutover Checklist | Unassessed | — | — |
| 044 | Post-Launch Handoff Receipt | Partial | Existing native paid-order reconciliation restores missing post-delivery review tasks from complete delivery evidence without duplicate contact or refunded-order work. | [test](../test/sbc-connected-journey.test.cjs) |
| 045 | 7-Day Post-Launch Check-In | Partial | Existing paid-order journey schedules an internal seven-day delivery follow-up and reconstructs missing reviews from recorded delivery evidence; customer contact is not automatic. | [test](../test/sbc-connected-journey.test.cjs) |
| 046 | Asset Deduplication Hash | Unassessed | — | — |
| 047 | Image Compression Pipeline | Unassessed | — | — |
| 048 | Scope-Creep Blocker | Unassessed | — | — |
| 049 | Template Version Tracking | Unassessed | — | — |
| 050 | Domain Expiration Monitor | Candidate | Flags upcoming or overdue domain renewals within 30 days using stored renewal due dates. Provider expiry verification remains separate. | [test](../scripts/sbc-automation-mysql-ci.cjs) |

### 4. Billing & Financial Controls

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 051 | Idempotent Webhook Processing | Partial | One Square event ID and payload per job, with tenant checks and atomic claims. Stripe is outside this path. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 052 | Unified Financial Ledger Sync | Partial | Reads stored Square evidence and excludes duplicate or reversed captures. No new ledger postings. | [test](../test/sbc-native-service-agents.test.cjs) |
| 053 | Failed Payment Dunning Sequence | Partial | Stored failed checkout evidence generates one internal Finance review. No automatic collection, retry or customer message. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 054 | Grace-Period Suspension | Deferred | Require an approved collections policy before changing customer access. | — |
| 055 | Auto-Reactivation on Payment | Unassessed | — | — |
| 056 | Chargeback Freeze & Evidence Pack | Partial | Excludes disputed and reversed orders from current capture totals. No freeze or evidence export. | [test](../test/sbc-native-service-agents.test.cjs) |
| 057 | Monthly MRR & Cash-Collected Rollup | Partial | Native Finance worker records UTC month-to-date order values from reconciled stored Square capture metadata. MRR and bank cash collected remain explicitly unavailable. | [test](../test/sbc-native-service-agents.test.cjs) |
| 058 | Refund Approval Gate | Partial | Both legacy refund decision endpoints use a shared owner-only tenant-bound review gate, validate positive cent amounts, require approval notes and prevent terminal decision changes. Legacy unscoped requests require reconciliation; provider execution and durable concurrent approval proof remain open. | [test](../test/sbc-automation-finance.test.cjs) |
| 059 | Tax Jurisdiction Tagging | Unassessed | — | — |
| 060 | Invoice PDF Receipting | Unassessed | — | — |
| 061 | Zero-Spend API Quota Guard | Partial | Tests the owner AI budget. Routine scans use local rules. Other paid providers need separate caps. | [test](../scripts/v66-owner-openai-budget.test.cjs) |
| 062 | Vendor Payout Reconciliation | Partial | Tests the vendor claim lock in MySQL. Bank and payout matching remain open. | [test](../scripts/v6682-mysql-concurrency-ci.test.cjs) |
| 063 | Annual Renewal Uplift Notice | Partial | Internal seven-day and overdue service renewal reviews use due-date cycle keys. No annual price uplift, notice delivery or automatic billing. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 064 | Abandoned Checkout Recovery | Partial | A 24-hour stale pending checkout or explicit reconciliation hold generates one internal Finance review, excluding recorded captures and known test flags. No new payment link or outreach. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 065 | Daily Bank-to-Ledger Variance Check | Unassessed | — | — |

### 5. Messaging 360 & Communications

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 066 | MySQL Schema Integrity Watchdog | Partial | Checks Connect indexes and required columns on owner read. No boot-time migration. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 067 | Outbox Pattern Worker | Partial | The transactional outbox delivers internal department activities only. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 068 | Dead-Letter Queue (DLQ) Retry | Partial | Backoff and terminal failure for payment lookups. SMS and email retries remain separate. | [test](../test/sbc-monetization-queue-recovery.test.cjs) |
| 069 | Keyword Auto-Responders | Partial | Only exact portal navigation questions use approved answers under existing service controls. | [test](../test/sbc-native-service-agents.test.cjs) |
| 070 | Business-Hours Delivery Throttling | Unassessed | — | — |
| 071 | Email Bounce & Spam Scrubbing | Partial | Checks signed mail event handling. No live mailbox acceptance. | [test](../scripts/v66134-signed-email-events.test.cjs) |
| 072 | Unread Message Escalation | Partial | Flags unanswered portal threads and unread Connect messages after 30 minutes. SMS and email are separate. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 073 | Appointment Reminder Cadence | Partial | Existing consent-gated appointment reminder drafts have stable idempotency keys; actual scheduled sending is disabled. | [test](../test/sbc-sales-p0p1.test.cjs) |
| 074 | Review Request Trigger | Unassessed | — | — |
| 075 | Ticket Auto-Categorization | Candidate | Routes portal review tasks by keyword to Billing, Technical Support or Customer Support and checks the saved task. | [test](../test/sbc-native-service-agents.test.cjs) |
| 076 | SLA Breach Countdown | Partial | Sets a 30-minute review deadline. No per-tier contractual timer. | [test](../test/sbc-native-service-agents.test.cjs) |
| 077 | Canned Snippet Hotkeys | Unassessed | — | — |
| 078 | Client Portal Magic-Link Auth | Partial | Existing owner-issued tenant-scoped single-use activation invitation stores no raw token and rejects reuse; not a passwordless recurring login. | [test](../test/sbc-connected-journey.test.cjs) |
| 079 | Broadcast Maintenance Notice | Unassessed | — | — |
| 080 | Monthly Client Performance Digest | Unassessed | — | — |

### 6. System Reliability & Governance

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 081 | Release Identity Gate | Partial | Binds promotion to matching head and base checks. Hosted release identity must be verified separately. | [test](../test/sbc-promotion-ci.test.cjs) |
| 082 | Automated MySQL Daily Snapshots | Partial | Exercises backup write safety. No new production schedule or storage changes. | [test](../scripts/mysql-backup-safety.test.cjs) |
| 083 | Backup Restoration Drill | Partial | Runs a disposable restore and row-digest check in CI. No hosted backup restored. | [test](../scripts/v6683-full-recovery-ci.test.cjs) |
| 084 | Uptime & Endpoint Heartbeat | Partial | Detects stale and stalled native workers. No external server restart. | [test](../test/sbc-autonomy-runtime.test.cjs) |
| 085 | Disk & Log Rotation Guard | Unassessed | — | — |
| 086 | Tenant Isolation Query Guard | Partial | Tests tenant fences on jobs, handoffs, call checks and owner counts. No claim for all SQL. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 087 | Rate-Limiting & Brute-Force Lockout | Unassessed | — | — |
| 088 | Audit Trail Immutability | Unassessed | — | — |
| 089 | Worker Lease / Heartbeat Lock | Candidate | A conditional tenant, attempt and status update awards one durable claim across competing processes. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 090 | Graceful Shutdown Drain | Unassessed | — | — |
| 091 | Orphaned Record Sweeper | Partial | Detects active fulfillment jobs without matching tenant-local order and creates one review. Never deletes records. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 092 | Environment Variable Validator | Unassessed | — | — |
| 093 | Automated Regression Suite on PR | Partial | Fails the workflow if a required job fails or is absent. Repository branch protection remains separate. | [test](../test/sbc-automation-acceptance.test.cjs) |
| 094 | Stale Session Garbage Collector | Unassessed | — | — |
| 095 | API Latency Slow-Query Logger | Unassessed | — | — |
| 096 | Role-Based Access Control (RBAC) Enforcement | Partial | Tests Connect role access. Owner-only evidence is separately tested. | [test](../scripts/sbc-connect-mysql.test.cjs) |
| 097 | Feature Flag Kill-Switches | Partial | Checks global, outbound and sales pauses before a call. Per-rule toggles are outside this scope. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 098 | Dependency Vulnerability Audit | Unassessed | — | — |
| 099 | Readiness Score Calculator | Partial | Surfaces individual checks and missing data. No synthetic production score. | [test](../test/sbc-automation-scorecard.test.cjs) |
| 100 | Daily Owner Morning Brief | Unassessed | — | — |

### 7. Call Command & Voice Authorization

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 101 | Pre-Dial Tenant Suppression Gate | Partial | Rechecks tenant suppression, contact history and global outbound pause before the dial permit. Separate universal number registry unverified. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 102 | Local Caller ID (CNAM) Matching | Deferred | Use the configured business identity until caller identities have explicit approval. | — |
| 103 | Call Recording Dual-Channel Split | Unassessed | — | — |
| 104 | Voicemail Drop Injection | Unassessed | — | — |
| 105 | Warm-Transfer Bridge | Unassessed | — | — |
| 106 | Post-Call Disposition Lock | Unassessed | — | — |
| 107 | Cooldown Window Enforcement | Candidate | Both dial paths share a two-start rolling 24-hour limit by tenant and normalized phone. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 108 | Call Duration Anomaly Flag | Unassessed | — | — |
| 109 | Inbound IVR VIP Routing | Unassessed | — | — |
| 110 | Missed-Call Instant Text-Back | Unassessed | — | — |
| 111 | Twilio Webhook Latency Monitor | Unassessed | — | — |
| 112 | Concurrent Line Cap Guard | Partial | One-use call permission and concurrent session checks. No carrier-wide trunk cap. | [test](../test/sbc-call-command-live-v3-routes.test.cjs) |
| 113 | Auto-Callback Queue | Partial | Queues internal Sales review when an active lead follow-up date passes. Does not place calls or send messages. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 114 | Silent Whisper Coaching Mode | Deferred | No hidden monitoring or bridging. | — |
| 115 | Carrier Spam-Score Watchdog | Deferred | Flag number reputation for human review before any number changes. | — |

### 8. Print, Reseller & Vendor Fulfillment

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 116 | Print Bleed & DPI Preflight Gate | Unassessed | — | — |
| 117 | VistaPrint / 4over4 Order Staging | Partial | Flags missing or placeholder receipt references for submitted VistaPrint and 4over4 jobs. No supplier submission. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 118 | Owner-Approval Print Hold | Partial | Existing print desk and fulfillment checks only. No provider order is placed. | [test](../scripts/v66117-print-desk.test.cjs) |
| 119 | Tracking Number Webhook Sync | Unassessed | — | — |
| 120 | Delivery Confirmation Trigger | Partial | Flags explicit supplier delivered status inconsistent with local active job. No delivery assertion or automatic notification. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 121 | GoDaddy Reseller Provisioning Sync | Unassessed | — | — |
| 122 | DTF Apparel Gang-Sheet Batching | Unassessed | — | — |
| 123 | Sample Kit Auto-Fulfillment | Unassessed | — | — |
| 124 | Vendor Cost-Margin Guard | Candidate | Holds the vendor split when cost or fee is missing or margin after fees falls below 20%. | [test](../test/sbc-automation-finance.test.cjs) |
| 125 | Backorder Auto-Substitution Alert | Partial | Detects recorded supplier backorders and creates review; substitution requires approval. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 126 | Re-Order Reminder Cycle | Unassessed | — | — |
| 127 | Notary & Compliance Document Timestamping | Unassessed | — | — |
| 128 | Physical Mail Return-to-Sender Handler | Unassessed | — | — |
| 129 | Multi-Vendor Split Router | Unassessed | — | — |
| 130 | Vendor SLA Breach Escalation | Partial | Flags open submitted supplier jobs with known order references unchanged for over seven days. An internal review threshold, not a contractual SLA or confirmed breach. | [test](../scripts/sbc-automation-mysql-ci.cjs) |

### 9. Financial Fortress

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 131 | Strict $10,000 Owner Gate | Partial | Inclusive $10,000 settlement and fulfillment hold. A boolean cannot release it. Hardware attestation remains open. | [test](../test/sbc-automation-finance.test.cjs) |
| 132 | Double-Entry MySQL Ledger Enforcement | Unassessed | — | — |
| 133 | Square Settlement Reconciliation | Partial | Reconciles stored order capture evidence only. Live Square batches and deposits remain unverified. | [test](../test/sbc-native-service-agents.test.cjs) |
| 134 | Split-Payment & Deposit Tracker | Unassessed | — | — |
| 135 | Commission Clawback Rule | Deferred | Record a dispute for review before changing compensation. | — |
| 136 | Subscription Proration Calculator | Unassessed | — | — |
| 137 | Failed-Card Smart Retry Windows | Deferred | No automatic card retries. Review payment terms first. | — |
| 138 | ACH / Wire Clearance Hold | Unassessed | — | — |
| 139 | Expense Receipt Auto-Tagging | Unassessed | — | — |
| 140 | Profit-First Sweep Calculation | Unassessed | — | — |
| 141 | Duplicate Invoice Prevention | Partial | Native Finance reconciliation flags reused stored checkout link identities and duplicate local order IDs, including pending checkouts; excludes conflicting records from captured-value projections. No invoice-creation gate or payment retry. | [test](../test/sbc-native-service-agents.test.cjs) |
| 142 | Payment Link Geo/Velocity Check | Unassessed | — | — |
| 143 | Automated W-9 / Contractor Gate | Unassessed | — | — |
| 144 | Trailing 24-Hour Revenue Delta | Candidate | Native Finance worker compares the last 24 hours with the preceding 24 hours at a stable UTC hourly cutoff; excludes duplicated evidence, reversed, synthetic and other-tenant orders. Reports order values, not bank settlement. | [test](../test/sbc-native-service-agents.test.cjs) |
| 145 | Zero-Balance API Fail-Safe | Unassessed | — | — |

### 10. Lead Enrichment & Data Hygiene

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 146 | MX Record Email Validation | Unassessed | — | — |
| 147 | Website Live-Status Probe | Unassessed | — | — |
| 148 | Google Business Profile (GBP) Gap Detector | Unassessed | — | — |
| 149 | SIC / NAICS Vertical Mapper | Unassessed | — | — |
| 150 | Duplicate Company Domain Merger | Partial | Flags possible same-tenant duplicates with matching explicit HTTP(S) business website hosts; excludes common shared social/hosting domains. No automatic merge. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 151 | Lorna Upload Quarantine Diff | Partial | Owner CSV preview reports per-row duplicates, classification basis and malformed contact flags without writes; no automatic quarantine or Lorna-specific upload mutation. | [test](../scripts/v66164-owner-csv-1000.test.cjs) |
| 152 | Area-Code Geographic Tagging | Unassessed | — | — |
| 153 | Competitor Tech-Stack Fingerprinter | Unassessed | — | — |
| 154 | Stale Enrichment Refresh | Unassessed | — | — |
| 155 | Lead List Burn-Rate Tracker | Unassessed | — | — |
| 156 | Role-Account Filter | Candidate | Flags generic inboxes and ranks eligible contacts with other addresses ahead of them. No change to consent. | [test](../test/sbc-automation-scorecard.test.cjs) |
| 157 | Auto-Link Project Zero Nominations | Unassessed | — | — |
| 158 | Prospect Demo Sandbox Generator | Partial | Exercises prospect site generation in isolated fixtures. No public deployment. | [test](../test/sbc-prospect-site-factory.test.cjs) |
| 159 | Demo View Pixel Tracker | Deferred | No new tracking pixel. | — |
| 160 | 30-Day Demo Expiry Cleanup | Unassessed | — | — |

### 11. Client Portal, Retention & Academy

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 161 | Onboarding Progress Bar Calculator | Unassessed | — | — |
| 162 | 30-60-90 Day Health Score | Unassessed | — | — |
| 163 | Zero-Lead Alert Trigger | Unassessed | — | — |
| 164 | Automated Milestone Badges | Unassessed | — | — |
| 165 | Academy 360 Quiz Grader | Unassessed | — | — |
| 166 | Certification Expiry Renewal | Unassessed | — | — |
| 167 | SOP Version Acknowledgment Gate | Unassessed | — | — |
| 168 | Client Referral Credit Auto-Apply | Deferred | Credit amounts and attribution need an approved rule. | — |
| 169 | Self-Service DNS Helper | Unassessed | — | — |
| 170 | Scheduled Maintenance Banner | Unassessed | — | — |
| 171 | Cancellation Save-Flow Router | Partial | Routes cancellation messages for billing review. No autonomous cancellation or pause. | [test](../test/sbc-native-service-agents.test.cjs) |
| 172 | Offboarding Data Export Pack | Unassessed | — | — |
| 173 | Idle Account Re-Engagement | Unassessed | — | — |
| 174 | Multi-Location Parent/Child Linking | Unassessed | — | — |
| 175 | Testimonial Capture Gate | Unassessed | — | — |

### 12. Enterprise Security & Self-Healing

| ID | Automation | Scope | What the check covers | Evidence |
| --- | --- | --- | --- | --- |
| 176 | PM2 Single-Process Memory Watchdog | Unassessed | — | — |
| 177 | MySQL Deadlock Auto-Retry Wrapper | Candidate | Rolled-back internal SQL deadlocks retry at most three times with jitter. Unknown commit results stop. | [test](../test/sbc-monetization-queue-recovery.test.cjs) |
| 178 | Strict SQL Mode & Schema Drift Check | Partial | Reads current strict mode, columns, engine and indexes. No destructive repair or global boot block. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 179 | IP Fortress Geo/ASN Firewall | Unassessed | — | — |
| 180 | Secret-Leak Output Scrubber | Partial | Aggregate owner response omits message bodies and SQL errors. Wider logging review stays open. | [test](../test/sbc-automation-scorecard.test.cjs) |
| 181 | Zero-Downtime Atomic Symlink Deploy | Unassessed | — | — |
| 182 | SHA-256 Artifact Integrity Gate | Partial | Exercises packaged artifact tampering checks. Live startup verification is separate. | [test](../test/v66-deployment-artifact-gate.test.cjs) |
| 183 | Automated Rollback Trigger | Unassessed | — | — |
| 184 | Cron Job Overlap Mutex | Partial | Prevents overlapping cycles. Billing additionally uses database claims. No platform-wide cron mutex. | [test](../test/sbc-autonomy-runtime.test.cjs) |
| 185 | Database Index Advisor Logger | Unassessed | — | — |
| 186 | Read-Only Disaster Mode Switch | Partial | Revoking the writer blocks billing dispatch and commit. No new global maintenance switch. | [test](../test/sbc-monetization-queue-recovery.test.cjs) |
| 187 | Webhook Replay Buffer | Partial | Durable Square ingress with duplicate checks. No unrestricted replay button or new retention window. | [test](../test/sbc-square-webhook-receipt.test.cjs) |
| 188 | CSP & Security Header Enforcer | Unassessed | — | — |
| 189 | File Upload Magic-Byte Validator | Unassessed | — | — |
| 190 | Orphaned File Garbage Collector | Unassessed | — | — |
| 191 | Employee Session Geo-Anomaly Alert | Unassessed | — | — |
| 192 | Automated SSL Renewal Verification | Unassessed | — | — |
| 193 | Deterministic Test Seed Reset | Partial | Creates a dedicated CI-only schema and deterministic fixtures. No tenant reset. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 194 | API Contract Schema Validator | Unassessed | — | — |
| 195 | Queue Backpressure Throttler | Candidate | Reduces each low-priority review scan from five rows to one above a recent 300 ms p95. Payment work is unaffected. | [test](../test/sbc-automation-scorecard.test.cjs) |
| 196 | Dead-Code & Unused Route Detector | Unassessed | — | — |
| 197 | Unified Health-Score Telemetry API | Partial | Owner-only operational evidence and check states. No overall service rating. | [test](../test/sbc-automation-scorecard.test.cjs) |
| 198 | Automated Release Changelog Compiler | Unassessed | — | — |
| 199 | Cross-Module Event Bus | Partial | Shares eight topics across payments, assignment, calls and review scans. Site publication remains separate. | [test](../scripts/sbc-automation-mysql-ci.cjs) |
| 200 | 9.5+ God-Tier Certification Gate | Partial | Requires six candidate suites. Production stays uncertified pending independent deployment and provider evidence. | [test](../test/sbc-automation-acceptance.test.cjs) |

