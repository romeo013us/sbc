# SBC Revenue Engine 360 — launch increment

Base: a-sbc-master. Reuse Account Management OS; no new workstation or paid dependency.

## Implemented in this increment
- Authorized next-action queue with a research-backed indicative website offer, not a binding quote or claim of profit or buying intent.
- Queue totals and a 14-day scope-limited, deduplicated CRM call-record breakdown. These are recorded outcomes, not verified calls placed, employee attribution, sales, or cash.
- Selected-account closing/recovery review using the existing Customer Journey endpoint and its payment evidence. Excludes protected QA and orders without an explicit non-QA flag from the count. Deep-links to the existing journey. Provides the existing owner-approved storefront checkout and quote links, plus explicit opt-in monthly care links, only after the selected account is verified. Opening a link does not create a customer-linked checkout, charge, send outreach, issue an invoice, or create an order. Actual provider evidence remains authoritative.
- Existing role perimeter, suppression rules, provider verification, writer gate, owner approval, and release sealing remain authoritative. Browser source and staged asset mirrors must match.

## Release and test gates
1. Run `node --test test/sbc-sales-p0p1.test.cjs`, `npm run test:all`, and the existing verified release workflow. Do not publish raw candidate branch or manually bypass the staged inventory.
2. In isolated writable staging, verify the restorable backup and commission/workforce migrations using the November 28 operational acceptance runbook. Preview remains read-only. Inspect real trusted lead evidence before approving or assigning any lead.
3. Test owner and AM sessions (assigned vs unassigned, foreign tenant, suppression, expired session, rapid account switching); verify queue totals and close desk against actual source records.
4. Run an authorized sandbox purchase, signed provider reconciliation, duplicate webhook replay, paid order handoff and eligible commission verification. No production charge.
5. Record two-week pilot results: two standard AMs, $600 combined base budget, $2,000 combined collected target, two-sale milestone. Reconcile actual product cost, commission eligibility, refund and settlement evidence before judging profitability.

## Remaining required work (not delivered by this increment)
- Per-account margin-aware binding quotes, customer-authorized account-linked checkout, webhook reconciliation and fulfillment integration in one workflow; reuse existing commercial services only after their contracts and sandbox are verified.
- Evidence-backed readiness ranking for customer inquiries, proposals and verified unpaid orders, subject to assignment and suppression; authorized provider reminders with consent and frequency controls.
- Approved pre-call demo preparation, bilingual routing, subscription/reorder opt-in and customer lifetime expansion.
- Sales DNA using verified sales, costs, agent attribution and sufficient samples. Current activity counts alone cannot establish conversion rates or profitable markets.
- Full release suite and hosted acceptance evidence. No production migration, lead approval, outbound message, charge, or deployment is performed by this source increment.

## Revenue Radar and capture-truth increment
- Existing signed website inquiry records in Needs review status enter the same authorized revenue queue, with checkout/quote requests ahead of research-backed leads. Verify identity and permission; no automatic communication.
- Payment-status-only or unreconciled recorded capture evidence creates internal payment review, not a new collection request. Canonical tenant-wide receipt identity reconciliation precedes portfolio filtering so cross-assignment duplicate receipts cannot inflate revenue.
- Show 14-day recorded Square capture totals for the currently authorized account portfolio. This is neither settlement nor individual AM attribution, profit or earned commission. QA and refund exclusions remain enforced.
- Conservatively hide checkout choices when Customer Journey contains an order without verified payment evidence; the owner must reconcile before a new payment is requested. Historical negative or ambiguous records may require owner review. No changes to payment rails, consent rules, or provider credentials.
- Remaining: account-linked quote/checkout workflow, profit validation, demo automation, bilingual routing, verified agent attribution, and hosted staging acceptance. Do not manually change release manifests or deploy a feature branch.

