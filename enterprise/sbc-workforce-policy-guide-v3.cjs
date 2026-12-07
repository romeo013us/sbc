'use strict';
// Informational policy projection. Existing signed monthly terms remain authoritative.
const CALC=require('./sbc-sales-compensation-v1.cjs');
const WORKFORCE=require('./sbc-workforce-performance-v2.cjs');
const HR=require('./sbc-hr-compensation-v1.cjs');
const HOLD=require('./sbc-commission-hold-v1.cjs');
const roleSet=new Set(['owner','hr_manager','account_manager']);
function proposedTier(key){
 const t=WORKFORCE.POLICY[key];
 return {hourlyCents:t.hourlyCents,weeklyMinimumCents:t.weeklyQuotaCents,growthCents:t.weeklyQuotaCents*2,exceptionalCents:t.weeklyQuotaCents*3,commissionBps:t.commissionBps,commissionCapCents:null};
}
function guide({role,signedTier=null,month}={}){
 if(!roleSet.has(role))throw Error('POLICY_ROLE_DENIED');
 if(signedTier!==null&&!Object.hasOwn(CALC.TIERS,signedTier))throw Error('INVALID_COMPENSATION_TIER');
 const mine=role==='account_manager',signed=mine&&signedTier?CALC.TIERS[signedTier]:null;
 const proposed={active:false,cycle:'PROPOSED_30_CALENDAR_DAYS',standard:proposedTier('standard')};
 if(!mine||signedTier==='senior'||signedTier==='senior_v2'||signedTier==='senior_hold_v1')proposed.senior=proposedTier('senior');
 return {version:'2026-11-30-v3-policy',role,month:CALC.monthKey(month),
 activeTerms:signed?{tier:signedTier,hourlyCents:signed.hourlyCents,quotaCents:signed.quotaCents,commissionBps:signed.commissionBps,cycle:'CALENDAR_MONTH',minimumHoldDays:HOLD.isHoldTier(signedTier)?30:null,separateFromBasePayroll:true}:null,
 proposed,standardLaunchRamp:WORKFORCE.STANDARD_RAMP,standardSellingDayPolicy:WORKFORCE.SELLING_DAY_POLICY,attendance:HR.ATTENDANCE_POLICY,basePayCycle:'BIWEEKLY_PROPOSED_SIGNED_TERMS_CONTROL',
 eligibility:'All approved product categories; qualifying attributed initial sales, active upsells and actively negotiated renewals. Passive renewals excluded unless separately agreed. Verified collected proceeds only.',
 profit:'Collected SBC-attributable proceeds less refunds, taxes collected for remittance and documented direct order expenses; do not deduct costs already netted by the supplier. Regulated services require eligibility review.',
 reconciliation:'Current authority supports recorded Square captures and signed monthly terms. Reseller settlement attribution, durable 30-day cycle, automatic close and fulfillment carryover are not activated. No automatic payment.',
 automaticPayment:false};
}
module.exports={guide};
