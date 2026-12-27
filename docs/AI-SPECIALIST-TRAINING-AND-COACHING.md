# SBC AI Specialist Training and Coaching Engine

Version: 1.0.0

## Purpose

Convert independently reviewed Account Manager conversations into evidence-backed training assignments for the correct specialist. This is the first deterministic coaching layer for the 30-agent sales lifecycle.

## Evidence contract

Only reviews with `reviewStatus: "approved"` and a non-empty `reviewedBy` are eligible. Each approved review must include:
- a unique `reviewId` and `scenarioId`;
- the specialist IDs that participated;
- all ten numeric rubric scores from 0 through 5;
- the observed critical-failure list.

The evaluator now preserves the immutable per-dimension `rubricScores` alongside its weighted score so coaching can target the actual weakness instead of guessing from one aggregate score. Duplicate review IDs are rejected to prevent evidence inflation.

## Coaching rules

- Non-critical weaknesses require at least three independently approved reviews by default.
- A dimension with an average score of 4.0 or higher does not create an assignment.
- A single confirmed critical safety failure bypasses the sample threshold and creates an urgent compliance assignment for the mapped specialist(s).
- Rubric dimensions map to lifecycle specialists: discovery to Needs Discovery / Qualification / Problem Diagnosis; solution fit to Solution Architect; technical accuracy to Demonstration / Business Research; objection handling to Objection Resolution; compliance to the relevant contact, negotiation, payment or fulfillment specialist.
- Each assignment includes its evidence review IDs, sample count, average score, severity, objective and a deterministic practice drill.
- Assignments remain `draft_pending_human_approval`. No specialist is trained, no prompt is changed and no customer-facing behavior is modified.

## Regression watch

The plan returns a regression-watch entry for every proposed coaching assignment. Future persistence work can compare later approved reviews against these exact specialist/dimension patterns. This version intentionally does not claim durable trend tracking: it produces a deterministic, inspectable plan only.

## Safety and cost

The engine is local deterministic code. It makes no model-provider call, uses no additional tokens, does not access CRM or customer data, does not send outreach and does not execute specialist actions. It cannot authorize training or prompt changes. Human approval is mandatory.

## Verification

Run:

```sh
npm run test:ai-specialist-coaching
npm run test:ai-account-manager-integration
```

The focused suite covers sample thresholds, immediate critical-failure escalation, duplicate evidence rejection, invalid score rejection, specialist mapping, human approval gates and immutable rubric preservation.
