'use strict';
const {publishedPriceBook}=require('./sbc-website-checkout-offers.cjs');
// Preview only. The actual quote total, taxes, recurring care terms and provider
// approval must be reviewed separately before a payment plan is offered.
const VERSION='SBC_WEBSITE_PAYMENT_OPTIONS_DRAFT_V2';
const WEBSITE_IDS=['starter','website-custom','website-advanced','website-growth','quickstart'];
function preview(packageId,months=4){
 if(!WEBSITE_IDS.includes(packageId)||![4,6].includes(months))throw Error('WEBSITE_PAYMENT_PREVIEW_INVALID');
 const p=publishedPriceBook().find(x=>x.id===packageId),total=Math.round(p.price*100),base=Math.floor(total/months),remainder=total%months;
 const payments=Array.from({length:months},(_,i)=>({number:i+1,amountCents:base+(i<remainder?1:0),due:i===0?'At approved agreement':i+' month'+(i===1?'':'s')+' after agreement'}));
 return {version:VERSION,packageId,title:p.name,currency:'USD',totalCents:total,oneTime:{amountCents:total},installment:{months,firstPaymentCents:payments[0].amountCents,payments,totalCents:total,feesCents:0,automaticBilling:false},care:{name:'SBC Website Care',monthlyAmountCents:7900,separateOptionalRecurringService:true},readOnly:true,quoteOnly:true,customerOfferApproved:false,providerPaymentCreated:false,terms:'Illustrative fixed installments, subject to owner approval, confirmed scope, tax and payment schedule. No auto-renewal, no automatic charge. Optional website care is a separate recurring service, not an installment or included website.'};
}
module.exports={VERSION,preview};
