# Smart lead assignment and four- and six-payment checkout

## Smart Lead Assignment
Open Account Manager Portfolios. Defaults: 50 Construction leads in Texas, English preferred, identified business need prioritized, previous work excluded and valid numbers required. Filters are editable. The live tenant MySQL preview shows eligible, held and shortfall counts plus the exact proposed accounts. Unknown language is never inferred from a name/address; unknown English remains an ownership-review case. Existing call and account eligibility remains authoritative. Assignment requires a matching preview, re-runs selection under the transaction lock and rejects stale previews.

## Business payment agreements
Owner: Account Manager Portfolios → Business payment checkout → Open agreements and checkout.
Choose a CRM business with its email recorded; select fixed-price items, or an owner-approved custom quote. Enter quantity, scope, agreed total tax and shipping, actual vendor cost and first due date. Confirm scope and cost. A persisted immutable agreement and exactly four (standard) or six (extended) cent-accurate installment rows are created. No interest or installment fees. Existing monthly subscriptions remain distinct. The existing one-time checkout remains unchanged. Account managers can request either payment preference in internal handoffs. The owner controls live agreement creation.

### Activation checklist (do not skip)
1. Deploy the migration and verify the three new MySQL tables and existing one-time checkout.
2. Have qualified counsel review the business-purpose contract, including the specific jurisdiction and scope. Set SBC_FOUR_PAYMENT_TERMS_VERSION to SBC_BUSINESS_FOUR_PAYMENT_V1 only after approval of that exact version. The existing six-payment setting SBC_SIX_PAYMENT_TERMS_VERSION=SBC_BUSINESS_SIX_PAYMENT_V1 is unchanged. Remove the applicable version setting to suspend its signatures/checkouts. Existing six-payment records and links are preserved.
3. Confirm production Square credentials and location, the live writer, and NEW_CHECKOUTS runtime gate. No card data is stored by SBC.
4. Create a distinct, unpaid exact-dollar Square checkout/order for each installment. Paste its Square payment link ID (preferred) or HTTPS link in the owner ledger, verify and attach. Do not use a generic reusable product link; each installment must map to one unique order. Ensure no tipping or additional tax/shipping is added by Square. The customer link cannot expose payment until all four or six are configured, terms are approved and the customer signs.
5. Privately send the generated customer agreement link (bearer token). Verify the email and authorized signer; typed signature, consent, business-use attestation, immutable agreement hash and audit record are persisted. Customer can print/save the agreement. Reissuing the link revokes the old one. The customer's email alone is not identity verification; confirm the authorized recipient before sharing.
6. Customer pays the next installment with Square. Return to the agreement and select Verify payment with Square; owner can also verify payments. SBC reads the actual assigned order/tender/payment, requires completed exact USD payment and matching location, rejects refunds/discrepancies and never trusts a redirect. Test provider behavior with authorized controlled transactions before offering to real customers. Repeat for the remaining payments.
7. First verified payment makes website production eligible. Third-party purchases require owner review of vendor costs and available funds. After all scheduled payments are verified, owner records final delivery; no automatic vendor purchase or transfer. Missed payments are displayed as past due; contact the customer and resolve in writing. No automatic collection, debit, late fee or acceleration.

### Boundaries and follow-on integrations
The installment ledger is separate from the existing order/commission/fulfillment ledgers. Payment verification is on-demand, not a scheduled reconciliation or webhook. Existing sales/commission totals are not updated from these rows. No automatic billing, reminders, refund or vendor spend; no invented transaction evidence. No payment is guaranteed by a contract. Validate in real deployed MySQL and with the actual Square location, checkout link/order behavior, and a controlled payment before going live.

## Verification
node --test test/sbc-smart-lead-assignment.test.cjs test/sbc-website-payment-options-draft.test.cjs test/sbc-six-payment-agreements.test.cjs
Full release CI and merchant/accounting verification are required before production.
