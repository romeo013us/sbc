'use strict';
const {createHash}=require('node:crypto');
const DAY=86400000;
const complements=Object.freeze({website:['business_email','website_care','printing'],printing:['website','branding'],hosting:['website_care'],office_box:['business_email']});
function id(value,label){if(typeof value!=='string'||!value.trim())throw new TypeError(`${label} required`);return value;}
function date(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)throw new TypeError('invalid evidence date');return Date.parse(value);}
function buildLifecycleQueue(rows,{tenantId,asOf}={}){
 id(tenantId,'tenant');const now=date(asOf);if(!Array.isArray(rows))throw new TypeError('customer rows required');
 const seen=new Map(),queue=[];
 for(const r of rows){
  if(!r||r.tenantId!==tenantId)throw new Error('tenant mismatch');
  const customerId=id(r.customerId,'customer id'),ownerId=r.ownerId==null?null:id(r.ownerId,'owner id');
  if(!Array.isArray(r.products)||!Array.isArray(r.renewals))throw new TypeError('product and renewal evidence required');
  const products=[...new Set(r.products.map(x=>id(x,'product')))].sort();
  const renewals=r.renewals.map(x=>({id:id(x.id,'renewal id'),status:id(x.status,'renewal status'),dueAt:date(x.dueAt)})).sort((a,b)=>a.dueAt-b.dueAt||a.id.localeCompare(b.id));
  if(new Set(renewals.map(x=>x.id)).size!==renewals.length)throw new Error('duplicate renewal evidence');
  const deliveredAt=r.deliveredAt==null?null:date(r.deliveredAt);
  const signature=JSON.stringify([ownerId,r.status,r.marketingAllowed,r.doNotContact,r.openSupportIssue,products,renewals,deliveredAt]);
  if(seen.has(customerId)){if(seen.get(customerId)!==signature)throw new Error('conflicting duplicate customer');continue;}
  seen.set(customerId,signature);
  if(r.status!=='active')continue;
  const add=(type,priority,evidence,identity)=>queue.push({tenantId,customerId,ownerId,type,priority,evidence,internalReviewOnly:true,key:createHash('sha256').update(JSON.stringify([tenantId,customerId,type,identity])).digest('hex')});
  if(r.openSupportIssue===true){add('support_recovery',1,{openSupportIssue:true},'support');continue;}
  const renewal=renewals.find(x=>x.status==='active'&&x.dueAt<=now+30*DAY);
  if(renewal){add('renewal_review',2,{renewalId:renewal.id,dueAt:new Date(renewal.dueAt).toISOString()},[renewal.id,renewal.dueAt]);continue;}
  if(r.openSupportIssue!==false||r.doNotContact!==false||r.marketingAllowed!==true||deliveredAt===null||deliveredAt>now)continue;
  const candidates=[...new Set(products.flatMap(x=>Object.hasOwn(complements,x)?complements[x]:[]))].filter(x=>!products.includes(x)).sort();
  if(candidates.length)add('cross_sell_review',3,{ownedProducts:products,candidates},[products,candidates]);
 }
 return queue.sort((a,b)=>a.priority-b.priority||a.key.localeCompare(b.key));
}
module.exports={buildLifecycleQueue};
