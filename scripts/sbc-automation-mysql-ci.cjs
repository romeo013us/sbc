'use strict';
// Isolated CI only. Four fresh Node processes take the same pre-claim snapshot.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {fork}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const mysql=require('mysql2/promise');
const review=require('../enterprise/sbc-automation-review.cjs');
const voice=require('../enterprise/sbc-voice-dial-policy.cjs');
const mq=require('../enterprise/v56140-monetization-queue.js');
const events=require('../enterprise/sbc-automation-events.cjs');
const env=process.env;
if(env.GITHUB_ACTIONS!=='true'||env.SBC_AUTOMATION_MYSQL_CI!=='YES'||!env.SBC_V6682_CI_MYSQL_PASSWORD)
 throw Error('DISPOSABLE_MYSQL_CI_ONLY');
const opts={host:'127.0.0.1',port:3306,user:'root',password:env.SBC_V6682_CI_MYSQL_PASSWORD,connectionLimit:6};
const database='sbc_automation_ci';
const payload=id=>({event:{event_id:id,type:'payment.updated'}});
async function drain(){
 for(let n=0;n<500&&(mq.status().active||mq.status().queued);n++)await wait(10);
 assert.equal(mq.status().active+mq.status().queued,0);assert.equal(mq.status().lastFault,null);
}
async function child(pool){
 const original=pool.query.bind(pool);
 pool.query=async(sql,args)=>{
  const out=await original(sql,args);
  if(sql.startsWith('SELECT id,tenant_id,attempts')){
   assert.equal(out[0].length,1);
   const start=once(process,'message');process.send('ready');await start;
  }
  return out;
 };
 mq.configure(async job=>{
  await pool.query('INSERT INTO ci_calls (job_id) VALUES (?)',[job.id]);await wait(40);
  return {ok:true,status:'PAID',orderId:'order-1'};
 },{canWrite:()=>true});
 await mq.recover(pool);await drain();
}
async function main(pool){
 const admin=mysql.createPool(opts);
 try{await admin.query('CREATE DATABASE sbc_automation_ci');}finally{await admin.end();}
 const migration=fs.readFileSync('migrations/20261005_002_v56160_event_broker.sql','utf8');
 for(const stmt of migration.split(';').filter(s=>s.trim()))await pool.query(stmt);
 await pool.query(fs.readFileSync('migrations/20261130_001_sbc_connect_messages.sql','utf8'));
 await pool.query(`INSERT INTO sbc_connect_messages_v1 VALUES
 (1,'m1','s','r','fixture','action',UTC_TIMESTAMP()-INTERVAL 31 MINUTE,NULL),
 (1,'m2','s','r','fixture','action',UTC_TIMESTAMP()-INTERVAL 45 MINUTE,UTC_TIMESTAMP()),
 (2,'m3','s','r','fixture','action',UTC_TIMESTAMP()-INTERVAL 2 HOUR,NULL),
 (1,'m4','s','r','fixture','action',UTC_TIMESTAMP(),NULL)`);
 await pool.query('CREATE TABLE ci_calls (job_id VARCHAR(120) NOT NULL)');
 await pool.query('CREATE TABLE sbc_activities (id VARCHAR(80) PRIMARY KEY,activity_type VARCHAR(40),message VARCHAR(500),meta_json TEXT,created_at DATETIME,tenant_id BIGINT NOT NULL)');
 mq.configure(async()=>({ignored:true}),{canWrite:()=>true});
 await mq.ensureTables(pool);
 async function seed(id,tenant=1,status='QUEUED',attempt=0){
  await pool.query(`INSERT INTO sbc_monetization_queue
   (id,tenant_id,event_type,payload_json,status,attempts,idempotency_key,available_at,created_at,updated_at)
   VALUES (?,?,'square.webhook',?,?,?,?,UTC_TIMESTAMP()-INTERVAL 1 MINUTE,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
   [id,tenant,JSON.stringify(payload(id)),status,attempt,'square:'+id]);
 }
 const lookup=async id=>(await pool.query('SELECT status,attempts FROM sbc_monetization_queue WHERE id=?',[id]))[0][0];
 await seed('contended');await seed('foreign',2);await seed('interrupted',1,'RUNNING',1);
 const children=Array.from({length:4},()=>fork(__filename,['worker']));
 const completed=children.map(c=>once(c,'exit'));
 const timer=setTimeout(()=>{for(const c of children)c.kill();},30000);
 try{
  await Promise.all(children.map(async(c,i)=>{
   const ready=await Promise.race([once(c,'message'),completed[i]]);
   assert.equal(ready[0],'ready','worker must take the same queued snapshot before claims');
  }));
  children.forEach(c=>c.send('claim'));
  for(const [code] of await Promise.all(completed))assert.equal(code,0);
 }finally{clearTimeout(timer);children.forEach(c=>{if(c.exitCode===null)c.kill();});}
 assert.equal((await pool.query('SELECT * FROM ci_calls'))[0].length,1);
 assert.deepEqual(await lookup('contended'),{status:'PROCESSED',attempts:1});
 assert.equal((await lookup('foreign')).status,'QUEUED');
 assert.equal((await lookup('interrupted')).status,'RECONCILIATION_REQUIRED');
 assert.equal((await pool.query("SELECT id FROM sbc_revenue_event_jobs WHERE status='ROUTE_PENDING'"))[0].length,1);
 const route=()=>events.routeBatch(pool,1,{canWrite:()=>true});
 await Promise.all(Array.from({length:6},route));
 assert.equal((await pool.query("SELECT id FROM sbc_activities WHERE tenant_id=1 AND activity_type='sbc_automation_handoff'"))[0].length,1);
 const push=id=>mq.enqueue({pool,tenantId:1,eventType:'square.webhook',payload:payload(id),idempotencyKey:'square:'+id});
 const replies=await Promise.all(Array.from({length:25},()=>push('duplicate')));
 assert.equal(replies.filter(r=>!r.duplicate).length,1);
 assert.equal(new Set(replies.map(r=>r.id)).size,1);await drain();
 assert.equal((await lookup(replies[0].id)).attempts,1);
 const failed=async()=>({ok:false,retryableRead:true,code:'SQUARE_READ_UNAVAILABLE'});
 mq.configure(failed,{canWrite:()=>true});
 await seed('temporary');await seed('exhausted',1,'RETRY',7);
 await mq.recover(pool);await drain();await mq.recover(pool);await drain();
 assert.deepEqual(await lookup('temporary'),{status:'RETRY',attempts:1});
 assert.deepEqual(await lookup('exhausted'),{status:'FAILED',attempts:8});
 await assert.rejects(events.transaction(pool,()=>true,async tx=>{
  await events.append(tx,1,'lead.assigned','rollback-check');throw Error('ROLLBACK');
 }),/ROLLBACK/);
 assert.equal((await pool.query("SELECT id FROM sbc_revenue_event_jobs WHERE entity_id='rollback-check'"))[0].length,0);
 await pool.query('CREATE TABLE sbc_customers (tenant_id BIGINT,id VARCHAR(80),phone VARCHAR(40),assigned_to VARCHAR(80),status VARCHAR(40))');
 await pool.query('CREATE TABLE sbc_lead_consent_registry (id INT,tenant_id BIGINT,contact_id VARCHAR(80),phone VARCHAR(40),suppressed TINYINT)');
 await pool.query('CREATE TABLE sbc_revenue_touch_suppression (id INT,tenant_id BIGINT,contact_id VARCHAR(80),channel VARCHAR(30),suppressed TINYINT)');
 await pool.query('CREATE TABLE sbc_revenue_control (tenant_id BIGINT,global_kill TINYINT,outbound_kill TINYINT,sales_kill TINYINT)');
 await pool.query('INSERT INTO sbc_revenue_control VALUES (1,0,0,0)');
 const phone='+13055550147';
 await pool.query("INSERT INTO sbc_customers VALUES (1,'acct','(305) 555-0147','rep','Lead')");
 await pool.query("INSERT INTO sbc_lead_consent_registry VALUES (1,2,'foreign','3055550147',1)");
 const reserve=n=>voice.reserveLegacy({pool,writerReady:()=>true,verdict:{allowed:true,to:phone,tenantId:1,role:'caller',userId:'rep'},callSid:'CA'+n.repeat(32)});
 await reserve('a');
 await assert.rejects(reserve('a'),{code:'ER_DUP_ENTRY'});
 await pool.query("INSERT INTO sbc_revenue_touch_suppression VALUES (1,1,'acct','voice',1)");
 await assert.rejects(reserve('b'),/DNC_PHONE_SUPPRESSED/);
 await pool.query("UPDATE sbc_revenue_touch_suppression SET suppressed=0 WHERE tenant_id=1");
 await pool.query("INSERT INTO sbc_lead_consent_registry VALUES (2,1,'other','+1 305-555-0147',1)");
 await assert.rejects(reserve('b'),/DNC_PHONE_SUPPRESSED/);
 await pool.query("UPDATE sbc_lead_consent_registry SET suppressed=0 WHERE tenant_id=1");
 await pool.query("UPDATE sbc_revenue_control SET outbound_kill=1 WHERE tenant_id=1");
 await assert.rejects(reserve('b'),/OUTBOUND_PAUSED/);
 await pool.query("UPDATE sbc_revenue_control SET outbound_kill=0 WHERE tenant_id=1");
 const contenders=await Promise.allSettled(['b','c','d','e'].map(reserve));
 assert.equal(contenders.filter(x=>x.status==='fulfilled').length,1);
 // The current voice policy intentionally has no arbitrary per-number rolling cap.
 await reserve('f');
 await pool.query("UPDATE sbc_activities SET created_at=UTC_TIMESTAMP()-INTERVAL 26 HOUR WHERE activity_type='sbc_legacy_voice_permit' AND tenant_id=1");
 await reserve('0');
 await pool.query("ALTER TABLE sbc_customers ADD COLUMN updated_at DATETIME, ADD COLUMN email VARCHAR(255) DEFAULT 'valid@fixture.test', ADD COLUMN source VARCHAR(100) DEFAULT 'Research', ADD COLUMN industry VARCHAR(120) DEFAULT 'Retail', ADD COLUMN follow_up DATE NULL, ADD COLUMN website VARCHAR(500) DEFAULT ''");
 await pool.query('CREATE TABLE sbc_quotes (id VARCHAR(80),tenant_id BIGINT,status VARCHAR(40),updated_at DATETIME,valid_until DATE NULL)');
 await pool.query("INSERT INTO sbc_customers (id,tenant_id,status,updated_at) VALUES ('stale',1,'New',UTC_TIMESTAMP()-INTERVAL 5 HOUR),('recent',1,'New',UTC_TIMESTAMP()),('other',2,'New',UTC_TIMESTAMP()-INTERVAL 8 HOUR)");
 await pool.query("INSERT INTO sbc_quotes (id,tenant_id,status,updated_at) VALUES ('old',1,'Sent',UTC_TIMESTAMP()-INTERVAL 6 DAY),('won',1,'Accepted',UTC_TIMESTAMP()-INTERVAL 8 DAY)");
 await pool.query("UPDATE sbc_customers SET email=CONCAT(id,'@fixture.test') WHERE tenant_id=1");
 await pool.query("UPDATE sbc_customers SET phone='+13055550147' WHERE id='acct' AND tenant_id=1");
 await pool.query("CREATE TABLE sbc_renewals (id VARCHAR(80),tenant_id BIGINT,service VARCHAR(255),status VARCHAR(40),due_date DATE,updated_at DATETIME)");
 await pool.query("CREATE TABLE sbc_orders (id VARCHAR(80),tenant_id BIGINT,status VARCHAR(40),price DECIMAL(12,2),notes TEXT,updated_at DATETIME)");
 await pool.query("CREATE TABLE sbc_fulfillment_jobs (id VARCHAR(100),tenant_id BIGINT,order_id VARCHAR(80),vendor VARCHAR(60),status VARCHAR(60),vendor_status VARCHAR(80),vendor_order_number VARCHAR(120),updated_at DATETIME)");
 assert.equal(await review.discover(pool,1,()=>true),2);
 assert.equal(await review.discover(pool,1,()=>true),0);
 const delivered=await route();
 assert.equal(delivered.created,3,'two alerts and one previous terminal payment hold');
 await assert.rejects(review.discover(pool,1,()=>false),/WRITER_CLOSED/);
 const evidence=await require('../enterprise/sbc-automation-scorecard.cjs').read({
  pool,tenant:1,db:{customers:[],customerMessages:[]},now:Date.now(),heartbeat:'FRESH',writerReady:true
 });
 assert.deepEqual(evidence.missing,[]);
 assert.equal(evidence.checks.schema,true);
 assert.equal(evidence.checks.strict,true);
 assert.equal(evidence.billing.queued,0);
 assert.equal(evidence.billing.held,1);
 assert.equal(evidence.billing.failed,1);
 assert.equal(evidence.billing.retries,1);
 assert.equal(evidence.handoffs.logged,4);
 assert.equal(evidence.leads.stale,1);
 assert.equal(evidence.quotes.stalled,1);
 assert.deepEqual(evidence.messaging,{unread:1,actionRequired:1});
 assert.equal(evidence.state,'REVIEW');
 // Wave 2: exact tenant scope, one durable review per record/topic, no source writes.

 await pool.query("INSERT INTO sbc_customers (id,tenant_id,status,phone,email,source,industry,follow_up,updated_at) VALUES ('normalize',1,'Lead','3055550111',' Owner@fixture.test ','Research','Retail',NULL,UTC_TIMESTAMP()),('dupe-a',1,'Lead','+13055550112','a@fixture.test','Research','Retail',NULL,UTC_TIMESTAMP()),('dupe-b',1,'Lead','(305) 555-0112','b@fixture.test','Research','Retail',NULL,UTC_TIMESTAMP()),('no-source',1,'Lead','+13055550113','c@fixture.test','','Retail',NULL,UTC_TIMESTAMP()),('due',1,'Lead','+13055550114','d@fixture.test','Research','Retail',UTC_DATE()-INTERVAL 1 DAY,UTC_TIMESTAMP()),('foreign-due',2,'Lead','+13055550114','d@fixture.test','','Retail',UTC_DATE()-INTERVAL 1 DAY,UTC_TIMESTAMP()),('blocked-due',1,'DNC','+13055550115','e@fixture.test','','Retail',UTC_DATE()-INTERVAL 1 DAY,UTC_TIMESTAMP())");
 await pool.query("INSERT INTO sbc_quotes VALUES ('expired',1,'Sent',UTC_TIMESTAMP(),UTC_DATE()-INTERVAL 1 DAY),('accepted-expired',1,'Accepted',UTC_TIMESTAMP(),UTC_DATE()-INTERVAL 1 DAY),('foreign-expired',2,'Sent',UTC_TIMESTAMP(),UTC_DATE()-INTERVAL 1 DAY)");
 await pool.query("INSERT INTO sbc_renewals VALUES ('domain-due',1,'Domain renewal','Upcoming',UTC_DATE()+INTERVAL 5 DAY,UTC_TIMESTAMP()),('domain-other',2,'Domain renewal','Upcoming',UTC_DATE()+INTERVAL 5 DAY,UTC_TIMESTAMP()),('domain-paid',1,'Domain renewal','Renewed',UTC_DATE()+INTERVAL 5 DAY,UTC_TIMESTAMP())");
 const [beforeWave]=await pool.query('SELECT * FROM sbc_customers ORDER BY tenant_id,id');
 const [beforeQuotes]=await pool.query('SELECT * FROM sbc_quotes ORDER BY tenant_id,id');
 const [beforeRenewals]=await pool.query('SELECT * FROM sbc_renewals ORDER BY tenant_id,id');
 assert.equal(await review.discoverWave2(pool,1,()=>true),8);
 assert.equal(await review.discoverWave2(pool,1,()=>true),0);
 const [wave]=await pool.query("SELECT event_type,entity_id FROM sbc_revenue_event_jobs WHERE tenant_id=1 AND event_type IN ('lead.normalize','lead.duplicate','lead.source','lead.followup','quote.expired','domain.renewal') ORDER BY event_type,entity_id");
 assert.deepEqual(wave.map(x=>[x.event_type,x.entity_id]),[['domain.renewal','domain-due'],['lead.duplicate','dupe-a'],['lead.duplicate','dupe-b'],['lead.followup','due'],['lead.normalize','dupe-b'],['lead.normalize','normalize'],['lead.source','no-source'],['quote.expired','expired']]);
 assert.equal((await route()).created,8);
 assert.deepEqual((await pool.query('SELECT * FROM sbc_customers ORDER BY tenant_id,id'))[0],beforeWave);
 assert.deepEqual((await pool.query('SELECT * FROM sbc_quotes ORDER BY tenant_id,id'))[0],beforeQuotes);
 assert.deepEqual((await pool.query('SELECT * FROM sbc_renewals ORDER BY tenant_id,id'))[0],beforeRenewals);
 await assert.rejects(review.discoverWave2(pool,1,()=>false),/WRITER_CLOSED/);
 console.log('PASS Wave 2: six review topics, tenant isolation, duplicate suppression and unchanged source records');
 // Wave 4: only actual stored provider states qualify; malformed notes and QA work never become collection instructions.
 const checkout=(id,state,extra={})=>JSON.stringify({squareOrderId:'sq-'+id,squarePaymentLinkId:'link-'+id,squarePaymentStatus:state,...extra});
 const seedCheckout=async(id,tenant,status,notes,age=48)=>pool.query('INSERT INTO sbc_orders VALUES (?,?,?,?,?,UTC_TIMESTAMP()-INTERVAL ? HOUR)',[id,tenant,status,199,notes,age]);
 await seedCheckout('stale-checkout',1,'New',checkout('stale','PENDING'));
 await seedCheckout('failed-checkout',1,'New',checkout('failed','FAILED'));
 await seedCheckout('unresolved-checkout',1,'New',checkout('unknown','PENDING',{checkoutLinkStatus:'RECONCILIATION_REQUIRED'}),1);
 await seedCheckout('recent-checkout',1,'New',checkout('recent','PENDING'),1);
 await seedCheckout('paid-checkout',1,'Paid',checkout('paid','COMPLETED',{squarePaymentId:'pay-paid'}));
 await seedCheckout('refunded-checkout',1,'Refunded',checkout('refund','FAILED'));
 await seedCheckout('foreign-checkout',2,'New',checkout('foreign','FAILED'));
 await seedCheckout('bad-json',1,'New','{invalid');
 await seedCheckout('qa-checkout',1,'New',checkout('qa','FAILED',{sbcTest:true}));
 await seedCheckout('already-captured',1,'New',checkout('captured','PENDING',{squarePaymentId:'pay-existing'}));
 const [beforeFinanceWave]=await pool.query('SELECT * FROM sbc_orders ORDER BY tenant_id,id');
 assert.equal(await review.discoverWave4(pool,1,()=>true),3);
 assert.equal(await review.discoverWave4(pool,1,()=>true),0);
 const [financeWave]=await pool.query("SELECT event_type,entity_id FROM sbc_revenue_event_jobs WHERE tenant_id=1 AND event_type IN ('checkout.stale','checkout.failed','checkout.reconcile') ORDER BY event_type,entity_id");
 assert.deepEqual(financeWave.map(x=>[x.event_type,x.entity_id]),[['checkout.failed','failed-checkout'],['checkout.reconcile','unresolved-checkout'],['checkout.stale','stale-checkout']]);
 assert.equal((await route()).created,3);
 assert.deepEqual((await pool.query('SELECT * FROM sbc_orders ORDER BY tenant_id,id'))[0],beforeFinanceWave);
 await assert.rejects(review.discoverWave4(pool,1,()=>false),/WRITER_CLOSED/);
 console.log('PASS Wave 4: payment exceptions routed once, no source changes, no external collection');
 // Wave 5: supplier exceptions are reviews, never purchases, deletion or delivery confirmation.
 const seedJob=(id,tenant,orderId,vendor,status,vstatus,receipt)=>pool.query('INSERT INTO sbc_fulfillment_jobs VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP())',[id,tenant,orderId,vendor,status,vstatus,receipt]);
 await seedJob('orphan',1,'missing-order','internal','ready','','');
 await seedJob('foreign-parent',1,'foreign-checkout','internal','ready','','');
 await seedJob('backorder',1,'paid-checkout','vistaprint','submitted','backordered','VP12345');
 await seedJob('missing-receipt',1,'paid-checkout','fouroverfour','submitted','submitted','');
 await seedJob('delivered-mismatch',1,'paid-checkout','vistaprint','shipped','delivered','VP67890');
 await seedJob('healthy',1,'paid-checkout','vistaprint','submitted','submitted','VP12346');
 await seedJob('completed',1,'paid-checkout','vistaprint','completed','delivered','VP12347');
 await seedJob('cancelled',1,'missing-order','vistaprint','cancelled','backordered','');
 await seedJob('foreign-job',2,'missing-order','vistaprint','submitted','backordered','');
 await seedJob('internal-job',1,'paid-checkout','internal','submitted','submitted','');
 const [beforeVendorWave]=await pool.query('SELECT * FROM sbc_fulfillment_jobs ORDER BY tenant_id,id');
 assert.equal(await review.discoverWave5(pool,1,()=>true),5);
 assert.equal(await review.discoverWave5(pool,1,()=>true),0);
 const [vendorWave]=await pool.query("SELECT event_type,entity_id FROM sbc_revenue_event_jobs WHERE tenant_id=1 AND event_type IN ('fulfillment.orphan','vendor.backorder','vendor.receipt','vendor.delivery') ORDER BY event_type,entity_id");
 assert.deepEqual(vendorWave.map(x=>[x.event_type,x.entity_id]),[['fulfillment.orphan','foreign-parent'],['fulfillment.orphan','orphan'],['vendor.backorder','backorder'],['vendor.delivery','delivered-mismatch'],['vendor.receipt','missing-receipt']]);
 assert.equal((await route()).created,5);
 assert.deepEqual((await pool.query('SELECT * FROM sbc_fulfillment_jobs ORDER BY tenant_id,id'))[0],beforeVendorWave);
 await assert.rejects(review.discoverWave5(pool,1,()=>false),/WRITER_CLOSED/);
 console.log('PASS Wave 5: orphan, supplier backorder, missing receipt and delivery mismatch reviews');
 // Wave 6: a renewal reused for a new billing period must not inherit the old review key.
 await pool.query("INSERT INTO sbc_renewals VALUES ('hosting-due',1,'Managed hosting','Upcoming',UTC_DATE()+INTERVAL 5 DAY,UTC_TIMESTAMP()),('care-overdue',1,'Website care','Overdue',UTC_DATE()-INTERVAL 1 DAY,UTC_TIMESTAMP()),('care-future',1,'Website care','Upcoming',UTC_DATE()+INTERVAL 45 DAY,UTC_TIMESTAMP()),('care-renewed',1,'Website care','Renewed',UTC_DATE()-INTERVAL 1 DAY,UTC_TIMESTAMP()),('foreign-care',2,'Website care','Overdue',UTC_DATE()-INTERVAL 1 DAY,UTC_TIMESTAMP())");
 const [beforeRetention]=await pool.query('SELECT * FROM sbc_renewals ORDER BY tenant_id,id');
 assert.equal(await review.discoverWave6(pool,1,()=>true),2);
 assert.equal(await review.discoverWave6(pool,1,()=>true),0);
 const [retention]=await pool.query("SELECT event_type,entity_id FROM sbc_revenue_event_jobs WHERE tenant_id=1 AND event_type IN ('renewal.upcoming','renewal.overdue') ORDER BY event_type,entity_id");
 const [[days]]=await pool.query("SELECT DATE_FORMAT(UTC_DATE()+INTERVAL 5 DAY,'%Y-%m-%d') upcoming,DATE_FORMAT(UTC_DATE()-INTERVAL 1 DAY,'%Y-%m-%d') overdue");
 assert.deepEqual(retention.map(x=>[x.event_type,x.entity_id]),[['renewal.overdue','care-overdue:'+days.overdue],['renewal.upcoming','hosting-due:'+days.upcoming]]);
 assert.equal((await route()).created,2);
 assert.deepEqual((await pool.query('SELECT * FROM sbc_renewals ORDER BY tenant_id,id'))[0],beforeRetention);
 await pool.query("UPDATE sbc_renewals SET due_date=UTC_DATE()+INTERVAL 6 DAY WHERE tenant_id=1 AND id='hosting-due'");
 assert.equal(await review.discoverWave6(pool,1,()=>true),1,'new due date receives a distinct review');
 assert.equal(await review.discoverWave6(pool,1,()=>true),0);
 assert.equal((await route()).created,1);
 await assert.rejects(review.discoverWave6(pool,1,()=>false),/WRITER_CLOSED/);
 console.log('PASS Wave 6: renewal stages and repeat billing-cycle identity, no billing changes');
 // Wave 7: missing assigned dial numbers, possible company-domain duplicates, and aged supplier jobs.
 await pool.query("INSERT INTO sbc_customers (id,tenant_id,status,phone,email,source,industry,assigned_to,website,updated_at) VALUES ('no-dial',1,'Lead','','owner@dial.test','Research','Retail','rep','',UTC_TIMESTAMP()),('bad-dial',1,'Lead','123','bad@dial.test','Research','Retail','rep','',UTC_TIMESTAMP()),('unassigned-no-dial',1,'Lead','','unassigned@dial.test','Research','Retail','','',UTC_TIMESTAMP()),('blocked-no-dial',1,'DNC','','blocked@dial.test','Research','Retail','rep','',UTC_TIMESTAMP()),('foreign-no-dial',2,'Lead','','foreign@dial.test','Research','Retail','rep','',UTC_TIMESTAMP()),('domain-a',1,'Lead','+13055550121','a@domain.test','Research','Retail','','https://www.business.test/contact',UTC_TIMESTAMP()),('domain-b',1,'Lead','+13055550122','b@domain.test','Research','Retail','','http://business.test/',UTC_TIMESTAMP()),('foreign-domain',2,'Lead','+13055550123','f@domain.test','Research','Retail','','https://business.test',UTC_TIMESTAMP()),('shared-a',1,'Lead','+13055550124','s1@domain.test','Research','Retail','','https://facebook.com/a',UTC_TIMESTAMP()),('shared-b',1,'Lead','+13055550125','s2@domain.test','Research','Retail','','https://facebook.com/b',UTC_TIMESTAMP()),('malformed-domain',1,'Lead','+13055550126','m@domain.test','Research','Retail','','https://business.test@other.test',UTC_TIMESTAMP())");
 await seedJob('supplier-aging',1,'paid-checkout','vistaprint','submitted','submitted','VP-AGING');
 await seedJob('supplier-recent',1,'paid-checkout','vistaprint','submitted','submitted','VP-RECENT');
 await seedJob('supplier-aged-canceled',1,'paid-checkout','vistaprint','cancelled','submitted','VP-CANCEL');
 await seedJob('supplier-aged-foreign',2,'foreign-checkout','vistaprint','submitted','submitted','VP-FOREIGN');
 await seedJob('supplier-aged-backorder',1,'paid-checkout','vistaprint','submitted','backordered','VP-BACKORDER');
 await pool.query("UPDATE sbc_fulfillment_jobs SET updated_at=UTC_TIMESTAMP()-INTERVAL 8 DAY WHERE id IN ('supplier-aging','supplier-aged-canceled','supplier-aged-foreign','supplier-aged-backorder')");
 const [beforeLead7]=await pool.query('SELECT * FROM sbc_customers ORDER BY tenant_id,id');
 const [beforeVendor7]=await pool.query('SELECT * FROM sbc_fulfillment_jobs ORDER BY tenant_id,id');
 assert.equal(await review.discoverWave7(pool,1,()=>true),5);
 assert.equal(await review.discoverWave7(pool,1,()=>true),0);
 const [wave7]=await pool.query("SELECT event_type,entity_id FROM sbc_revenue_event_jobs WHERE tenant_id=1 AND event_type IN ('lead.phone.review','lead.domain.review','vendor.aging') ORDER BY event_type,entity_id");
 assert.deepEqual(wave7.map(x=>[x.event_type,x.entity_id]),[['lead.domain.review','domain-a'],['lead.domain.review','domain-b'],['lead.phone.review','bad-dial'],['lead.phone.review','no-dial'],['vendor.aging','supplier-aging']]);
 assert.equal((await route()).created,5);
 assert.deepEqual((await pool.query('SELECT * FROM sbc_customers ORDER BY tenant_id,id'))[0],beforeLead7);
 assert.deepEqual((await pool.query('SELECT * FROM sbc_fulfillment_jobs ORDER BY tenant_id,id'))[0],beforeVendor7);
 await assert.rejects(review.discoverWave7(pool,1,()=>false),/WRITER_CLOSED/);
 console.log('PASS Wave 7: assigned phone readiness, duplicate company domains, supplier aging and tenant fences');





 // Wave 8: recurring checkout exceptions are internal reviews, never provider or entitlement changes.
 const monthly={plan:'business',amount:9900,variation:'variation_fixture',termsVersion:'office-box-monthly-v1',location:'location_fixture',environment:'production',cadence:'MONTHLY',currency:'USD',acceptedAt:'2026-12-01T12:00:00.000Z',customerId:'customer_fixture',requestKey:'fixture-reservation'};
 const subNotes=(extra={})=>JSON.stringify({officeBoxSku:'OFFICE_BOX_BUSINESS',monthlyCheckout:monthly,...extra});
 const subOrder=async(id,tenant,status,notes,hours=48)=>pool.query("INSERT INTO sbc_orders VALUES (?,?,?,?,?,UTC_TIMESTAMP()-INTERVAL ? HOUR)",[id,tenant,status,99,notes,hours]);
 await subOrder('ob-stalled',1,'Pending',subNotes());
 await subOrder('ob-recent',1,'Pending',subNotes(),1);
 await subOrder('ob-linked',1,'Pending',subNotes({squareOrderId:'sq-order-1',squarePaymentLinkId:'sq-link-1'}));
 await subOrder('ob-partial',1,'Pending',subNotes({squareOrderId:'sq-order-2'}));
 await subOrder('ob-paid',1,'Paid',subNotes({squarePaymentId:'sq-pay-1',squareOrderId:'sq-order-3',squarePaymentStatus:'PAID'}));
 await subOrder('ob-status-only',1,'Paid',subNotes());
 await subOrder('ob-legacy',1,'Paid',JSON.stringify({officeBoxSku:'OFFICE_BOX_BUSINESS'}));
 await subOrder('ob-reversed',1,'Refunded',subNotes({squarePaymentId:'sq-pay-4'}));
 await subOrder('ob-cancel',1,'Canceled',subNotes({squarePaymentId:'sq-pay-5'}));
 await subOrder('ob-qa',1,'Paid',subNotes({sbcTest:true}));
 await subOrder('ob-foreign',2,'Paid',subNotes());
 const [beforeSubscription]=await pool.query('SELECT * FROM sbc_orders ORDER BY tenant_id,id');
 let subCreated=0;for(let i=0;i<5;i++)subCreated+=await review.discoverWave8(pool,1,()=>true);
 assert.equal(subCreated,7);assert.equal(await review.discoverWave8(pool,1,()=>true),0);
 const [subEvents]=await pool.query("SELECT event_type,entity_id FROM sbc_revenue_event_jobs WHERE tenant_id=1 AND event_type IN ('officebox.checkout.review','officebox.recurring.review','officebox.reversal.review') ORDER BY event_type,entity_id");
 assert.deepEqual(subEvents.map(x=>[x.event_type,x.entity_id]),[['officebox.checkout.review','ob-partial'],['officebox.checkout.review','ob-stalled'],['officebox.recurring.review','ob-legacy'],['officebox.recurring.review','ob-paid'],['officebox.recurring.review','ob-status-only'],['officebox.reversal.review','ob-cancel'],['officebox.reversal.review','ob-reversed']]);
 assert.equal((await route()).created,7);
 assert.deepEqual((await pool.query('SELECT * FROM sbc_orders ORDER BY tenant_id,id'))[0],beforeSubscription);
 await assert.rejects(review.discoverWave8(pool,1,()=>false),/WRITER_CLOSED/);
 console.log('PASS Wave 8: monthly reservation, recurring evidence and reversal reviews; source and tenant isolation');
 // Exercise all ten lifecycle predicates and all 33 rechecks using the real broker.
 const lifecycle=require('../enterprise/sbc-lifecycle-automation.cjs');
 const follow=require('../enterprise/sbc-review-follow-through.cjs');
 await pool.query("ALTER TABLE sbc_quotes ADD COLUMN customer_id VARCHAR(80) DEFAULT 'acct'");
 await pool.query("ALTER TABLE sbc_orders ADD COLUMN customer_id VARCHAR(80) DEFAULT 'acct'");
 await pool.query("ALTER TABLE sbc_renewals ADD COLUMN customer_id VARCHAR(80) DEFAULT 'acct', ADD COLUMN amount DECIMAL(12,2) DEFAULT 49");
 await pool.query("ALTER TABLE sbc_fulfillment_jobs ADD COLUMN lease_until DATETIME NULL");
 await pool.query("INSERT INTO sbc_customers (tenant_id,id,phone,email,status,industry,updated_at) VALUES (1,'fixme','','','Lead','',UTC_TIMESTAMP()-INTERVAL 2 HOUR),(2,'fixme','','','Lead','',UTC_TIMESTAMP()-INTERVAL 3 HOUR)");
 await pool.query("INSERT INTO sbc_quotes (tenant_id,id,status,customer_id,updated_at) VALUES (1,'missing-client','Sent','other',UTC_TIMESTAMP())");
 await pool.query("INSERT INTO sbc_orders (tenant_id,id,status,customer_id,price,updated_at) VALUES (1,'unlinked','Paid','other',0,UTC_TIMESTAMP())");
 await pool.query("INSERT INTO sbc_renewals (tenant_id,id,service,status,customer_id,amount,due_date,updated_at) VALUES (1,'repair','Hosting','Due','other',0,UTC_DATE(),UTC_TIMESTAMP())");
 await pool.query("INSERT INTO sbc_fulfillment_jobs (tenant_id,id,status,lease_until,updated_at) VALUES (1,'expired','processing',UTC_TIMESTAMP()-INTERVAL 1 MINUTE,UTC_TIMESTAMP())");
 const sweep=lifecycle.createSweep();
 for(let n=0;n<6;n++)assert.equal((await sweep(pool,1,()=>true,{})).held,0);
 const [detected]=await pool.query("SELECT tenant_id,event_type,entity_id FROM sbc_revenue_event_jobs WHERE event_type LIKE 'lifecycle.%'");
 assert.equal(new Set(detected.map(r=>r.event_type)).size,10);assert(detected.every(r=>Number(r.tenant_id)===1));
 for(let i=0;i<8;i++)if(!(await route()).remaining)break;
 const runReviews=async()=>{
  const run=follow.createCycle();
  for(let i=0;i<5;i++)assert.equal((await run({pool,tenant:1,canWrite:()=>true})).held,0,'one of the bounded SQL rechecks failed');
 };
 const kind='lifecycle.lead.no_contact';
 const one=" WHERE tenant_id=1 AND entity_type='sbc_automation' AND event_type=? AND entity_id='fixme'";
 const current=async()=>JSON.parse((await pool.query('SELECT payload_json FROM sbc_revenue_event_jobs'+one,[kind]))[0][0].payload_json).review;
 const advance=async()=>pool.query("UPDATE sbc_revenue_event_jobs SET next_attempt_at=UTC_TIMESTAMP()-INTERVAL 1 SECOND, payload_json=JSON_SET(payload_json,'$.review.checked',TIMESTAMPDIFF(SECOND,'1970-01-01',UTC_TIMESTAMP())-150)"+one,[kind]);
 await pool.query("UPDATE sbc_revenue_event_jobs SET created_at=UTC_TIMESTAMP()-INTERVAL 2 DAY"+one,[kind]);
 await runReviews();assert.equal((await current()).state,'ESCALATED');
 assert.equal((await follow.summary(pool,2)).priorities.length,0);
 assert((await follow.summary(pool,1)).counts.ESCALATED>=1);
 await pool.query("UPDATE sbc_customers SET email='recovered@example.test' WHERE tenant_id=1 AND id='fixme'");
 await advance();await runReviews();assert.equal((await current()).state,'CHECKING');
 await advance();await runReviews();assert.equal((await current()).state,'CLEARED');
 await pool.query("UPDATE sbc_customers SET email='' WHERE tenant_id=1 AND id='fixme'");
 await advance();await runReviews();assert.equal((await current()).state,'OPEN');
 const [unique]=await pool.query('SELECT id FROM sbc_revenue_event_jobs'+one,[kind]);assert.equal(unique.length,1);
 assert.equal((await pool.query("SELECT email FROM sbc_customers WHERE tenant_id=2 AND id='fixme'"))[0][0].email,'');
 console.log('PASS MySQL 8: ten lifecycle checks, 33 rechecks, priority, verified clearing, recurrence and tenant scope');
 // Real MySQL checkpoint proof: concurrent workers, one counted page, durable replay and tenant scope.
 const checkpoint=require('../enterprise/sbc-officebox-sync-checkpoint.cjs');
 await pool.query(`CREATE TABLE sbc_agent_memory (
  memory_id VARCHAR(120) PRIMARY KEY,tenant_id BIGINT NOT NULL,scope_type VARCHAR(60) NOT NULL,
  scope_id VARCHAR(160) NOT NULL,memory_key VARCHAR(140) NOT NULL,value_json LONGTEXT NOT NULL,
  sensitivity VARCHAR(30) NOT NULL,source_agent VARCHAR(60) NOT NULL,created_at DATETIME NOT NULL,updated_at DATETIME NOT NULL,
  UNIQUE KEY uq_agent_memory(tenant_id,scope_type,scope_id,memory_key)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
 let checkpointCalls=0,checkpointClock=Date.now(),releasePage,markStarted;
 const startedPage=new Promise(r=>markStarted=r),heldPage=new Promise(r=>releasePage=r);
 const syncAudit=async()=>{checkpointCalls++;markStarted();await heldPage;return {schema:1,examined:1,excluded:0,activated:1,pending:0,expired:0,held:0,externalCalls:1,completePage:true,nextCursor:null,checkedAt:new Date(checkpointClock).toISOString(),readOnly:true,inventoryVerified:false,entitlementsVerified:false,paymentProviderVerified:false,productionCertified:false,activationCreated:false};};
 const syncOpts={tenant:1,scanId:'a'.repeat(32),page:0,clock:()=>checkpointClock,canRead:()=>true,audit:syncAudit};
 const step=()=>checkpoint.advance({...syncOpts,store:checkpoint.createStore(pool,1,()=>true)});
 const firstPage=step();await Promise.race([startedPage,firstPage.then(()=>{throw Error('CHECKPOINT_PAGE_DID_NOT_WAIT');})]);
 try{await assert.rejects(step(),/SYNC_CHECKPOINT_BUSY/);}finally{releasePage();}
 const firstReceipt=await firstPage;
 assert.equal(firstReceipt.state,'COMPLETE');assert.equal(firstReceipt.totals.examined,1);
 assert.equal((await step()).replayed,true);assert.equal(checkpointCalls,1);
 const otherReceipt=await checkpoint.advance({...syncOpts,tenant:2,store:checkpoint.createStore(pool,2,()=>true)});
 assert.equal(otherReceipt.totals.examined,1);assert.equal(checkpointCalls,2);
 assert.equal((await pool.query("SELECT COUNT(*) AS n FROM sbc_agent_memory WHERE scope_type='officebox_sync'"))[0][0].n,2);
 console.log('PASS MySQL 8: durable Office Box checkpoint, concurrent claim exclusion, replay and tenant fencing');
 // Independent watchdog uses the real private memory table and reads committed receipts.
 const watchdog=require('../enterprise/sbc-enterprise-watchdog.cjs');
 const watchNow=Date.now(),watchKey='delivery:WORK_HELD';
 const observeWatch=(at,held)=>watchdog.observe({mode:'enabled',running:false,lastStartedAt:new Date(at-1000).toISOString(),lastCompletedAt:new Date(at).toISOString(),lanes:{delivery:{status:'completed',held,remaining:0,eligible:1,created:0}}},at,true,['delivery']);
 const persistWatch=(tenant,at,held)=>watchdog.record({pool,tenant,now:at,observation:observeWatch(at,held),canWrite:()=>true});
 assert.equal((await persistWatch(1,watchNow,2)).incidents[watchKey].state,'OPEN');
 assert.equal((await watchdog.read({pool,tenant:2,clock:()=>watchNow})).state,'NOT_VERIFIED');
 assert.equal((await persistWatch(1,watchNow+60000,0)).incidents[watchKey].state,'RECOVERY_PENDING');
 assert.equal((await persistWatch(1,watchNow+120000,0)).incidents[watchKey].state,'RECOVERED');
 assert.equal((await watchdog.read({pool,tenant:1,clock:()=>watchNow+600000})).state,'STALE');
 await assert.rejects(watchdog.record({pool,tenant:1,now:watchNow+180000,observation:observeWatch(watchNow+180000,3),canWrite:()=>false}),/WRITER_CLOSED/);
 assert.equal((await watchdog.read({pool,tenant:1,clock:()=>watchNow+180000})).incidents[watchKey].state,'RECOVERED');
 console.log('PASS MySQL 8: independent watchdog durable incidents, two-cycle recovery, stale evidence and tenant fencing');

 // Real workspace JSON, routing snapshots, scoped lead status and task proofs.
 {
  const inbound=require('../enterprise/sbc-inbound-rules.cjs');
  const {createSupervisor}=require('../enterprise/revenue-autopilot-supervisor-v552.js');
  const snapshot=require('../enterprise/integration/sbc-snapshot-tenants.cjs');
  const research=require('../enterprise/sbc-phone-research-handoffs.cjs');
  const tenant=9081,db={customers:[],tasks:[],customerMessages:[],
    users:[{id:'rep',role:'account_manager',tenantId:tenant},{id:'researcher',role:'lead_researcher',tenantId:tenant}]};
  await pool.query('CREATE TABLE sbc_workspace (id INT PRIMARY KEY, payload LONGTEXT NOT NULL)');
  await pool.query("INSERT INTO sbc_workspace VALUES (1,?)",[JSON.stringify({tasks:[]})]);
  for(const [id,phone] of [['local1','3055550199'],['local2','']]){
   db.customers.push({id,tenantId:tenant,businessName:'Sample '+id,status:'Lead',assignedTo:'rep',phone});
   await pool.query('INSERT INTO sbc_customers (tenant_id,id,phone,assigned_to,status,updated_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP())',[tenant,id,phone,'rep','Lead']);
  }
  let writes=0,last;
  const save=async()=>{
   writes++;
   await pool.query("UPDATE sbc_workspace SET payload=? WHERE id=1",[JSON.stringify({tasks:db.tasks,
    customerMessages:db.customerMessages,callRoutingStateV1:snapshot.captureCallRouting(db)})]);
   for(const c of db.customers)await pool.query('UPDATE sbc_customers SET status=? WHERE id=? AND tenant_id=?',[c.status,c.id,tenant]);
  };
  const common={tenant,getDb:()=>db,serialize:fn=>fn(),canWrite:()=>true};
  const svc=createSupervisor({...common,db,saveData:save,id:()=>String(writes),now:()=>new Date().toISOString(),
    routinesAllowed:()=>true,verifyInbound:async proof=>{last=proof;return inbound.verify(pool,proof);}});
  const cycle=()=>research.cycle({...common,pool,save});
  assert.equal((await cycle()).created,1);assert.equal((await cycle()).existing,1);assert.equal(writes,1);
  const send=(message,externalId,phone='+13055550199')=>svc.handleInbound({channel:'sms',phone,message,storeSms:true,externalId});
  assert.equal((await send('Call me','SM1')).record.action,'CALLBACK_QUEUE');
  assert.equal((await send('Call me','SM1')).duplicate,true);
  assert.equal(writes,2);assert.equal(db.customerMessages.length,1);
  assert.equal(await inbound.verify(pool,{...last,tenant:9082}),false);
  assert.equal(await inbound.verify(pool,{...last,task:{...last.task,assignedTo:'wrong'}}),false);
  assert.equal((await send('STOP','SM1')).record.action,'SUPPRESS');
  assert.equal((await send('STOP','SM1')).duplicate,true);assert.equal(writes,3);
  await pool.query("UPDATE sbc_customers SET status='Lead' WHERE id='local1' AND tenant_id=?",[tenant]);
  assert.equal(await inbound.verify(pool,last),false);
  assert.equal((await send('STOP','SM2','+13055550133')).action,'OWNER_REVIEW');
  assert.equal((await send('STOP','SM2','+13055550133')).duplicate,true);assert.equal(writes,4);
  console.log('PASS MySQL 8: durable research tasks, inbound receipts, signed SMS replay, unmatched review and verified suppression');
 }
 console.log('PASS MySQL 8: owner aggregates, strict mode, indexes, tenant exclusion and review status');
 console.log('PASS MySQL 8: eligible leads and proposals escalate once, preserving recent, accepted and foreign records');
 console.log('PASS MySQL 8: signed permit storage, duplicate denial, both suppression sources, owner pause, concurrent phone cap and expiry');
 console.log('PASS MySQL 8: four processes, one execution, 25 inserts, six consumers, one handoff, rollback, tenant fence, retry limit and interrupted execution hold');
}
const pool=mysql.createPool({...opts,database});
(process.argv[2]==='worker'?child(pool):main(pool)).catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{await pool.end();if(process.connected)process.disconnect();});
