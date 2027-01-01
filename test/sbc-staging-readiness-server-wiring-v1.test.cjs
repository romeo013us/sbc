'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

test('server wires an owner-gated staging readiness diagnostic route', () => {
  assert.match(server, /require\(['"]\.\/enterprise\/sbc-staging-readiness-diagnostic-v1\.cjs['"]\)/);
  assert.match(server, /registerStagingReadinessDiagnosticRoute\(app,/);
  assert.match(server, /getMysqlPool:\s*\(\)\s*=>\s*mysqlPool/);
  assert.match(server, /readCredentialMetadata:\s*readVaultMetadataOnly/);
  assert.match(server, /isSpecialistWorkflowEnabled:/);
});

test('vault metadata reader checks only tenant-scoped row presence and never reads ciphertext', () => {
  const start = server.indexOf('// SBC_STAGING_READINESS_METADATA_ONLY_V1_START');
  const end = server.indexOf('// SBC_STAGING_READINESS_METADATA_ONLY_V1_END');
  assert.ok(start >= 0 && end > start, 'metadata-only reader block must be present');
  const block = server.slice(start, end);
  assert.match(block, /SELECT 1 AS present FROM sbc_secret_vault WHERE tenant_id=\? AND secret_name=\? LIMIT 1/i);
  assert.match(block, /TENANT_DEFAULT_ID/);
  assert.doesNotMatch(block, /secret_ciphertext|decryptVault|vaultSecret|credentialSecret|secretCache/);
  assert.match(block, /GOOGLE_PLACES_API_KEY/);
  assert.match(block, /EXA_API_KEY/);
  assert.match(block, /FIRECRAWL_API_KEY/);
  assert.match(block, /google_places:[\s\S]*enabled:\s*true/);
  assert.match(block, /exa:[\s\S]*enabled:\s*true/);
  assert.match(block, /firecrawl:[\s\S]*enabled:\s*false/);
});
