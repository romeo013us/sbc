'use strict';
const {createHash}=require('node:crypto');
const DAY=86400000, offsets=[0,2,6,11];
function integer(v,min=0,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(v)||v<min||v>max)throw Error('invalid integer');return v;}
function id(v){if(typeof v!=='string'||!v.trim()||v.length>120)throw Error('invalid id');return v;}
function date(v){if(typeof v!=='string'||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v)throw Error('invalid date');return Date.parse(v);}
function key(...values){return createHash('sha256').update(JSON.stringify(values)).digest('hex');}
function quoteCart(items,catalog){
 if(!Array.isArray(items)||!items.length||items.length>50||!Array.isArray(catalog))throw Error('invalid cart');
 const products=new Map();for(const p of catalog){const pid=id(p.id);if(products.has(pid))throw Error('duplicate catalog product');products.set(pid,p);}
 const quantities=new Map();for(const x of items){if(!x||Object.keys(x).some(k=>!['id','qty'].includes(k)))throw Error('unexpected cart fields');const pid=id(x.id);quantities.set(pid,integer((quantities.get(pid)||0)+integer(x.qty,1,99),1,99));}
 let oneTimeCents=0,monthlyCents=0,annualCents=0;const lines=[];
 for(const [pid,qty] of [...quantities].sort(([a],[b])=>a.localeCompare(b))){const p=products.get(pid);if(!p||p.active===false||p.testOnly===true||!['once','monthly','annual'].includes(p.billing))throw Error('product unavailable');const unitPriceCents=integer(p.priceCents,1,100000000),totalCents=integer(unitPriceCents*qty);if(p.billing==='once')oneTimeCents=integer(oneTimeCents+totalCents);else if(p.billing==='monthly')monthlyCents=integer(monthlyCents+totalCents);else annualCents=integer(annualCents+totalCents);lines.push({id:pid,name:id(p.name),qty,billing:p.billing,unitPriceCents,totalCents});}
 return {items:lines,oneTimeCents,monthlyCents,annualCents,quoteOnly:true,paymentCreated:false,taxAndShippingIncluded:false};
}
function nextTouch({tenantId,lead,enrollment,at,hasConsent,providerReady,ownerEnabled}){
 id(tenantId);if(lead?.tenantId!==tenantId||enrollment?.tenantId!==tenantId||id(lead.id)!==enrollment.leadId)throw Error('tenant or lead mismatch');const now=date(at),started=date(enrollment.startedAt);const hold=reason=>({action:'HOLD',reason,send:false});
 if(!Array.isArray(enrollment.sent)||enrollment.sent.length>offsets.length||started>now)throw Error('invalid history');let previous=started;for(const [i,x] of enrollment.sent.entries()){const sent=date(x.at);if(x.step!==i||sent<started+offsets[i]*DAY||sent<previous||sent>now)throw Error('invalid history');previous=sent;}
 if(enrollment.paused!==false||enrollment.replyAt!==null||lead.doNotContact===true||lead.salesSuppressed===true||lead.isSuppressed===true)return hold('PAUSED_OR_SUPPRESSED');
 if(lead.status!=='Ready'||typeof lead.email!=='string'||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)||typeof hasConsent!=='function'||hasConsent(lead)!==true||providerReady!==true||ownerEnabled!==true)return hold('NOT_ELIGIBLE');
 const step=enrollment.sent.length;if(step===offsets.length)return {action:'COMPLETE',send:false};if(now>=started+14*DAY)return hold('EXPIRED');const due=Math.max(started+offsets[step]*DAY,step?previous+2*DAY:started);if(now<due)return {action:'WAIT',dueAt:new Date(due).toISOString(),send:false};
 return {action:'REVIEW',step,taskKey:key(tenantId,lead.id,enrollment.startedAt,step),send:false};
}
function referralCredit({tenantId,order,referral,rateBps,at}){
 id(tenantId);if(order?.tenantId!==tenantId||referral?.tenantId!==tenantId||id(order.id)!==referral.orderId||id(order.customerId)!==referral.customerId)throw Error('tenant or order mismatch');id(referral.partnerId);integer(rateBps,0,10000);const now=date(at),paid=date(order.paidAt),collected=integer(order.collectedCents),refunded=integer(order.refundedCents);const result=(reason,creditCents=0)=>({reason,creditCents,payoutCreated:false,reviewKey:key(tenantId,order.id)});
 if(order.paymentVerified!==true||referral.verified!==true||referral.partnerId===order.customerId||now-paid<30*DAY||order.disputed===true)return result('NOT_ELIGIBLE');
 const net=Math.max(0,collected-refunded);return result('REVIEW_ONLY',Number(BigInt(net)*BigInt(rateBps)/10000n));
}
module.exports={quoteCart,nextTouch,referralCredit};
