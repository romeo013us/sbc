'use strict';
const VERSION='1.0.0';
const text=(value,max=240)=>typeof value==='string'?value.trim().slice(0,max):'';
function safeDate(value){const parsed=Date.parse(value);return Number.isFinite(parsed)?new Date(parsed).toISOString():null;}
function safeMessage(value){return text(value,1200).replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email redacted]').replace(/(?:\+?1[ .-]?)?(?:\(?\d{3}\)?[ .-]?)\d{3}[ .-]?\d{4}/g,'[phone redacted]').replace(/\b\d{3}-\d{2}-\d{4}\b/g,'[ssn redacted]').replace(/\b(?:\d[ -]*?){13,19}\b/g,'[number redacted]');}
function buildAiCrmContext({detail,customerId,actor,tenantId,now=()=>Date.now()}={}){
 if(typeof detail!=='function')throw new TypeError('authorized CRM detail reader is required');
 if(customerId===undefined||customerId===null||String(customerId).trim()==='')throw new TypeError('customerId is required');
 if(!actor||actor.role!=='owner')throw Object.assign(new Error('OWNER_REQUIRED'),{code:'OWNER_REQUIRED',status:403});
 if(!Number.isSafeInteger(Number(tenantId))||Number(tenantId)<=0)throw Object.assign(new Error('TENANT_CONTEXT_REQUIRED'),{code:'TENANT_CONTEXT_REQUIRED',status:403});
 const source=detail(String(customerId),actor,Number(tenantId));
 if(!source||source.ok!==true||!source.account)throw Object.assign(new Error('CRM_ACCOUNT_NOT_FOUND'),{code:'CRM_ACCOUNT_NOT_FOUND',status:404});
 const row=source.account;
 const inquiries=(Array.isArray(source.inquiries)?source.inquiries:[]).slice(-5).map(item=>Object.freeze({
  id:text(String(item.id??''),80),serviceSlug:text(item.serviceSlug,80),packageId:text(item.packageId,80),intent:text(item.intent,40),
  status:text(item.status,50),message:safeMessage(item.message),at:safeDate(item.at),contactVerified:item.contactVerified===true
 }));
 const events=(Array.isArray(source.events)?source.events:[]).slice(-10).map(item=>Object.freeze({
  type:text(item.type,80),at:safeDate(item.at),serviceSlug:text(item.serviceSlug,80),
  orderId:item.orderId===undefined?null:text(String(item.orderId),80),step:text(item.step,60)
 }));
 const orders=(Array.isArray(source.orders)?source.orders:[]).slice(-5).map(item=>Object.freeze({
  product:text(item.product,120),price:Number.isFinite(Number(item.price))?Number(item.price):null,
  paymentVerified:item.paymentVerified===true,status:text(item.status,100),
  fulfillmentReviewStatus:text(item.fulfillmentReview?.status,80)
 }));
 const appointments=(Array.isArray(source.appointments)?source.appointments:[]).slice(-5).map(item=>Object.freeze({
  title:text(item.title,120),startAt:safeDate(item.startAt),status:text(item.status,50)
 }));
 const capturedAt=new Date(now()).toISOString();
 return Object.freeze({
  version:VERSION,capturedAt,customerId:text(String(row.customerId),100),
  businessName:text(row.businessName,160),businessIdentitySource:text(row.businessIdentitySource,40)||(text(row.businessName,160)?'crm_business_name':'unknown'),
  city:text(row.city,80),state:text(row.state,40),industry:text(row.industry,100),
  serviceSlug:text(row.serviceSlug,80),packageId:text(row.packageId,80),
  intent:text(row.intent,40),pendingInquiries:Number.isSafeInteger(row.pendingInquiries)?row.pendingInquiries:0,
  paidOrders:Number.isSafeInteger(row.paidOrders)?row.paidOrders:0,openOrders:Number.isSafeInteger(row.openOrders)?row.openOrders:0,
  nextAction:text(row.nextAction,160),contactSuppressed:row.contactSuppressed===true,
  updatedAt:safeDate(row.updatedAt),inquiries:Object.freeze(inquiries),events:Object.freeze(events),
  orders:Object.freeze(orders),appointments:Object.freeze(appointments),
  untrustedCustomerContent:true,contactDetailsIncluded:false,writeAuthorized:false,outboundAuthorized:false
 });
}
module.exports=Object.freeze({VERSION,buildAiCrmContext});
