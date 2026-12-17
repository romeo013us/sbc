# SBC Revenue Lifecycle 360 — selling and customer delivery
Date: 2026-12-17. Source candidate for the existing Command Center release path.

## Operating objective
Put 90% of the owner's working attention into customer acquisition, conversion, onboarding and fulfillment; reserve 10% for maintenance. This is an operating decision, not a timer or a claim of revenue. The existing sales, permissions, payment, checkout, proof and delivery systems remain the source of truth. No new CRM, shopping cart, telephony, billing processor, automated outreach, or database migration.

## Benchmark patterns applied to SBC
These are patterns to adapt, not assertions about competitors' confidential internal processes.

| Pattern | SBC implementation |
|---|---|
| GoDaddy: clear packaged choices, guided product selection, direct or assisted buying | Existing product playbook, approved price/scope, existing Square checkout or reseller-cart handoff |
| Salesforce: one account, evidence-based opportunity stages and accountable follow-up | Scoped My Day priorities, Account 360 records, follow-up and quote request |
| Wix: show the intended outcome before purchase | Existing private website preview or approved product demonstration; no nonexistent preview claims |
| Vistaprint: guided configuration, artwork proof and order delivery | Existing print intake, approved proof, fulfillment review and status |
| Subscription platforms: onboarding, useful first outcome and renewal | Customer Journey and existing service renewal records; never charge or renew silently |

## Work the queue in its existing server priority order
1. Reconcile uncertain payment evidence; no duplicate payment request.
2. Review inbound checkout, quote, callback and information requests.
3. Review past meetings and due callbacks.
4. Recover legitimate checkout and quote opportunities; prepare confirmed meetings.
5. Qualified / interested accounts with no agreed next step: review actual history and record a scheduled next step or scoped quote request. A CRM status alone does not confirm purchase intent.
6. Review service renewals and then researched prospects. Use verified research as context, not proof of buying intent. A missing profile means a verified search failed to locate it, not that no profile exists.

An active AM opens My Day, then the account. The lifecycle panel recommends a next action using the latest scoped queue; use the expandable journey for other approved tools. The owner opens Sales Command → Commercial Execution to see distinct queue counts, including qualified follow-ups. Missing or inconsistent evidence is reported as unavailable. Existing tenant/assignment/permission rules still govern both views.

## Standard customer journey
| Step | Staff action | Evidence to leave in the existing system |
|---|---|---|
| Attract | Target relevant businesses, existing inbound requests, or referrals | Source, business, channel permission, research |
| Discover | Confirm the decision maker; ask about current process, outcome, budget, timeline | Specific need, notes, actual conversation outcome |
| Recommend | Select a single primary solution; give approved alternatives only if needed | Product and agreed scope |
| Demonstrate | Approved private concept, Office Box workflow, relevant print example or reseller product explanation | Appointment, approved demo/proof; no speculative claims |
| Agree | Confirm deliverables, exclusions, one-time and recurring fees and next step | Scoped quote request/accepted quote or permitted published package |
| Pay | Use existing account-linked Square checkout or authorized reseller cart; customer pays securely | Provider-backed payment/receipt and corresponding order; checkout open or clicked is not payment |
| Onboard | Confirm intake, consent, requirements and agreed delivery date | Customer Journey intake and task ownership |
| Fulfill | Use existing production and proof gates; confirm customer approval where required | QA, approval, delivery evidence |
| Retain | Confirm satisfaction, review eligible service renewal, ask for referral when appropriate | Follow-up, service status, renewal review |

### Product-specific paths
- Website: approved Starter / Custom scope, domain ownership, content, hosting/SSL terms, preview, checkout, intake, QA, customer proof approval and delivery. Existing published fixed-price flow uses the signed website bridge for the approved $199/$499 packages.
- Visibility: $99 approved quickstart is indicative, not a binding quote; verify profile eligibility and existing ownership, agree scope, then use the approved quote/published checkout. Never promise placement or reviews.
- Office Box: discover lost leads or missed follow-ups; demonstrate an existing workflow with synthetic examples; confirm the actual plan, usage limits, ongoing fees, onboarding and support; use the existing authorized Office Box purchase/onboarding path. Do not infer payment or activation from an AM quote. No new cross-product billing integration in this release.
- Print/signage: confirm quantity, dimensions, material, design, delivery and actual vendor costs; get scoped quote, then payment, artwork proof approval where required, authorized vendor submission, and confirmed delivery. Never order based on a verbal yes alone.
- Domains/hosting/email: confirm availability, customer account ownership, approved reseller pricing and recurring terms; use existing reseller-cart delegation/checkout. Never collect passwords or payment-card data in CRM notes. Record verified account/service handoff and renewal date.

