'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const mysql=require('mysql2/promise');
const {createMysqlExternalResearchStore}=require('../enterprise/sbc-ai-external-research-mysql-store-v1.cjs');

// Integration proof: independent store instances share one database-enforced daily quota.
test('MySQL external research cache is tenant-scoped and provider quota is atomic across store instances',{
 skip:process.env.SBC_EXTERNAL_RESEARCH_MYSQL_TEST!=='1'
},async()=>{
 const pool=mysql.createPool({
  host:process.env.SBC_MYSQL_HOST||'127.0.0.1',
  port:Number(process.env.SBC_MYSQL_PORT||3306),
  user:process.env.SBC_MYSQL_USER||'root',
  password:process.env.SBC_MYSQL_PASSWORD||'root',
  database:process.env.SBC_MYSQL_DATABASE||'sbc_test',
  connectionLimit:12,waitForConnections:true,queueLimit:0
 });
 const tenantId=Date.now()*1000+process.pid;
 const customerId='research-mysql-'+process.pid;
 const inputHash='a'.repeat(64);
 const now=new Date().toISOString();
 const storeA=createMysqlExternalResearchStore(pool);
 const storeB=createMysqlExternalResearchStore(pool);
 try{
  const ddl=fs.readFileSync(path.join(__dirname,'..','sql','sbc-external-research-cache-quota-v1.sql'),'utf8');
  await pool.query(ddl);
  const packet={schema:'SBC_EXTERNAL_RESEARCH_PACKET_V1',status:'complete',tenantId,subjectId:customerId,publicWebUnverified:[]};
  await storeA.putCache({tenantId,customerId,inputHash,packet,now});
  assert.deepEqual(await storeB.getCache({tenantId,customerId,inputHash,now}),packet);
  assert.equal(await storeB.getCache({tenantId,customerId:'another-customer',inputHash,now}),null);
  const expiredAt=new Date(Date.parse(now)+25*60*60*1000).toISOString();
  assert.equal(await storeB.getCache({tenantId,customerId,inputHash,now:expiredAt}),null);
  const reservations=await Promise.all(Array.from({length:20},(_,index)=>
   (index%2?storeA:storeB).reserveQuota({tenantId:index%2?tenantId:tenantId+1,provider:'places_details',limit:5,now})
  ));
  assert.equal(reservations.filter(item=>item.allowed).length,5);
  const [rows]=await pool.execute(
   "SELECT request_count FROM sbc_external_research_cache_quota WHERE tenant_id=? AND customer_id='' AND provider_key='places_details' AND quota_date=?",
   [0,now.slice(0,10)]
  );
  assert.equal(Number(rows[0]?.request_count),5);
  const searchReservations=await Promise.all(Array.from({length:8},(_,index)=>
   (index%2?storeA:storeB).reserveQuota({tenantId:index%2?tenantId:tenantId+1,provider:'places_search',limit:2,now})
  ));
  assert.equal(searchReservations.filter(item=>item.allowed).length,2);
  const [searchRows]=await pool.execute(
   "SELECT request_count FROM sbc_external_research_cache_quota WHERE tenant_id=? AND customer_id='' AND provider_key='places_search' AND quota_date=?",
   [0,now.slice(0,10)]
  );
  assert.equal(Number(searchRows[0]?.request_count),2);
 }finally{
  await pool.execute('DELETE FROM sbc_external_research_cache_quota WHERE tenant_id=?',[tenantId]).catch(()=>{});
  await pool.execute('DELETE FROM sbc_external_research_cache_quota WHERE tenant_id=0 AND customer_id=\'\' AND quota_date=?',[now.slice(0,10)]).catch(()=>{});
  await pool.end();
 }
});
