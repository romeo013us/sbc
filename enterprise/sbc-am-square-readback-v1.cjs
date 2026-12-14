'use strict';
const {createHash}=require('node:crypto');
const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v);
const cents=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000000000;
const money=m=>m?.currency==='USD'&&cents(m.amount)?m.amount:null;
const digest=v=>createHash('sha256').update(v).digest('hex');
async function audit(input={},cfg={},transport=globalThis.fetch){
 const base={readOnly:true,commissionAuthorized:false,paymentInitiated:false,settlementCents:null,orderCoverageComplete:false,netPaymentCents:null,creditStatus:'UNVERIFIED'};
 const hold=reason=>({...base,status:'HOLD',reason});
 if(cfg.enabled!==true||!Number.isSafeInteger(input.tenantId)||input.tenantId<1||input.tenantId!==cfg.tenantId||!valid(cfg.locationId)||typeof cfg.token!=='string'||!cfg.token.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(cfg.apiVersion||'')||![input.orderId,input.providerOrderId,input.paymentId].every(valid)||!cents(input.expectedCents)||input.expectedCents===0)return hold('SQUARE_READBACK_SCOPE_OR_CONFIGURATION_REQUIRED');
 const deadline=Date.now()+20000;
 async function get(path){
  const left=deadline-Date.now();if(left<=0)throw Error('TIME_LIMIT');
  const r=await transport('https://connect.squareup.com'+path,{method:'GET',redirect:'error',cache:'no-store',credentials:'omit',headers:{Authorization:'Bearer '+cfg.token,'Square-Version':cfg.apiVersion},signal:AbortSignal.timeout(Math.min(5000,left))});
  if(!r?.ok)throw Error('PROVIDER_UNAVAILABLE');
  const j=await r.json();if(!j||typeof j!=='object'||j.errors?.length)throw Error('PROVIDER_RESPONSE_INVALID');return j;
 }
 try{
  const p=(await get('/v2/payments/'+encodeURIComponent(input.paymentId))).payment;
  if(!p||p.id!==input.paymentId||p.order_id!==input.providerOrderId||p.location_id!==cfg.locationId||p.source_type!=='CARD'||p.status!=='COMPLETED')return hold('PAYMENT_IDENTITY_OR_STATUS_UNVERIFIED');
  const gross=money(p.amount_money),total=money(p.total_money);
  if(gross===null||gross===0||gross!==total||gross>input.expectedCents)return hold('PAYMENT_AMOUNT_OR_TIP_CONFLICT');
  const ids=p.refund_ids??[];
  if(!Array.isArray(ids)||ids.length>25||new Set(ids).size!==ids.length||!ids.every(valid))return hold('REFUND_COVERAGE_UNVERIFIED');
  const reported=p.refunded_money==null?0:money(p.refunded_money);
  if(reported===null||reported>gross)return hold('REFUND_TOTAL_INVALID');
  let refund=0;
  for(const id of ids){
   const x=(await get('/v2/refunds/'+encodeURIComponent(id))).refund;
   if(!x||x.id!==id||x.payment_id!==p.id||x.location_id!==cfg.locationId||!['COMPLETED','REJECTED','FAILED'].includes(x.status)||money(x.amount_money)===null)return hold('REFUND_STATUS_OR_SCOPE_UNVERIFIED');
   if(x.status==='COMPLETED')refund+=money(x.amount_money);
  }
  if(refund!==reported||refund>gross)return hold('REFUND_TOTAL_MISMATCH');
  let cursor='';const seen=new Set();
  for(let page=0;page<20;page++){
   const q=new URLSearchParams({location_id:cfg.locationId});if(cursor)q.set('cursor',cursor);
   const d=await get('/v2/disputes?'+q.toString());
   const rows=d.disputes??[];
   if(!Array.isArray(rows)||rows.some(x=>x.location_id!==cfg.locationId||!valid(x.disputed_payment?.payment_id)))return hold('DISPUTE_SCOPE_UNVERIFIED');
   if(rows.some(x=>x.disputed_payment.payment_id===p.id))return hold('DISPUTE_REVIEW_REQUIRED');
   if(d.cursor==null||d.cursor===''){cursor='';break;}
   if(typeof d.cursor!=='string'||d.cursor.length>2048||seen.has(d.cursor))return hold('DISPUTE_PAGINATION_UNVERIFIED');
   cursor=d.cursor;seen.add(cursor);
  }
  if(cursor)return hold('DISPUTE_PAGINATION_LIMIT');
  const credit=input.credit;
  const creditStatus=credit==null?'NOT_RECORDED':credit.paymentHash===digest(p.id)&&credit.grossCents===gross&&credit.refundCents===refund?'MATCH':'MISMATCH';
  return {...base,status:gross===input.expectedCents&&creditStatus!=='MISMATCH'?'MATCHED_PAYMENT':'REVIEW_REQUIRED',grossPaymentCents:gross,refundCents:refund,netPaymentCents:gross-refund,creditStatus,observedAt:new Date().toISOString(),scope:'ONE_RECORDED_CARD_PAYMENT_ONLY'};
 }catch{return hold('SQUARE_READBACK_UNAVAILABLE');}
}
module.exports={audit};
