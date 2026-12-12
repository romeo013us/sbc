'use strict';
// Explicit owner-queued messages only. Cached consent flags never create authority.
// A missing, conflicting, revoked, or unavailable SQL proof fails closed.
const O=require('./sbc-messaging-outbox-v1.cjs');
const V=require('./sbc-call-command-live-v3.cjs');
const S=require('./v66137-sms-delivery-truth.cjs');
const keyPart=/^[A-Za-z0-9_.-]{1,60}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function scope(row,tenant){return row&&Number(row.tenantId??row.tenant_id)===tenant&&!(row.tenantId!=null&&row.tenant_id!=null&&Number(row.tenantId)!==Number(row.tenant_id));}
function unique(list,id,tenant){const rows=Array.isArray(list)?list.filter(r=>scope(r,tenant)&&String(r.id)===id):[];return rows.length===1?rows[0]:null;}
function activeOwner(db,id,tenant){const u=unique(db?.users,id,tenant);return !!(u&&u.role==='owner'&&u.active!==false&&(!u.expiresAt||Date.parse(u.expiresAt)>Date.now()));}
function destination(channel,c){try{return channel==='sms'?S.destination(c?.phone):String(c?.email||'').trim().toLowerCase();}catch{return '';}}
function blocked(c,channel){return !c||V.isSuppressed(c,c)||c._recoveryProjection||c.test===true||c.isTestRecord===true||c.optedOut===true||c.unsubscribe===true||(channel==='sms'?S.isSuppressed(c):c.emailOptOut===true||c.doNotEmail===true);}
function identity(key){const p=String(key||'').split(':');return p.length===4&&p[0]==='owner'&&keyPart.test(p[1])&&keyPart.test(p[2])&&uuid.test(p[3])?{ownerId:p[1],customerId:p[2]}:null;}
async function authorize({pool,db,context}){
 const {tenant,channel,recipient,idempotencyKey}=context||{},ref=identity(idempotencyKey);
 if(!Number.isSafeInteger(tenant)||tenant<1||!ref||!['sms','email'].includes(channel)||!activeOwner(db,ref.ownerId,tenant))return false;
 const c=unique(db?.customers,ref.customerId,tenant);
 if(blocked(c,channel)||!recipient||destination(channel,c)!==recipient)return false;
 const digits=channel==='sms'?recipient.slice(1):'',local=/^1\d{10}$/.test(digits)?digits.slice(1):digits;
 const match=channel==='sms'?"REGEXP_REPLACE(COALESCE(phone,''),'[^0-9]','') IN (?,?)":"LOWER(TRIM(email))=?";
 const params=channel==='sms'?[tenant,ref.customerId,digits,local]:[tenant,ref.customerId,recipient];
 const [rows]=await pool.query("SELECT id,tenant_id,status,email,phone FROM sbc_customers WHERE tenant_id=? AND (id=? OR "+match+") LIMIT 2",params);
 if(rows?.length!==1||String(rows[0].id)!==ref.customerId||Number(rows[0].tenant_id)!==tenant||blocked(rows[0],channel)||destination(channel,rows[0])!==recipient)return false;
 const [policy]=await pool.query("SELECT contact_id,channel,purpose,suppressed,opt_in_proof FROM sbc_revenue_touch_suppression WHERE tenant_id=? AND contact_id IN (?,?) AND LOWER(channel) IN (?,'all','*') LIMIT 101",[tenant,ref.customerId,recipient,channel]);
 if(!Array.isArray(policy)||policy.length>100||policy.some(p=>Number(p.suppressed)!==0))return false;
 if(!policy.some(p=>p.contact_id===ref.customerId&&p.channel===channel&&p.purpose==='marketing'&&typeof p.opt_in_proof==='string'&&p.opt_in_proof.trim()))return false;
 if(channel==='sms'){
  const [consent]=await pool.query("SELECT contact_id,phone,has_marketing_consent,opt_in_timestamp,consent_source,consent_text,suppressed FROM sbc_lead_consent_registry WHERE tenant_id=? AND (contact_id=? OR REGEXP_REPLACE(phone,'[^0-9]','') IN (?,?)) LIMIT 101",[tenant,ref.customerId,digits,local]);
  if(!Array.isArray(consent)||consent.length>100||consent.some(x=>Number(x.suppressed)!==0)||!consent.some(x=>String(x.contact_id)===ref.customerId&&destination('sms',x)===recipient&&Number(x.has_marketing_consent)===1&&Number.isFinite(Date.parse(x.opt_in_timestamp))&&Date.parse(x.opt_in_timestamp)<=Date.now()&&String(x.consent_source||'').trim()&&String(x.consent_text||'').trim()))return false;
 }
 return true;
}
async function prepare({pool,db,tenant,actor,body}){
 if(!scope(actor,tenant)||actor.role!=='owner'||actor.active===false||!keyPart.test(String(actor.id||''))||!activeOwner(db,String(actor.id),tenant))throw Error('OWNER_REQUIRED');
 if(!body||Object.keys(body).some(k=>!['customerId','requestId','channel','subject','text','approve'].includes(k))||!keyPart.test(String(body.customerId||''))||!uuid.test(String(body.requestId||''))||body.approve!==true)throw Error('INVALID_OWNER_MESSAGE');
 const c=unique(db?.customers,String(body.customerId),tenant),msg={idempotencyKey:'owner:'+actor.id+':'+body.customerId+':'+body.requestId,channel:body.channel,recipient:destination(body.channel,c),payload:body.channel==='email'?{subject:body.subject,text:body.text}:{text:body.text}};
 O.validate(tenant,msg);
 if(!await authorize({pool,db,context:{tenant,...msg}}))throw Error('MESSAGE_PERMISSION_UNVERIFIED');
 return msg;
}
function currentCustomer(db,context){const ref=identity(context.idempotencyKey),c=ref?unique(db?.customers,ref.customerId,context.tenant):null;return c&&activeOwner(db,ref.ownerId,context.tenant)&&!blocked(c,context.channel)&&destination(context.channel,c)===context.recipient?c:null;}
module.exports={prepare,authorize,currentCustomer};
