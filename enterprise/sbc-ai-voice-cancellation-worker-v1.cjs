'use strict';

const crypto = require('crypto');
const { createSessionRegistry } = require('./sbc-ai-voice-session-registry-v1.cjs');

function createAiVoiceCancellationWorker({
  pool,
  accountSid,
  authToken,
  fetchImpl = global.fetch,
  registry = createSessionRegistry({ pool }),
  workerId = `ai-voice-cancel-${process.pid}-${crypto.randomUUID()}`,
  intervalMs = 5000,
  batchSize = 10,
  leaseSeconds = 45,
  maxAttempts = 12,
  onError = () => {},
} = {}) {
  if (!pool || typeof pool.getConnection !== 'function') throw new Error('AI_VOICE_CANCELLATION_DATABASE_REQUIRED');
  if (!accountSid || !authToken) throw new Error('AI_VOICE_CANCELLATION_TWILIO_CREDENTIALS_REQUIRED');
  if (typeof fetchImpl !== 'function') throw new Error('AI_VOICE_CANCELLATION_FETCH_REQUIRED');

  let stopped = false;
  let timer = null;
  let running = false;

  const terminate = async (row) => {
    const sid = String(row.twilio_call_sid || '').trim();
    if (!/^CA[0-9a-fA-F]{32}$/.test(sid)) throw new Error('INVALID_TWILIO_CALL_SID');
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Calls/${encodeURIComponent(sid)}.json`;
    const body = new URLSearchParams({ Status: 'completed' });
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (!response || !response.ok) {
      const detail = response ? `TWILIO_CANCEL_HTTP_${response.status}` : 'TWILIO_CANCEL_NO_RESPONSE';
      throw Object.assign(new Error(detail), { statusCode: response?.status || 0 });
    }
    const providerResult = await response.json().catch(() => null);
    const providerStatus = String(providerResult?.status || '').toLowerCase();
    if (!['completed','canceled','failed','busy','no-answer'].includes(providerStatus)) {
      throw Object.assign(new Error('TWILIO_CANCEL_NOT_PROVIDER_CONFIRMED'), { providerStatus: providerStatus || 'unknown' });
    }
    return { providerStatus };
  };

  const pulse = async () => {
    if (stopped || running) return { skipped: true };
    running = true;
    let processed = 0, cancelled = 0, retried = 0, exhausted = 0;
    try {
      const rows = await registry.claimCancellationBatch({ workerId, limit: batchSize, leaseSeconds });
      for (const row of rows) {
        if (stopped) break;
        processed++;
        const leaseToken = String(row.leaseToken || '');
        try {
          if (Number(row.attempt_count || 0) > maxAttempts) {
            const out = await registry.markCancellationRetry({
              id: row.id, tenantId: row.tenant_id, leaseToken,
              error: 'CANCELLATION_RETRY_LIMIT_REACHED; manual provider reconciliation required',
              retrySeconds: 900,
            });
            if (out.updated) exhausted++;
            continue;
          }
          const providerResult = await terminate(row);
          const out = await registry.markCancelled({ id: row.id, tenantId: row.tenant_id, leaseToken, providerStatus: providerResult.providerStatus.toUpperCase() });
          if (out.updated) cancelled++;
          // If the lease was lost, leave the row for its current owner/reconciler.
        } catch (error) {
          const delay = Math.min(900, 5 * (2 ** Math.min(7, Math.max(0, Number(row.attempt_count || 1) - 1))));
          const out = await registry.markCancellationRetry({
            id: row.id, tenantId: row.tenant_id, leaseToken,
            error: String(error?.message || error).slice(0, 500),
            retrySeconds: delay,
          }).catch(registryError => {
            onError(registryError, { phase: 'persist_retry', sessionId: row.id });
            return { updated: false };
          });
          if (out.updated) retried++;
          onError(error, { phase: 'provider_cancel', sessionId: row.id, tenantId: row.tenant_id });
        }
      }
      return { processed, cancelled, retried, exhausted };
    } catch (error) {
      onError(error, { phase: 'claim_batch' });
      return { processed, cancelled, retried, exhausted, error: String(error?.message || error) };
    } finally {
      running = false;
    }
  };

  return {
    pulse,
    start() {
      if (stopped) throw new Error('AI_VOICE_CANCELLATION_WORKER_STOPPED');
      if (!timer) {
        pulse().catch(error => onError(error, { phase: 'startup_pulse' }));
        timer = setInterval(() => pulse().catch(error => onError(error, { phase: 'interval_pulse' })), Math.max(1000, Number(intervalMs) || 5000));
        timer.unref?.();
      }
      return this;
    },
    async stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      timer = null;
      while (running) await new Promise(resolve => setTimeout(resolve, 10));
    },
    getState() { return { running, started: Boolean(timer), stopped, workerId }; },
  };
}

module.exports = { createAiVoiceCancellationWorker };
