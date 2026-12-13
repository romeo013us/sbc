'use strict';
const crypto=require('node:crypto');
const { MIN_MARGIN_PCT } = require('../enterprise/sbc-margin-policy.cjs');
const cents=value=>{if(value===null||value===undefined||!/^\d+(?:\.\d{1,2})?$/.test(String(value)))return null;const n=Math.round(Number(value)*100);return Number.isSafeInteger(n)&&n>0?n:null;};
const same=(a,b)=>String(a??'')===String(b??'');
function linkedRevenue(checkout,row){
 return Boolean(row&&same(row.id,checkout.revenue_event_id)&&same(row.checkout_ledger_id,checkout.id)&&row.event_type==='CHECKOUT_PAID'&&/^[a-f0-9]{64}$/.test(checkout.idempotency_key||'')&&same(row.idempotency_key,checkout.idempotency_key)&&same(row.order_id,checkout.order_id)&&same(row.customer_id,checkout.customer_id)&&same(row.lead_id,checkout.lead_id)&&same(row.sku,checkout.sku)&&row.currency===checkout.currency&&checkout.currency==='USD'&&cents(checkout.amount)!==null&&cents(row.amount)===cents(checkout.amount));
}

/**
 * V58.3 checkout.paid consumer.
 * Uses the immutable economic snapshot captured by StorefrontCheckoutEventHandler.
 * No refund/payment mutation is performed here.
 */
class CheckoutEventWorker {
  constructor({ pool } = {}) {
    if (!pool) throw new Error('CheckoutEventWorker requires pool');
    this.pool = pool;
  }

