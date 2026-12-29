# SBC AI Voice P1 — Provider-backed staging acceptance

This runbook is intentionally separate from CI. CI uses a simulated provider boundary and must never place a telephone call.

## Safety gate

Run only against a dedicated Twilio staging subaccount, a non-production SBC deployment, and a test phone number whose owner has explicitly agreed to receive the test call. Never use production credentials or a customer/lead phone number.

Before execution, the staging operator must confirm:
- The Twilio account is a staging subaccount and the caller ID is a staging number.
- The destination is an operator-controlled test handset and its owner has opted in.
- The SBC tenant is a dedicated staging tenant with no production CRM records.
- The AI voice consent ledger contains a current affirmative `voice / ai_sales_call` grant for the exact E.164 destination, with the approved consent text/version/source/evidence.
- The database contains the unapplied migration DDL from `20261228_001_sbc_ai_voice_consent_ledger.sql` and `20261228_002_sbc_ai_voice_call_sessions.sql`, applied only to the staging database.
- Twilio status callbacks can reach the staging public URL and validate against the staging Auth Token.
- The OpenAI Realtime key is a staging/test key with an explicit cost limit.

## Required staging configuration

Use the existing application environment names in the isolated staging deployment:
- `SBC_PUBLIC_URL`
- `SBC_TWILIO_ACCOUNT_SID`
- `SBC_TWILIO_AUTH_TOKEN`
- `SBC_TWILIO_FROM`
- `OPENAI_API_KEY`
- `SBC_AI_VOICE_MODEL` (the model approved for staging)
- Staging MySQL connection settings used by the deployment.

Do not paste credentials into this document, a PR comment, or chat. Store them in the staging secret manager.

## Acceptance procedure

1. **Preflight:** verify staging tenant controls are present and all kill switches are zero. Verify the destination is present in the staging CRM, is not suppressed in either suppression source, and has a current explicit AI voice grant. Capture the consent event ID and timestamp.
2. **Origination:** have an authorized staging operator start one call to the approved test handset. Capture the returned durable session ID and Twilio Call SID. Confirm the MySQL row transitions from `PENDING` to `INITIATED`, then to provider callback states.
3. **Realtime correlation:** answer the test handset. Confirm Twilio sends the Media Streams `start` event with the durable `callSessionId`; confirm the OpenAI Realtime `session.created` event is correlated to the same tenant/session/Call SID in MySQL.
4. **Normal termination:** end the test call from the handset. Confirm Twilio sends a terminal callback, the durable row becomes `ENDED`, both WebSockets close, the local bridge session is removed, and no further audio is forwarded.
5. **Revocation while active:** repeat with a fresh consent grant and a fresh call. Revoke that exact phone's AI voice permission while the call is active. Confirm the cancellation worker claims the durable row, Twilio confirms a terminal status, the row becomes `CANCELLED`, the media stream closes, the OpenAI socket closes, and the process-local session is removed.
6. **Ambiguous origination:** in staging only, inject a controlled network timeout after Twilio may have accepted the create-call request. Confirm the row becomes `ORIGINATION_UNKNOWN` and is not automatically retried. Deliver/observe the authentic Twilio callback and confirm it binds the exact Call SID to the existing session. If no callback arrives, verify it remains a manual reconciliation item.
7. **Callback ordering:** replay an authentic, already-observed nonterminal callback after terminal completion. Confirm the durable row remains terminal and local state is not reopened.
8. **Worker recovery:** stop a cancellation worker after lease acquisition, wait for lease expiry, and verify a second worker safely reclaims the row exactly once.
9. **Evidence:** retain redacted session IDs, Call SIDs, callback timestamps/statuses, DB transition evidence, WebSocket close observations, worker lease/retry evidence, and OpenAI session correlation. Do not retain audio or transcripts unless the staging test protocol explicitly requires it and the test participant has consented.

## Pass criteria

Every numbered scenario must pass with evidence. Any missing callback, unclosed socket, uncorrelated Realtime session, duplicate origination, authorization bypass, failed cancellation, cross-tenant access, or stale callback reopening a terminal session is a release blocker.

## Current limitation

The repository CI suite is not a substitute for this provider-backed procedure. No live Twilio call or OpenAI Realtime session is created by the MySQL lifecycle acceptance test. This runbook must be executed manually by an authorized staging operator after staging credentials and an approved test destination are configured.
