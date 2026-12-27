# SBC AI Knowledge Governance

Version: 1.0.0  
Status: Draft operating standard  
Owner: SBC

## Purpose

The AI Account Manager and its specialist agents may recommend services only when the relevant SBC offer and the customer's actual need are supported by current evidence. This library is not a substitute for customer-specific account inspection, signed terms, or owner authorization.

## Knowledge classes

| Class | Authority | Examples | Rule |
|---|---|---|---|
| SBC commercial facts | Current approved SBC source code, signed offer terms, owner-approved SOPs | Offer names, prices, checkout eligibility, inclusions, exclusions, fulfillment rules | Highest authority for what SBC sells and promises |
| Vendor product facts | Official vendor documentation and product pages | GoDaddy hosting types, DNS behavior, VistaPrint print options | Explain vendor products only; never imply customer entitlement or SBC partnership |
| Industry discovery | SBC-authored playbooks and reviewed industry sources | Questions, common operational pain hypotheses | Hypotheses must be confirmed with the customer |
| Customer-specific facts | Customer statements and authorized, current account evidence | Hosting plan, domain nameserver, business hours, current website | Must be tied to the correct customer and source; do not generalize to other customers |

## Required metadata

Every published fact must have a stable ID, domain, claim key, content, source, source type, owner, verification timestamp, effective date window where relevant, confidence, approval status, review interval, and version.

## Authority and conflict rules

1. SBC's current approved catalog controls SBC prices, package inclusions, payment eligibility, and delivery commitments.
2. Vendor public pages cannot establish what a specific SBC customer purchased or what their account supports.
3. Vendor pricing, promotions, shipping, stock, and delivery estimates are volatile. Recheck the live configuration at quote time; do not treat cached prices as evergreen.
4. A vendor fact must not imply SBC is an authorized partner, reseller, or agent unless a separate approved SBC record proves that relationship.
5. Conflicting current facts with the same claim key are withheld until an owner resolves the conflict.
6. Missing, stale, pending, rejected, or unsupported evidence means the AI must say it cannot verify the claim and request review.
7. Never derive consent, payment, customer acceptance, or fulfillment authorization from a knowledge fact.

## Review intervals

- SBC commercial catalog: revalidate on every catalog/source change and at least every 30 days.
- GoDaddy product and technical documentation: 7–14 days depending on volatility.
- VistaPrint product specifications: 3 days for volatile options and prices; 14 days for category-level descriptions.
- Industry playbooks: review quarterly and after material changes in customer workflows or regulation.
- Customer-specific account facts: verify at the time they are used for a consequential recommendation or change.

## Vendor source handling

Only use official vendor documentation or product pages as the source of product claims. Keep a URL and verification date. Store short factual summaries and links rather than copying large portions of vendor documentation. Never cache prices or promotions as fixed facts.

## Industry playbook handling

Pain points are prompts for discovery, not assertions about an individual business. The Account Manager must ask questions, listen, and update its understanding before mapping a prospect to an SBC offer. A suggested offer is a candidate for discussion, not a quote or authorization.

## Publication workflow

1. Add new material to `training-sources/inbox/`.
2. Verify source ownership, date, accuracy, applicability, and permissions.
3. Resolve conflicts against the current approved source of truth.
4. Assign an owner, version, confidence, and review interval.
5. Move only approved material into `training-sources/approved/`.
6. Run focused knowledge and Account Manager tests.
7. Preserve prior versions and audit the publication decision.

## Safety boundary

The AI system remains disabled by default. Knowledge retrieval does not authorize outbound contact, account changes, purchases, payment capture, fulfillment, or production deployment. Those actions require their own independent controls and approvals.