### Selling cadence
- Start: payment/inbound/overdue callback review and daily collected-revenue goal.
- Selling blocks: callbacks and warm conversations first, then targeted prospecting. Each meaningful conversation gets a disposition and agreed next action. Address contact/language barriers in research handoff, not by guessing.
- Midday: inspect qualified accounts, outstanding accepted quotes, demos and callbacks.
- End: reconcile provider evidence, review delivery ownership and plan the next day's follow-ups. Track attempts, connects, qualified conversations, demonstrations, quotes, verified collected revenue, and completed deliveries separately. Open order values, projected margin and quotes are not paid sales.
- Owner: focus coaching on bottlenecks and verify checkout/fulfillment exceptions. Do not expand the team based solely on lead counts or unverified order totals.

## Acceptance / release
Run the staged release workflow, inspect the source and artifact receipts, then preview the exact certified commit from a-sbc-master. Do not alter release identity checksums manually. The protected read-only GoDaddy preview is appropriate for UI/navigation inspection, not for proving production mutations.

Use isolated staging with synthetic contacts and sandbox payment credentials:
- Owner sees complete scoped counts; AM sees only authorized accounts. Suppression and opt-out stay in force.
- Qualified lead with an agreed future callback does not reappear as new prospecting. An unworked qualified lead is recommended without inferred buying intent.
- Research offer shown only for verified explicit gaps; unknown data does not trigger a fabricated recommendation.
- Customer requests quote or callback → staff records scope → approved checkout opens.
- Verify unpaid, canceled, duplicate and uncertain captures do not start fulfillment; valid provider capture triggers the existing order-linked delivery process exactly once.
- Confirm product-specific intake, proof, delivery, customer portal and service handoff.
- Verify mobile and desktop navigation; verify owner and AM roles with dummy accounts; confirm existing telephony works without changing its controls.
- Public sbcmia.com PHP deployment, sbcwebsites.com reseller store, and Office Box application's own payment/onboarding must be independently checked with their current live sources and isolated test environments. The November installation guide documents the existing bridge; this PR does not replace those separate applications.

No live customer contact, provider charges, vendor orders, database writes, or deployment are part of these source changes.

## Closing desk: customer says yes
Open the assigned account → Revenue Lifecycle → Quotes & checkout.

1. Record the actual customer agreement and exact scope, one-time total and recurring terms. If the quote does not yet exist, request the scoped quote using the existing Account Manager quote editor. If an accepted/sent quote is present, request owner review in Smart Checkout.
2. Owner confirms exact customer acceptance, economic readiness and the existing checkout rules. The existing durable order is committed before the provider is called. If checkout creation is uncertain, reconcile the original order instead of attempting another charge.
3. Once the owner-approved account-linked checkout is recorded, the Account Manager can use **Verify & copy checkout link** in Smart Checkout. The desk refreshes the exact account, quote, linked order, amount and pending URL; it rejects changed, ambiguous, unavailable or read-only evidence. If browser clipboard access fails, manually copy the selected link. Share with the confirmed customer only through an authorized contact channel; the desk sends no messages.
4. Customer completes payment themselves on the provider's secure hosted page. Do not take card details or promise delivery before recorded payment evidence.
5. Use **Refresh payment & delivery evidence**. If the existing Customer Journey projection verifies the exact linked order and amount, the quote displays **Continue customer onboarding** instead of a new payment request. Unknown, conflicting, QA, unmatched or unpaid orders remain in review. The existing fulfillment/proof gates still apply.
6. Complete the product-specific intake and delivery checklist in Customer Journey; confirm satisfaction and service handoff.

Hosted acceptance must use a synthetic customer and sandbox checkout: verify pending link sharing, stale/changed link rejection, disabled/read-only behavior, clipboard fallback, paid evidence correlation, wrong-order/duplicate-order rejection, and actual one-order fulfillment. The copy action does not prove provider-link availability at the instant the customer opens it, nor does copying or sharing a link count as payment. No production customer message or payment is created by this source change.

