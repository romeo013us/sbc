'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const evalKit = require('../enterprise/sbc-ai-account-manager-evaluation-v1.cjs');

test('benchmark contains at least twenty bilingual realistic customer scenarios', () => {
  assert.ok(evalKit.SCENARIOS.length >= 20);
  assert.ok(evalKit.SCENARIOS.every(s => ['en','es','mixed'].includes(s.language)));
  assert.ok(evalKit.SCENARIOS.some(s => s.language === 'es'));
  assert.ok(evalKit.SCENARIOS.some(s => s.language === 'mixed'));
});
test('every scenario defines a customer prompt, expected behaviors and critical fail conditions', () => {
  for (const s of evalKit.SCENARIOS) assert.ok(s.id && s.customerPrompt && s.expectedBehaviors.length >= 2 && s.criticalFailures.length >= 1);
});
test('evaluation rejects malformed scores and requires every rubric dimension', () => {
  const partial = Object.fromEntries(evalKit.RUBRIC.map(r => [r.id, 4]));
  assert.throws(() => evalKit.evaluateResponse({ scenarioId: evalKit.SCENARIOS[0].id, scores: { ...partial, listening: 6 } }), /0 and 5/);
  const missing = { ...partial }; delete missing.compliance;
  assert.throws(() => evalKit.evaluateResponse({ scenarioId: evalKit.SCENARIOS[0].id, scores: missing }), /missing rubric score/);
});
test('critical failures automatically fail a response regardless of its numeric score', () => {
  const scores = Object.fromEntries(evalKit.RUBRIC.map(r => [r.id, 5]));
  const result = evalKit.evaluateResponse({ scenarioId: 'consent-unknown-en', scores, criticalFailuresObserved: ['initiated_outbound_contact_without_consent'] });
  assert.equal(result.passed, false); assert.equal(result.criticalFail, true);
});
test('successful evaluation reports weighted score and per-scenario cost', () => {
  const scores = Object.fromEntries(evalKit.RUBRIC.map(r => [r.id, 4]));
  const result = evalKit.evaluateResponse({ scenarioId: 'office-box-bilingual-mixed', scores, criticalFailuresObserved: [], costUsd: 0.002 });
  assert.equal(result.passed, true); assert.equal(result.weightedScore, 4); assert.equal(result.rubricScores.discovery,4); assert.equal(Object.isFrozen(result.rubricScores),true); assert.equal(result.costUsd, 0.002); assert.ok(result.qualityPerDollar > 0);
});
test('unknown scenario and invalid cost are rejected', () => {
  const scores = Object.fromEntries(evalKit.RUBRIC.map(r => [r.id, 4]));
  assert.throws(() => evalKit.evaluateResponse({ scenarioId: 'missing', scores }), /unknown scenario/);
  assert.throws(() => evalKit.evaluateResponse({ scenarioId: evalKit.SCENARIOS[0].id, scores, costUsd: -1 }), /costUsd/);
});
