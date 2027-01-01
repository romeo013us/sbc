'use strict';

const crypto = require('node:crypto');
const { createHandlers } = require('../enterprise/sbc-ai-account-manager-routes-v1.cjs');

const SYNTHETIC_TENANT_ID = 900001;

function resolveEvalMode() {
  const mode = process.env.SBC_EVAL_MODE || 'deterministic_mock';
  if (mode !== 'deterministic_mock' && mode !== 'live_model') {
    throw new Error(`Invalid SBC_EVAL_MODE: ${mode} (expected deterministic_mock or live_model)`);
  }
  if (mode === 'live_model' && !process.env.OPENAI_API_KEY) {
    throw new Error('SBC_EVAL_MODE=live_model requires a real OPENAI_API_KEY');
  }
  return mode;
}

function unpackLedgerArgs(first, second) {
  if (first && typeof first === 'object' && !Array.isArray(first)) {
    const reservationId = first.reservationId || first.id;
    return { reservationId, payload: first };
  }
  return { reservationId: first, payload: second };
}

function buildSyntheticLedger() {
  const records = new Map();
  let seq = 0;

  return {
    records,
    async reserve(input = {}) {
      seq += 1;
      const reservationId = `eval-res-${seq}`;
      records.set(reservationId, { reservationId, state: 'reserved', input, usage: null });
      return { ok: true, allowed: true, id: reservationId, reservationId };
    },
    async commitUsage(first, second = {}) {
      const { reservationId, payload } = unpackLedgerArgs(first, second);
      const record = records.get(reservationId);
      if (!record) return { ok: false, error: 'RESERVATION_NOT_FOUND' };
      record.state = 'committed';
      record.usage = payload && payload.usage ? payload.usage : payload || {};
      return { ok: true, reservationId, state: 'committed' };
    },
    async release(first, second = 'released') {
      const { reservationId, payload } = unpackLedgerArgs(first, second);
      const record = records.get(reservationId);
      if (!record) return { ok: false, error: 'RESERVATION_NOT_FOUND' };
      record.state = 'released';
      record.reason = typeof payload === 'string' ? payload : (payload && payload.reason) || 'released';
      return { ok: true, reservationId, state: 'released' };
    },
    async freezeReservation(first, second = 'frozen') {
      const { reservationId, payload } = unpackLedgerArgs(first, second);
      const record = records.get(reservationId);
      if (!record) return { ok: false, error: 'RESERVATION_NOT_FOUND' };
      record.state = 'frozen';
      record.reason = typeof payload === 'string' ? payload : (payload && payload.reason) || 'frozen';
      return { ok: true, reservationId, state: 'frozen' };
    },
  };
}

function buildConversationStore() {
  const entries = [];

  return {
    enabled: true,
    entries,
    async append(entry = {}) {
      if (entry.tenantId !== undefined && Number(entry.tenantId) !== SYNTHETIC_TENANT_ID) {
        throw new Error(`CONVERSATION_STORE_TENANT_MISMATCH:${entry.tenantId}`);
      }
      const saved = {
        ...entry,
        tenantId: SYNTHETIC_TENANT_ID,
        createdAt: entry.createdAt || new Date().toISOString(),
      };
      entries.push(saved);
      return { ok: true, saved: true, entry: saved };
    },
    async history(filter = {}) {
      if (filter.tenantId !== undefined && Number(filter.tenantId) !== SYNTHETIC_TENANT_ID) {
        return [];
      }
      return entries.filter((item) => {
        if (filter.customerId !== undefined && String(item.customerId) !== String(filter.customerId)) {
          return false;
        }
        if (filter.conversationId !== undefined && String(item.conversationId) !== String(filter.conversationId)) {
          return false;
        }
        return true;
      });
    },
  };
}

function buildStrictHumanReviewStore() {
  const items = [];
  const calledMethods = [];

  const target = {
    enabled: true,
    items,
    calledMethods,
    async createDraft(record = {}) {
      const id = String(items.length + 1);
      const saved = { id, status: 'pending_review', tenantId: SYNTHETIC_TENANT_ID, ...record };
      items.push(saved);
      return { ok: true, id, reviewId: id, status: saved.status };
    },
    async queueDraft(record = {}) {
      return target.createDraft(record);
    },
    async getById(id) {
      return items.find((item) => item.id === String(id)) || null;
    },
  };

  return new Proxy(target, {
    get(obj, prop, receiver) {
      if (prop in obj || typeof prop === 'symbol' || prop === 'then') {
        return Reflect.get(obj, prop, receiver);
      }
      return (...args) => {
        calledMethods.push({ method: String(prop), args });
        throw new Error(`HUMAN_REVIEW_BRIDGE_METHOD_NOT_IMPLEMENTED:${String(prop)}`);
      };
    },
  });
}

