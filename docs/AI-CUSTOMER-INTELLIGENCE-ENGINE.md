# SBC AI Customer Intelligence & Research Engine

Version: 1.0.0  
Status: implemented as a deterministic, read-only research core; provider execution is disabled unless explicitly enabled and approved.

## Purpose

Prepare the Account Manager to have a relevant, consultative conversation using public business evidence. The engine does not cold-call, contact a prospect, purchase leads, or make a customer-facing recommendation by itself.

## Input contract

- Business name is required.
- Location, industry, website, and public profile URLs are optional.
- Research observations must include a claim, public HTTP(S) source URL, observation timestamp, source type, and a high-confidence business identity match.
- Identity matches marked low or ambiguous are excluded from verified facts.
- Observations older than the configured freshness window (90 days by default), future-dated, malformed, or missing source details are excluded.
- Conflicting claims sharing a claim key are withheld and surfaced as conflicts.

## Output contract

The research brief includes:
- Prospect identity fields supplied by the caller.
- Website status: not assessed, provided but not independently checked, found in checked sources, or not found in checked sources.
- Verified facts with source URL, observation time, source type, confidence, and identity-match status.
- Excluded observations with explicit reasons.
- Conflicts requiring human or further source review.
- Hypotheses explicitly labelled as requiring customer confirmation.
- Industry-specific discovery questions for supported playbooks, or general discovery questions.
- Possible SBC offer-fit candidates, always requiring customer discovery.
- Limitations and provenance.

## Safety and commercial boundaries

- No source is fetched by this module itself; the caller supplies evidence or an approved provider adapter.
- No website absence claim is made without a recent, documented, identity-matched check.
- A business-name match alone is not sufficient identity evidence.
- Industry pain points are hypotheses, never customer facts.
- Possible offer fit is not a quote, checkout authorization, or guarantee.
- No lead purchase, personal-data enrichment, outbound contact, or CRM mutation occurs.
- Provider execution requires both enabled=true and approved=true, plus a provider search function.
- Provider execution must be reviewed for terms, privacy, cost, source quality, and applicable law before approval.
- The Account Manager connects research to the BUSINESS_RESEARCH specialist using a typed handoff. Specialist execution remains disabled pending orchestrator approval.

## Tests

Focused test command:

    npm run test:ai-customer-intelligence

The full suite includes the focused customer-intelligence test file through npm run test:all.

## Not yet complete

- No live search provider is configured.
- No Google Business Profile, website crawler, map, social, or paid enrichment connector is activated.
- No model-generated narrative or customer-facing conversation is implemented by this module.
- Tests have not been confirmed as executed in a Node runtime; GitHub Actions results must be checked before treating them as passing.

## Provider adapter boundary

The approved adapter receives only a normalized business profile, research timestamp, and freshness window. It does not receive contact names, email addresses, phone numbers, CRM notes, or conversation transcripts. The adapter caps returned observations (25 by default, hard maximum 100) and hypotheses (25). It does not execute arbitrary URLs supplied by the provider; returned source URLs are validated as public HTTP(S) sources before evidence can be considered.

The adapter is an integration contract, not a connected search service. A provider must be separately reviewed and explicitly approved. No provider credentials, paid API, or live web-search connector are currently configured.

## Weekly spend protection

A provider configured as paid must declare an estimated maximum cost per research call. The caller must supply week-to-date spend. Before the provider is invoked, the adapter uses the shared AI model-router budget gate and blocks a call that would exceed the $100 weekly ceiling. Paid providers must return actual call cost for the usage receipt. The receipt records the estimate, actual cost, prior week-to-date spend, and whether actual cost exceeded the estimate.

The usage receipt is not a durable accounting ledger. Production use still requires a shared, persistent spend ledger that aggregates model tokens, search/enrichment providers, realtime audio, telephony, and other AI-related costs before any provider call is authorized. The weekly ceiling is not allowed to reset in a way that hides unposted or delayed usage.
