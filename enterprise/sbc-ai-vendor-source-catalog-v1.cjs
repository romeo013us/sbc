'use strict';

const VERIFIED_AT_DEFAULT='2026-12-27T12:00:00.000Z';

const SOURCES=Object.freeze([
 {id:'godaddy-help-center',vendor:'GoDaddy',sourceType:'official_vendor_documentation',url:'https://www.godaddy.com/en/help',topics:['domains','Microsoft 365','SSL','cPanel hosting','Managed WordPress','VPS','reseller programs'],reviewIntervalDays:14,pricingVolatile:true},
 {id:'godaddy-web-hosting',vendor:'GoDaddy',sourceType:'official_vendor_product_page',url:'https://www.godaddy.com/hosting/web-hosting',topics:['shared hosting','cPanel','Node.js','hosting plans','renewals','resource limits'],reviewIntervalDays:7,pricingVolatile:true},
 {id:'godaddy-managed-wordpress-setup',vendor:'GoDaddy',sourceType:'official_vendor_documentation',url:'https://www.godaddy.com/help/set-up-my-managed-hosting-for-wordpress-site-40918',topics:['Managed WordPress','migration','SSL','setup'],reviewIntervalDays:14,pricingVolatile:true},
 {id:'godaddy-hosting-account-types',vendor:'GoDaddy',sourceType:'official_vendor_documentation',url:'https://www.godaddy.com/help/what-type-of-hosting-account-do-i-have-6971',topics:['cPanel','Managed WordPress','Web Hosting Plus','Plesk','plan identification'],reviewIntervalDays:14,pricingVolatile:false},
 {id:'godaddy-dns-management',vendor:'GoDaddy',sourceType:'official_vendor_documentation',url:'https://www.godaddy.com/help/manage-dns-records-680',topics:['DNS','A records','CNAME','MX','TXT','nameservers'],reviewIntervalDays:14,pricingVolatile:false},
 {id:'godaddy-microsoft365-mail-dns',vendor:'GoDaddy',sourceType:'official_vendor_documentation',url:'https://www.godaddy.com/help/set-mail-destination-for-my-domain-in-another-godaddy-account-9199',topics:['Microsoft 365','email DNS','MX','TXT','CNAME','domain verification'],reviewIntervalDays:14,pricingVolatile:false},
 {id:'vistaprint-marketing-materials',vendor:'VistaPrint',sourceType:'official_vendor_product_catalog',url:'https://www.vistaprint.com/marketing-materials',topics:['postcards','flyers','brochures','menus','booklets','rack cards'],reviewIntervalDays:14,pricingVolatile:true},
 {id:'vistaprint-flyers',vendor:'VistaPrint',sourceType:'official_vendor_product_page',url:'https://www.vistaprint.com/marketing-materials/flyers',topics:['flyer sizes','paper stock','quantity','two-sided printing','shipping'],reviewIntervalDays:3,pricingVolatile:true},
 {id:'vistaprint-business-cards',vendor:'VistaPrint',sourceType:'official_vendor_product_page',url:'https://www.vistaprint.com/business-cards/standard',topics:['business cards','size','paper stock','quantity','finishes','double-sided printing'],reviewIntervalDays:3,pricingVolatile:true}
]);

function getVendorSourceCatalog(){
 return SOURCES.map(source=>Object.freeze({...source,topics:Object.freeze([...source.topics])}));
}

