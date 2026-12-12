'use strict';
const offers={launch:'Our starter websites begin at $199.',repair:'We help businesses review, repair and rebuild websites.',grow:'We help businesses improve their existing websites.'};
const safe=s=>typeof s==='string'&&s.trim()&&!/[\r\n\u0000]/.test(s);
function buildDraft(lead,config){
  if(!safe(config?.tenantId)||lead?.tenantId!==config.tenantId)throw Error('Tenant mismatch');
  if(lead.verified!==true||lead.suppressed!==false||lead.priorContactCleared!==true||!safe(lead.source))throw Error('Lead not cleared');
  if(config.senderVerified!==true||config.from!=='info@sbcmia.com'||config.postalAddressVerified!==true||!safe(config.postalAddress)||/[?]/.test(config.postalAddress))throw Error('Sender not cleared');
  if(!safe(lead.name)||lead.name.length>120||lead.name.includes('?')||!safe(lead.email)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)||!Object.hasOwn(offers,lead.kind))throw Error('Invalid lead');
  if(!safe(lead.question)||lead.question.length>220||!lead.question.endsWith('?')||(lead.question.match(/\?/g)||[]).length!==1)throw Error('Invalid question');
  const body='Hi '+lead.name+' team,\n\nI’m Jonathan with Successful By Choice. '+offers[lead.kind]+'\n\n'+lead.question+'\n\nJonathan Jones | Successful By Choice LLC\nhttps://sbcmia.com\nCommercial offer | '+config.postalAddress+'\nIf this is not relevant, reply STOP and we will remove you from future outreach.';
  return {status:'draft',to:lead.email,from:config.from,subject:'Quick question for '+lead.name,body};
}
module.exports={buildDraft};
