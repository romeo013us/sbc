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
