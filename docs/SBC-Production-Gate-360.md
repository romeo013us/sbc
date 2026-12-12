# SBC Production Gate 360 (phase 1)

Run `npm run gate:production:readonly` on the extracted candidate with the independently selected source SHA in `SBC_GATE_EXPECTED_SOURCE_COMMIT` and optional absolute `SBC_GATE_ARTIFACT_ROOT`. The existing artifact verifier checks server hash, receipt, inventory and required assets. Do not use a receipt's own source SHA as its independent pin.

For the optional MySQL metadata probe, provision a separately scoped SELECT-only user and TLS CA file outside Git. Configure `SBC_GATE_DB_HOST`, `SBC_GATE_DB_USER`, `SBC_GATE_DB_PASSWORD`, `SBC_GATE_EXPECTED_DB_NAME`, `SBC_GATE_DB_CA_FILE`. The probe opens a read-only session and transaction, verifies MySQL 8, strict mode and schema identity, rolls back and closes. The TwiML setting check validates format only.

This phase is **not a promotion tool**: it never changes release flags, sends provider requests, initiates a backup, imports SQL, assigns staff work or writes to production. Unimplemented operational evidence adapters deliberately remain UNVERIFIED and keep exit code 1. A successful synthetic test is not a production receipt.

Next evidence adapters must independently verify the hosted release, single writer lease, watchdog, schema/indexes, outbox holds, fresh encrypted backup and disposable restore with the existing backup/restore tooling, Square reconciliation, controlled Twilio acceptance, native publishing permissions/history and owner-only research persistence. Do not execute the restore drill against GoDaddy. No credentials, SQL dumps, customer records or raw provider responses belong in Git or CI logs.

Run `npm run test:production:gate` for focused source tests. CI executes with no production secrets. Keep existing release promotion and owner authorization separate.

## Phase 2: native operational evidence

Set `SBC_GATE_TENANT_ID` to the independently confirmed corporate tenant ID for the target database. The read-only probe uses the existing named writer lock (without acquiring it), the established watchdog reader, actual outbox v1 columns/indexes/engine, and tenant-filtered aggregate exception counts. It flags expired leases without recovering or resending them. A lock owner observation is not authoritative runtime writer identity or recovery clearance. Watchdog PASS means a fresh completed cycle and zero open or recovery-pending incidents, not proof of every configured lane.

Set `SBC_BACKUP_VERIFICATION_ROOT` and `SBC_BACKUP_MANIFEST_SHA256` from independently retained backup evidence. The existing integrity verifier checks the manifest and artifact bytes and 24-hour freshness. A PASS for backupIntegrity is not encryption, coverage, offsite retention, or restore certification. The separate backupRestore gate remains held until the approved isolated restore and coverage evidence exist.

Use the same single command. No DB mutation, lock acquisition, backup export, provider send, retry, release promotion, or AI call is performed. Missing tenant, invalid schema or readback, stale observations and ambiguous holds fail closed. The gate is still a preflight, not an activation mechanism.
