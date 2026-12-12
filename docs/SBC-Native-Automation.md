# Native automation operations

Open **Dashboard → Executive Command 360 → SBC Automation 200**. The owner view shows **Automatic rechecks** and **Department priorities**. Inspect the oldest unresolved category first. Staff can find their assigned research and callback tasks in the existing workstations.

## What runs without a model

| Work | Automatic action | What still needs a person |
| --- | --- | --- |
| 33 internal review rules | Detect exceptions, route a single internal activity per topic and record, recheck, raise priority, clear and reopen | Correct the source record, approve changes or investigate missing evidence |
| Sign-in briefing and daily report | Compute scoped work counts for the Miami business day | Decide what to work on first |
| Matched inbound replies | Identify common English and Spanish requests, prioritize opt-outs, hold automated sales follow-ups and route internal tasks | Review the original message and confirm terms or contact permission |
| Missing business phones | Check both CRM sources and create up to 20 internal research assignments per pass | Verify a public source and submit the result for review |

These paths make no paid AI requests. Hosting, database traffic, incoming carrier events and separately enabled services may still have costs. Manual AI features, voice and existing outbound approvals are separate. This change grants no new permission to call, message, create a payment link, charge, refund or fulfill.

## How to read a review

The 23 existing topics and ten lifecycle checks share the same predicates for discovery and rechecks. The ten cover unassigned leads, missing contact details, missing industry, sent quotes without expiry, quotes without an account, orders without an account, zero or negative completed order value, expired fulfillment leases, renewals without an account and missing renewal value.

- A newly routed activity appears in the relevant department. Its internal review remains open while the condition persists. The original activity stays in the audit history.
- Checkout, reversal, expired lease and order value topics escalate after one hour. Renewal, follow-up, expiry, orphan, vendor and stalled topics generally escalate after four hours. Other topics escalate after one day. The first matching rule in the priority function wins.
- One clean observation enters checking. A second clean observation at least 60 seconds later clears the review. A recurrence reopens it. Missing or conflicting evidence stays unverified.
- The production writer schedules the next cycle one minute after the last finishes. A normal pass checks five lifecycle topics and revisits eight topics with up to 20 due reviews each. Under pressure those limits fall to two discovery topics and three recheck topics with four reviews each. A delayed worker can extend these intervals.
- An isolated schema or lock error holds the affected discovery check. If writer authority is lost the pass stops. Never mark a hold as complete solely because a worker ran.

## Reply and research exceptions

Incoming webhooks require their existing authentication. The two signed Twilio inbox paths return empty TwiML. An unlinked signed text creates an owner task with a provider reference when valid. An unmatched stop request is urgent and requires manual identification. Generic email and SMS integrations return a review result for ambiguous identities. Check that response in the source integration. Never assume an unmatched address was suppressed.

A matched opt-out takes priority even when routine work is paused, provided the authorized writer is available. A failed persistence check returns HTTP 503. Retry with the same provider message ID. A conflicting event or a missing task requires investigation. Verify the source message before calling back. A reply never authorizes contact on its own.

Phone research requires an active account manager with at least one corroborated phone in the same portfolio. If all phones are missing, investigate the data source first. The worker requires one eligible researcher or a configured SBC_PHONE_RESEARCH_ASSIGNEE_ID. Ambiguous identities, mismatched numbers, restricted contacts and portfolios above the 5,000 assigned row limit need review. Completing a task never writes a phone into the CRM.

## Release checks

1. Verify the same revision passed the V66 source and staging workflows, the MySQL revenue and reliability suite and the mobile and desktop owner checks. Use the staged build with its generated inventory.
2. Check the authorized writer, recovery status, automation master switch and pause controls. SBC_AUTONOMY_RUNTIME_ENABLED=false stops the native timer on restart. Outbox provider dispatch is independently controlled. Keep it off for dry runs.
3. In an isolated tenant, test a missing phone, a replayed callback, an opt-out, an unmatched signed SMS and a corrected exception. Confirm task ownership and durable receipts, then observe two clean rechecks. Confirm zero outbound provider activity for those paths.
4. After an approved rollout, inspect owner counts, oldest unresolved work, holds and the last completed cycle. Do not count simulated fixtures, a passing CI workflow or a healthy database endpoint as live acceptance.

The 1,000-lead regression fixture includes 200 blank phones, ten batches of 20 and a replay. The performance assertion measures customer ID reads during planning. It makes no end-to-end speed or savings claim.
