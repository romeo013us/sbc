'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('verified preview candidate copies and commits package metadata from the exact staged ZIP', () => {
  const workflow = fs.readFileSync(path.resolve(__dirname, '../.github/workflows/sbc-v6606-staged-release.yml'), 'utf8');
  const preview = workflow.slice(workflow.indexOf('cp "$temp/SBC-FLAT-RELEASE-IDENTITY.json"'), workflow.indexOf('node scripts/v6611-verify-stage-inventory.cjs .'));
  assert.match(preview, /cp "\$temp\/SBC-COMPLETE-APP-PACKAGE-INFO\.json" SBC-COMPLETE-APP-PACKAGE-INFO\.json/,
    'preview preparation must replace source metadata with the metadata from the verified ZIP before inventory verification');
  const stage = workflow.slice(workflow.indexOf('git add server.js'), workflow.indexOf("node - <<'NODE'", workflow.indexOf('git add server.js')));
  assert.match(stage, /SBC-COMPLETE-APP-PACKAGE-INFO\.json/,
    'the verified package metadata must be included in the candidate commit');
  const allowlist = workflow.slice(workflow.indexOf('const allowed=new Set('), workflow.indexOf('const allowed=new Set(') + 900);
  assert.match(allowlist, /SBC-COMPLETE-APP-PACKAGE-INFO\.json/,
    'the candidate mutation allowlist must permit the verified package metadata');
});