## Smart Checkout owner handoff increment
- Existing assigned-account Sent/Won quotes with positive cent-exact totals and valid dates can be reviewed in the closing desk. Sent is not proof of customer acceptance.
- The account manager can request one durable owner review task per eligible quote. Existing linked orders block repeat checkout requests; prior tasks are returned idempotently. Expired/draft quotes, suppressed accounts, unauthorized assignments, and read-only writer state are blocked.
- This is an internal handoff, not checkout creation, quote approval, payment evidence, provider verification, or commission authorization. Owner uses the existing guarded sales-order and Square workflow after confirming customer acceptance and economics. A saved task is not a successful sale.
- Requires full CI, release sealing, live task persistence/owner visibility, authenticated account manager acceptance, and a controlled provider checkout/fulfillment test before production certification.

## Smart Checkout fixed-offer approval increment
- Owner-only approval requires an existing Won quote, exact canonical single-item fixed price ($99/$199/$499), a prior scoped owner handoff, current customer acceptance attestation, valid contact details and a passing economic preview. The existing Square helper independently runs the actual financial governor.
- The pending order is persisted before the provider call; assigned representative identity derives from the original handoff, not browser input. Uncertain provider results or storage failures require reconciliation, never automatic repeat checkout. Recorded pending links are returned only after matching order/payment-link evidence and committed readback. No charge, paid status or commission is created by approval itself.
- New creation is disabled by default. Only after controlled acceptance may the owner enable SBC_SMART_CHECKOUT_ENABLED=true in the intended writer runtime. Test against Square sandbox, authoritative writer state, persisted quote/order/task readback after reboot, duplicate receipts, signed payment verification, fulfillment and actual commission policy before enabling production. The legacy pending commission approval path must be reconciled with the current eligible-gross-profit policy; this increment does not change it.
- Custom scope, tax/discount variations, subscriptions, provider URLs outside the narrow allowlist, and ambiguous links remain on the existing owner review workflow. No production provider call, charge, or environment setting was performed during this implementation.

## Commission authority and production acceptance
- Account-manager commission generation and legacy approval mutations are blocked in the older sale-price-based approval engine; Sales Command is the authoritative owner-attested, signed-terms monthly ledger. Existing historical legacy records remain unchanged and require owner reconciliation, not automatic conversion or deletion.
- Commission credit checks reject duplicate tenant payment/order identities and Smart Checkout representative mismatches. Current persisted account assignment must also agree; reassignment disputes require owner reconciliation.
- Standard_v2 and senior_v2 terms retain the existing 9%/12% eligible-profit rules and monthly thresholds. Historical signed terms remain unchanged. No automatic payouts or credits.
- Before production enablement: verify actual MySQL schema and writer lease; backup/restore; assign verified leads; sign correct V2 terms and complete Academy; exercise a sandbox fixed-offer checkout, signed provider readback, fulfillment, commission credit with real documented costs, duplicate replay, and post-reboot readback. Record evidence per exact deployed commit. Only after passing may owner enable the new checkout runtime flag. Live provider health and production acceptance cannot be inferred from CI.

## Final cockpit consolidation
- The existing Revenue Actions queue now ranks stale recorded pending checkouts, sent quotes older than 24 hours, and recorded service renewals within a 30-day review window ahead of research-backed cold leads. Contact holds, tenant assignment and evidence requirements remain. Pending checkout is not independent proof of unpaid status; check provider records before follow-up. Unscoped renewal records are excluded.
- Upcoming appointments receive an evidence-bound discovery preparation checklist. The existing private website studio remains responsible for actual site generation and preview verification. No automatically generated or published website is claimed by the checklist.
- Recorded reconciled capture totals by product are visible for the last 14 days in the authorized portfolio. These are not net profit, attribution or commission. Duplicate and QA receipts are excluded. No autonomous marketing, charging or message dispatch is added.
- Final launch: verify this candidate's full CI and merge, exact sealed release, actual writer/MySQL schema and employee permissions, signed compensation terms, real approved lead assignment, Square sandbox end-to-end payment/fulfillment and commission acceptance, and restart persistence. Automated website generation, behavioral outreach, subscription execution and profit-based sales learning are separate enhancements, not required to run the manual supervised pilot.
