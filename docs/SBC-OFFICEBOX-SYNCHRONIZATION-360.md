# SBC Cross-Platform Synchronization 360 — activation audit

This is a read-only reconciliation of recorded paid Command Center orders against the existing Office Box signed activation-status endpoint. It does not contact Square, create or resend invitations, activate accounts, alter subscriptions, or send customer communications. It is not a payment or recurring-entitlement certification.

Enable only on the authoritative writer with `SBC_OFFICEBOX_SYNC_AUDIT_ENABLED=1`, an owner-approved HTTPS Office Box origin (`SBC_OFFICE_BOX_PUBLIC_URL` or `SBC_OFFICE_BOX_URL`) and the existing server-side federation signing secret (`OFFICE_BOX_WEBHOOK_SECRET` or `SBC_WEBHOOK_SECRET`). Keep secrets in deployment configuration, never client requests.

Authenticated corporate owner POST `/api/owner/autonomy360/officebox-sync-audit` accepts optional JSON `{"cursor":"","limit":10}`. Limit 1–20 paid orders per request, one concurrent request per writer process, at most one start per minute. Use the returned nextCursor to continue until completePage is true. This is keyset pagination, not a transactional snapshot of the entire inventory; changes during scanning require another review. The cursor is an internal order identifier, so keep results private.

The audit excludes QA and unrelated orders. Office Box orders missing explicit SKU or recorded paid evidence are held. For eligible orders it reconstructs the existing deterministic correlation ID, signs the exact request body and verifies the receiver's response against the exact customer, order, plan and correlation. Pending invitations are counted only when unexpired. Missing, mismatched, expired or unreachable records are held; no automatic repair follows. A confirmed activation is not proof of current subscription access, settlement, entitlement or live provider state.

The owner receives aggregate results only (apart from the pagination cursor). No customer email, activation token, provider payment reference or tenant identity is returned. The current build does not persist a full scan checkpoint, schedule remote requests or automatically correct mismatched records. The Office Box receiver already supports this protocol; no receiver change or production call was made.

Acceptance: run the P0 source gate, the existing paired release federation contract against both verified release roots, then an explicitly enabled live read-only audit with owner review. Recurring entitlement reconciliation needs separately verified provider evidence and idempotent durable receipts.


## Durable synchronization recovery

The same opt-in corporate owner may POST `/api/owner/autonomy360/officebox-sync-checkpoint` with a unique lowercase 32-hex-character scanId and zero-based page number (start at 0). The server stores the cursor, aggregate counts, completed page count and lease token privately in the existing tenant-scoped agent memory table. Client-supplied cursor, origin, credentials or lease tokens are not used. Each page checks at most ten orders. Continue with the same scanId and page equal to pagesCompleted until state COMPLETE. Replaying a completed page returns the latest aggregate checkpoint without remote calls or double counting.

Claims and acknowledgements use short SQL transactions, row locks and readback; remote lookups occur outside transactions. One-minute persisted rate limit, two-minute lease; interrupted reads can resume after the lease expires. An old claim cannot acknowledge after its lease expires or has been replaced. A stale scan (older than 24 hours) requires an explicit new scan ID and page zero after any outstanding lease expires. An unfinished non-stale scan cannot be replaced. Keep the scan ID private. The stateless audit remains available separately, so the persistent throttle applies to checkpoint requests rather than all possible owner lookups.

COMPLETE means the keyset traversal reached the end, not that the inventory was a stable snapshot or all orders, recurring entitlements, payments or production state were independently verified. Only completed-page observations count toward totals; abandoned network requests may have occurred but are not counted. No automatic scheduler, account change, paid provisioning, or subscription mutation is enabled. Unit regression and disposable MySQL concurrency acceptance are required before release.


## Subscription Lifecycle 360 — stored evidence, not live settlement

Wave 8 of the native supervisor now routes explicit Office Box orders into Finance review for aged incomplete monthly checkout reservations, recorded paid orders requiring recurring verification, and recorded reversals with payment references. These are internal deduplicated review activities, not instructions to retry payments or change access. The 24-hour reservation threshold is an initial operational default.

For the stateless owner audit only, set `SBC_OFFICEBOX_ENTITLEMENT_READBACK_ENABLED=1` in Command Center and `SBC_ENTITLEMENT_READBACK_ENABLED=true` on the coordinated Office Box receiver. This optional extension binds a fresh nonce to the signed activation-status request. The receiver reads the durable link, subscription, last entitlement event and compares the cached state; the caller counts stored active, inactive, expired and unverified results for activated orders. Old receivers or malformed replies become review-required, not active. No provider identifiers are returned in the extension. The persistent checkpoint route remains activation-only until a separately versioned checkpoint schema is implemented.

Neither receipt consistency nor access-policy evaluation establishes current Square status, payment settlement, MRR, or actual request authorization. A verified recurring provider identity and fresh independently read provider evidence remain necessary for automatic entitlement updates. Both repositories need coordinated release acceptance before enabling the feature.
