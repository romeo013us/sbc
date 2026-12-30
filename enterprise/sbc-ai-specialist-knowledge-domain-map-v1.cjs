'use strict';

const GODADDY_DOMAINS=Object.freeze([
 'vendor-godaddy-hosting',
 'vendor-godaddy-wordpress',
 'vendor-godaddy-domains',
 'vendor-godaddy-email'
]);
const VENDOR_DOMAINS=Object.freeze([
 ...GODADDY_DOMAINS,
 'vendor-vistaprint-print'
]);
const SPECIALIST_KNOWLEDGE_DOMAIN_MAP=Object.freeze({
 sbc_catalog:'sbc-offers',
 approved_catalog:'sbc-offers',
 canonical_catalog:'sbc-offers',
 godaddy_docs:GODADDY_DOMAINS,
 vistaprint_docs:'vendor-vistaprint-print',
 official_vendor_docs:VENDOR_DOMAINS
});
module.exports=Object.freeze({SPECIALIST_KNOWLEDGE_DOMAIN_MAP});
