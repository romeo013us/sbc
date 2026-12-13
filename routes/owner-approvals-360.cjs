'use strict';
const {createHash}=require('node:crypto');
const ROOT='/api/owner/approvals';
const validId=v=>typeof v==='string'&&/^[1-9]\d{0,19}$/.test(v);
const fail=(status,code)=>Object.assign(Error(code),{status,code});
const gate=(fn)=>{if(typeof fn!=='function'||fn()!==true)throw fail(423,'WRITE_AUTHORIZATION_REQUIRED');};
function sameOrigin(req){try{const origin=req.get('origin'),host=req.get('host'),site=req.get('sec-fetch-site');return !!host&&origin==='https://'+host&&(!site||site==='same-origin');}catch{return false;}}
function releaseBlocked(){return {ok:false,error:'LIVE_RELEASE_ADAPTER_REQUIRED',dispatchAuthorized:false};}
async function list(pool,tenant){
 if(!pool||!Number.isSafeInteger(tenant)||tenant<1)throw fail(503,'APPROVAL_QUEUE_UNAVAILABLE');
 const [rows]=await pool.query("SELECT CAST(id AS CHAR) AS id,tenant_id,order_id,customer_id,sku,amount,currency,vendor_cost,contribution_margin,margin_pct,revenue_event_id,status,created_at FROM sbc_checkout_event_ledger WHERE tenant_id=? AND status='FROZEN_OWNER_APPROVAL' ORDER BY created_at,id LIMIT 101",[String(tenant)]);
 if(!Array.isArray(rows)||rows.some(r=>String(r.tenant_id)!==String(tenant)||r.status!=='FROZEN_OWNER_APPROVAL'||!validId(String(r.id))))throw fail(503,'APPROVAL_QUEUE_UNAVAILABLE');
 return {ok:true,items:rows.slice(0,100).map(r=>({...r,id:String(r.id)})),truncated:rows.length>100,releaseAvailable:false};
}
async function reject({pool,tenant,id,actor,reason,canWrite}){
 if(!Number.isSafeInteger(tenant)||tenant<1||!validId(id)||typeof actor!=='string'||!/^[A-Za-z0-9_.:@-]{1,80}$/.test(actor)||typeof reason!=='string'||!reason.trim()||reason.length>250)throw fail(400,'INVALID_APPROVAL_DECISION');
 gate(canWrite);if(!pool)throw fail(503,'APPROVAL_QUEUE_UNAVAILABLE');
 const conn=await pool.getConnection();let begun=false,committing=false,discard=false;
 try{
  gate(canWrite);await conn.beginTransaction();begun=true;
  const [rows]=await conn.query('SELECT CAST(id AS CHAR) AS id,tenant_id,status FROM sbc_checkout_event_ledger WHERE id=? AND tenant_id=? FOR UPDATE',[id,String(tenant)]);
  if(!Array.isArray(rows)||rows.length!==1||String(rows[0].id)!==id||String(rows[0].tenant_id)!==String(tenant))throw fail(404,'CHECKOUT_NOT_FOUND');
  if(rows[0].status!=='FROZEN_OWNER_APPROVAL')throw fail(409,'ALREADY_PROCESSED');
  gate(canWrite);
  const [changed]=await conn.query("UPDATE sbc_checkout_event_ledger SET status='REJECTED_OWNER_HOLD',updated_at=UTC_TIMESTAMP() WHERE id=? AND tenant_id=? AND status='FROZEN_OWNER_APPROVAL'",[id,String(tenant)]);
  if(changed?.affectedRows!==1)throw fail(409,'APPROVAL_STATE_CONFLICT');
  const auditId=createHash('sha256').update(JSON.stringify(['owner-hold-v1',tenant,id])).digest('hex');
  const meta=JSON.stringify({schema:1,checkoutId:id,before:'FROZEN_OWNER_APPROVAL',after:'REJECTED_OWNER_HOLD',reason:reason.trim(),dispatchAuthorized:false});
  const [audit]=await conn.query("INSERT INTO sbc_audit_log (id,tenant_id,user_id,user_name,role,event_type,message,meta_json,created_at) VALUES (?,?,?,?,'owner','checkout.owner.hold','Owner retained checkout hold',?,UTC_TIMESTAMP())",[auditId,tenant,actor,actor,meta]);
  if(audit?.affectedRows!==1)throw fail(503,'APPROVAL_AUDIT_UNCONFIRMED');
  gate(canWrite);committing=true;await conn.commit();committing=false;return {ok:true,id,status:'REJECTED_OWNER_HOLD',dispatchAuthorized:false};
 }catch(e){if(committing)discard=true;if(begun)try{await conn.rollback()}catch{discard=true;}if(discard)throw fail(503,'APPROVAL_COMMIT_UNCERTAIN');throw e;}
 finally{if(discard)conn.destroy();else conn.release();}
}
function register(app,{auth,ownerOnly,tenantOf,corporateTenant,getPool,canWrite}){
 const scope=req=>{const tenant=tenantOf(req);if(req.user?.role!=='owner'||req.user.active===false||tenant!==corporateTenant)throw fail(403,'OWNER_REQUIRED');return tenant;};
 const handle=fn=>async(req,res)=>{res.setHeader('Cache-Control','no-store');try{const tenant=scope(req);return await fn(req,res,tenant);}catch(e){return res.status([400,403,404,409,423,503].includes(e.status)?e.status:503).json({ok:false,error:typeof e.code==='string'&&/^[A-Z_]+$/.test(e.code)&&e.status?e.code:'APPROVAL_QUEUE_UNAVAILABLE'});}};
 app.get(ROOT,auth,ownerOnly,handle(async(req,res,tenant)=>res.json(await list(getPool(),tenant))));
 app.post(ROOT+'/:id/reject',auth,ownerOnly,handle(async(req,res,tenant)=>{if(!sameOrigin(req))throw fail(403,'ORIGIN_REQUIRED');const pool=getPool();return res.json(await reject({pool,tenant,id:req.params.id,actor:String(req.user.id||''),reason:req.body?.reason,canWrite:()=>canWrite()===true&&getPool()===pool}));}));
 app.post(ROOT+'/:id/release',auth,ownerOnly,handle(async(req,res)=>{if(!sameOrigin(req))throw fail(403,'ORIGIN_REQUIRED');return res.status(423).json(releaseBlocked());}));
}
module.exports={list,reject,register,sameOrigin,releaseBlocked};
