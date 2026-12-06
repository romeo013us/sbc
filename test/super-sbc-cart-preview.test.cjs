'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createPreviewHandler}=require('../routes/super-sbc-cart-preview.cjs');
const catalog={services:[{id:'cards100',name:'Business Cards',price:40,unit:'set'},{id:'maintenance',name:'Maintenance',price:49,unit:'month'},{id:'domain',name:'Domain',price:25,unit:'year'},{id:'website',name:'Website',price:199,unit:'starting'},{id:'test',name:'Test',price:0.01,unit:'each',testOnly:true}]};
function invoke(body,overrides={}){
 const handler=createPreviewHandler({catalog:()=>catalog,enabled:()=>true,requireTenant:()=>1,...overrides});
 const res={statusCode:200,status(n){this.statusCode=n;return this},json(body){this.body=body;return this},setHeader(){}};
 handler({body},res);return res;
}
test('published website and fixed add-ons produce a draft with separate recurring amounts',()=>{
 const r=invoke({items:[{id:'starter',qty:1},{id:'cards100',qty:2},{id:'maintenance',qty:1},{id:'domain',qty:1}]});
 assert.equal(r.statusCode,200);assert.equal(r.body.quote.oneTimeCents,27900);assert.equal(r.body.quote.monthlyCents,4900);assert.equal(r.body.quote.annualCents,2500);assert.equal(r.body.quote.paymentCreated,false);
});
test('feature disabled or missing tenant denies preview',()=>{
 assert.equal(invoke({items:[]},{enabled:()=>false}).statusCode,404);
 assert.equal(invoke({items:[]},{requireTenant:()=>{throw Error('tenant')}}).statusCode,403);
});
test('rejects client price, customer-controlled tenant, test product and starting price',()=>{
 for(const body of [{items:[{id:'starter',qty:1,priceCents:1}]},{tenantId:2,items:[{id:'starter',qty:1}]},{items:[{id:'test',qty:1}]},{items:[{id:'website',qty:1}]}])assert.equal(invoke(body).statusCode,422);
});
test('rejects duplicate or multiple website packages and missing authoritative catalog',()=>{
 assert.equal(invoke({items:[{id:'starter',qty:1},{id:'website-custom',qty:1}]}).statusCode,422);
 assert.equal(invoke({items:[{id:'starter',qty:2}]}).statusCode,422);
 assert.equal(invoke({items:[{id:'starter',qty:1}]},{catalog:()=>null}).statusCode,503);
});
