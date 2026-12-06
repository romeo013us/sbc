'use strict';
const {quoteCart}=require('../enterprise/super-sbc-growth.cjs');
const {offer}=require('../enterprise/sbc-website-checkout-offers.cjs');
const publicIds=['quickstart','starter','website-custom'];
const fixedUnits=new Set(['project','page','form','setup','transfer','platform','package','set','each','10 products','product','session','hour','month','year']);
function createPreviewHandler({catalog,enabled,requireTenant}){
 return (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(enabled()!==true)return res.status(404).json({ok:false,code:'CART_PREVIEW_DISABLED'});
  try{const t=requireTenant(req);if(!Number.isSafeInteger(Number(t))||Number(t)<1)throw Error('tenant');}catch{return res.status(403).json({ok:false,code:'TENANT_REQUIRED'});}
  const body=req.body;
  if(!body||Object.keys(body).some(k=>k!=='items')||!Array.isArray(body.items))return res.status(422).json({ok:false,code:'INVALID_CART'});
  let source;
  try{source=catalog();if(!source||!Array.isArray(source.services))throw Error('catalog');}catch{return res.status(503).json({ok:false,code:'CATALOG_UNAVAILABLE'});}
  try{
   const products=publicIds.map(id=>{const p=offer(id);return {id:p.id,name:p.name,priceCents:Math.round(p.price*100),billing:'once'};});
   for(const p of source.services){
    if(!p||p.testOnly===true||p.active===false||publicIds.includes(p.id)||!fixedUnits.has(p.unit))continue;
    const priceCents=Math.round(Number(p.price)*100);
    if(!Number.isSafeInteger(priceCents)||priceCents<1)continue;
    products.push({id:p.id,name:p.name,priceCents,billing:p.unit==='month'?'monthly':p.unit==='year'?'annual':'once'});
   }
   const q=quoteCart(body.items,products);
   const bundles=q.items.filter(x=>publicIds.includes(x.id));
   if(bundles.length>1||bundles.some(x=>x.qty!==1))throw Error('multiple packages');
   return res.json({ok:true,quote:q,requiresOwnerReview:true,pricingSource:'Published website offers and internal service catalog',warnings:['Draft estimate only. Confirm overlapping package entitlements and add-on scope.','Recurring charges require a separate verified subscription or renewal flow.','Tax, shipping and final supplier costs have not been calculated.']});
  }catch{return res.status(422).json({ok:false,code:'INVALID_OR_UNAVAILABLE_CART_ITEM'});}
 };
}
module.exports={createPreviewHandler};
