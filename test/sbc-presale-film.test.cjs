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
test('mirrored appointment scripts match and film uses the owner-approved canonical public landing page',()=>{
 assert.equal(fs.readFileSync(require.resolve('../public/sbc-appointment-workflow-v1.js'),'utf8'),fs.readFileSync(require.resolve('../browser_public/sbc-appointment-workflow-v1.js'),'utf8'));
 assert.equal(mod.PRESALE_FILM.approved,true);
 assert.equal(mod.PRESALE_FILM.url,'https://sbcmia.com/sales/website-introduction/');
 assert.match(mod.presaleFilmMessage({film:mod.PRESALE_FILM,appointment:appt,customer,me:{role:'owner',active:true},data:{}}),/website-introduction/);
});

test('commercial is available from owner Sales and Growth and AM Sales Resources and Call Center',()=>{
 const url='https://sbcmia.com/sales/website-introduction/';
 for(const dir of ['public','browser_public']){
  const owner=fs.readFileSync(dir+'/index.html','utf8');
  const am=fs.readFileSync(dir+'/sbc-account-manager-v1.html','utf8');
  for(const [html,start,end] of [[owner,'id="sbcNavSales"','id="sbcNavGrowth"'],[owner,'id="sbcNavGrowth"','id="sbcNavOperations"'],[am,'id="view-calls"','id="view-sales"'],[am,'id="sbcAmSalesFilm"','id="sbcPolicyGuide"']]){
   const section=html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
   assert.ok(section.includes(url));assert.ok(section.includes('target="_blank" rel="noopener noreferrer"'));
  }
 }
});
