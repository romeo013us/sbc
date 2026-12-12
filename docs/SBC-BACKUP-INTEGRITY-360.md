# SBC Backup Integrity 360 — deployment contract

The native supervisor now checks private backup evidence without importing SQL or modifying production data.

## Configuration

* `SBC_BACKUP_VERIFICATION_ROOT`: absolute, dedicated private directory outside static/public roots. The directory must not be a symlink.
* `SBC_BACKUP_MANIFEST_SHA256`: independently obtained lowercase SHA-256 of the exact `manifest.json` bytes. Do not generate this pin from a possibly corrupted copy after the fact.

An authorized backup producer must create the backup, and export its completed manifest, separately from this verifier. Example manifest shape (synthetic placeholders):

```json
{"schema":1,"scope":"SBC_MYSQL_FULL_DATABASE","artifact":"backup.sql.gz","bytes":12345,"sha256":"<64 lowercase hex characters>","completedAt":"2026-12-12T15:00:00.000Z"}
```

The artifact must be a regular file in the private directory, at most 1 GiB, and have a matching size and digest. The manifest is limited to 16 KiB. Configure the pin from trusted source evidence, not the destination under inspection. The verifier does not generate backups or authenticate claims about database coverage from file contents.

## Runtime and verification

When the automation master and authoritative writer gates are open, the supervisor examines the pinned evidence. Full hashing is throttled to 15 minutes; expiration (24 hours from completion) is evaluated each cycle. Evidence is stored privately and read back. Missing, altered, unsafe, stale or unverifiable artifacts create review holds.

Owner-only GET `/api/owner/autonomy360/backup-evidence` returns the latest stored observation, with its timestamp. A stopped runtime may leave old evidence; always check the runtime heartbeat and observation time.

A fresh matching artifact is explicitly **RESTORE_DRILL_REQUIRED**. It is not evidence of complete schema/table coverage, independent offsite retention, RPO/RTO attainment, or a successful restore. No backup generation, deletion, transfer, or restore is performed. For acceptance, restore the trusted backup into an isolated database, verify CRM, orders, workforce/Academy, tasks and tenant integrity, and document measured recovery time. Do not restore directly over the current production database or clear a recovery gate based on checksum evidence.

## Scheduled encrypted producer (separate from independent verification)

Opt in with `SBC_SCHEDULED_BACKUP_ENABLED=1`, `SBC_SCHEDULED_BACKUP_ROOT` (existing absolute private directory, mode 0700, outside the application tree), `SBC_BACKUP_ENCRYPTION_KEY` (canonical base64 32-byte key, securely escrowed), `SBC_BACKUP_DB_USER` and `SBC_BACKUP_DB_PASSWORD` (separate least-privilege read-only backup account with complete schema read permissions). It uses the existing DB host, port and name, verifies database/server identity against the authoritative pool, and never uses the writer lease connection. Store credentials only in the deployment secret configuration.

The daily UTC slot creates one immutable encrypted artifact and a private manifest in a date-named directory. A failed or incomplete slot is held for investigation, never overwritten; the next UTC day has a new slot. Local checksum evidence is not the independent manifest pin. All older slots are retained; no automated deletion is permitted in this build. Monitor disk usage and configure independent protected offsite retention before relying on this producer. The existing export has a 128 MiB plaintext cap for encrypted exports and cannot certify coverage of objects beyond supported transactional tables. Do not use a live database as a restore target. The isolated restore test and offsite verification remain required.


## Encrypted recovery rehearsal and storage guard

New daily manifests record `startedAt` before export begins, a conservative lower bound on the snapshot time. The producer holds new exports when free space falls below 256 MiB or capacity cannot be measured. No historical copy is deleted. The supervisor exposes capacity evidence separately from restore certification.

Run the encrypted rehearsal on a separate isolated MySQL 8 recovery host, not the production GoDaddy application host. Provision an empty `sbc_ci_restore_target` schema, a schema-scoped `sbc_ci_restore` account and the existing disposable restore settings documented in the script. Do not pass production DB credentials or use a shared production server, even via loopback. Use an encrypted private scratch filesystem or RAM-backed TMPDIR; the temporary authenticated SQL is plaintext and file removal is not secure erase. Supply the independently preserved manifest SHA-256 and the escrowed encryption key through secure environment configuration.

`node scripts/mysql-restore-drill.js --encrypted /absolute/private/backup-slot`

The rehearsal checks pinned immutable bytes, GCM authentication, allowed target identity, empty target, required core tables and manifest table/row totals. It reports actual drill duration and conservative snapshot age at drill start (null for older manifests without startedAt). It does not certify production RTO/RPO, exact per-row fidelity for an arbitrary production backup, or full schema coverage. The synthetic CI drill separately checks row digests and tenant identity. Destroy the disposable target after a drill, including failed imports; never reuse a partially restored target.

## Independent offsite copy worker (opt in)

S3 is a proposed independent storage adapter, not an existing provisioned SBC account. Run on a separately administered worker with AWS CLI v2 supporting conditional PutObject and Object Lock; do not run with production DB credentials or the decryption key. Configure a private, versioned, Object Lock-enabled bucket in a separately controlled account, with public access blocked, least-privilege upload/read-version/retention-read permissions, no delete or retention bypass privileges, and a protected backup evidence ledger. Validate independence and billing before enabling.

Required settings: `SBC_OFFSITE_BACKUP_ENABLED=1`, `SBC_OFFSITE_BUCKET`, `SBC_OFFSITE_EXPECTED_OWNER`, `SBC_OFFSITE_REGION`, `SBC_OFFSITE_RETENTION_DAYS` (30–365, explicit owner selection), and `SBC_BACKUP_MANIFEST_SHA256` from independently preserved evidence. Use an independently approved encrypted copy source. The local producer's own mutable manifest hash alone is not independent evidence.

`node scripts/sbc-backup-offsite.cjs /absolute/private/backup-slot`

The worker copies encrypted bytes and non-PII manifest metadata, requires versioning and Object Lock, uses conditional creation and explicit COMPLIANCE retention, then reads back each exact object version and checks the digest. No delete, overwrite, or provider retry after an ambiguous response; a subsequent invocation inspects existing objects before any write. COMPLIANCE locks cannot be shortened during retention; storage charges may accrue. Archive the returned version IDs and digests in an independent private ledger. A provider receipt does not prove account independence, encryption-key recoverability or a successful restore.

No automated local or offsite purge is implemented. No production offsite transfer, restore, configuration or independent receipt has been performed by this development change. Schedule the separate worker and isolated rehearsal only after credentials, retention, isolated infrastructure and a live acceptance run are approved. Until then, the native supervisor retains its explicit recovery hold.
