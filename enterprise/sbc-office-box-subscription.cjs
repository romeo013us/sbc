'use strict';
const {randomUUID}=require('node:crypto');
const {parsed}=require('./sbc-connected-journey.cjs');
const PRICES=Object.freeze({starter:49,business:99,professional:149,team:199});
const TERMS='office-box-monthly-v1';
function pending(row,notes){return row?.status==='Pending'&&notes.paymentStatus==='Pending'&&(row.paymentStatus==null||row.paymentStatus==='Pending');}
function fail(code,status){throw Object.assign(new Error(code),{status,code});}
function offer(plan,env){
 if(!Object.hasOwn(PRICES,plan))return null;
 const key=plan.toUpperCase();
 const raw=String(env['SBC_OFFICE_BOX_PRICE_'+key]??'').trim()||String(PRICES[plan]);
 if(!/^\d{1,4}(\.\d{1,2})?$/.test(raw)||Number(raw)<=0||Number(raw)>5000)return null;
 const amount=Math.round(Number(raw)*100);
 const variation=String(env['SBC_SQUARE_OFFICE_BOX_VARIATION_'+key]||'');
 return {plan,amount,variation,currency:'USD',cadence:'MONTHLY',termsVersion:TERMS};
}
function checkVariation(object,selected,location){
 const phases=object?.subscription_plan_variation_data?.phases;
 const phase=Array.isArray(phases)&&phases.length===1?phases[0]:null;
 const money=phase?.pricing?.price_money;
 const available=object?.present_at_all_locations===false
  ? object.present_at_location_ids?.includes(location)
  : !object?.absent_at_location_ids?.includes(location);
 if(!available||object?.is_deleted||object?.type!=='SUBSCRIPTION_PLAN_VARIATION'||object.id!==selected.variation||
    !phase||phase.cadence!=='MONTHLY'||phase.periods!=null||phase.pricing?.type!=='STATIC'||
    money?.currency!=='USD'||money.amount!==selected.amount)fail('OFFICE_BOX_VARIATION_MISMATCH',409);
}
function trustedLink(raw,environment){
 try{
  const u=new URL(raw);
  const host=environment==='sandbox'?'sandbox.square.link':'square.link';
  return u.protocol==='https:'&&u.hostname===host&&!u.username&&!u.password&&!u.port&&!u.hash&&/^\/u\/[a-z0-9_-]+\/?$/i.test(u.pathname)?u.href:'';
 }catch{return '';}
}
function register(app,{portalAuth,service,squareApi,environment,ready,siteTenant,env=process.env}){
 const handle=fn=>async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  try{return res.json(await fn(req));}catch(e){return res.status(e.status||503).json({ok:false,code:e.code&&e.status?e.code:'OFFICE_BOX_CHECKOUT_UNAVAILABLE'});}
 };
 function context(req){
  const customer=service.portalCustomer(req);
  if(!siteTenant(Number(customer.tenantId)))fail('CUSTOMER_LOGIN_REQUIRED',403);
  return customer;
 }
 app.get('/api/portal/office-box/offers',portalAuth,handle(req=>{
  context(req);
  return {ok:true,plans:Object.keys(PRICES).map(plan=>offer(plan,env)).filter(Boolean).map(({variation,...o})=>({...o,available:Boolean(ready()&&variation)}))};
 }));
 app.post('/api/portal/office-box/checkout',portalAuth,handle(async req=>{
  context(req);
  const args=req.body||{},o=offer(args.plan,env);
  if(!o||args.acceptMonthly!==true||args.termsVersion!==TERMS||args.amountCents!==o.amount)
   fail('OFFICE_BOX_EXPLICIT_MONTHLY_CONSENT_REQUIRED',422);
  if(!ready()||!o.variation)fail('OFFICE_BOX_CHECKOUT_NOT_CONFIGURED',503);
  const location=String(env.SQUARE_LOCATION_ID||''),rail=environment();
  const readback=await squareApi('/v2/catalog/object/'+encodeURIComponent(o.variation));
  checkVariation(readback.object,o,location);
  // Reserve once under the existing writer lease. The persisted UUID makes
  // retries of an uncertain Square request reproduce the same provider request.
  const reservation=await service.transaction(()=>{
   const c=context(req);
   const previous=(service.db.orders||[]).filter(row=>Number(row.tenantId)===Number(c.tenantId)&&row.customerId===c.id)
    .filter(row=>parsed(row).officeBoxSku||parsed(row).officeBoxActivationUrl||/office[ _-]*box/i.test(row.product||''));
   if(previous.length){
    const row=previous[0],notes=parsed(row),r=notes.monthlyCheckout;
    if(previous.length!==1||!r||r.plan!==o.plan||r.amount!==o.amount||r.location!==location||
       r.environment!==rail||r.variation!==o.variation||r.termsVersion!==TERMS||
       !pending(row,notes))
     fail('OFFICE_BOX_EXISTING_BILLING_REVIEW_REQUIRED',409);
    return {...r,id:row.id,url:notes.squarePaymentLinkUrl||''};
   }
   const id=service.id('ord');
   const consent={plan:o.plan,amount:o.amount,variation:o.variation,termsVersion:TERMS,location,environment:rail,
    cadence:'MONTHLY',currency:'USD',acceptedAt:service.now(),customerId:c.id,requestKey:randomUUID()};
   const notes={officeBoxSku:'OFFICE_BOX_'+o.plan.toUpperCase(),monthlyCheckout:consent,paymentStatus:'Pending'};
   service.db.orders.unshift({id,tenantId:Number(c.tenantId),customerId:c.id,customerName:c.businessName||c.contactName,
    product:'Office Box '+o.plan,price:o.amount/100,status:'Pending',paymentStatus:'Pending',fulfillmentStatus:'Awaiting Customer Payment',
    notes:JSON.stringify(notes),createdAt:consent.acceptedAt,updatedAt:consent.acceptedAt});
   return {...consent,id,url:''};
  },['orders']);
  if(reservation.url){
   const url=trustedLink(reservation.url,rail);if(!url)fail('OFFICE_BOX_LINK_UNVERIFIED',409);
   return {ok:true,url};
  }
  if(!ready())fail('OFFICE_BOX_CHECKOUT_NOT_CONFIGURED',503);
  const provider=await squareApi('/v2/online-checkout/payment-links',{method:'POST',body:{
   idempotency_key:reservation.requestKey,quick_pay:{name:'Office Box '+o.plan+' monthly',location_id:location,price_money:{amount:o.amount,currency:'USD'}},
   checkout_options:{subscription_plan_id:o.variation},payment_note:'SBC '+reservation.id
  }});
  const link=provider?.payment_link,url=trustedLink(link?.url,rail);
  if(!url||!link.id||!link.order_id)fail('OFFICE_BOX_LINK_UNVERIFIED',502);
  return service.transaction(()=>{
   const c=context(req),row=service.db.orders.find(x=>x.id===reservation.id&&x.customerId===c.id&&Number(x.tenantId)===Number(c.tenantId));
   const notes=parsed(row);
   if(!row||notes.monthlyCheckout?.requestKey!==reservation.requestKey||!pending(row,notes)||
      (notes.squareOrderId&&notes.squareOrderId!==link.order_id))fail('OFFICE_BOX_BILLING_REVIEW_REQUIRED',409);
   Object.assign(notes,{squareOrderId:link.order_id,squarePaymentLinkId:link.id,squarePaymentLinkUrl:url});
   row.notes=JSON.stringify(notes);row.updatedAt=service.now();
   return {ok:true,url};
  },['orders']);
 }));
}
module.exports={offer,register,checkVariation,trustedLink};
