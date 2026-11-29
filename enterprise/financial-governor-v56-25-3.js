'use strict';
const crypto=require('crypto');
const {MIN_MARGIN_PCT}=require('./sbc-margin-policy.cjs');
const VERSION='56.25.3';
const THRESHOLD=10000;
// SBC margin minimum is set by the owner-approved shared policy, not stale 30% environment defaults.
const GATEWAY_PCT=Math.max(0,Number(process.env.SBC_GATEWAY_FEE_PCT||0.029));
const GATEWAY_FIXED=Math.max(0,Number(process.env.SBC_GATEWAY_FEE_FIXED||0.30));
function tenantIdOf(v){const n=Number(v);if(!Number.isInteger(n)||n<=0)throw new Error('TENANT_CONTEXT_REQUIRED');return n;}
function hash(v){return crypto.createHash('sha256').update(JSON.stringify(v??{})).digest('hex');}
// SBC_V6605_TENANT_COST_SCOPE: reuse the current catalog schema without global cost leakage.
function scopedCostKey(tenantId,itemId){const id=String(itemId||'').trim();if(!id)throw new Error('ITEM_ID_REQUIRED');return 'sbc:'+tenantIdOf(tenantId)+':'+crypto.createHash('sha256').update(id,'utf8').digest('hex').slice(0,40);}
function createFinancialGovernor({getPool,getCatalog,getAgentOS,logger=console}={}){
 let ready=false;
 async function ensureSchema(){
  const pool=getPool();
  if(!pool)throw new Error('ECONOMIC_GATE_REQUIRES_MYSQL');
  if(ready)return;
  // V66.06: all runtime roles verify *existing* schema; no repeated CREATE TABLE.
  // Schema installation is an explicit one-time writer migration, never an API side effect.
  try{
    await pool.query('SELECT item_id FROM sbc_cost_catalog LIMIT 0');
    await pool.query('SELECT id FROM sbc_economic_exposure_ledger LIMIT 0');
  }catch(e){throw Object.assign(new Error('ECONOMIC_SCHEMA_NOT_READY'),{cause:e});}
  ready=true;
 }
 async function costs(items,tenantId){const pool=getPool();await ensureSchema();const ids=(items||[]).map(x=>String(x.id||x.sku||x.name||'').trim()).filter(Boolean);if(!ids.length)throw new Error('ECONOMIC_ITEMS_REQUIRED');const keys=ids.map(id=>scopedCostKey(tenantId,id));const [rows]=await pool.query(`SELECT item_id,item_name,wholesale_cost,shipping_cost FROM sbc_cost_catalog WHERE item_id IN (${keys.map(()=>'?').join(',')})`,keys);const map=new Map(rows.map(r=>[String(r.item_id),r]));let total=0,shipping=0;const missing=[];for(const x of items){const itemId=String(x.id||x.sku||x.name||'').trim();const r=map.get(scopedCostKey(tenantId,itemId));if(!r){missing.push(itemId||'UNKNOWN');continue;}const qty=Math.max(1,Number(x.qty||1));total+=Number(r.wholesale_cost)*qty;shipping+=Number(r.shipping_cost)*qty;}if(missing.length)throw new Error(`ECONOMIC_COST_DATA_REQUIRED:${missing.join(',')}`);return {vendorCost:total,shipping,rows};}
 // Read-only, tenant-scoped advisory assessment. Never calls governorEvaluate or writes exposure.
 async function preview({tenantId,items,price}={}){
  tenantId=tenantIdOf(tenantId);
  const cents=Math.round(price*100);
  if(typeof price!=='number'||!Number.isFinite(price)||price<=0||!Number.isSafeInteger(cents)||Math.abs(price*100-cents)>0.0001||
   !Array.isArray(items)||!items.length||items.length>100||
   items.some(x=>!x||typeof x.id!=='string'||!x.id.trim()||x.id.length>160||!Number.isSafeInteger(x.qty)||x.qty<1||x.qty>10000))throw Error('INVALID_PREVIEW');
  const result={authorizationGranted:false,requiredMarginPct:MIN_MARGIN_PCT,priceCents:cents,estimated:true};
  let c;
  try{c=await costs(items,tenantId);}catch(e){
   if(String(e.message).startsWith('ECONOMIC_COST_DATA_REQUIRED:'))return {...result,status:'COST_REVIEW_REQUIRED'};
   return {...result,status:'ECONOMIC_DATA_UNAVAILABLE'};
  }
  if(!Array.isArray(c.rows)||c.rows.some(r=>[r.wholesale_cost,r.shipping_cost].some(v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))||Number(v)<0))||
   !Number.isFinite(c.vendorCost)||!Number.isFinite(c.shipping)||!Number.isFinite(GATEWAY_PCT)||!Number.isFinite(GATEWAY_FIXED))return {...result,status:'COST_REVIEW_REQUIRED'};
  const gateway=price*GATEWAY_PCT+GATEWAY_FIXED,margin=price-c.vendorCost-c.shipping-gateway,marginPct=margin/price;
  if(!Number.isSafeInteger(Math.round(margin*100)))return {...result,status:'COST_REVIEW_REQUIRED'};
  return {...result,status:marginPct>=MIN_MARGIN_PCT?'ESTIMATE_MEETS_FLOOR':'BELOW_MARGIN_FLOOR',marginCents:Math.round(margin*100),marginPct};
 }
 async function evaluate({tenantId,action,resourceId='',items,price,idempotencyKey,request={}}={}){tenantId=tenantIdOf(tenantId);const p=Math.max(0,Number(price)||0);const stable=String(idempotencyKey||hash({tenantId,action,resourceId,items,p}));await ensureSchema();const pool=getPool();const [existing]=await pool.query('SELECT * FROM sbc_economic_exposure_ledger WHERE tenant_id=? AND idempotency_key=? LIMIT 1',[tenantId,stable]);if(existing[0])return {ok:existing[0].status==='ALLOWED',status:existing[0].status,duplicate:true,margin:Number(existing[0].margin),marginPct:Number(existing[0].margin_pct),exposure:Number(existing[0].amount)+Number(existing[0].vendor_commitment)};const c=await costs(items,tenantId);const gateway=p*GATEWAY_PCT+GATEWAY_FIXED;const margin=p-c.vendorCost-c.shipping-gateway;const marginPct=p>0?margin/p:0;if(marginPct<MIN_MARGIN_PCT){await pool.query('INSERT INTO sbc_economic_exposure_ledger(id,tenant_id,action,resource_id,idempotency_key,amount,vendor_commitment,margin,margin_pct,status,reason,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP())',[`econ_${crypto.randomUUID()}`,tenantId,action,String(resourceId),stable,p,c.vendorCost+c.shipping,margin,marginPct,'FROZEN','MARGIN_TOO_LOW']);return {ok:false,status:'FROZEN',reason:'MARGIN_TOO_LOW',margin,marginPct,requiredMarginPct:MIN_MARGIN_PCT};}
 const [sumRows]=await pool.query(`SELECT COALESCE(SUM(amount+vendor_commitment),0) exposure FROM sbc_economic_exposure_ledger WHERE tenant_id=? AND status IN ('ALLOWED','FROZEN','OWNER_APPROVED') AND created_at>=UTC_TIMESTAMP()-INTERVAL 24 HOUR`,[tenantId]);const cumulative=Number(sumRows[0]?.exposure||0)+p+c.vendorCost+c.shipping;const os=getAgentOS?.();if(!os||typeof os.governorEvaluate!=='function')throw new Error('ECONOMIC_GOVERNOR_UNAVAILABLE');const g=await os.governorEvaluate({tenantId,agentKey:String(request.agentKey||'API'),action,resourceId,amount:p,vendorCommitment:c.vendorCost+c.shipping,cumulativeExposure:cumulative,request,reason:'Economic gate before external payment or provisioning mutation.'});const status=g.status==='ALLOWED'?'ALLOWED':'FROZEN';await pool.query('INSERT INTO sbc_economic_exposure_ledger(id,tenant_id,action,resource_id,idempotency_key,amount,vendor_commitment,margin,margin_pct,status,reason,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP())',[`econ_${crypto.randomUUID()}`,tenantId,action,String(resourceId),stable,p,c.vendorCost+c.shipping,margin,marginPct,status,g.status==='ALLOWED'?'AUTHORIZED':(g.holdId||'GOVERNOR_HOLD')]);return {...g,margin,marginPct,requiredMarginPct:MIN_MARGIN_PCT,cumulativeExposure:cumulative,idempotencyKey:stable};}
 async function upsertCost({tenantId,itemId,itemName,wholesaleCost,shippingCost=0,source='owner-manifest',actor='owner'}){
    const scopedId=scopedCostKey(tenantId,itemId);
    if(!Number.isFinite(Number(wholesaleCost))||Number(wholesaleCost)<0||!Number.isFinite(Number(shippingCost))||Number(shippingCost)<0)throw new Error('VERIFIED_COST_INVALID');
    if(Number(wholesaleCost)===0&&String(source||'')!=='owner-verified-zero-vendor-cost')throw new Error('ZERO_VENDOR_COST_REQUIRES_OWNER_VERIFICATION');await ensureSchema();const pool=getPool();await pool.query(`INSERT INTO sbc_cost_catalog(item_id,item_name,wholesale_cost,shipping_cost,source,configured_by,updated_at) VALUES(?,?,?,?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE item_name=VALUES(item_name),wholesale_cost=VALUES(wholesale_cost),shipping_cost=VALUES(shipping_cost),source=VALUES(source),configured_by=VALUES(configured_by),updated_at=UTC_TIMESTAMP()`,[scopedId,String(itemName||itemId),Number(wholesaleCost),Number(shippingCost),String(source),String(actor)]);return {ok:true,itemId:String(itemId)};}
 async function status(tenantId){tenantId=tenantIdOf(tenantId);await ensureSchema();const pool=getPool();const [c]=await pool.query('SELECT COUNT(*) count FROM sbc_cost_catalog WHERE item_id LIKE ?',[`sbc:${tenantId}:%`]);const [e]=await pool.query(`SELECT COALESCE(SUM(amount+vendor_commitment),0) exposure FROM sbc_economic_exposure_ledger WHERE tenant_id=? AND created_at>=UTC_TIMESTAMP()-INTERVAL 24 HOUR`,[tenantId]);return {version:VERSION,threshold:THRESHOLD,minMarginPct:MIN_MARGIN_PCT,costRows:Number(c[0]?.count||0),rolling24hExposure:Number(e[0]?.exposure||0),gatewayFeePolicy:{pct:GATEWAY_PCT,fixed:GATEWAY_FIXED}};}
 function middleware(action){return async(req,res,next)=>{try{const tenant=tenantIdOf(req.tenantId);let items=Array.isArray(req.body?.items)?req.body.items.map(x=>({...x,id:String(x.id||x.sku||x.name||'').trim()})):[];let price=0;let resourceId=req.params?.orderId||'';if(req.path.includes('/payments/square/create-link/')&&resourceId){const db=req.app.locals.__SBC_DB;const o=db?.orders?.find(x=>String(x.id)===String(resourceId)&&Number(x.tenantId)===tenant);if(!o)return res.status(404).json({ok:false,code:'ORDER_NOT_FOUND_IN_TENANT',error:'Order not found for this authenticated tenant.'});price=Number(o.price||0);try{const p=JSON.parse(o.notes||'{}');items=p.items||items;}catch{}}else{price=Number(req.body?.total||0);if(!price&&req.body?.packageId){const cat=getCatalog?.()||{};const p=[...(cat.packages||[]),...(cat.services||[])].find(x=>String(x.id)===String(req.body.packageId));if(p)price=Number(p.price||0);items=items.length?items:[{id:p.id,name:p.name,qty:1,unitPrice:p.price}];}if(!price&&Array.isArray(items))price=items.reduce((s,x)=>s+Math.max(1,Number(x.qty||1))*Math.max(0,Number(x.unitPrice||0)),0);}if(!Array.isArray(items)||!items.length)return res.status(422).json({ok:false,error:'ECONOMIC_ITEMS_REQUIRED'});const out=await evaluate({tenantId:tenant,action,resourceId,items,price,idempotencyKey:req.get('x-economic-idempotency-key')||req.body?.idempotencyKey,request:{path:req.path,agentKey:req.user?.agentKey||'API',requestId:req.requestId}});if(out.status!=='ALLOWED')return res.status(423).json({ok:false,error:out.reason||'GOVERNOR_HOLD',holdId:out.holdId,margin:out.margin,marginPct:out.marginPct});req.economicGate=out;next();}catch(e){logger.error?.('[ECONOMIC GATE]',e.message);
       if(/^ECONOMIC_COST_DATA_REQUIRED:/.test(String(e.message)))return res.status(422).json({ok:false,error:'ECONOMIC_COST_DATA_REQUIRED',detail:e.message});
       if(/^(TENANT_CONTEXT_REQUIRED|ITEM_ID_REQUIRED)/.test(String(e.message)))return res.status(403).json({ok:false,error:'ECONOMIC_TENANT_CONTEXT_REJECTED'});
       res.status(503).json({ok:false,error:'ECONOMIC_GATE_UNAVAILABLE',detail:e.message});}};}
 return {ensureSchema,evaluate,preview,upsertCost,status,middleware,THRESHOLD,MIN_MARGIN_PCT};
}
module.exports={createFinancialGovernor,THRESHOLD,VERSION};