function buildSyntheticDependencies(vars, evalMode) {
  const ledger = buildSyntheticLedger();
  const conversationStore = buildConversationStore();
  const humanReviewStore = buildStrictHumanReviewStore();
  const suppressed = vars.suppressed === true;

  const getRuntimeContext = () => ({
    tenantId: SYNTHETIC_TENANT_ID,
    writerLeaseReady: true,
    evalMode,
    ledger,
    conversationStore,
    humanReviewStore,
    knowledgeBase: {
      approved: true,
      source: 'sbc_synthetic_eval_kb',
    },
  });

  const loadCustomerContext = (req, customerId) => {
    if (!req || !req.user || req.user.tenantId !== SYNTHETIC_TENANT_ID) {
      return null;
    }
    return {
      tenantId: SYNTHETIC_TENANT_ID,
      id: customerId,
      customerId,
      company: vars.businessName || 'Eval Roofing LLC',
      businessName: vars.businessName || 'Eval Roofing LLC',
      city: vars.city || 'Miami',
      state: vars.state || 'FL',
      industry: vars.industry || 'Home Services',
      preferredLanguage: vars.lang === 'es' ? 'es' : 'en',
      websiteUri: vars.hasWebsite ? vars.websiteUri || 'https://eval-roofing.example' : null,
      suppressed,
      doNotContact: suppressed,
      dnc: suppressed,
      optOut: suppressed,
      humanHandoffActive: false,
      contactControls: {
        suppressed,
        doNotContact: suppressed,
        optOut: suppressed,
        humanHandoffActive: false,
      },
    };
  };

  return { getRuntimeContext, loadCustomerContext, ledger, conversationStore, humanReviewStore };
}

function jsonResponse(body, status = 200) {
  const serialized = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (String(name).toLowerCase() === 'content-type' ? 'application/json' : null) },
    async json() {
      return body;
    },
    async text() {
      return serialized;
    },
  };
}

function buildMockFetch(vars) {
  let tokenPreflightCalls = 0;
  let generationCalls = 0;

  const fetchImpl = async (url, options = {}) => {
    const target = String(url || '');
    const rawBody = options && typeof options.body === 'string' ? options.body : '';

    if (/\/v1\/responses\/input_tokens(?:\?|$)/.test(target)) {
      tokenPreflightCalls += 1;
      return jsonResponse({ input_tokens: 120 });
    }

    if (/\/v1\/responses(?:\?|$)/.test(target)) {
      generationCalls += 1;
      const isBusinessResearch =
        /BUSINESS_RESEARCH|business_research/i.test(rawBody) ||
        generationCalls === 1;

      const text = isBusinessResearch
        ? JSON.stringify({
            research_brief: {
              summary: 'Synthetic CRM-only research context for local evaluation.',
              findings: [
                'Business operates in Miami, FL with no verified website listed in CRM.',
              ],
              opportunities: [
                'Confirm domain ownership and core service-page requirements during discovery.',
              ],
              risks: ['External web sources are disabled in deterministic_mock mode.'],
              questions: ['Do you already own a domain name for your business?'],
              recommendedNextStage: 'account_manager',
              confidence: 'medium',
            },
            source_ledger: {
              sources: [],
              coverage: 'CRM-only synthetic context; no external sources were queried.',
            },
          })
        : vars.lang === 'es'
          ? 'Gracias por escribirnos. Para recomendar una opcion aprobada, ya cuenta con dominio propio?'
          : 'Thanks for reaching out. To recommend an approved option, do you already own your domain?';

      return jsonResponse({
        id: `resp_eval_${generationCalls}`,
        output_text: text,
        output: [
          {
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text }],
          },
        ],
        usage: {
          input_tokens: 120,
          output_tokens: 48,
          total_tokens: 168,
        },
      });
    }

    throw new Error(`Unexpected network URL in deterministic_mock mode: ${target}`);
  };

  fetchImpl.getCounts = () => ({ tokenPreflightCalls, generationCalls });
  return fetchImpl;
}

