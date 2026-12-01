'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const mod=require('../public/sbc-appointment-workflow-v1.js');
const film={approved:true,url:'https://sbcmia.com/sales/website-introduction'};
const appt={id:'a',customerId:'12',status:'Scheduled'};
const customer={id:'12',businessName:'Example Shop'};
test('approved film copy requires matching scheduled appointment and authorized active session',()=>{
 const input={film,appointment:appt,customer,me:{role:'account_manager',active:true},data:{}};
 assert.match(mod.presaleFilmMessage(input),/https:\/\/sbcmia\.com\/sales\/website-introduction/);
 for(const patch of [{film:{...film,approved:false}},{film:{...film,url:'https://sbcmia.com.evil.example/x'}},{film:{...film,url:'https://sbcmia.com/sales/a?customer=12'}},{film:{...film,url:'https://sbcmia.com/'}},{appointment:{...appt,status:'Cancelled'}},{customer:{id:'123'}},{me:{role:'lead_researcher',active:true}},{me:{role:'owner',active:false}},{data:{readOnly:true}}]){
  assert.equal(mod.presaleFilmMessage({...input,...patch}),'');
 }
});
test('film copy never embeds customer identifiers or a fake preview claim',()=>{
 const msg=mod.presaleFilmMessage({film,appointment:appt,customer,me:{role:'owner',active:true},data:{}});
 assert.doesNotMatch(msg,/Example Shop|customerId|built you/);
});
test('mirrored appointment scripts match and film stays disabled until approved asset exists',()=>{
 assert.equal(fs.readFileSync(require.resolve('../public/sbc-appointment-workflow-v1.js'),'utf8'),fs.readFileSync(require.resolve('../browser_public/sbc-appointment-workflow-v1.js'),'utf8'));
 assert.equal(mod.presaleFilmMessage({film:mod.PRESALE_FILM,appointment:appt,customer,me:{role:'owner',active:true},data:{}}),'');
});
