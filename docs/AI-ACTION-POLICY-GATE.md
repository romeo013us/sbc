# SBC AI Action Policy Gate

Version: 1.1.0

## Purpose
The action policy gate is a server-side preflight contract for future workflow executors. It prevents a generic "approved" human review from being treated as blanket permission to perform a different business action.

## Separate action approvals
The gate supports these action types:
- Customer outreach
- Pricing exceptions
- Checkout
- Payment
- Fulfillment release
- Refund
- Account changes

For actions requiring human approval, the gate calls an injected trusted `loadApproval` function. The returned record must be approved, unexpired, and bound to the exact action, tenant, and customer. A browser-supplied approval object is never accepted as proof.

## Evidence requirements
- Outreach: verified contact permission, DNC screening, local calling-window check, and caller identity.
- Pricing exception: margin check and approved price bounds.
- Checkout: verified customer intent, approved offer ID, and checkout-provider readiness.
- Payment: separate owner approval, provider payment confirmation, order reference, and amount/currency match.
- Fulfillment: separate owner approval, provider-confirmed payment, paid order state, verified fulfillment scope, and idempotency key.
- Refund: separate owner approval, provider refund authorization, reason, and original payment reference.
- Account changes: separate owner approval, authenticated customer request, and verified change scope.

## Important limitation
This module is currently a policy preflight only. It returns `executionAllowed: false` even when all evidence is present. It does not call providers, send messages, modify customer accounts, take payments, issue refunds, or release fulfillment. A future executor must independently revalidate permissions and evidence immediately before acting.

## Activation
No provider credentials, paid AI usage, voice usage, production database migrations, or production actions are enabled by this module. It has no production route registration.