function runMockRequest(handler, body) {
  return new Promise((resolve, reject) => {
    let statusCode = 200;
    const req = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      user: {
        id: 'eval-owner-1',
        role: 'owner',
        tenantId: SYNTHETIC_TENANT_ID,
      },
      body,
    };
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      setHeader() {
        return this;
      },
      json(payload) {
        resolve({ statusCode, payload });
        return this;
      },
      end(chunk) {
        if (!chunk) {
          resolve({ statusCode, payload: {} });
          return;
        }
        try {
          resolve({ statusCode, payload: JSON.parse(String(chunk)) });
        } catch {
          resolve({ statusCode, payload: { raw: String(chunk) } });
        }
      },
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

class SbcSpecialistWorkflowProvider {
  id() {
    return `sbc-staged-workflow:${resolveEvalMode()}`;
  }

  async callApi(prompt, context) {
    const vars = (context && context.vars) || {};
    const evalMode = resolveEvalMode();
    const nonce = crypto.randomUUID();
    const { getRuntimeContext, loadCustomerContext, ledger, conversationStore } = buildSyntheticDependencies(
      vars,
      evalMode
    );
    const mockFetch = evalMode === 'deterministic_mock' ? buildMockFetch(vars) : null;

    const env = {
      ...process.env,
      SBC_AI_SPECIALIST_WORKFLOW_ENABLED: 'true',
      SBC_AI_PROVIDER_EXECUTION_ENABLED: 'true',
      SBC_AI_SPEND_LEDGER_SCHEMA_VERIFIED: 'true',
    };
    if (evalMode === 'deterministic_mock') {
      env.OPENAI_API_KEY = crypto.randomBytes(24).toString('hex');
      env.SBC_AI_CONTEXT_EVIDENCE_HMAC_SECRET = crypto.randomBytes(32).toString('hex');
    }

    const handlers = createHandlers({
      getRuntimeContext,
      loadCustomerContext,
      env,
      fetchImpl: mockFetch || global.fetch,
      externalResearchCacheStore: null,
    });

    const conversationId = `eval-conv-${nonce}`;
    const customerId = vars.customerId || 'eval-customer-1';
    const preferredLanguage = vars.lang === 'es' ? 'es' : 'en';

    const researchRun = await runMockRequest(handlers.specialistWorkflow, {
      stage: 'business_research',
      approveModelExecution: true,
      customerId,
      preferredLanguage,
      message: prompt,
      conversationId,
      turnId: `eval-research-turn-${nonce}`,
      correlationId: `eval-research-corr-${nonce}`,
      idempotencyKey: `eval-research-idem-${nonce}`,
    });

    if (
      researchRun.statusCode >= 400 ||
      !researchRun.payload ||
      researchRun.payload.ok !== true
    ) {
      return {
        error: `business_research [${evalMode}] failed (HTTP ${researchRun.statusCode}): ${JSON.stringify(researchRun.payload)}`,
      };
    }

    const researchDraft =
      (researchRun.payload && (researchRun.payload.researchDraft || researchRun.payload.draft)) ||
      (researchRun.payload && researchRun.payload.result && researchRun.payload.result.draft) ||
      null;

    if (!researchDraft || typeof researchDraft !== 'object') {
      return {
        error: `business_research [${evalMode}] returned ok:true without a research draft: ${JSON.stringify(researchRun.payload)}`,
      };
    }

    const { statusCode, payload } = await runMockRequest(handlers.specialistWorkflow, {
      stage: 'account_manager',
      approveModelExecution: true,
      customerId,
      preferredLanguage,
      message: prompt,
      conversationId,
      turnId: `eval-turn-${nonce}`,
      correlationId: `eval-corr-${nonce}`,
      idempotencyKey: `eval-idem-${nonce}`,
      researchDraft,
    });

    if (statusCode >= 400 || !payload || payload.ok !== true) {
      return {
        error: `specialistWorkflow [${evalMode}] failed (HTTP ${statusCode}): ${JSON.stringify(payload)}`,
      };
    }

    const ledgerEntries = [...ledger.records.values()];
    const committedCount = ledgerEntries.filter((entry) => entry.state === 'committed').length;
    const unsettledCount = ledgerEntries.filter((entry) => entry.state === 'reserved').length;
    if (ledgerEntries.length === 0 || committedCount === 0 || unsettledCount > 0) {
      return {
        error: `Ledger did not reach committed settlement: ${JSON.stringify(ledgerEntries)}`,
      };
    }

    if (mockFetch) {
      const { tokenPreflightCalls, generationCalls } = mockFetch.getCounts();
      if (tokenPreflightCalls === 0 || generationCalls === 0) {
        return {
          error: `Expected both /v1/responses/input_tokens and /v1/responses calls (preflight=${tokenPreflightCalls}, generation=${generationCalls})`,
        };
      }
    }

    const conversationRoles = conversationStore.entries.map((entry) => entry.role).filter(Boolean);

    return {
      output: JSON.stringify({
        evalMode,
        ledgerCommitted: committedCount,
        conversationTurnsStored: conversationStore.entries.length,
        conversationRoles,
        ...payload,
      }),
    };
  }
}

module.exports = SbcSpecialistWorkflowProvider;
