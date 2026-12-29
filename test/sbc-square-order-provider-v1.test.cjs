'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createSquareOrderProvider}=require('../enterprise/sbc-square-order-provider-v1.cjs');

test('provider reads Square order, payment and refund through GET-only adapter paths',async()=>{
 const calls=[];
 const api=async(path)=>{calls.push(path);
  if(path==='/v2/orders/sq-order-1')return {order:{id:'sq-order-1'}};
  if(path==='/v2/payments/pay-1')return {payment:{id:'pay-1'}};
  if(path==='/v2/refunds/ref-1')return {refund:{id:'ref-1'}};
  if(path.startsWith('/v2/disputes?'))return {disputes:[],cursor:null};
  throw Error('unexpected path');
 };
 const p=createSquareOrderProvider({squareApi:api,locationId:'loc-1'});
 assert.equal((await p.fetchOrder('sq-order-1')).id,'sq-order-1');
 assert.equal((await p.fetchPayment('pay-1')).id,'pay-1');
 assert.equal((await p.fetchRefund('ref-1')).id,'ref-1');
 assert.deepEqual(await p.fetchDisputes(),{disputes:[],cursor:null});
 assert.equal(calls.length,4);assert.ok(calls.every(x=>x.startsWith('/v2/')));
 assert.ok(calls[3].includes('location_id=loc-1'));
});
test('dispute pagination cursor and location remain adapter-controlled',async()=>{
 const calls=[];const p=createSquareOrderProvider({locationId:'loc-1',squareApi:async path=>{calls.push(path);return {disputes:[],cursor:null};}});
 await p.fetchDisputes('cursor-1');
 assert.ok(calls[0].includes('location_id=loc-1'));assert.ok(calls[0].includes('cursor=cursor-1'));
});
test('invalid identifiers, cursors, missing provider and malformed responses fail closed',async()=>{
 assert.throws(()=>createSquareOrderProvider({locationId:'loc-1'}),/CONFIGURATION_REQUIRED/);
 const p=createSquareOrderProvider({locationId:'loc-1',squareApi:async()=>({})});
 await assert.rejects(()=>p.fetchOrder('bad id'),/ORDER_ID_INVALID/);
 await assert.rejects(()=>p.fetchPayment(''),/PAYMENT_ID_INVALID/);
 await assert.rejects(()=>p.fetchRefund('bad/id'),/REFUND_ID_INVALID/);
 await assert.rejects(()=>p.fetchDisputes('x'.repeat(2049)),/CURSOR_INVALID/);
 await assert.rejects(()=>p.fetchOrder('sq-order-1'),/ORDER_RESPONSE_MISSING/);
 const bad=createSquareOrderProvider({locationId:'loc-1',squareApi:async()=>({errors:[{detail:'unauthorized'}]})});
 await assert.rejects(()=>bad.fetchPayment('pay-1'),/RESPONSE_INVALID/);
});
