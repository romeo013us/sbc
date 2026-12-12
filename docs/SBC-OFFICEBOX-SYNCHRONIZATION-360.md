# SBC Cross-Platform Synchronization 360 — activation audit

This is a read-only reconciliation of recorded paid Command Center orders against the existing Office Box signed activation-status endpoint. It does not contact Square, create or resend invitations, activate accounts, alter subscriptions, or send customer communications. It is not a payment or recurring-entitlement certification.

Enable only on the authoritative writer with `SBC_OFFICEBOX_SYNC_AUDIT_ENABLED=1`, an owner-approved HTTPS Office Box origin (`SBC_OFFICE_BOX_PUBLIC_URL` or `SBC_OFFICE_BOX_URL`) and the existing server-side federation signing secret (`OFFICE_BOX_WEBHOOK_SECRET` or `SBC_WEBHOOK_SECRET`). Keep secrets in deployment configuration, never client requests.

Authenticated corporate owner POST `/api/owner/autonomy360/officebox-sync-audit` accepts optional JSON `{"cursor":"","limit":10}`. Limit 1–20 paid orders per request, one concurrent request per writer process, at most one start per minute. Use the returned nextCursor to continue until completePage is true. This is keyset pagination, not a transactional snapshot of the entire inventory; changes during scanning require another review. The cursor is an internal order identifier, so keep results private.

The audit excludes QA and unrelated orders. Office Box orders missing explicit SKU or recorded paid evidence are held. For eligible orders it reconstructs the existing deterministic correlation ID, signs the exact request body and verifies the receiver's response against the exact customer, order, plan and correlation. Pending invitations are counted only when unexpired. Missing, mismatched, expired or unreachable records are held; no automatic repair follows. A confirmed activation is not proof of current subscription access, settlement, entitlement or live provider state.

The owner receives aggregate results only (apart from the pagination cursor). No customer email, activation token, provider payment reference or tenant identity is returned. The current build does not persist a full scan checkpoint, schedule remote requests or automatically correct mismatched records. The Office Box receiver already supports this protocol; no receiver change or production call was made.

Acceptance: run the P0 source gate, the existing paired release federation contract against both verified release roots, then an explicitly enabled live read-only audit with owner review. Recurring entitlement reconciliation needs separately verified provider evidence and idempotent durable receipts.
