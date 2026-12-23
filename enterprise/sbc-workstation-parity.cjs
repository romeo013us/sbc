'use strict';
// Read-only diagnostic; cached contact data is evidence, never dialing authority.
function phone(value){let s=String(value??'').trim().replace(/[().\s-]/g,'');if(/^\d{10}$/.test(s))s='+1'+s;else if(/^1\d{10}$/.test(s))s='+'+s;return /^\+[1-9]\d{7,14}$/.test(s)?s:'';}
module.exports=function audit({rows,customers,tenantId,managerId}){
 const tid=Number(tenantId),uid=String(managerId||'');
 if(!Number.isSafeInteger(tid)||tid<1||!uid||!Array.isArray(rows)||!Array.isArray(customers)||rows.length>5000||new Set(rows.map(r=>String(r.id))).size!==rows.length||rows.some(r=>!r.id||Number(r.tenant_id)!==tid||String(r.assigned_to)!==uid))throw Error('PARITY_SCOPE');
 const index=new Map();for(const c of customers){if(!c||!c.id||Number(c.tenantId??c.tenant_id)!==tid||(c.tenantId!=null&&c.tenant_id!=null&&Number(c.tenantId)!==Number(c.tenant_id)))continue;const id=String(c.id);index.set(id,index.has(id)?null:c);}
 const counts={},accounts=rows.map(r=>{const id=String(r.id),c=index.get(id),raw=String(r.phone??'').trim(),cached=String(c?.phone??'').trim(),a=phone(raw),b=phone(cached);let status;
 if(!index.has(id))status='CACHE_UNAVAILABLE';else if(!c)status='CACHE_AMBIGUOUS';else if(String(c.assignedTo??c.assigned_to??'')!==uid)status='ASSIGNMENT_MISMATCH';else if(raw&&!a)status='SQL_PHONE_INVALID';else if(cached&&!b)status='CACHE_PHONE_INVALID';else if(!a&&!b)status='BOTH_EMPTY';else if(!a)status='SQL_PHONE_MISSING';else if(!b)status='CACHE_PHONE_MISSING';else status=a===b?'MATCH':'PHONE_CONFLICT';
 counts[status]=(counts[status]||0)+1;return {id,status};});
 const phoneFieldsMissingOrInvalid=rows.filter(r=>!phone(r.phone)).length;
 const allPhonesUnavailable=rows.length>0&&phoneFieldsMissingOrInvalid===rows.length;
 const ownerReviewCount=allPhonesUnavailable?rows.length:accounts.filter(a=>!['MATCH','BOTH_EMPTY'].includes(a.status)).length;
 const researchCandidates=allPhonesUnavailable?0:(counts.BOTH_EMPTY||0);
 const health={status:!rows.length?'COVERAGE_UNVERIFIED':ownerReviewCount||rows.length===5000?'OWNER_RECONCILIATION_REQUIRED':researchCandidates?'CONTACT_REVIEW_REQUIRED':'PHONE_FIELDS_ALIGNED',allPhonesUnavailable,phoneFieldsMissingOrInvalid,ownerReviewCount,researchCandidates};
 return {readOnly:true,callingAuthorized:false,managerId:uid,total:accounts.length,counts,accounts,health,scope:'SQL_ASSIGNED_ACCOUNTS_VS_TENANT_CACHE',potentiallyTruncated:rows.length===500};
};