  async process(job) {
    const payload = typeof job.payload === 'string' ? JSON.parse(job.payload) : (job.payload || {});
    const tenantId = String(payload.tenant_id || '');
    if (!tenantId) throw new Error('CHECKOUT_TENANT_CONTEXT_REQUIRED');

    const connection = await this.pool.getConnection();
    let committing=false,discard=false;
    const commit=async()=>{committing=true;await connection.commit();committing=false;};
    try {
      await connection.beginTransaction();

      const [rows] = await connection.query(
        `SELECT * FROM sbc_checkout_event_ledger
          WHERE id = ? AND tenant_id = ?
          LIMIT 1 FOR UPDATE`,
        [payload.checkout_ledger_id, tenantId]
      );
      if (!rows.length) {
        await connection.rollback();
        return { status: 'SKIPPED_NO_CHECKOUT_LEDGER' };
      }

      const checkout = rows[0];
      // Accepted internal evidence is not independent provider settlement proof.
      // Do not let an old, unaccepted or frozen event reactivate fulfillment.
      if(!['QUEUED','FULFILLMENT_QUEUED'].includes(checkout.status)||!same(checkout.tenant_id,tenantId)){
        await connection.rollback();return {status:'CHECKOUT_STATE_HELD'};
      }
      const [stop]=await connection.query("SELECT setting_value FROM sbc_global_settings WHERE setting_key='global_emergency_kill_switch' LIMIT 1 FOR UPDATE");
      if(!Array.isArray(stop)||stop.length>1||stop.some(x=>!['0','1'].includes(String(x.setting_value))))throw Error('CHECKOUT_POLICY_UNVERIFIED');
      if(stop.some(x=>String(x.setting_value)==='1')){await connection.rollback();return {status:'FROZEN_GLOBAL_KILL_SWITCH'};}
      const [revenue]=await connection.query('SELECT id,checkout_ledger_id,event_type,order_id,customer_id,lead_id,sku,amount,currency,idempotency_key FROM sbc_revenue_event_ledger WHERE id=? AND checkout_ledger_id=? FOR UPDATE',[checkout.revenue_event_id,checkout.id]);
      if(!Array.isArray(revenue)||revenue.length!==1||!linkedRevenue(checkout,revenue[0])){await connection.rollback();return {status:'CHECKOUT_EVIDENCE_HELD'};}
      if(cents(checkout.amount)>=1000000){
        if(checkout.status==='QUEUED'){
          const [held]=await connection.query("UPDATE sbc_checkout_event_ledger SET status='FROZEN_OWNER_APPROVAL' WHERE id=? AND tenant_id=? AND status='QUEUED'",[checkout.id,tenantId]);
          if(held?.affectedRows!==1)throw Error('CHECKOUT_OWNER_HOLD_CONFLICT');
          await commit();
        }else await connection.rollback();
        return {status:'OWNER_APPROVAL_REQUIRED',checkout_id:checkout.id};
      }

      const [catalogRows]=await connection.query(`SELECT sku,product_name,product_type,vendor_cost,metadata FROM sbc_product_catalog WHERE tenant_id=? AND sku=? AND active=1 AND economic_status='ACTIVE' LIMIT 1 FOR UPDATE`,[tenantId,checkout.sku]);
      if(!catalogRows.length)throw new Error('CHECKOUT_CATALOG_ROW_NO_LONGER_ACTIVE');
      const catalog=catalogRows[0];let metadata={};try{metadata=typeof catalog.metadata==='string'?JSON.parse(catalog.metadata||'{}'):(catalog.metadata||{});}catch{metadata={};}
      const rawVendor=String(metadata.fulfillmentVendor||metadata.vendor||metadata.provider||'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
      const type=String(catalog.product_type||'').toLowerCase();
      const vendorMap={godaddy:'godaddy',godaddyapi:'godaddy','4over4':'fourOverFour',fouroverfour:'fourOverFour',vistaprint:'vistaPrint',internal:'internal',sbcinternal:'internal'};
      const vendor=vendorMap[rawVendor]||(/domain|hosting|wordpress|microsoft|email/.test(type)?'godaddy':/print|card|flyer|brochure/.test(type)?'fourOverFour':/service|internal|website|seo|onboarding/.test(type)?'internal':'');
      const mappingRequired=!vendor,canonicalVendor=vendor||'internal',orderReferenceMissing=!checkout.order_id;
      if (Number(checkout.vendor_cost || 0) <= 0 || Number(checkout.margin_pct || 0) < MIN_MARGIN_PCT) {
        await connection.query(
          `UPDATE sbc_checkout_event_ledger
              SET status = 'FROZEN_ECONOMIC_GUARD'
            WHERE id = ? AND tenant_id = ?`,
          [checkout.id, tenantId]
        );
        await commit();
        return { status: 'FROZEN_ECONOMIC_GUARD', checkout_id: checkout.id };
      }

      const [existing] = await connection.query(
        `SELECT id FROM sbc_fulfillment_tasks
          WHERE checkout_ledger_id = ? AND tenant_id = ?
          LIMIT 1`,
        [checkout.id, tenantId]
      );

      let fulfillmentId = existing[0]?.id || null;
      if (!fulfillmentId) {
        const [created] = await connection.query(
          `INSERT INTO sbc_fulfillment_tasks
            (tenant_id, checkout_ledger_id, order_id, customer_id, lead_id, sku, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'PENDING', NOW())`,
          [tenantId, checkout.id, checkout.order_id, checkout.customer_id, checkout.lead_id, checkout.sku]
        );
        fulfillmentId = created.insertId;
      }

      // SBC_V65117_CANONICAL_WORK_ORDER: same-transaction, idempotent handoff to the primary job table.
      const checkoutPayload=(()=>{try{return JSON.parse(checkout.payload_json||'{}')}catch{return {}}})();
      const quantity=Math.max(1,Math.min(10000,Number(checkoutPayload.quantity||checkoutPayload.qty||1)||1));
      const idempotencyKey='sbc:checkout:'+crypto.createHash('sha256').update(String(tenantId)+'|'+String(checkout.id)+'|'+String(checkout.sku)).digest('hex').slice(0,48);
      const jobId='checkout_fulfill_'+crypto.createHash('sha256').update(idempotencyKey).digest('hex').slice(0,40);
      const [tenantRows]=await connection.query('SELECT id FROM sbc_tenants WHERE CAST(id AS CHAR)=? OR slug=? LIMIT 1',[String(tenantId),String(tenantId)]);
      if(!tenantRows.length)throw new Error('CHECKOUT_TENANT_NOT_MAPPED_TO_SBC_TENANT');
      const needsOwner=mappingRequired||orderReferenceMissing;
      const requirements={checkoutLedgerId:Number(checkout.id),sku:String(checkout.sku),amount:Number(checkout.amount||0),currency:String(checkout.currency||'USD'),vendorCost:Number(checkout.vendor_cost||0),contributionMargin:Number(checkout.contribution_margin||0),marginPct:Number(checkout.margin_pct||0),catalogType:String(catalog.product_type||''),catalogMetadata:metadata,providerMappingRequired:mappingRequired,orderReferenceMissing};
      await connection.query(`INSERT INTO sbc_fulfillment_jobs (id,tenant_id,order_id,customer_id,customer_name,item_id,product,quantity,vendor,status,vendor_status,vendor_order_number,tracking_number,cost,value,requirements_json,attempts,last_error,idempotency_key,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE updated_at=VALUES(updated_at)`,[jobId,Number(tenantRows[0].id),String(checkout.order_id||''),String(checkout.customer_id||''),'',String(checkout.sku),String(catalog.product_name||checkout.sku),quantity,canonicalVendor,needsOwner?'owner_clearance_required':'ready',mappingRequired?'provider_mapping_required':orderReferenceMissing?'order_reference_required':'not_submitted','','',Number(checkout.vendor_cost||0),Number(checkout.amount||0),JSON.stringify(requirements),0,'',idempotencyKey,new Date().toISOString().slice(0,19).replace('T',' '),new Date().toISOString().slice(0,19).replace('T',' ')]);
      // V2 shadow planning: only explicitly allowlisted SKUs. Existing fulfillment
      // remains authoritative; new plan steps cannot purchase, notify, or provision.
      const v2AllowedSkus=String(process.env.SBC_FULFILLMENT_V2_SKUS||'').split(',').map(x=>x.trim()).filter(Boolean);
      let v2PlanStatus='DISABLED';
      if(String(process.env.SBC_FULFILLMENT_V2_PLAN_STEPS||'').toLowerCase()==='true'
         &&v2AllowedSkus.includes(String(checkout.sku))){
        if(checkout.order_id){
          const result=await require('../enterprise/fulfillment-v2-durable-plan.cjs')
            .stagePaidCheckoutPlan(connection,{tenantId:Number(tenantRows[0].id),
              checkoutLedgerId:Number(checkout.id),orderId:String(checkout.order_id),
              sku:String(checkout.sku),catalogMetadata:metadata});
          v2PlanStatus=result.status;
          if(result.status==='NEEDS_CATALOG_MAPPING'){
            await connection.query("UPDATE sbc_fulfillment_jobs SET status='owner_clearance_required',vendor_status='catalog_mapping_required',updated_at=NOW() WHERE id=? AND tenant_id=?",
              [jobId,Number(tenantRows[0].id)]);
          }
        }else v2PlanStatus='NEEDS_ORDER_REFERENCE';
      }
      await connection.query(
        `UPDATE sbc_checkout_event_ledger
            SET status = 'FULFILLMENT_QUEUED'
          WHERE id = ? AND tenant_id = ?`,
        [checkout.id, tenantId]
      );

      await commit();
      return { status: 'FULFILLMENT_QUEUED', checkout_id: checkout.id, fulfillment_id: fulfillmentId, v2_plan_status: v2PlanStatus };
    } catch (err) {
      if(committing)discard=true;
      try { await connection.rollback(); } catch (_) {discard=true;}
      throw err;
    } finally {
      if(discard)connection.destroy();else connection.release();
    }
  }
}

module.exports = CheckoutEventWorker;
