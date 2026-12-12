'use strict';
// Exact public SBCMIA V4.4 offers. These do not reprice the older internal catalog.
// Square/economic preflights still apply, including owner-verified product costs.
const OFFERS=Object.freeze({
 starter:Object.freeze({id:'starter',name:'Business Starter',price:199,category:'Package',journeyPackage:'starter',serviceSlug:'website-design',features:['One responsive website page','Confirmed business details, services and contact section','Domain and hosting subject to written first-year terms','SSL available as a separately priced add-on']}),
 'website-custom':Object.freeze({id:'website-custom',name:'Business Custom',price:499,category:'Package',journeyPackage:'custom',serviceSlug:'website-design',features:['Multiple responsive website pages','Editable delivered source','100 matching business cards','SSL available as a separately priced add-on']}),
 quickstart:Object.freeze({id:'quickstart',name:'Business Visibility',price:99,category:'Package',journeyPackage:'visibility',serviceSlug:'google-business-visibility',features:['Google Business Profile setup or cleanup','Up to two social profiles','100 standard business cards per agreed scope','No website included']})
});
function offer(id){return Object.hasOwn(OFFERS,id)?OFFERS[id]:null}
function amountMatches(item,expected){return !!item&&Number.isSafeInteger(expected)&&expected===Math.round(item.price*100)}
// Presentation projection of currently published SBCMIA package terms.
// Only the three signed checkout offers above are payable through this module.
// Quote-only entries cannot acquire checkout authorization from display metadata.
function publishedPriceBook(){
 const review=(id,slug,description)=>{
  const p=offer(id);
  return {id:p.id,name:p.name,price:p.price,description,features:[...p.features],
   action:'review',url:'https://sbcmia.com/checkout.php?package='+slug};
 };
 const quote=(id,name,price,description,features)=>({id,name,price,description,features,
  action:'quote',url:'https://sbcmia.com/contact.php?package='+encodeURIComponent(name)});
 return [
  review('starter','starter','An approachable first website for a growing business.'),
  review('website-custom','custom','A coordinated multi-page website with room to tell your story.'),
  quote('website-advanced','Business Advanced',799,'Premium multi-page presentation with richer page design.',
   ['Responsive multi-page website and stronger visual customization','SSL included in the agreed hosting scope','Accessibility and technical SEO basics','Exact deliverables confirmed before payment']),
  quote('website-growth','Business Growth',999,'A more expansive presence tailored to business growth.',
   ['Premium multi-page site and custom launch brief','SSL included in the agreed hosting scope','Conversion-ready contact routes where a real backend is available','Exact pages, features and service terms confirmed in writing']),
  review('quickstart','visibility','Google and business-branding help without a website.'),
  quote('custom-platform','Custom Business Platform',null,'For business systems, integrations, unusual workflows, or work beyond a website tier.',
   ['Needs assessment and scope','Implementation quote before authorization','Separate ongoing-provider and integration costs disclosed','No unsupported features or implied guarantees'])
 ];
}
module.exports={offer,amountMatches,publishedPriceBook};
