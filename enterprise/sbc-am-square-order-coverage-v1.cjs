'use strict';
const crypto=require('node:crypto');

const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v);
const cents=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000000000;
const usd=m=>m?.currency==='USD'&&cents(m.amount)?m.amount:null;
const canonical=p=>JSON.stringify({
 schema:p.schema,tenantId:p.tenantId,orderId:p.orderId,providerOrderId:p.providerOrderId,
 locationId:p.locationId,currency:p.currency,expectedCents:p.expectedCents,
 grossCapturedCents:p.grossCapturedCents,refundCents:p.refundCents,
 netCapturedCents:p.netCapturedCents,paymentIds:p.paymentIds,
 observedAt:p.observedAt,settled:p.settled,coverage:p.coverage
});

function createSquareOrderEvidenceAuthority({secret,provider,now=()=>Date.now(),maxAgeMs=300000}={}){
 if(typeof secret!=='string'||secret.length<32)throw Error('SQUARE_EVIDENCE_SECRET_REQUIRED');
 if(!provider||['fetchOrder','fetchPayment','fetchRefund','fetchDisputes'].some(k=>typeof provider[k]!=='function'))
  throw Error('TRUSTED_SQUARE_PROVIDER_REQUIRED');
 if(typeof now!=='function'||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<1000||maxAgeMs>3600000)throw Error('SQUARE_EVIDENCE_CLOCK_OR_AGE_INVALID');
 const sign=payload=>crypto.createHmac('sha256',secret).update(canonical(payload)).digest('hex');
 const hold=(reason,extra={})=>({status:'HOLD',reason,readOnly:true,orderCoverageComplete:false,settled:false,...extra});

 async function reconcile(input={}){
  const {tenantId,orderId,providerOrderId,expectedCents,currency='USD',locationId}=input;
  if(!Number.isSafeInteger(tenantId)||tenantId<1||!validId(orderId)||!validId(providerOrderId)||
    !cents(expectedCents)||expectedCents===0||currency!=='USD'||!validId(locationId))
    return hold('ORDER_SCOPE_REQUIRED');
  let order;
  try{order=await provider.fetchOrder(providerOrderId);}catch{return hold('SQUARE_ORDER_READBACK_UNAVAILABLE');}
  if(!order||order.id!==providerOrderId||order.reference_id!==orderId||order.location_id!==locationId||
    usd(order.total_money)!==expectedCents)return hold('SQUARE_ORDER_IDENTITY_OR_TOTAL_MISMATCH');
  const tenders=order.tenders;
  if(!Array.isArray(tenders)||tenders.length<1||tenders.length>20)return hold('ORDER_TENDER_COVERAGE_UNAVAILABLE');
  // Square documents Tender.id as the associated payment ID; payment_id is
  // only populated for tenders created through the v2 Payments API. Restrict
  // this proof to card tenders and fail closed on cash/other tender types.
  if(tenders.some(t=>t?.type!=='CARD'))return hold('NON_CARD_TENDER_NOT_ELIGIBLE_FOR_CARD_CAPTURE_PROOF');
  const paymentIds=tenders.map(t=>t?.payment_id||t?.id);
  if(paymentIds.some(id=>!validId(id))||new Set(paymentIds).size!==paymentIds.length)return hold('ORDER_TENDER_PAYMENT_IDS_INCOMPLETE_OR_DUPLICATE');
  const tenderByPaymentId=new Map(tenders.map(t=>[String(t?.payment_id||t?.id),t]));
  let grossCapturedCents=0,refundCents=0;
  const refundIds=new Set();
  try{
   for(const paymentId of paymentIds){
    const p=await provider.fetchPayment(paymentId);
    if(!p||p.id!==paymentId||p.order_id!==providerOrderId||p.location_id!==locationId||p.status!=='COMPLETED'||p.source_type!=='CARD')
      return hold('PAYMENT_IDENTITY_OR_CAPTURE_STATUS_UNVERIFIED');
    const amount=usd(p.amount_money),total=usd(p.total_money);
    const tenderAmount=usd(tenderByPaymentId.get(paymentId)?.amount_money);
    // Square Tender.amount_money includes tip; Payment.total_money includes
    // amount_money plus tip_money. They must reconcile exactly per tender.
    if(amount===null||amount<=0||total===null||total<amount||tenderAmount===null||tenderAmount!==total)
      return hold('TENDER_PAYMENT_AMOUNT_MISMATCH');
    grossCapturedCents+=amount;
    if(!cents(grossCapturedCents)||grossCapturedCents>expectedCents)return hold('PAYMENT_TOTAL_EXCEEDS_ORDER');
    const ids=p.refund_ids??[];
    if(!Array.isArray(ids)||ids.length>50||ids.some(id=>!validId(id)))return hold('REFUND_COVERAGE_UNAVAILABLE');
    const reported=p.refunded_money==null?0:usd(p.refunded_money);
    if(reported===null||reported>amount)return hold('REFUND_TOTAL_INVALID');
    let paymentRefundCents=0;
    for(const refundId of ids){
     if(refundIds.has(refundId))return hold('REFUND_ID_DUPLICATE');
     refundIds.add(refundId);
     const r=await provider.fetchRefund(refundId);
     if(!r||r.id!==refundId||r.payment_id!==paymentId||r.location_id!==locationId||
       !['COMPLETED','REJECTED','FAILED'].includes(r.status))return hold('REFUND_IDENTITY_OR_STATUS_UNVERIFIED');
     const refundAmount=usd(r.amount_money);
     if(refundAmount===null)return hold('REFUND_AMOUNT_OR_CURRENCY_UNVERIFIED');
     if(r.status==='COMPLETED')paymentRefundCents+=refundAmount;
    }
    if(paymentRefundCents!==reported||paymentRefundCents>amount)return hold('REFUND_TOTAL_MISMATCH');
    refundCents+=paymentRefundCents;
   }
   let cursor='',seen=new Set(),exhausted=false;
   for(let page=0;page<20;page++){
    const result=await provider.fetchDisputes(cursor,locationId);
    const rows=result?.disputes??[];
    if(!Array.isArray(rows)||rows.some(d=>d?.location_id!==locationId||!validId(d?.disputed_payment?.payment_id)))
      return hold('DISPUTE_SCOPE_OR_RESPONSE_UNVERIFIED');
    if(rows.some(d=>paymentIds.includes(d.disputed_payment.payment_id)))return hold('DISPUTE_REVIEW_REQUIRED');
    const next=result.cursor;
    if(next==null||next===''){exhausted=true;break;}
    if(typeof next!=='string'||next.length>2048||seen.has(next))return hold('DISPUTE_PAGINATION_UNVERIFIED');
    seen.add(next);cursor=next;
   }
   if(!exhausted)return hold('DISPUTE_PAGINATION_LIMIT');
  }catch{return hold('SQUARE_PROVIDER_READBACK_UNAVAILABLE');}
  const netCapturedCents=grossCapturedCents-refundCents;
  const base={readOnly:true,orderCoverageComplete:true,settled:false,grossCapturedCents,refundCents,netCapturedCents};
  if(grossCapturedCents!==expectedCents||refundCents!==0||netCapturedCents!==expectedCents)
    return {status:'REVIEW_REQUIRED',reason:'ORDER_BALANCE_NOT_FULLY_CAPTURED',...base};
  const payload={
   schema:'SBC_SQUARE_ORDER_CAPTURE_EVIDENCE_V1',tenantId,orderId,providerOrderId,locationId,
   currency,expectedCents,grossCapturedCents,refundCents,netCapturedCents,
   paymentIds:[...paymentIds].sort(),observedAt:new Date(now()).toISOString(),
   settled:false,coverage:'ALL_ORDER_TENDERS'
  };
  return {status:'VERIFIED',reason:'ALL_ORDER_TENDERS_READ_BACK_AND_FULL_BALANCE_CAPTURED',...base,evidence:{payload,signature:sign(payload)}};
 }

 function verify(evidence,expected={}){
  const p=evidence?.payload;
  if(!p||p.schema!=='SBC_SQUARE_ORDER_CAPTURE_EVIDENCE_V1'||typeof evidence.signature!=='string')return {valid:false,reason:'EVIDENCE_SHAPE_INVALID'};
  const expectedSignature=sign(p);
  const a=Buffer.from(evidence.signature,'hex'),b=Buffer.from(expectedSignature,'hex');
  if(a.length!==b.length||!a.length||!crypto.timingSafeEqual(a,b))return {valid:false,reason:'EVIDENCE_SIGNATURE_INVALID'};
  const observed=Date.parse(p.observedAt),age=now()-observed;
  if(!Number.isFinite(observed)||age<0||age>maxAgeMs)return {valid:false,reason:'EVIDENCE_EXPIRED_OR_CLOCK_INVALID'};
  const matches=['tenantId','orderId','providerOrderId','locationId','currency','expectedCents'];
  if(matches.some(k=>expected[k]===undefined))return {valid:false,reason:'EXPECTED_SCOPE_REQUIRED'};
  if(matches.some(k=>expected[k]!==p[k]))return {valid:false,reason:'EVIDENCE_SCOPE_MISMATCH'};
  if(!Number.isSafeInteger(p.tenantId)||p.tenantId<1||!validId(p.orderId)||!validId(p.providerOrderId)||
    !validId(p.locationId)||p.currency!=='USD'||!cents(p.expectedCents)||p.expectedCents<=0||
    p.grossCapturedCents!==p.expectedCents||p.refundCents!==0||p.netCapturedCents!==p.expectedCents||
    p.settled!==false||p.coverage!=='ALL_ORDER_TENDERS'||!Array.isArray(p.paymentIds)||!p.paymentIds.length||
    p.paymentIds.some(id=>!validId(id))||new Set(p.paymentIds).size!==p.paymentIds.length)
    return {valid:false,reason:'EVIDENCE_CLAIMS_INVALID'};
  return {valid:true,reason:'SIGNED_ORDER_CAPTURE_EVIDENCE_VALID',claims:p};
 }
 return {reconcile,verify};
}

module.exports={createSquareOrderEvidenceAuthority};
