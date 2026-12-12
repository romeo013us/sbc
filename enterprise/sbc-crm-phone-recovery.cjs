'use strict';
// Restore only a blank relational phone from owner-confirmed, matching current CRM evidence.
// This does not verify the phone, authorize contact, or modify suppression/call permissions.
const {createHash}=require('node:crypto');
const {transaction}=require('./sbc-automation-events.cjs');
const V=require('./sbc-call-command-live-v3.cjs');
const S=require('./v66137-sms-delivery-truth.cjs');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const scope=(r,t)=>r&&Number(r.tenantId??r.tenant_id)===t&&!(r.tenantId!=null&&r.tenant_id!=null&&Number(r.tenantId)!==Number(r.tenant_id));
const unique=(rows,id,t)=>{const matches=Array.isArray(rows)?rows.filter(x=>scope(x,t)&&String(x.id)===id):[];return matches.length===1?matches[0]:null;};
const active=u=>u&&u.active!==false&&(!u.expiresAt||Date.parse(u.expiresAt)>Date.now());
const normal=v=>{try{return S.destination(v)}catch{return ''}};
const status=v=>String(v||'').trim().toLowerCase();
const restricted=(r,c)=>V.isSuppressed(r,c)||V.isSuppressed(c,c)||S.isSuppressed(c)||c?._recoveryProjection||c?.isTestRecord===true||c?.test===true||c?.optedOut===true;
async function restore({pool,db,tenant,actor,body,canWrite}){
 const gate=()=>{if(!Number.isSafeInteger(tenant)||tenant<1||typeof canWrite!=='function'||canWrite()!==true)throw Error('AUTONOMY_WRITER_CLOSED');};
 gate();
 const owner=()=>{const u=unique(db?.users,String(actor?.id||''),tenant);if(!scope(actor,tenant)||actor?.role!=='owner'||!active(actor)||!active(u)||u.role!=='owner')throw Error('OWNER_REQUIRED');};
 owner();
 if(!body||Object.keys(body).some(k=>!['customerId','managerId','expectedPhone','evidence','requestId','approve'].includes(k))||!idPattern.test(body.customerId||'')||!idPattern.test(body.managerId||'')||!uuid.test(body.requestId||'')||body.approve!==true||typeof body.evidence!=='string'||body.evidence.trim().length<24||body.evidence.length>1200||typeof body.expectedPhone!=='string'||normal(body.expectedPhone)!==body.expectedPhone)throw Error('INVALID_PHONE_REPAIR');
 const {customerId,managerId,expectedPhone,requestId}=body;
 if(!expectedPhone)throw Error('INVALID_PHONE_REPAIR');
 const actorId=String(actor.id),receiptId='phone_repair_'+hash([tenant,actorId,requestId]);
 const fingerprint=hash([tenant,actorId,customerId,managerId,expectedPhone,body.evidence.trim()]);
 const source=()=>{
  owner();const m=unique(db?.users,managerId,tenant),c=unique(db?.customers,customerId,tenant);
  if(!active(m)||m.role!=='account_manager'||!c||String(c.assignedTo??c.assigned_to??'')!==managerId||normal(c.phone)!==expectedPhone)throw Error('SOURCE_CHANGED');
  if(restricted(c,c)||!['lead','prospect','contacted','qualified','new','customer'].includes(status(c.status)))throw Error('CONTACT_RESTRICTED');
  if(db.customers.some(x=>scope(x,tenant)&&String(x.id)!==customerId&&normal(x.phone)===expectedPhone))throw Error('DUPLICATE_PHONE');
  return c;
 };
 return transaction(pool,canWrite,async tx=>{
  gate();const c=source(),sourcePhone=String(c.phone),sourceStatus=status(c.status);
  if(sourcePhone.length>80)throw Error('SOURCE_CHANGED');
  const [rows]=await tx.query('SELECT id,tenant_id,assigned_to,status,phone FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 2 FOR UPDATE',[tenant,customerId]);
  const r=rows?.[0];if(rows?.length!==1||String(r.id)!==customerId||Number(r.tenant_id)!==tenant||String(r.assigned_to)!==managerId||status(r.status)!==status(c.status))throw Error('SOURCE_CHANGED');
  if(restricted(r,c))throw Error('CONTACT_RESTRICTED');
  const [receipts]=await tx.query("SELECT meta_json FROM sbc_activities WHERE tenant_id=? AND id=? AND activity_type='sbc_crm_phone_repair' LIMIT 2 FOR UPDATE",[tenant,receiptId]);
  if(receipts.length){let prior;try{prior=typeof receipts[0].meta_json==='string'?JSON.parse(receipts[0].meta_json):receipts[0].meta_json;}catch{}
   if(receipts.length!==1||prior?.fingerprint!==fingerprint||normal(r.phone)!==expectedPhone)throw Error('PHONE_REPAIR_REPLAY_CONFLICT');
   return {restored:true,duplicate:true,receiptId,callingAuthorized:false,phoneVerified:false};
  }
  if(String(r.phone??'').trim())throw Error('PHONE_NOT_BLANK');
  const digits=expectedPhone.slice(1),local=/^1\d{10}$/.test(digits)?digits.slice(1):digits;
  const [dupes]=await tx.query("SELECT id FROM sbc_customers WHERE tenant_id=? AND id<>? AND REGEXP_REPLACE(COALESCE(phone,''),'[^0-9]','') IN (?,?) LIMIT 1 FOR UPDATE",[tenant,customerId,digits,local]);
  if(dupes.length)throw Error('DUPLICATE_PHONE');
  const [touch]=await tx.query("SELECT suppressed FROM sbc_revenue_touch_suppression WHERE tenant_id=? AND contact_id IN (?,?) AND suppressed<>0 LIMIT 1 FOR UPDATE",[tenant,customerId,expectedPhone]);
  const [consent]=await tx.query("SELECT suppressed FROM sbc_lead_consent_registry WHERE tenant_id=? AND (contact_id=? OR REGEXP_REPLACE(phone,'[^0-9]','') IN (?,?)) AND suppressed<>0 LIMIT 1 FOR UPDATE",[tenant,customerId,digits,local]);
  if(touch.length||consent.length)throw Error('CONTACT_RESTRICTED');
  gate();const latest=source();if(status(latest.status)!==sourceStatus||sourceStatus!==status(r.status)||String(latest.phone)!==sourcePhone)throw Error('SOURCE_CHANGED');
  const [ack]=await tx.query("UPDATE sbc_customers SET phone=?,updated_at=UTC_TIMESTAMP() WHERE tenant_id=? AND id=? AND assigned_to=? AND TRIM(COALESCE(phone,''))='' ",[String(latest.phone),tenant,customerId,managerId]);
  if(ack?.affectedRows!==1)throw Error('PHONE_REPAIR_WRITE_UNVERIFIED');
  const [insert]=await tx.query("INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id) VALUES (?,'sbc_crm_phone_repair','Owner-confirmed blank CRM phone restored; calling authorization unchanged',?,UTC_TIMESTAMP(),?)",[receiptId,JSON.stringify({fingerprint,customerId,managerId,ownerId:actorId,source:'OWNER_CONFIRMED_CURRENT_CRM',evidence:body.evidence.trim(),callingAuthorized:false,phoneVerified:false}),tenant]);
  if(insert?.affectedRows!==1)throw Error('PHONE_REPAIR_RECEIPT_UNVERIFIED');
  const [verify]=await tx.query('SELECT id,tenant_id,assigned_to,status,phone FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 2 FOR UPDATE',[tenant,customerId]);
  if(verify?.length!==1||String(verify[0].id)!==customerId||Number(verify[0].tenant_id)!==tenant||String(verify[0].assigned_to)!==managerId||normal(verify[0].phone)!==expectedPhone)throw Error('PHONE_REPAIR_READBACK_FAILED');
  return {restored:true,duplicate:false,receiptId,callingAuthorized:false,phoneVerified:false};
 });
}
module.exports={restore};
