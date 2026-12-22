'use strict';
const {randomUUID}=require('node:crypto');
const A=require('../enterprise/sbc-six-payment-agreement.cjs');
const ROOT='/api/sbc/six-payments',PUBLIC='/api/portal/six-payments';
const DATE=x=>x instanceof Date?x.toISOString().slice(0,10):String(x||'').slice(0,10);
const json=x=>typeof x==='string'?JSON.parse(x):x;
const rowMoney=x=>Number(x.amount_cents);
function register(app,{auth,requireTenant,getPool,getCatalog,writerReady,squareReady,squareApi,environment,locationId,rateLimit,ownerPaused,termsApproved,fourTermsApproved=()=>process.env.SBC_FOUR_PAYMENT_TERMS_VERSION===A.FOUR_VERSION}){
 const fail=A.fail;
 const ready=()=>{if(!writerReady()||ownerPaused())fail('INSTALLMENT_WRITER_OR_CHECKOUT_PAUSED',423);};
 const provider=()=>{if(!squareReady()||!locationId()||environment()!=='production')fail('SQUARE_PRODUCTION_NOT_CONFIGURED',503);};
 const safe=(fn)=>async(req,res)=>{res.setHeader('Cache-Control','no-store, private');res.setHeader('Referrer-Policy','no-referrer');try{const result=await fn(req);return res.status(result.status||200).json({ok:true,...result.data});}catch(e){return res.status(e.status||503).json({ok:false,code:e.code||'INSTALLMENT_OPERATION_UNCONFIRMED'});}};
 const owner=req=>{if(req.user?.role!=='owner'||req.user.active===false)fail('OWNER_REQUIRED',403);const t=Number(requireTenant(req));if(!Number.isSafeInteger(t)||t<1)fail('TENANT_REQUIRED',403);return t;};
 const tx=async fn=>{const pool=getPool();if(!pool)fail('MYSQL_UNAVAILABLE',503);const c=await pool.getConnection();try{await c.beginTransaction();const r=await fn(c);if(r?.write)ready();await c.commit();return r;}catch(e){try{await c.rollback()}catch{}throw e}finally{c.release()}};
 const read=async fn=>{const pool=getPool();if(!pool)fail('MYSQL_UNAVAILABLE',503);return fn(pool);};
 const ev=async(c,p,type,actor,detail)=>{const [r]=await c.query('INSERT INTO sbc_six_payment_events(id,plan_id,tenant_id,event_type,actor_id,detail_json) VALUES (?,?,?,?,?,?)',[randomUUID(),p.id,p.tenant_id,type,actor,JSON.stringify(detail)]);if(r.affectedRows!==1)fail('AUDIT_WRITE_UNCONFIRMED',503);};
 const load=async(c,where,args,lock=false)=>{const [rows]=await c.query('SELECT * FROM sbc_six_payment_plans WHERE '+where+' LIMIT 2'+(lock?' FOR UPDATE':''),args);if(rows.length!==1)fail('AGREEMENT_NOT_FOUND',404);const p=rows[0],agreement=json(p.agreement_json);if(A.sha(JSON.stringify(agreement))!==p.agreement_hash||agreement.totalCents!==Number(p.total_cents)||!A.monthsForVersion(agreement.version)||String(agreement.customerId)!==String(p.customer_id))fail('AGREEMENT_INTEGRITY',409);const [installments]=await c.query("SELECT *,DATE_FORMAT(due_date,'%Y-%m-%d') AS due_day FROM sbc_six_payment_installments WHERE plan_id=? ORDER BY installment_no"+(lock?' FOR UPDATE':''),[p.id]);if(!Array.isArray(agreement.installments)||agreement.installments.length!==A.monthsForVersion(agreement.version)||installments.length!==agreement.installments.length||installments.some((s,i)=>Number(s.installment_no)!==i+1||rowMoney(s)!==agreement.installments[i].amountCents||DATE(s.due_day||s.due_date)!==agreement.installments[i].dueDate))fail('INSTALLMENT_SCHEDULE_INTEGRITY',409);return {p,agreement,installments};};
 const loadOwner=(c,req,lock)=>{const t=owner(req);if(!A.UUID.test(req.params.id||''))fail('AGREEMENT_NOT_FOUND',404);return load(c,'id=? AND tenant_id=?',[req.params.id,t],lock);};
 const loadCustomer=(c,req,lock)=>{const token=String(req.get('x-sbc-installment-token')||'');if(!/^[a-f0-9]{64}$/.test(token))fail('AGREEMENT_NOT_FOUND',404);const t=Number(requireTenant(req));if(!Number.isSafeInteger(t)||t<1)fail('TENANT_REQUIRED',403);return load(c,'token_hash=? AND tenant_id=?',[A.sha(token),t],lock);};
 const termReady=version=>version===A.FOUR_VERSION?fourTermsApproved():version===A.VERSION?termsApproved():false;
 const available=(version)=>writerReady()&&!ownerPaused()&&squareReady()&&environment()==='production'&&Boolean(locationId())&&termReady(version);
 function project(x,staff){
  const {p,agreement,installments}=x,paid=installments.filter(s=>s.payment_status==='PAID'),next=installments.find(s=>s.payment_status!=='PAID');
  const configured=installments.every(s=>s.payment_status!=='UNCONFIGURED'&&s.square_link_id&&s.square_order_id&&A.trustedUrl(s.square_url,environment()));
  const readyToSign=available(agreement.version)&&configured&&p.status==='PROPOSED'&&installments.every(s=>s.payment_status==='READY');
  const eligible=available(agreement.version)&&configured&&p.status==='SIGNED'&&p.signed_at&&next&&next.payment_status==='READY';
  return {id:p.id,months:installments.length,agreement,agreementHash:p.agreement_hash,status:p.status,fulfillmentStatus:p.fulfillment_status,configured,readyToSign,checkoutReady:Boolean(eligible),signedAt:p.signed_at||null,signer:p.signer_json?json(p.signer_json):null,paidCents:paid.reduce((n,s)=>n+rowMoney(s),0),balanceCents:Number(p.total_cents)-paid.reduce((n,s)=>n+rowMoney(s),0),paidCount:paid.length,nextNumber:next?Number(next.installment_no):null,nextCheckoutUrl:eligible?A.trustedUrl(next.square_url,environment()):null,installments:installments.map(s=>({number:Number(s.installment_no),dueDate:DATE(s.due_day||s.due_date),amountCents:rowMoney(s),status:s.payment_status,verifiedAt:s.verified_at||null,...staff?{linkId:s.square_link_id||null,orderId:s.square_order_id||null,paymentId:s.square_payment_id||null}:{} })),...staff?{vendorCostCents:Number(p.vendor_cost_cents),createdBy:p.created_by}:{}};
 }
 function guardApproval(version){if(!termReady(version))fail('AGREEMENT_TERMS_NOT_APPROVED',423);}
 async function resolveLink(b){
  if(A.providerId(b?.linkId)){const r=await squareApi('/v2/online-checkout/payment-links/'+encodeURIComponent(b.linkId));if(r.payment_link?.id!==b.linkId)fail('SQUARE_LINK_ID_MISMATCH',409);return r.payment_link;}
  const wanted=A.trustedUrl(b?.url,environment());if(!wanted)fail('SQUARE_LINK_ID_OR_URL_REQUIRED');
  let cursor='';for(let i=0;i<5;i++){const r=await squareApi('/v2/online-checkout/payment-links?limit=100'+(cursor?'&cursor='+encodeURIComponent(cursor):''));const hits=(r.payment_links||[]).filter(l=>A.trustedUrl(l.url,environment())===wanted||A.trustedUrl(l.long_url,environment())===wanted);if(hits.length===1)return hits[0];if(hits.length>1)fail('SQUARE_LINK_AMBIGUOUS',409);cursor=r.cursor;if(!cursor)break;}
  fail('SQUARE_LINK_NOT_FOUND_USE_ID',404);
 }
 const order=async id=>{const r=await squareApi('/v2/orders/'+encodeURIComponent(id));return r.order;};
 // Catalog and plan management are owner-only. One-time checkout is unchanged.
 app.get(ROOT+'/catalog',auth,safe(async req=>{owner(req);return {data:{catalog:A.catalog(getCatalog()),termsVersion:A.FOUR_VERSION,defaultMonths:A.DEFAULT_MONTHS,availableMonths:A.PLAN_MONTHS,activationReady:available(A.FOUR_VERSION),activationByTerm:{4:available(A.FOUR_VERSION),6:available(A.VERSION)}}}}));
 app.get(ROOT+'/customers',auth,safe(async req=>{const tenant=owner(req);return read(async c=>{const [rows]=await c.query("SELECT id,business_name,email FROM sbc_customers WHERE tenant_id=? AND email<>'' AND LOWER(TRIM(status)) NOT IN ('deleted','lost','do not call','do not contact') ORDER BY business_name LIMIT 5001",[tenant]);if(rows.length>5000)fail('CUSTOMER_LIST_TOO_LARGE',409);return {data:{customers:rows}};});}));
 app.get(ROOT,auth,safe(async req=>{const tenant=owner(req);return read(async c=>{const [rows]=await c.query('SELECT id,customer_id,status,fulfillment_status,total_cents,created_at FROM sbc_six_payment_plans WHERE tenant_id=? ORDER BY created_at DESC LIMIT 200',[tenant]);return {data:{plans:rows}};});}));
 app.get(ROOT+'/:id',auth,safe(req=>read(async c=>({data:{plan:project(await loadOwner(c,req,false),true)}}))));
 app.post(ROOT,auth,safe(async req=>{
  ready();const tenant=owner(req),b=req.body||{};if(!A.PLAN_MONTHS.includes(b.months))fail('INVALID_INSTALLMENT_TERM');if(!A.UUID.test(b.requestId||'')||typeof b.customerId!=='string'||!b.customerId||b.customerId.length>80||b.costReviewed!==true||b.scopeApproved!==true)fail('OWNER_SCOPE_COST_REVIEW_REQUIRED');
  const today=new Date().toISOString().slice(0,10);if(typeof b.startDate!=='string'||b.startDate<today||b.startDate>new Date(Date.now()+90*86400000).toISOString().slice(0,10))fail('INVALID_START_DATE');
  return tx(async c=>{
   const [existing]=await c.query('SELECT id FROM sbc_six_payment_plans WHERE tenant_id=? AND request_id=? FOR UPDATE',[tenant,b.requestId]);if(existing.length){return {data:{existing:true,id:existing[0].id,tokenReissueRequired:true}}}
   const [customers]=await c.query('SELECT id,business_name,email,status FROM sbc_customers WHERE tenant_id=? AND id=? LIMIT 2 FOR UPDATE',[tenant,b.customerId]);
   if(customers.length!==1||!customers[0].business_name||!/^\S+@\S+\.\S+$/.test(customers[0].email||'')||['deleted','lost','do not contact','do not call'].includes(String(customers[0].status).trim().toLowerCase()))fail('CUSTOMER_BUSINESS_EMAIL_REQUIRED',409);
   const customer=customers[0],built=A.build({source:getCatalog(),items:b.items,taxCents:b.taxCents,shippingCents:b.shippingCents,scope:b.scope,vendorCostCents:b.vendorCostCents,startDate:b.startDate,businessName:customer.business_name,customerId:customer.id,months:b.months});
   const [open]=await c.query("SELECT id FROM sbc_six_payment_plans WHERE tenant_id=? AND customer_id=? AND status IN ('PROPOSED','SIGNED','REVIEW') FOR UPDATE",[tenant,customer.id]);if(open.length)fail('CUSTOMER_ALREADY_HAS_OPEN_AGREEMENT',409);
   const id=randomUUID(),token=A.newToken(),p={id,tenant_id:tenant};
   const [insert]=await c.query('INSERT INTO sbc_six_payment_plans(id,tenant_id,customer_id,request_id,token_hash,customer_email_hash,agreement_json,agreement_hash,total_cents,vendor_cost_cents,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)',[id,tenant,customer.id,b.requestId,A.sha(token),A.emailHash(customer.email),JSON.stringify(built.agreement),built.hash,built.agreement.totalCents,built.vendorCostCents,String(req.user.id)]);
   if(insert.affectedRows!==1)fail('AGREEMENT_WRITE_UNCONFIRMED',503);
   for(const s of built.agreement.installments){const [w]=await c.query('INSERT INTO sbc_six_payment_installments(plan_id,installment_no,amount_cents,due_date) VALUES (?,?,?,?)',[id,s.number,s.amountCents,s.dueDate]);if(w.affectedRows!==1)fail('SCHEDULE_WRITE_UNCONFIRMED',503);}
   await ev(c,p,'AGREEMENT_CREATED',String(req.user.id),{hash:built.hash,totalCents:built.agreement.totalCents,months:built.agreement.installments.length});
   return {status:201,write:true,data:{id,customerPath:'/sbc-six-payment.html#'+token,agreement:built.agreement,checkoutReady:false}};
  });
 }));
 app.post(ROOT+'/:id/share',auth,safe(async req=>{ready();if(req.body?.confirmRotate!==true)fail('CONFIRM_LINK_ROTATION_REQUIRED');return tx(async c=>{const x=await loadOwner(c,req,true),token=A.newToken();const [w]=await c.query('UPDATE sbc_six_payment_plans SET token_hash=? WHERE id=?',[A.sha(token),x.p.id]);if(w.affectedRows!==1)fail('LINK_ROTATION_UNCONFIRMED',503);await ev(c,x.p,'CUSTOMER_LINK_ROTATED',String(req.user.id),{});return {write:true,data:{customerPath:'/sbc-six-payment.html#'+token}};});}));
 // Attach an exact, unused, distinct Square order. A reusable generic link or an already paid order is not acceptable.
 app.post(ROOT+'/:id/link',auth,safe(async req=>{ready();provider();owner(req);const n=req.body?.number;if(!Number.isInteger(n)||n<1||n>6)fail('INVALID_INSTALLMENT');
  const initial=await read(c=>loadOwner(c,req,false));guardApproval(initial.agreement.version);if(n>initial.installments.length)fail('INVALID_INSTALLMENT');if(initial.p.status!=='PROPOSED'||initial.installments[n-1].square_link_id)fail('LINK_ALREADY_RESERVED_OR_AGREEMENT_SIGNED',409);
  const link=await resolveLink(req.body),proof=A.verifyLink(link,await order(link.order_id),rowMoney(initial.installments[n-1]),locationId(),environment());
  return tx(async c=>{const x=await loadOwner(c,req,true),s=x.installments[n-1];guardApproval(x.agreement.version);if(!s||x.p.status!=='PROPOSED'||s.square_link_id||rowMoney(s)!==rowMoney(initial.installments[n-1]))fail('AGREEMENT_CHANGED',409);
   const [w]=await c.query("UPDATE sbc_six_payment_installments SET square_link_id=?,square_order_id=?,square_url=?,payment_status='READY' WHERE plan_id=? AND installment_no=? AND square_link_id IS NULL",[proof.linkId,proof.orderId,proof.url,x.p.id,n]);if(w.affectedRows!==1)fail('LINK_WRITE_UNCONFIRMED',503);await ev(c,x.p,'SQUARE_LINK_VERIFIED',String(req.user.id),{number:n,linkId:proof.linkId,orderId:proof.orderId});return {write:true,data:{linked:true,number:n}};});
 }));
 // A token only permits viewing a single agreement and signing as the recorded business email.
 app.get(PUBLIC,rateLimit(),safe(req=>read(async c=>({data:{plan:project(await loadCustomer(c,req,false),false)}}))));
 app.post(PUBLIC+'/sign',rateLimit(),safe(async req=>{ready();provider();return tx(async c=>{const x=await loadCustomer(c,req,true),{p,agreement,installments}=x;guardApproval(agreement.version);if(p.status!=='PROPOSED'||p.signed_at||!installments.every(s=>s.payment_status==='READY'&&s.square_link_id&&s.square_order_id))fail('AGREEMENT_NOT_READY_TO_SIGN',409);
  const signer=A.verifyConsent({plan:p,agreement,body:req.body});const [w]=await c.query("UPDATE sbc_six_payment_plans SET signed_at=UTC_TIMESTAMP(),signer_json=?,status='SIGNED' WHERE id=? AND status='PROPOSED' AND signed_at IS NULL",[JSON.stringify(signer),p.id]);if(w.affectedRows!==1)fail('SIGNATURE_SAVE_UNCONFIRMED',503);await ev(c,p,'AGREEMENT_SIGNED','customer',{agreementHash:p.agreement_hash,version:agreement.version});return {write:true,data:{signed:true}};});}));
 async function reconcile(req,isOwner){
  ready();provider();const first=await read(c=>isOwner?loadOwner(c,req,false):loadCustomer(c,req,false));
  if(!first.p.signed_at||!['SIGNED','COMPLETE','REVIEW'].includes(first.p.status))fail('SIGNED_AGREEMENT_REQUIRED',409);
  const evidence=[];
  for(const s of first.installments){
   if(!s.square_order_id)continue;
   const o=await order(s.square_order_id);
   if(o.id!==s.square_order_id||o.location_id!==locationId()||!o.total_money||o.total_money.currency!=='USD'||Number(o.total_money.amount)!==rowMoney(s))fail('SQUARE_ORDER_EVIDENCE_MISMATCH',409);
   const ids=[...new Set((o.tenders||[]).map(t=>t.payment_id).filter(Boolean))];
   if(!ids.length){if(s.payment_status==='PAID')evidence.push({s,status:'REVIEW',id:s.square_payment_id});continue;}
   if(ids.length!==1||!A.providerId(ids[0])){evidence.push({s,status:'REVIEW',id:s.square_payment_id||null});continue;}
   const q=await squareApi('/v2/payments/'+encodeURIComponent(ids[0])),payment=q.payment;
   if(A.verifyPayment(payment,s.square_order_id,rowMoney(s),locationId(),ids[0]))evidence.push({s,status:'PAID',id:ids[0]});
   else if(s.payment_status==='PAID'||payment?.status==='COMPLETED')evidence.push({s,status:'REVIEW',id:s.square_payment_id||null});
  }
  return tx(async c=>{const x=isOwner?await loadOwner(c,req,true):await loadCustomer(c,req,true);if(x.p.agreement_hash!==first.p.agreement_hash||x.installments.some((s,i)=>s.square_order_id!==first.installments[i].square_order_id||s.payment_status!==first.installments[i].payment_status||s.square_payment_id!==first.installments[i].square_payment_id))fail('AGREEMENT_CHANGED_REFRESH',409);
   for(const e of evidence){if(e.s.payment_status===e.status&&e.s.square_payment_id===e.id)continue;const [w]=await c.query('UPDATE sbc_six_payment_installments SET payment_status=?,square_payment_id=?,verified_at=UTC_TIMESTAMP() WHERE plan_id=? AND installment_no=?',[e.status,e.id,x.p.id,e.s.installment_no]);if(w.affectedRows!==1)fail('PAYMENT_WRITE_UNCONFIRMED',503);await ev(c,x.p,e.status==='PAID'?'SQUARE_PAYMENT_VERIFIED':'SQUARE_PAYMENT_REVIEW',isOwner?String(req.user.id):'customer',{number:e.s.installment_no,paymentId:e.id,amountCents:rowMoney(e.s)});const target=x.installments[Number(e.s.installment_no)-1];target.payment_status=e.status;target.square_payment_id=e.id;}
   const review=x.installments.some(s=>s.payment_status==='REVIEW'),all=x.installments.every(s=>s.payment_status==='PAID'),paidFirst=x.installments[0].payment_status==='PAID',status=review?'REVIEW':all?'COMPLETE':'SIGNED';
   const fulfillment=review?'PAYMENT_REVIEW':x.p.fulfillment_status==='DELIVERED'?'DELIVERED':all?'OWNER_FINAL_DELIVERY_REVIEW':paidFirst?'READY_FOR_PRODUCTION':'AWAITING_FIRST_PAYMENT';
   await c.query('UPDATE sbc_six_payment_plans SET status=?,fulfillment_status=? WHERE id=?',[status,fulfillment,x.p.id]);return {write:true,data:{reconciled:true,paidCount:x.installments.filter(s=>s.payment_status==='PAID').length,status,fulfillmentStatus:fulfillment}};});
 }
 app.post(PUBLIC+'/refresh',rateLimit(),safe(req=>reconcile(req,false)));
 app.post(ROOT+'/:id/refresh',auth,safe(req=>reconcile(req,true)));
 // Final delivery is an owner acknowledgement, never an automatic transfer or vendor purchase.
 app.post(ROOT+'/:id/delivery',auth,safe(async req=>{ready();if(req.body?.confirm!=='APPROVE_FINAL_DELIVERY')fail('EXPLICIT_DELIVERY_CONFIRMATION_REQUIRED');await reconcile(req,true);return tx(async c=>{const x=await loadOwner(c,req,true);if(x.p.status!=='COMPLETE'||!x.installments.every(s=>s.payment_status==='PAID'))fail('ALL_INSTALLMENTS_VERIFIED_REQUIRED',409);if(x.p.fulfillment_status==='DELIVERED')return {data:{alreadyRecorded:true}};const [w]=await c.query("UPDATE sbc_six_payment_plans SET fulfillment_status='DELIVERED' WHERE id=? AND status='COMPLETE'",[x.p.id]);if(w.affectedRows!==1)fail('DELIVERY_WRITE_UNCONFIRMED',503);await ev(c,x.p,'OWNER_FINAL_DELIVERY_RECORDED',String(req.user.id),{});return {write:true,data:{delivered:true}};});}));
}
module.exports={register,ROOT,PUBLIC};
