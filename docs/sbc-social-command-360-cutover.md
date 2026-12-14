# SBC Social Command 360 — phases 12–15 cutover runbook

Status: development candidate only. The existing external publisher remains sole publisher. No recurring expense, new hosting or paid API plan is approved. Do not activate if incremental cost is unknown or nonzero.

## Owner workstation
After a normal signed/staged release, an authenticated SBC-market tenant owner can open `/owner/social-command-360`. This is a read-only preview: existing sessions and tenant checks apply, no publication buttons, credentials, schema initialization or external network calls. Unavailable campaign metrics are unknown.

## Direct API prerequisites
Create or use eligible developer applications owned by SBC. Review each provider's current terms, account permissions, API version and any cost before granting access.
- Facebook Page and Facebook-login Instagram professional account: https://developers.facebook.com/ — authorize publishing and reading for the existing Page and linked Instagram account. The adapter uses graph.facebook.com, not the Instagram-login-only host.
- LinkedIn organization: https://www.linkedin.com/developers/ — approved Community Management API, correct organization and read/write grants.
- Google Business Profile: https://developers.google.com/my-business — approved project, authorized business.manage access and verified account/location parent.
Store credentials only in an authorized server-side secret store. Never paste tokens into chat, commit them to Git, put them in browser storage or include them in errors. The service expects a trusted credential loader returning account-bound, authorized, nonexpired credentials with explicit zero incremental cost; Google also requires the verified parent. Credential issuance, refresh/renewal and provider approval are not implemented as browser OAuth flows.

## Content
Use server-verified Office Box sales destination and approved public JPEG assets only. The current media selector requires a current evidence catalog and complete usage history. Do not claim an asset is Office Box unless inspected and approved. The service holds unverified tagged links and Instagram without an eligible image. It does not upload assets or manufacture screenshots. A durable catalog loader, usage history, verified URL fallback and real GA4/CRM/billing evidence loaders are outstanding integration work.

## Validation / release
1. Run `npm run test:social-command` and the full `npm run gate:release` from a complete clean checkout. Verify the owner route with authenticated owner, other-tenant owner and employee sessions. Test real database concurrency in staging. No live social writes in these checks.
2. Verify and regenerate staged inventory and pinned release identity using the repository's supported release process. Never manually bypass integrity guards or deploy a branch with stale hashes.
3. Apply the ledger schema only using the reviewed migration process, after backup, explicit DDL approval, correct database identity and existing runtime writer safeguards. No startup migration.
4. Establish independently authenticated history and provider readback. The current adapter caps history scanning at ten pages and refuses to infer absence solely from an empty list. Provide a trusted complete-history/legacy-reconciliation adjudicator; its default always blocks.
5. Preview historical receipt import. Reconcile all prior accepted receipts and uncertain attempts, not just the examples in prior chat. The old publisher must be stopped and confirmed free of in-flight writes before any native activation. Import transactionally under the exclusive MySQL lock. Preserve receipts and do not retry accepted IDs.
6. Verify cost, consent, evidence freshness and explicit owner approval, then wire the existing scheduler (six Miami ET slots only) to the service. Do not run two publishers. Activate at a regular slot only after final cutover readiness. Confirm receipt and separate readback for each channel; Google PROCESSING and Instagram containers are not LIVE. If any ambiguity arises, freeze sending, retain the slot reservation and reconcile before rollback.
7. Record actual provider receipts and independent readbacks; report unknown metrics as unknown. Project Zero remains independent.

No actual API credentials, approved asset manifest, live database migration, scheduler activation, production deployment or full regression certification is included in this draft.
