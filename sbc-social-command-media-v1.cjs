'use strict';
// Trusted server-owned evidence catalog only. Never accept approval from an HTTP request.
function eligible(a,now){
 if(!a||typeof a.id!=='string'||!a.id||!a.approved||a.approved!==true||a.officeBox!==true||a.public!==true||a.privateData!==false||a.contentType!=='image/jpeg'||!Number.isSafeInteger(a.bytes)||a.bytes<=0||a.bytes>8000000||!Number.isSafeInteger(a.width)||!Number.isSafeInteger(a.height)||a.height<=0||a.width/a.height<0.8||a.width/a.height>1.91||!/^[a-f0-9]{64}$/.test(a.sha256)||!Number.isFinite(a.verifiedAt)||now<a.verifiedAt||now-a.verifiedAt>86400000)return false;
 try{const u=new URL(a.url);return u.origin==='https://sbcmia.com'&&!u.username&&!u.password&&!u.search&&!u.hash&&/\.jpe?g$/i.test(u.pathname)&&!/sbc_(website|branding|visibility|officebox)_/i.test(u.pathname);}catch{return false;}
}
function selectMedia({assets=[],now,historyComplete=false,usage=[],continuityApproved=false}={}){
 if(!Number.isFinite(now)||historyComplete!==true||!Array.isArray(assets)||!Array.isArray(usage))return null;
 const last=new Map();for(const r of usage){if(typeof r?.sha256!=='string'||!Number.isFinite(r.usedAt)||r.usedAt>now)return null;last.set(r.sha256,Math.max(last.get(r.sha256)??-Infinity,r.usedAt));}
 const candidates=assets.filter(a=>eligible(a,now)).sort((a,b)=>(last.get(a.sha256)??-Infinity)-(last.get(b.sha256)??-Infinity)||a.id.localeCompare(b.id));
 const chosen=candidates.find(a=>!last.has(a.sha256)||now-last.get(a.sha256)>=14*86400000)||(continuityApproved===true?candidates[0]:null);
 return chosen?{id:chosen.id,url:chosen.url,sha256:chosen.sha256,approved:true,officeBox:true,eligibilityVerified:true,continuityFallback:last.has(chosen.sha256)&&now-last.get(chosen.sha256)<14*86400000}:null;
}
module.exports={selectMedia};
