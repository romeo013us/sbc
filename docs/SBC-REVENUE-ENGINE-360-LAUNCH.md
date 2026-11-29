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