## Sales Recovery 360: work all authorized opportunities
The existing Revenue Actions list previously displayed only the first 30 rows in the ranked snapshot. Sales Recovery adds scoped server-side selection and paging to the existing My Day workspace, not a second pipeline or new database. Start Day still uses the globally ranked top priorities; choosing a work queue does not reset the priority model.

Choose one of these lanes:
- **Payment review:** reconcile uncertain evidence and potential duplicate payments internally before any customer request.
- **Inbound requests:** verify the customer's recorded request and identity, then use the existing Customer Journey.
- **Callbacks & qualified:** honor due callbacks and review qualified accounts without agreed next steps. Use **All scheduled callbacks** for future commitments, callback coverage, completion and delegated work in the canonical Follow-ups workspace.
- **Quotes & checkout:** review accepted or sent quotes and existing pending checkouts. A recent pending order prevents a competing quote-recovery recommendation. When an account has a future recorded follow-up, recovery is internal review only before the commitment; never treat a reminder as permission to contact.
- **Meetings & demos:** confirm upcoming meeting details and review actual prior outcomes.
- **Renewals:** review recorded service and terms; no automatic billing.
- **Research opportunities:** verified research context only; no confirmed buying intent.

Use Next/Previous page to reach accounts beyond the first 30. Counts are the full currently authorized snapshot, not revenue or a guaranteed number of sales. Each account appears at its highest-ranked next action; the selected queue counts are distinct account priorities, not independent opportunities that may be added together. Live CRM changes can move accounts between pages, and Refresh starts the selected lane again from its beginning. The account workflow opens existing tools; there is no automatic calling, message transmission, approval bypass, payment, task duplication or production database change in this source release.

Acceptance: compare a synthetic queue of more than 30 items with the total and each lane; verify page boundaries, tenant/AM scope, invalid focus/offset rejection, suppressed/foreign account exclusion, future commitment warnings, pending-order protection, owner counts, Start Day ordering, and the canonical future callback view. Confirm stale/partial evidence is displayed as unavailable, not zero. Test in the authenticated hosted preview/staging with synthetic accounts before promotion.

## Revenue Intelligence 360 — owner decision view
Open **Sales Command → Commercial Execution → Revenue Intelligence 360**, then use the existing daily brief refresh. The new aggregate is built in the existing owner-only commercial read endpoint, using the same strict capture population as the owner's reconciliation dashboard. It is held during recovery or if the source snapshot is unavailable. No new payment provider calls, database tables, outreach, marketing spend or employee actions.

- Compare the last 30 **completed Miami business calendar days** against the preceding 30 completed Miami days. Today remains separate and partial; date boundaries use Miami time across daylight-saving changes.
- Recorded captured dollars and captured order counts are not open order value, quotes, net profit, bank settlement, or individually verified provider readback. QA/demo, reversals, legacy/unverified orders and conflicting identities do not inflate the included captures; the census shows the held/excluded population. Partial coverage is clearly labeled. No record universe or unverified-only evidence shows unavailable, not fabricated zero.
- Product family classifies the stored order product label (not line-item allocation, MRR or a guarantee of product margin). Industry and source are based on currently recorded CRM industry/business category and source, not inferred from names or historical marketing attribution. Missing/other labels remain explicit. Each included capture belongs to one bucket per dimension; each dimension reconciles exactly to the same window total.
- Call outcomes are independently scoped recorded CRM dispositions, not verified dial counts. Duplicate/unverified records are held; the view shows industry-level recorded call outcomes and requested follow-ups alongside captures without dividing one population by the other. A quote-to-paid conversion rate, CAC, net profit or ROI requires a confirmed nested cohort, verified cost/fees/refunds/spend, and payment attribution; this release deliberately leaves those unavailable.
- Daily operating target remains the owner's current planning goal; its captured-revenue-to-target gap uses strict recorded capture evidence only when available. Prioritize coaching and research from actual observed evidence; do not interpret missing values or small samples as proof of staff or industry performance.

Acceptance: verify owner/tenant scoping and recovery hold; compare current/previous period boundaries around Miami midnight and DST; ensure duplicate provider IDs, QA/test orders, reversed, foreign or unverified evidence never inflate results; each breakdown must equal the current capture total; test missing/unknown attribution, incomplete or duplicate outcome records, and frontend evidence validation. Verify the current hosted owner page with synthetic records before promoting; no live payments or personnel actions are part of this release.
