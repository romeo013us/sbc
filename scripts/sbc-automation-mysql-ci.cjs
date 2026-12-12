'use strict';
// Isolated CI only. Four fresh Node processes take the same pre-claim snapshot.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {fork}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const mysql=require('mysql2/promise');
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
 console.log('PASS MySQL 8: four processes, one execution, 25 inserts, six consumers, one handoff, rollback, tenant fence, retry limit and interrupted execution hold');
}
const pool=mysql.createPool({...opts,database});
(process.argv[2]==='worker'?child(pool):main(pool)).catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{await pool.end();if(process.connected)process.disconnect();});
