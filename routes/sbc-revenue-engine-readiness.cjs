'use strict';

const { buildRevenueEngineReadiness } = require('../enterprise/sbc-revenue-engine-readiness.cjs');

function register(app, { auth, ownerOnly, getSnapshot } = {}) {
  if (!app || typeof app.get !== 'function' || typeof getSnapshot !== 'function') {
    throw new TypeError('REVENUE_ENGINE_READINESS_DEPENDENCIES_REQUIRED');
  }
  app.get('/api/sbc/revenue-engine/readiness', auth, ownerOnly, (req, res) => {
    try {
      res.setHeader?.('Cache-Control', 'no-store');
      res.json(buildRevenueEngineReadiness(getSnapshot()));
    } catch (error) {
      res.status(503).json({ ok: false, error: 'REVENUE_ENGINE_READINESS_UNAVAILABLE' });
    }
  });
}

module.exports = { register, buildRevenueEngineReadiness };
