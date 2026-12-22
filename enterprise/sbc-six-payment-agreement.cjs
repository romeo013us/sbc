'use strict';
const {createHash,randomBytes}=require('node:crypto');
const {offer,publishedPriceBook}=require('./sbc-website-checkout-offers.cjs');
const VERSION='SBC_BUSINESS_SIX_PAYMENT_V1';
const FOUR_VERSION='SBC_BUSINESS_FOUR_PAYMENT_V1';
const DEFAULT_MONTHS=4;
const PLAN_MONTHS=Object.freeze([4,6]);
function monthsForVersion(version){return version===FOUR_VERSION?4:version===VERSION?6:0;}
const sha=value=>createHash('sha256').update(String(value)).digest('hex');
const text=(x,max=200)=>typeof x==='string'?x.trim().slice(0,max):'';
const fail=(code,status=422)=>{throw Object.assign(Error(code),{status,code})};
const cents=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const providerId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{5,128}$/.test(x);
const emailHash=e=>sha(String(e||'').trim().toLowerCase());
function catalog(source){
 const rows=[...(source?.packages||[]),...(source?.services||[])];
 // The public Custom website is a distinct approved offer, even if the older catalog omits it.
 for(const p of publishedPriceBook())if(p.price>0&&!rows.some(x=>x.id===p.id))rows.push({...p,category:'Package',unit:'package'});
 return rows.filter(x=>x&&x.id&&!x.testOnly&&cents(Math.round(Number(x.price)*100))&&Number(x.price)>0&&Number(x.price)*100>=6)
 .map(x=>({id:String(x.id),name:String(x.name),category:String(x.category||''),unit:String(x.unit||'package'),amountCents:Math.round(Number(x.price)*100),
 recurring:/^(?:month|monthly|week|weekly|subscription)$/.test(String(x.unit||'').toLowerCase())||/office[\s_-]*box/i.test(String(x.id))||x.recurring===true||x.billingType==='subscription'}));
}
function day(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))fail('INVALID_START_DATE');
 const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s)fail('INVALID_START_DATE');return d;
}
function schedule(total,start,months=DEFAULT_MONTHS){
 if(!PLAN_MONTHS.includes(months))fail('INVALID_INSTALLMENT_TERM');
 if(!cents(total)||total<months)fail('INVALID_TOTAL');
 const d=day(start),y=d.getUTCFullYear(),m=d.getUTCMonth(),dom=d.getUTCDate(),base=Math.floor(total/months),remainder=total%months;
 return Array.from({length:months},(_,i)=>{const target=new Date(Date.UTC(y,m+i,1)),last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();target.setUTCDate(Math.min(dom,last));return {number:i+1,amountCents:base+(i<remainder?1:0),dueDate:target.toISOString().slice(0,10)};});
}
const TERMS=[
 'This is a business-purpose purchase agreement for the specific products and services listed below, not an open-ended subscription or a personal loan.',
 'The business agrees to pay the total purchase price through exactly six fixed monthly installments on the listed dates. There is no installment interest or added installment fee in this agreement. Taxes and shipping approved in the price are included in the total.',
 'Each payment is made through a separately verified Square checkout. No card-on-file authorization or automatic debit is granted by signing this agreement. The business remains responsible for paying each installment when due.',
 'Website production becomes eligible to begin after the first installment is independently verified. SBC controls final delivery according to the agreed scope and payment status. Vendor purchases, printing, licenses and other third-party commitments require separate SBC cost and fulfillment approval.',
 'If a payment is missed, SBC may pause new work and final delivery, subject to the agreed scope and applicable law. SBC will contact the business to resolve the outstanding balance. No automatic late fee, acceleration, collection charge or forfeiture is imposed by this agreement.',
 'Cancellation, refund, dispute and any change to scope or payment dates must be handled in writing under the agreed service terms and applicable law. Nothing here overrides mandatory rights. Both parties may retain a copy of this agreement.',
 'By typing my name and accepting electronically, I confirm I am authorized to bind the business, have reviewed the items, total and all six due dates, and agree to the payment and delivery terms.'
];
function build({source,items,taxCents,shippingCents,scope,vendorCostCents,startDate,businessName,customerId,months=DEFAULT_MONTHS}){
 if(!PLAN_MONTHS.includes(months))fail('INVALID_INSTALLMENT_TERM');
 const list=catalog(source),byId=new Map(list.map(x=>[x.id,x]));
 if(!Array.isArray(items)||!items.length||items.length>30||!cents(taxCents)||!cents(shippingCents)||!cents(vendorCostCents)||text(scope,4000).length<12)fail('AGREEMENT_SCOPE_OR_TOTAL_REQUIRED');
 const seen=new Set(),lines=items.map(x=>{const custom=x?.id==='owner-custom-quote';const p=custom?{id:'owner-custom-quote',name:text(x.name,200),category:'Owner-approved custom quote',unit:'package',amountCents:x.amountCents,recurring:false}:byId.get(x?.id),q=x?.quantity;if(!p||!p.name||!cents(p.amountCents)||p.amountCents<6||p.recurring||seen.has(p.id)||!Number.isSafeInteger(q)||q<1||q>100)fail('INELIGIBLE_PRODUCT_OR_QUANTITY');seen.add(p.id);return {...p,quantity:q,lineCents:p.amountCents*q};});
 const subtotalCents=lines.reduce((n,x)=>n+x.lineCents,0),totalCents=subtotalCents+taxCents+shippingCents;
 if(!cents(totalCents)||vendorCostCents>totalCents)fail('INVALID_TOTAL_OR_COST');
 const installments=schedule(totalCents,startDate,months);
 const terms=months===6?TERMS:TERMS.map(t=>t.replace(/exactly six fixed monthly installments/,'exactly four fixed monthly installments').replace(/all six due dates/,'all four due dates'));
 const agreement={version:months===4?FOUR_VERSION:VERSION,seller:'Successful By Choice LLC',businessName:text(businessName,255),customerId:String(customerId),currency:'USD',items:lines,scope:text(scope,4000),subtotalCents,taxCents,shippingCents,totalCents,feesCents:0,automaticBilling:false,installments,terms};
 return {agreement,hash:sha(JSON.stringify(agreement)),vendorCostCents};
}
function newToken(){return randomBytes(32).toString('hex')}
function verifyConsent({plan,agreement,body}){
 if(body?.agreementHash!==plan.agreement_hash||body?.accept!==true||body?.businessUse!==true||body?.electronicConsent!==true||body?.authorized!==true||text(body?.name,160).length<3||text(body?.title,100).length<2||emailHash(body?.email)!==plan.customer_email_hash)fail('SIGNATURE_OR_AGREEMENT_MISMATCH',409);
 if(sha(JSON.stringify(agreement))!==plan.agreement_hash)fail('AGREEMENT_INTEGRITY',409);
 return {name:text(body.name,160),title:text(body.title,100),email:text(body.email,254).toLowerCase(),agreementHash:plan.agreement_hash,version:agreement.version,businessUse:true,electronicConsent:true,authorized:true};
}
function trustedUrl(raw,environment){
 try{const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return '';const h=u.hostname.toLowerCase();return (environment==='sandbox'?['sandbox.square.link','sandbox.checkout.square.site']:['square.link','checkout.square.site']).includes(h)?u.href:'';}catch{return ''}
}
function money(m,amount){return m?.currency==='USD'&&Number(m.amount)===amount;}
function verifyLink(link,order,amount,location,environment){
 if(!providerId(link?.id)||!providerId(link?.order_id)||!trustedUrl(link.url,environment)||order?.id!==link.order_id||order?.location_id!==location||!money(order.total_money,amount)||!['OPEN','DRAFT'].includes(order.state)||order.tenders?.length||order.net_amount_due_money&&!money(order.net_amount_due_money,amount))fail('SQUARE_LINK_NOT_UNPAID_EXACT_ORDER',409);
 return {linkId:link.id,orderId:order.id,url:trustedUrl(link.url,environment)};
}
function verifyPayment(payment,order,amount,location,id){
 return Boolean(providerId(payment?.id)&&payment.id===id&&payment.order_id===order&&payment.location_id===location&&payment.status==='COMPLETED'&&money(payment.amount_money,amount)&&(!payment.total_money||money(payment.total_money,amount))&&(!payment.refunded_money||money(payment.refunded_money,0)));
}
module.exports={VERSION,FOUR_VERSION,DEFAULT_MONTHS,PLAN_MONTHS,monthsForVersion,UUID,providerId,sha,emailHash,newToken,cents,catalog,schedule,build,verifyConsent,trustedUrl,verifyLink,verifyPayment,fail};
