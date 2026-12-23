'use strict';
const {randomUUID}=require('node:crypto');
const deny=(res,status,code,message)=>res.status(status).json({ok:false,code,message});
function register(app,{auth,getContext,tenantForRead}){
 const eligibleSql="tenant_id=? AND COALESCE(LOWER(TRIM(status)),'') NOT IN ('customer','deleted') AND (LOWER(TRIM(COALESCE(phone,''))) IN ('','-','—','–','n/a','na','none','null'))";
 app.get('/api/owner/crm/missing-phone-cleanup',auth,async(req,res)=>{
  if(req.user?.role!=='owner')return deny(res,403,'OWNER_REQUIRED','Owner access is required.');
  const ctx=getContext();
  if(typeof ctx.recoveryRequired!=='function'||ctx.recoveryRequired())return deny(res,423,'MYSQL_RECOVERY_REQUIRED','Authoritative MySQL recovery is required. No records changed.');
  if(!ctx.mysqlPool)return deny(res,503,'MYSQL_UNAVAILABLE','Authoritative CRM storage is unavailable.');
  try{
   const tenant=tenantForRead(req);
   const [[count]]=await ctx.mysqlPool.query('SELECT COUNT(*) AS n FROM sbc_customers WHERE '+eligibleSql,[tenant]);
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,readOnly:true,missingPhoneLeads:Number(count?.n||0),customersExcluded:true,softDeleteOnly:true});
  }catch(_){return deny(res,503,'CLEANUP_PREVIEW_FAILED','Cleanup count could not be verified. No records changed.');}
 });
 app.post('/api/owner/crm/missing-phone-cleanup',auth,async(req,res)=>{
  if(req.user?.role!=='owner')return deny(res,403,'OWNER_REQUIRED','Owner access is required.');
  const ctx=getContext();
  if(typeof ctx.recoveryRequired!=='function'||ctx.recoveryRequired())return deny(res,423,'MYSQL_RECOVERY_REQUIRED','Authoritative MySQL recovery is required. No records changed.');
  if(!ctx.mysqlPool||typeof ctx.mysqlPool.getConnection!=='function')return deny(res,503,'MYSQL_UNAVAILABLE','Authoritative CRM storage is unavailable.');
  if(req.body?.confirm!==true||!Number.isSafeInteger(req.body?.expectedCount)||req.body.expectedCount<0)return deny(res,400,'CLEANUP_CONFIRMATION_REQUIRED','Refresh the preview and confirm the exact missing-phone count.');
  let conn,tx=false;
  try{
   const tenant=tenantForRead(req);
   conn=await ctx.mysqlPool.getConnection();
   await conn.beginTransaction();tx=true;
   const [rows]=await conn.query('SELECT id,business_name,contact_name,phone,status FROM sbc_customers WHERE '+eligibleSql+' ORDER BY id FOR UPDATE',[tenant]);
   if(!Array.isArray(rows))throw Error('CLEANUP_CENSUS_INVALID');
   if(rows.length!==req.body.expectedCount){await conn.rollback();tx=false;return deny(res,409,'CLEANUP_COUNT_CHANGED','The CRM changed since preview. Refresh the count before confirming.');}
   if(rows.length>10000)throw Error('CLEANUP_BATCH_TOO_LARGE');
   const stamp=new Date().toISOString().slice(0,19).replace('T',' ');
   for(const row of rows){
    const id=String(row.id||'');
    if(!id)throw Error('CLEANUP_ID_INVALID');
    const [changed]=await conn.query("UPDATE sbc_customers SET status='Deleted',updated_at=? WHERE tenant_id=? AND id=? AND COALESCE(LOWER(TRIM(status)),'') NOT IN ('customer','deleted') AND (phone IS NULL OR TRIM(phone)='')",[stamp,tenant,id]);
    if(changed?.affectedRows!==1)throw Error('CLEANUP_ROW_NOT_UPDATED');
    await conn.query('INSERT INTO sbc_activities (id,activity_type,message,meta_json,created_at,tenant_id) VALUES (?,?,?,?,?,?)',[
     'act_'+randomUUID().replace(/-/g,''),'lead_missing_phone_soft_deleted',
     'Lead removed from active CRM because it has no phone number.',
     JSON.stringify({customerId:id,reason:'MISSING_PHONE',cleanupBatch:true,softDeleted:true,contactAttempted:false}),
     stamp,tenant
    ]);
   }
   const [[remaining]]=await conn.query('SELECT COUNT(*) AS n FROM sbc_customers WHERE '+eligibleSql,[tenant]);
   if(Number(remaining?.n||0)!==0)throw Error('CLEANUP_READBACK_FAILED');
   await conn.commit();tx=false;
   const removed=new Set(rows.map(r=>String(r.id)));
   if(Array.isArray(ctx.db?.customers))ctx.db.customers=ctx.db.customers.filter(c=>!(removed.has(String(c.id))&&Number(c.tenantId??c.tenant_id)===tenant));
   try{ctx.audit?.(req.user,'crm_missing_phone_leads_soft_deleted','Removed missing-phone leads from active CRM',{tenantId:tenant,count:rows.length,contactAttempted:false});}catch(_){}
   res.setHeader('Cache-Control','no-store');
   return res.json({ok:true,durable:true,softDeleted:rows.length,remainingMissingPhoneLeads:0,customersDeleted:0,historyPreserved:true,contactAttempted:false});
  }catch(_){
   if(conn&&tx)try{await conn.rollback();}catch(__){}
   return deny(res,503,'MISSING_PHONE_CLEANUP_FAILED','Cleanup could not be verified. The transaction was rolled back; refresh CRM before retrying.');
  }finally{try{conn?.release();}catch(__){}}
 });
}
module.exports={register};
