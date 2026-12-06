'use strict';
const competitors=Object.freeze(['godaddy.com','vistaprint.com','wix.com','squarespace.com','shopify.com','hubspot.com','gohighlevel.com','namecheap.com','webflow.com','hostinger.com']);
const kinds=new Set(['backlink','citation','press','partnership','mention','competitor']);
const statuses=new Set(['opportunity','contacted','verified','lost']);
const sbcDomains=new Set(['sbcmia.com','sbcwebsites.com']);
function cleanUrl(value,target=false){
 const u=new URL(String(value||''));
 if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('Use a public HTTPS URL without credentials or a custom port');
 if(target&&!sbcDomains.has(u.hostname)&&!u.hostname.endsWith('.sbcmia.com')&&!u.hostname.endsWith('.sbcwebsites.com'))throw Error('Target must be an SBC website');
 if(!u.hostname.includes('.')||u.hostname.endsWith('.local')||u.hostname==='localhost')throw Error('Public domain required');
 u.hash='';return u.href;
}
function scopeKey(me){const id=String(me?.id??''),tenant=String(me?.tenantId??'');if(me?.role!=='owner'||! /^[A-Za-z0-9_.-]{1,80}$/.test(id)||id==='0'||! /^[1-9]\d*$/.test(tenant)||!Number.isSafeInteger(Number(tenant)))return null;return tenant+':'+id;}
function normalizeRecord(raw){
 const kind=String(raw?.kind||''),status=String(raw?.status||'');
 if(!kinds.has(kind)||!statuses.has(status))throw Error('Invalid record kind or status');
 const source=cleanUrl(raw.source),target=cleanUrl(raw.target,kind!=='competitor');
 const observedAt=String(raw.observedAt||''),evidence=String(raw.evidence||'').trim().slice(0,1000);
 if(observedAt&&(!/^\d{4}-\d{2}-\d{2}$/.test(observedAt)||!Number.isFinite(Date.parse(observedAt))||new Date(observedAt).toISOString().slice(0,10)!==observedAt))throw Error('Invalid observed date');
 if((status==='verified'||status==='lost')&&(!observedAt||!evidence))throw Error('Verified or lost records require dated evidence');
 return {key:JSON.stringify([kind,source,target]),kind,source,target,status,observedAt,evidence};
}
function upsert(records,raw){const entry=normalizeRecord(raw);return [...records.filter(r=>r.key!==entry.key),entry];}
function summarize(records){return {verifiedBacklinks:records.filter(r=>r.kind==='backlink'&&r.status==='verified').length,verifiedCitations:records.filter(r=>r.kind==='citation'&&r.status==='verified').length,verifiedPress:records.filter(r=>r.kind==='press'&&r.status==='verified').length,verifiedPartnerships:records.filter(r=>r.kind==='partnership'&&r.status==='verified').length,verifiedMentions:records.filter(r=>r.kind==='mention'&&r.status==='verified').length,opportunities:records.filter(r=>r.status==='opportunity').length,contacted:records.filter(r=>r.status==='contacted').length,lost:records.filter(r=>r.status==='lost').length};}
if(typeof module!=='undefined'&&module.exports)module.exports={normalizeRecord,summarize,upsert,scopeKey,competitors};
