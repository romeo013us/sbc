# SBC Workday 360 — Phases 10–12 release and operational acceptance

## Scope and authority

Source branch: `a-sbc-master`. PR source is not a deployable runtime until the matching compiled candidate and its receipt pass the existing release gates. Do not change GoDaddy's source branch, edit pinned digests manually, bypass the writer lease, disable suppression, or overwrite an unrelated newer master. This checklist does not authorize customer contact, social publication, database changes or compensation changes.

## Phase 10 — source certification

Run `node --test test/sbc-am-workday-acceptance.test.cjs test/sbc-account-portfolios.test.cjs test/sbc-connect-v1.test.cjs`, then `npm run gate:release` on the exact candidate. Require all CI checks, including the staged ZIP and role/tenant security gates, to succeed on that commit. Any failure or pending check means HOLD. The new regression suite covers integrated workday evidence, research save reconciliation, deduplicated provider call legs, social owner-review routing, EOS suggestions and explicit missing evidence. Passing synthetic tests is not production certification.

## Phase 11 — immutable release and GoDaddy handoff

1. Record the exact tested source SHA and the resulting compiled release SHA from the official release workflow. Require the full verified ZIP, inventory, identity and receipt from that same source.
2. Wait for the existing publisher or configured atomic promotion process to place the verified compiled candidate on `a-sbc-master`. Verify the current branch head, not a previously copied SHA. If master has moved to new uncompiled source, HOLD; repeat the gate for the newer source. Never deploy raw merged source merely because the PR checks passed.
3. Run `node scripts/verify-release-sync.cjs ROOT SOURCE_SHA` on the extracted verified runtime. Confirm all three release attestations and staged bytes agree. The staged release also explicitly checks the new Workday and Connect routes and their public/browser mirror assets.
4. Only after the current master is a verified runtime, use GoDaddy **Update Preview**. Verify the exact release on Preview: `node scripts/verify-release-sync.cjs ROOT SOURCE_SHA https://tyvrqnjz57.preview.c24.airoapp.ai`. If Preview requires an authorized session, obtain the observation from the authorized owner session; inaccessible health is not a pass.
5. Complete the workstation acceptance checklist below before **Publish to Live**. Verify the published health identity with `node scripts/verify-release-sync.cjs ROOT SOURCE_SHA https://tyvrqnjz57.c24.airoapp.ai`. This checks source, server, fingerprint and inventory identity headers; it does not certify production functionality.

## Phase 12 — operational acceptance

Use an explicitly authorized owner and account-manager test session. Use synthetic approved QA records only for writes. Do not contact real businesses, publish social content, charge money, create real sales, modify attendance/pay, or change CRM ownership during acceptance. Production checks use read-only evidence unless a separate authorized QA write path exists.

| Check | Expected evidence | Result |
|---|---|---|
| Owner / AM sign-in | Correct role, tenant, isolated workstation and visible sign-out | NOT RUN |
| My Day / portfolio | Counts and activity categories reconcile to loaded records; unknown stays unknown | NOT RUN |
| Worklist / search / pipeline | Same assigned IDs; bounded pages; stable stage and next action; no cross-manager rows | NOT RUN |
| Call queue | Eligible/held counts explain blockers; DNC and opt-outs remain blocked; no call placed | NOT RUN |
| Research handoff | One durable QA task, correct researcher, unchanged ownership; identical retry returns existing receipt | NOT RUN |
| Failed-save recovery | Known absence rolls back optimistic task; unreadable commit state holds duplicate retry | NOT RUN |
| Research completion | Current assigned manager gets review alert, not automatic authorization | NOT RUN |
| Sales performance | Recorded provider legs and reported outcomes distinct; absent receipts/terms not invented | NOT RUN |
| Callback handling | Due, upcoming and held evidence reconciles; no automatic outreach | NOT RUN |
| Social Studio | Internal QA content review reaches owner; no post, scheduling or provider permission created | NOT RUN |
| Messaging | Alerts independent of optional message activation; actual send remains guarded | NOT RUN |
| EOS | Same-day suggestions fill only blank answers; employee can review; no automatic send or clock-out block | NOT RUN |
| Release identity | Preview and published source/server/fingerprint/inventory match verified runtime | NOT RUN |
| Recovery / operations | Existing backup and recovery receipts verified by owner; no restore or failover performed during acceptance | NOT RUN |

Record evidence date, exact source and compiled SHA, tester role, result and any blocker. Keep restricted customer details and credentials out of screenshots or logs. A failed, unverified, skipped-required or inaccessible check is a release hold, not a passing score. Social publication, messaging activation, and signed compensation reconciliation remain separate operational requirements. Never label the platform 9.5+ or production-certified solely from this checklist or a successful CI run.
