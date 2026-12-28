'use strict';
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v);
function createSquareOrderProvider({squareApi,locationId}={}){
 if(typeof squareApi!=='function'||!validId(locationId))throw Error('SQUARE_ORDER_PROVIDER_CONFIGURATION_REQUIRED');
 async function read(path){
  const result=await squareApi(path);
  if(!result||typeof result!=='object'||Array.isArray(result)||Array.isArray(result.errors)&&result.errors.length)
   throw Error('SQUARE_PROVIDER_RESPONSE_INVALID');
  return result;
 }
 return Object.freeze({
  async fetchOrder(orderId){
   if(!validId(orderId))throw Error('SQUARE_ORDER_ID_INVALID');
   const result=await read('/v2/orders/'+encodeURIComponent(orderId));
   if(!result.order||typeof result.order!=='object')throw Error('SQUARE_ORDER_RESPONSE_MISSING');
   return result.order;
  },
  async fetchPayment(paymentId){
   if(!validId(paymentId))throw Error('SQUARE_PAYMENT_ID_INVALID');
   const result=await read('/v2/payments/'+encodeURIComponent(paymentId));
   if(!result.payment||typeof result.payment!=='object')throw Error('SQUARE_PAYMENT_RESPONSE_MISSING');
   return result.payment;
  },
  async fetchRefund(refundId){
   if(!validId(refundId))throw Error('SQUARE_REFUND_ID_INVALID');
   const result=await read('/v2/refunds/'+encodeURIComponent(refundId));
   if(!result.refund||typeof result.refund!=='object')throw Error('SQUARE_REFUND_RESPONSE_MISSING');
   return result.refund;
  },
  async fetchDisputes(cursor=''){
   if(cursor!==''&&(typeof cursor!=='string'||cursor.length>2048))throw Error('SQUARE_DISPUTE_CURSOR_INVALID');
   const query=new URLSearchParams({location_id:locationId});
   if(cursor)query.set('cursor',cursor);
   const result=await read('/v2/disputes?'+query.toString());
   if(!Array.isArray(result.disputes))throw Error('SQUARE_DISPUTE_RESPONSE_INVALID');
   return {disputes:result.disputes,cursor:result.cursor??null};
  }
 });
}
module.exports={createSquareOrderProvider};
