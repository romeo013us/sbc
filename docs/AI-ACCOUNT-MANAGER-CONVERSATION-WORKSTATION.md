# SBC AI Account Manager Conversation Workstation

## Owner workflow

The owner dashboard mounts the Conversation Workstation beside the Human Review Center. It is an internal test console, not a public customer chat widget.

1. Enter a CRM customer ID. The server resolves and verifies the customer; browser-supplied business facts are not trusted.
2. Keep the generated conversation ID to resume the same persistent conversation later. A new ID starts a separate conversation.
3. Choose English or Spanish and load history.
4. Write a customer turn and explicitly approve each model call. The response is generated in shadow mode and remains a draft in the owner workstation.
5. Review the transcript and specialist sequence. No customer message is sent.

## APIs

- `GET /api/ai/account-manager/status`: reports provider, spend-ledger and conversation-memory readiness without exposing credentials.
- `GET /api/ai/account-manager/conversation-history?customerId=...&conversationId=...`: reads a bounded transcript after owner authorization, canonical CRM customer verification and tenant-scoped conversation-store authorization.
- `POST /api/ai/account-manager/conversation-turn`: accepts one explicitly approved text turn and persists user/assistant turns through the verified conversation store.

All three endpoints are authenticated and owner-only. Conversation IDs are scoped to the server-derived tenant and verified CRM customer. The browser does not choose the tenant ID.

## Readiness and cost gates

The workstation disables model generation unless the Account Manager service is enabled, the shared spend ledger is ready, and persistent conversation memory is enabled after schema verification. Each turn requires an explicit confirmation in the UI. Model routing and the shared $100 weekly cap remain authoritative on the server.

No provider credential is added by the workstation. No live model call occurs just by opening the dashboard or loading a transcript. The workstation has no voice, carrier, outbound messaging, checkout, payment, fulfillment or autonomous customer-contact behavior.

## Release status

The conversation schema migration remains a separate, gated operational step. Until it is applied, verified and enabled, persistent conversation history and AI generation remain locked. The workstation may be visible to the owner, but it must report the exact readiness blocker and must not simulate a saved transcript.
