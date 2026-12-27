# SBC AI Shared Spend Ledger

Version: 1.1.0  
Status: code and MySQL migration committed; database migration has not been applied and no provider is activated.

## Budget contract

- Hard shared ceiling: USD 100 per UTC calendar week (Monday 00:00 UTC through the following Monday).
- No automatic budget increase.
- Reservations count against available budget before a provider is called.
- Actual usage replaces the reservation after the provider returns a charge receipt.
- Unused reservation value is released after successful reconciliation.
- A provider charge above its reserved maximum is still recorded as actual spend, and the week is frozen to block further reservations.
- A missing durable ledger, missing idempotency key, unavailable repository, or insufficient budget must block provider execution.

## Shared spend categories

`model`, `search`, `enrichment`, `voice`, `telephony`, `transcription`, and `other` all use the same weekly budget rows. The current model router and paid customer-research adapter both use the shared spend-execution wrapper. Future voice and telephony adapters must use it too; voice remains disabled until its separate realtime and legal gates are approved.

## Persistence model

The MySQL migrations create four InnoDB tables:

- `sbc_ai_spend_weeks`: one locked aggregate row per UTC week, committed and reserved totals, and a frozen flag.
- `sbc_ai_spend_reservations`: one idempotent maximum-charge reservation per provider operation.
- `sbc_ai_spend_events`: immutable provider usage receipts with a unique hashed provider-event key.\n- `sbc_ai_spend_adjustments`: append-only, owner-approved invoice credits and corrections with source references.

The MySQL repository pins each transaction session to UTC so reservation and usage timestamps align with the UTC weekly boundary. Reservation and usage transitions run inside MySQL transactions. The weekly aggregate row is locked with `SELECT ... FOR UPDATE` before a reservation is accepted. Unique idempotency constraints protect retries and duplicate webhooks. Actual usage and reservation release are committed atomically.

## Apply migration

Migration files (apply in order):\n1. `migrations/20261227_sbc_ai_spend_ledger_v1.sql`\n2. `migrations/20261227_sbc_ai_spend_adjustments_v1_1.sql`

Apply it only through SBC's normal reviewed database migration process against the intended writable staging database first. Confirm backups, database engine/version, table creation, constraints, and rollback/recovery procedure. This repository change does not execute the migration or change the live database.

## Runtime integration

- Construct `createMysqlSpendLedgerRepository(mysqlPool)` from `enterprise/sbc-ai-spend-ledger-mysql-v1.cjs`.
- The Published server initializes one shared ledger after it acquires the exclusive MySQL writer lease. Preview/read-only runtime does not initialize a writable ledger.
- The runtime singleton is exposed internally as `global.__SBC_AI_SPEND_LEDGER`; do not create per-agent or per-request ledgers.
- Construct `createSpendLedger({ repository })` from `enterprise/sbc-ai-spend-ledger-v1.cjs` only in isolated tests or controlled runtime setup.
- Route model provider calls through `executeRoutedTask()` in `enterprise/sbc-ai-model-router-v1.cjs`.
- Route paid research provider calls through `createResearchAdapter()` with that same ledger instance.
- Do not create one budget object per specialist. All specialists and channels must share the same repository and ledger instance/database tables.

## Failure and reconciliation rules

- A provider call must have a stable idempotency key before it begins.
- Providers must return actual cost and a stable provider event ID. Without both, usage cannot be reconciled and the call fails closed.
- Provider execution errors release the reservation only when the adapter explicitly confirms that no charge occurred. Unknown or ambiguous outcomes retain the reservation and freeze the week for owner reconciliation.
- A provider charge above its reserved maximum is recorded, the reservation is consumed, and the week is frozen. Owner reconciliation is required before reopening spend.
- A database commit acknowledgement failure can leave an uncertain commit outcome. Never replay a provider charge. Reconcile reservation and provider event state before any retry.
- This ledger is an authorization and accounting mechanism, not a substitute for provider-side hard spend limits or an audited billing statement.

## Tests

- `npm run test:ai-spend-ledger`
- `npm run test:ai-spend-execution`\n- `npm run test:ai-spend-adjustments`
- `npm run test:ai-customer-intelligence`
- `npm run test:all`

Owner-approved adjustments require an injected `authorizeAdjustment` callback; the Published runtime does not currently inject one, so adjustment writes remain disabled until an authenticated owner-only reconciliation route is implemented. Refunds and invoice corrections are recorded as new rows and never rewrite provider usage receipts.\n\nThe tests are committed but must execute successfully in CI and against an isolated MySQL staging instance before production use.

## Not yet enabled

No provider credentials, paid API calls, voice calls, live database migration, or production deployment are part of this change.
