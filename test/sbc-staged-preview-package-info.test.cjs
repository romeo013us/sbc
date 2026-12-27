'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('verified preview candidate copies and commits package metadata from the exact staged ZIP', () => {
  const workflow = fs.readFileSync(path.resolve(__dirname, '../.github/workflows/sbc-v6606-staged-release.yml'), 'utf8');
  const assetBlockStart = workflow.indexOf('# Ten pinned release assets:');
  const inventoryCheck = workflow.indexOf('node scripts/v6611-verify-stage-inventory.cjs .', assetBlockStart);
  assert.ok(assetBlockStart >= 0 && inventoryCheck > assetBlockStart, 'expected preview asset-copy block');
  const preview = workflow.slice(assetBlockStart, inventoryCheck);
  assert.match(preview, /cp "\$temp\/SBC-COMPLETE-APP-PACKAGE-INFO\.json" SBC-COMPLETE-APP-PACKAGE-INFO\.json/,
    'preview preparation must replace source metadata with metadata from the verified ZIP before inventory verification');
  assert.match(preview, /cp "\$temp\/public\/v10\.js" public\/v10\.js\n\s+cp "\$temp\/browser_public\/v10\.js" browser_public\/v10\.js/,
    'the public and browser v10 assets must remain separate copy commands');
  const stage = workflow.slice(workflow.indexOf('git add server.js'), workflow.indexOf("node - <<'NODE'", workflow.indexOf('git add server.js')));
  assert.match(stage, /SBC-COMPLETE-APP-PACKAGE-INFO\.json/,
    'the verified package metadata must be included in the candidate commit');
  const allowlistStart = workflow.indexOf('const allowed=new Set(');
  const allowlist = workflow.slice(allowlistStart, allowlistStart + 900);
  assert.match(allowlist, /SBC-COMPLETE-APP-PACKAGE-INFO\.json/,
    'the candidate mutation allowlist must permit the verified package metadata');

  const hygieneMessage = workflow.indexOf("'Historical root docs must not ship in GoDaddy ZIP'");
  const checkedAssignment = workflow.indexOf('checked=subprocess.run(', hygieneMessage);
  assert.ok(hygieneMessage >= 0 && checkedAssignment > hygieneMessage,
    'the Python release hygiene assertion and following checked assignment must both exist');
  // The workflow's Python uses a backslash line continuation before the
  // message, then a real newline before checked=...; assert that actual
  // syntax so the hygiene assertion and assignment stay separate statements.
  assert.match(workflow, /assert not any\(str\(p\)\.endswith\('\.md'\)[^\n]*,\\\n\s+'Historical root docs must not ship in GoDaddy ZIP'\n\s+checked=subprocess\.run\(/,
    'the Python release hygiene assertion and following checked assignment must be separate statements');
});
