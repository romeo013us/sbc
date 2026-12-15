'use strict';
// Shared by researcher self-service and owner reporting. Accept both CRM objects and SQL rows.
function isSbcSyntheticTestRecord(c){
 if(!c||typeof c!=='object')return false;
 if(c.sbcTest===true||c.testMode===true||c.testPayment?.realCharge===false)return true;
 const n=String(c.businessName||c.business_name||c.companyName||c.name||'').trim().toLowerCase(),src=String(c.source||'').toLowerCase(),email=String(c.email||'').trim().toLowerCase(),notes=String(c.notes||'').toLowerCase();
 return n==='sbc system test — do not service'||n==='sbc system test - do not service'||/sbc system test|sbc full-cycle test|v47 full-cycle test|do not service/.test(src+' '+notes)||/@example\.invalid$/.test(email);
}
module.exports=isSbcSyntheticTestRecord;
