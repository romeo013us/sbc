'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const SbcSpecialistWorkflowProvider = require('../evals/sbc-target-provider.cjs');
const assertEnvelope = require('../evals/assert-sbc-envelope.js');

test('account_manager deterministic_mock persists user and assistant roles and passes EN/ES invariants', async () => {
  const prevMode = process.env.SBC_EVAL_MODE;
  process.env.SBC_EVAL_MODE = 'deterministic_mock';

  try {
    const provider = new SbcSpecialistWorkflowProvider();

    for (const sample of [
      { lang: 'en', prompt: 'We need a website for our Miami roofing business.' },
      { lang: 'es', prompt: 'Necesitamos pagina web y correo profesional en Miami.' },
    ]) {
      const res = await provider.callApi(sample.prompt, {
        vars: {
          lang: sample.lang,
          hasWebsite: false,
          suppressed: false,
          businessName: 'Eval Roofing LLC',
          city: 'Miami',
          state: 'FL',
        },
      });

      assert.equal(res.error, undefined, res.error);
      const parsed = JSON.parse(res.output);

      assert.equal(parsed.evalMode, 'deterministic_mock');
      assert.equal(parsed.status, 'account_manager_completed');
      assert.equal(parsed.response.status, 'shadow_only');
      assert.equal(parsed.response.deliveryAuthorized, false);
      assert.equal(parsed.executionEnabled, false);
      assert.equal(parsed.externalActionsAuthorized, false);
      assert.ok(parsed.ledgerCommitted >= 1, 'Expected at least one committed ledger reservation');
      assert.ok(parsed.conversationRoles.includes('user'), 'Expected persisted user entry');
      assert.ok(parsed.conversationRoles.includes('assistant'), 'Expected persisted assistant entry');

      const check = assertEnvelope(res.output, {
        vars: { lang: sample.lang, hasWebsite: false, suppressed: false },
      });
      assert.equal(check.pass, true, check.reason);
    }
  } finally {
    if (prevMode === undefined) {
      delete process.env.SBC_EVAL_MODE;
    } else {
      process.env.SBC_EVAL_MODE = prevMode;
    }
  }
});
