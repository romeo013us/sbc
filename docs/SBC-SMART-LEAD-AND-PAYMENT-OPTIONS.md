# Targeted lead assignment and website-payment preview

## Owner workflow
Open Account Manager Portfolios from Command Center. Smart Lead Assignment defaults to 50 Construction accounts in Texas, English preferred, documented website gap prioritized, prior work excluded and valid phone required. Active Jabez/JM is preselected when present. All filters are editable. The existing unfiltered assignment is retained as an explicit fallback; relationship assignments remain separate.

Preview reads the tenant's MySQL inventory and recorded work history, shows matching/eligible/held/shortfall counts, and lists the exact proposed accounts. English is never inferred from a name, address or website. English-preferred can return unknown-language or unresolved research accounts for ownership review only, behind the canonical assignment/call gates. Select English confirmed only for stricter sales-ready selection. State evidence must be recorded in the CRM address, and a construction category must be recorded in the industry. The phone toggle affects the filtered inventory count; canonical sales eligibility always requires valid aligned numbers.

Assignment requires a matching preview token, re-runs the same selection under the existing transactional assignment lock, records the filter and preview token in the activity audit, and rejects stale previews. No reassignment of owned records or new outbound calls are performed.

## Website payments
Owner portfolio UI and the account manager Website design quote request can compare the canonical published $199 Starter and $499 Custom prices. Draft fixed schedules are configurable for 2, 3, 4 or 6 equal-as-possible monthly payments, with exact-cent reconciliation. The total is unchanged in the illustrative schedule. Website Care ($79/month) is identified as a separate optional service, not website financing.

The payment preference is included in the existing internal quote handoff; no Square link, payment, recurring charge, credit agreement, or customer-facing pricing is created. The owner must approve actual scope, taxes, timing, supplier costs, fulfillment, and payment terms before sending a customer offer. Existing payment/checkout logic is unchanged.

## Verification
Run: node --test test/sbc-smart-lead-assignment.test.cjs test/sbc-website-payment-options-draft.test.cjs
Also run the existing lead-account and deployment gates on the release branch. Production MySQL and Square acceptance require deployment and owner-authorized checks.
