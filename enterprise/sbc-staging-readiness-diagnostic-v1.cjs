'use strict';

const TARGET_TABLES = Object.freeze([
  'sbc_external_research_cache_quota',
  'sbc_ai_settlement_telemetry_v1',
]);

function createError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function assertOwnerActor(actor) {
  if (!actor || typeof actor !== 'object' || actor.role !== 'owner' || !actor.id) {
    throw createError('DIAGNOSTIC_OWNER_REQUIRED', 'Authenticated owner actor is required');
  }
}

function assertNonNegativeIntQuota(value, name) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw createError('DIAGNOSTIC_QUOTA_INVALID', `Quota ${name} must be a non-negative integer`);
  }
  return value;
}

function readRowField(row, lowerName, upperName) {
  if (!row || typeof row !== 'object') return undefined;
  return row[lowerName] !== undefined ? row[lowerName] : row[upperName];
}

async function inspectProviderMetadata(readCredentialMetadata, providerKey) {
  let entry;
  try {
    entry = await readCredentialMetadata(providerKey);
  } catch (error) {
    throw createError(
      'DIAGNOSTIC_METADATA_LOOKUP_FAILED',
      `Failed to read credential metadata for ${providerKey}: ${String(error?.code || error?.message || error)}`
    );
  }
  if (
    !entry ||
    typeof entry !== 'object' ||
    Array.isArray(entry) ||
    typeof entry.configured !== 'boolean' ||
    typeof entry.enabled !== 'boolean'
  ) {
    throw createError(
      'DIAGNOSTIC_METADATA_INVALID',
      `Credential metadata for ${providerKey} must return boolean configured and enabled fields`
    );
  }
  return Object.freeze({
    configured: entry.configured,
    enabled: entry.enabled,
  });
}

async function runStagingReadinessDiagnostic({
  actor,
  mysqlPool,
  readCredentialMetadata,
  quotaConfig,
  specialistWorkflowEnabled,
  now = new Date(),
}) {
  assertOwnerActor(actor);

  if (!mysqlPool || typeof mysqlPool.execute !== 'function') {
    throw createError('DIAGNOSTIC_DB_UNAVAILABLE', 'Live mysqlPool with execute() is required');
  }
  if (typeof readCredentialMetadata !== 'function') {
    throw createError('DIAGNOSTIC_METADATA_READER_REQUIRED', 'readCredentialMetadata() is required');
  }
  if (!quotaConfig || typeof quotaConfig !== 'object' || Array.isArray(quotaConfig)) {
    throw createError('DIAGNOSTIC_QUOTA_INVALID', 'quotaConfig object is required');
  }

  const limits = Object.freeze({
    googlePlacesSearch: assertNonNegativeIntQuota(quotaConfig.googlePlacesSearch, 'googlePlacesSearch'),
    googlePlacesDetails: assertNonNegativeIntQuota(quotaConfig.googlePlacesDetails, 'googlePlacesDetails'),
    exa: assertNonNegativeIntQuota(quotaConfig.exa, 'exa'),
    firecrawl: assertNonNegativeIntQuota(quotaConfig.firecrawl, 'firecrawl'),
  });

  const [tables] = await mysqlPool.execute(
    `SELECT table_name, engine, table_collation
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name IN (?, ?)
     ORDER BY table_name`,
    [...TARGET_TABLES]
  );

  const [columns] = await mysqlPool.execute(
    `SELECT table_name, column_name, column_type, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name IN (?, ?)
     ORDER BY table_name, ordinal_position`,
    [...TARGET_TABLES]
  );

  const [indexes] = await mysqlPool.execute(
    `SELECT table_name, index_name, non_unique, seq_in_index, column_name
     FROM information_schema.statistics
     WHERE table_schema = DATABASE()
       AND table_name IN (?, ?)
     ORDER BY table_name, index_name, seq_in_index`,
    [...TARGET_TABLES]
  );

  const settlementIndexColumns = indexes
    .filter(
      (row) =>
        readRowField(row, 'table_name', 'TABLE_NAME') === 'sbc_ai_settlement_telemetry_v1' &&
        readRowField(row, 'index_name', 'INDEX_NAME') === 'uq_sbc_ai_settlement_telemetry_reservation' &&
        Number(readRowField(row, 'non_unique', 'NON_UNIQUE')) === 0
    )
    .sort(
      (a, b) =>
        Number(readRowField(a, 'seq_in_index', 'SEQ_IN_INDEX')) -
        Number(readRowField(b, 'seq_in_index', 'SEQ_IN_INDEX'))
    )
    .map((row) => readRowField(row, 'column_name', 'COLUMN_NAME'));

  const settlementUniqueIndexExact =
    settlementIndexColumns.length === 1 && settlementIndexColumns[0] === 'reservation_id';

  const findSettlementColumn = (targetCol) =>
    columns.find(
      (row) =>
        readRowField(row, 'table_name', 'TABLE_NAME') === 'sbc_ai_settlement_telemetry_v1' &&
        readRowField(row, 'column_name', 'COLUMN_NAME') === targetCol
    );

  const conversationIdCol = findSettlementColumn('conversation_id');
  const agentIdCol = findSettlementColumn('agent_id');
  const nullableTelemetryColumnsValid =
    String(readRowField(conversationIdCol, 'is_nullable', 'IS_NULLABLE') || '').toUpperCase() === 'YES' &&
    String(readRowField(agentIdCol, 'is_nullable', 'IS_NULLABLE') || '').toUpperCase() === 'YES';

  const [googlePlaces, exa, firecrawl] = await Promise.all([
    inspectProviderMetadata(readCredentialMetadata, 'google_places'),
    inspectProviderMetadata(readCredentialMetadata, 'exa'),
    inspectProviderMetadata(readCredentialMetadata, 'firecrawl'),
  ]);

  const utcDay = now.toISOString().slice(0, 10);
  const nextUtcReset = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  ).toISOString();

  return Object.freeze({
    schema: 'SBC_STAGING_READINESS_DIAGNOSTIC_V1',
    readOnly: true,
    checkedAtUtc: now.toISOString(),
    godaddySecretsTouched: false,
    database: Object.freeze({
      tables,
      columns,
      indexes,
      settlementUniqueIndexExact,
      nullableTelemetryColumnsValid,
    }),
    providers: Object.freeze({
      googlePlaces,
      exa,
      firecrawl,
    }),
    specialistWorkflowEnabled: specialistWorkflowEnabled === true,
    quotas: Object.freeze({
      utcDay,
      nextUtcReset,
      limits,
    }),
  });
}

function registerStagingReadinessDiagnosticRoute(
  app,
  { auth, ownerOnly, getMysqlPool, readCredentialMetadata, getQuotaConfig, isSpecialistWorkflowEnabled }
) {
  app.get('/api/owner/sbc-ai/staging-readiness', auth, ownerOnly, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const report = await runStagingReadinessDiagnostic({
        actor: req.user,
        mysqlPool: getMysqlPool(),
        readCredentialMetadata,
        quotaConfig: getQuotaConfig(),
        specialistWorkflowEnabled: isSpecialistWorkflowEnabled(),
      });
      return res.status(200).json({ ok: true, report });
    } catch (error) {
      const statusCode = error?.code === 'DIAGNOSTIC_OWNER_REQUIRED' ? 403 : 503;
      return res.status(statusCode).json({
        ok: false,
        error: error?.code || 'DIAGNOSTIC_FAILED',
      });
    }
  });
}

module.exports = Object.freeze({
  TARGET_TABLES,
  runStagingReadinessDiagnostic,
  registerStagingReadinessDiagnosticRoute,
});
