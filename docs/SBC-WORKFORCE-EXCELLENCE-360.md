# Workforce Excellence 360 — acceptance contract
Refs #566. November 29, 2026. Target >=9.0 per workstation before hire, 9.5+ long-term. Not a certification or deployment receipt.
## Competitor workflow references
- Salesforce: https://help.salesforce.com/s/articleView?id=sf.hvs_user_intro.htm&language=en_US&type=5 — compact work queue and contextual record actions.
- HubSpot: https://knowledge.hubspot.com/prospecting/use-the-prospecting-queue — guided execution, not duplicate queues.
- HighLevel: https://help.gohighlevel.com/support/solutions/articles/155000005529 — tasks associated with the contact and opportunity.
- GoDaddy Pro: https://www.godaddy.com/pro/client-collaboration — client projects and scoped delegated access.
- Wix Studio: https://support.wix.com/en/article/about-wix-studio — site-specific permissions and handover.
- VistaPrint: https://www.vistaprint.com/customer-care/help-center/360052259371/ — design proof before order; tracking https://www.vistaprint.com/customer-care/help-center/360050082651/.
These are public workflow references, not proprietary source or independently rated comparisons.
## Increment 1 — research focus
Remove old fixed prospect assignment and case-specific renderer from public/staged employee shell. Keep existing authenticated assigned-task queue, generic address evidence guidance, correction priorities, research checklist, daily targets and source attribution. Replace old regression assertions with tests of the new role-scoped workflow and synthetic fixtures. No CRM records deleted or reassigned. Verify old case is present only in real authorized data if still needed, never in static assets. Full CI and deployed read-only checks required.
## Existing workstation improvements (no new workstation)
| Role | Primary flow | Acceptance criteria |
|---|---|---|
| Owner | Review exceptions, approve, coach | Existing six-card cockpit, verified exceptions, approval age, sales/commission evidence, day-5/day-10 review and company-side blockers |
| Research | Correct, research, submit, hand off | Authenticated tasks, evidence, duplicate rejection, 16–20 target, owner-approved assignment; no old hard-coded cases |
| Account manager | Next action, call, outcome, close | Existing action queue and Account 360, saved outcome advances once, call/callback/suppression, pricing/quote, existing preview, checkout handoff, accurate progress |
| HR | Review signed terms, time and pay | Actual approved hours, current policy, restricted drafts, owner approvals; no automatic transfer or personnel actions |
| Production | Assigned job, proof, QA, handover | Scoped progress, artifact and revision handoff using existing durable order/task rails, owner-controlled publish and vendor actions, delivery evidence |
## Next bounded increments
1. Academy Standard/Senior: current rubric gradeRubric requires both en/es and a bilingual rating; require server-authoritative role profile, fail closed if unconfigured, English selling and Spanish handoff for Standard, bilingual observation for Senior. Maintain prior evidence and 90% owner-approved certification. Test bypass, promotion and historical cert boundaries. No lowering safety requirements.
2. Day 10: expose actual net collected sales during first 10 completed scheduled workdays versus signed tier target and owner-approved 50% minimum; verify ledger coverage and fair opportunity, show company blockers; no automated personnel or payment action. Preserve signed terms.
3. Call and close: verify #440 and current Twilio queue advancement; test real authorized sandbox call, approval handoff, payment provider evidence, fulfillment and ledger credit. Keep writer protection.
4. Production: inspect existing scoped task status/order artifact rails; implement minimum durable role-checked progress and proof submission; no shadow database.
5. Owner/HR: use existing cockpit and payroll records, show evidence completeness and effective dates rather than static notices; record company-side incident impact and approval wait times without exposing staff/customer data.
## Measurable UX targets (not measured)
Common tasks reachable in <=2 navigation actions from role home; record call outcome + next action in one save; no duplicate actions on retry; p95 authenticated read <1.5s and save <2s excluding provider latency on representative production-sized staging; keyboard and 390/768/1440px checks; no sensitive data in unauthenticated shells, no wrong-tenant records, no duplicate receipts. Measure rather than assume. Every role must pass its critical workflow and all security/payment/consent gates. Assess 9.0+ only after evidence. Do not promote raw branch or bypass protected release sealing.
