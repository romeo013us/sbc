'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  runStagingReadinessDiagnostic,
  registerStagingReadinessDiagnosticRoute,
} = require('../enterprise/sbc-staging-readiness-diagnostic-v1.cjs');

const owner = { id: 'owner-1', role: 'owner' };
const validQuotas = {
  googlePlacesSearch: 32,
  googlePlacesDetails: 32,
  exa: 100,
  firecrawl: 100,
};

function makePool({ indexCols = ['reservation_id'], convNull = 'YES', agentNull = 'YES' } = {}) {
  return {
    async execute(sql) {
      if (sql.includes('information_schema.tables')) {
        return [[{ table_name: 'sbc_ai_settlement_telemetry_v1', engine: 'InnoDB', table_collation: 'utf8mb4_unicode_ci' }]];
      }
      if (sql.includes('information_schema.columns')) {
        return [[
          { table_name: 'sbc_ai_settlement_telemetry_v1', column_name: 'conversation_id', is_nullable: convNull },
          { table_name: 'sbc_ai_settlement_telemetry_v1', column_name: 'agent_id', is_nullable: agentNull },
        ]];
      }
      return [
        indexCols.map((col, idx) => ({
          table_name: 'sbc_ai_settlement_telemetry_v1',
          index_name: 'uq_sbc_ai_settlement_telemetry_reservation',
          non_unique: 0,
          seq_in_index: idx + 1,
          column_name: col,
        })),
      ];
    },
  };
}

test('rejects non-owner actors even when invoked directly without route middleware', async () => {
  await assert.rejects(
    () =>
      runStagingReadinessDiagnostic({
        actor: { id: 'user-1', role: 'manager' },
        mysqlPool: makePool(),
        readCredentialMetadata: async () => ({ configured: true, enabled: true }),
        quotaConfig: validQuotas,
        specialistWorkflowEnabled: false,
      }),
    { code: 'DIAGNOSTIC_OWNER_REQUIRED' }
  );
});

test('verifies exact single-column unique index and nullable telemetry columns', async () => {
  const okReport = await runStagingReadinessDiagnostic({
    actor: owner,
    mysqlPool: makePool(),
    readCredentialMetadata: async (key) => ({
      configured: key !== 'firecrawl',
      enabled: key !== 'firecrawl',
    }),
    quotaConfig: validQuotas,
    specialistWorkflowEnabled: false,
  });
  assert.equal(okReport.database.settlementUniqueIndexExact, true);
  assert.equal(okReport.database.nullableTelemetryColumnsValid, true);

  const compositeIndexReport = await runStagingReadinessDiagnostic({
    actor: owner,
    mysqlPool: makePool({ indexCols: ['reservation_id', 'ledger_state'] }),
    readCredentialMetadata: async () => ({ configured: true, enabled: false }),
    quotaConfig: validQuotas,
    specialistWorkflowEnabled: false,
  });
  assert.equal(compositeIndexReport.database.settlementUniqueIndexExact, false);

  const notNullReport = await runStagingReadinessDiagnostic({
    actor: owner,
    mysqlPool: makePool({ convNull: 'NO' }),
    readCredentialMetadata: async () => ({ configured: true, enabled: false }),
    quotaConfig: validQuotas,
    specialistWorkflowEnabled: false,
  });
  assert.equal(notNullReport.database.nullableTelemetryColumnsValid, false);
});

test('fails closed on invalid quotas and metadata lookup errors', async () => {
  await assert.rejects(
    () =>
      runStagingReadinessDiagnostic({
        actor: owner,
        mysqlPool: makePool(),
        readCredentialMetadata: async () => ({ configured: true, enabled: true }),
        quotaConfig: { ...validQuotas, exa: -1 },
        specialistWorkflowEnabled: false,
      }),
    { code: 'DIAGNOSTIC_QUOTA_INVALID' }
  );

  await assert.rejects(
    () =>
      runStagingReadinessDiagnostic({
        actor: owner,
        mysqlPool: makePool(),
        readCredentialMetadata: async () => {
          throw new Error('store locked');
        },
        quotaConfig: validQuotas,
        specialistWorkflowEnabled: false,
      }),
    { code: 'DIAGNOSTIC_METADATA_LOOKUP_FAILED' }
  );
});

test('route sets Cache-Control: no-store and wires auth + ownerOnly', async () => {
  let registered = null;
  const app = {
    get(path, ...handlers) {
      registered = { path, handlers };
    },
  };
  const auth = (_req, _res, next) => next();
  const ownerOnly = (_req, _res, next) => next();

  registerStagingReadinessDiagnosticRoute(app, {
    auth,
    ownerOnly,
    getMysqlPool: () => makePool(),
    readCredentialMetadata: async () => ({ configured: true, enabled: false }),
    getQuotaConfig: () => validQuotas,
    isSpecialistWorkflowEnabled: () => false,
  });

  assert.equal(registered.path, '/api/owner/sbc-ai/staging-readiness');
  assert.equal(registered.handlers[0], auth);
  assert.equal(registered.handlers[1], ownerOnly);

  const headers = {};
  let body = null;
  await registered.handlers[2](
    { user: owner },
    {
      setHeader(k, v) {
        headers[k] = v;
      },
      status() {
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      },
    }
  );
  assert.equal(headers['Cache-Control'], 'no-store');
  assert.equal(body.ok, true);
});