function createVendorKnowledgeFacts({verifiedAt=VERIFIED_AT_DEFAULT}={}){
 const records=[
  {
   id:'godaddy-hosting-account-types-v1',domain:'vendor-godaddy-hosting',claimKey:'godaddy-hosting-product-types',
   content:'GoDaddy documents distinct hosting products including Web Hosting (cPanel), Managed Hosting for WordPress, Web Hosting Plus, and Windows Hosting (Plesk). Confirm the customer\'s exact plan in their account before giving plan-specific instructions.',
   source:'https://www.godaddy.com/help/what-type-of-hosting-account-do-i-have-6971',owner:'GoDaddy',reviewIntervalDays:14
  },
  {
   id:'godaddy-web-hosting-node-v1',domain:'vendor-godaddy-hosting',claimKey:'godaddy-web-hosting-nodejs',
   content:'GoDaddy currently advertises Node.js application hosting on its Web Hosting product page and describes support for Node.js 22. Verify the customer\'s actual plan, runtime availability, resource limits, and current product terms before promising compatibility.',
   source:'https://www.godaddy.com/hosting/web-hosting',owner:'GoDaddy',reviewIntervalDays:7
  },
  {
   id:'godaddy-managed-wordpress-v1',domain:'vendor-godaddy-wordpress',claimKey:'godaddy-managed-wordpress-features',
   content:'GoDaddy documentation describes Managed Hosting for WordPress setup, site migration options, and an integrated SSL certificate. Confirm the specific plan and current account configuration before representing included features.',
   source:'https://www.godaddy.com/help/set-up-my-managed-hosting-for-wordpress-site-40918',owner:'GoDaddy',reviewIntervalDays:14
  },
  {
   id:'godaddy-dns-management-v1',domain:'vendor-godaddy-domains',claimKey:'godaddy-dns-management',
   content:'GoDaddy documents DNS management based on the domain\'s nameserver configuration. When a domain is not using GoDaddy nameservers, DNS changes generally must be made with the provider operating the active DNS zone. Verify nameservers before advising where to edit records.',
   source:'https://www.godaddy.com/help/manage-dns-records-680',owner:'GoDaddy',reviewIntervalDays:14
  },
  {
   id:'godaddy-microsoft365-dns-v1',domain:'vendor-godaddy-email',claimKey:'godaddy-microsoft365-dns',
   content:'GoDaddy\'s Microsoft 365 documentation describes configuring TXT, CNAME and MX records when directing a domain to Microsoft 365. Record values must be taken from the customer\'s actual Email & Office dashboard; never guess or reuse generic values.',
   source:'https://www.godaddy.com/help/set-mail-destination-for-my-domain-in-another-godaddy-account-9199',owner:'GoDaddy',reviewIntervalDays:14
  },
  {
   id:'vistaprint-business-card-options-v1',domain:'vendor-vistaprint-print',claimKey:'vistaprint-business-card-options',
   content:'VistaPrint\'s standard business-card page describes standard 3.5 x 2 inch cards, matte/glossy/uncoated stock options, and optional upgrades such as double-sided printing, premium stocks and rounded corners. Verify the live product configuration, quantity, price and delivery before quoting.',
   source:'https://www.vistaprint.com/business-cards/standard',owner:'VistaPrint',reviewIntervalDays:3
  },
  {
   id:'vistaprint-product-categories-v1',domain:'vendor-vistaprint-print',claimKey:'vistaprint-marketing-material-categories',
   content:'VistaPrint\'s official marketing-material catalog lists product categories including postcards, flyers, brochures, menus, booklets, and rack cards. Product availability and specifications should be checked on the live product page.',
   source:'https://www.vistaprint.com/marketing-materials',owner:'VistaPrint',reviewIntervalDays:14
  },
  {
   id:'vistaprint-flyer-options-v1',domain:'vendor-vistaprint-print',claimKey:'vistaprint-flyer-spec-options',
   content:'VistaPrint\'s flyer page lists multiple sizes, glossy/matte/uncoated/recycled stock options, two-sided printing, and quantity choices. Exact availability, finishing, minimum quantities, delivery dates, and final pricing must be rechecked for each order.',
   source:'https://www.vistaprint.com/marketing-materials/flyers',owner:'VistaPrint',reviewIntervalDays:3
  }
 ];
 return records.map(record=>Object.freeze({
  ...record,sourceType:'official_vendor_documentation',verifiedAt,effectiveFrom:null,effectiveTo:null,
  confidence:0.95,status:'approved',version:1,
  sourceNote:'Public vendor reference only. Does not establish SBC account entitlement, reseller status, wholesale cost, partnership, or fulfillment authority.'
 }));
}

module.exports={getVendorSourceCatalog,createVendorKnowledgeFacts};
