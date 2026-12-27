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
