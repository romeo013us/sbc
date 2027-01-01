'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const mysql=require('mysql2/promise');
const {createSessionRegistry}=require('../enterprise/sbc-ai-voice-session-registry-v1.cjs');

test('MySQL cancellation leases are exclusive across workers and recover after expiry',{
 skip:process.env.SBC_AI_VOICE_MYSQL_TEST!=='1'
},async()=>{
 const pool=mysql.createPool({
  host:process.env.SBC_MYSQL_HOST||'127.0.0.1',
  port:Number(process.env.SBC_MYSQL_PORT||3306),
  user:process.env.SBC_MYSQL_USER||'root',
  password:process.env.SBC_MYSQL_PASSWORD||'root',
  database:process.env.SBC_MYSQL_DATABASE||'sbc_test',
  connectionLimit:8,waitForConnections:true,queueLimit:0
 });
 const tenantId=Number(process.env.SBC_AI_VOICE_SESSION_TEST_TENANT||987654322);
 const prefix='session-lease-'+Date.now();
 const ids=[prefix+'-a',prefix+'-b',prefix+'-no-sid'];
 try {
  await pool.query(`CREATE TABLE IF NOT EXISTS sbc_ai_voice_call_sessions (
   id VARCHAR(80) NOT NULL PRIMARY KEY,tenant_id BIGINT NOT NULL,contact_id VARCHAR(120) NULL,
   phone VARCHAR(40) NOT NULL,idempotency_key VARCHAR(120) NOT NULL,twilio_call_sid VARCHAR(64) NULL,
   realtime_session_id VARCHAR(120) NULL,status VARCHAR(32) NOT NULL,
   cancellation_requested TINYINT(1) NOT NULL DEFAULT 0,cancellation_reason VARCHAR(80) NULL,
   attempt_count INT UNSIGNED NOT NULL DEFAULT 0,lease_owner VARCHAR(120) NULL,lease_token VARCHAR(80) NULL,
   lease_until DATETIME(6) NULL,provider_status VARCHAR(40) NULL,last_error VARCHAR(500) NULL,
   created_at DATETIME(6) NOT NULL,updated_at DATETIME(6) NOT NULL,started_at DATETIME(6) NULL,
   ended_at DATETIME(6) NULL,cancelled_at DATETIME(6) NULL,
   UNIQUE KEY uq_sbc_ai_voice_session_idempotency (tenant_id,idempotency_key),
   UNIQUE KEY uq_sbc_ai_voice_session_twilio_sid (twilio_call_sid),
   KEY idx_sbc_ai_voice_cancel_work (cancellation_requested,status,lease_until,updated_at),
   KEY idx_sbc_ai_voice_tenant_phone_active (tenant_id,phone,status),
   KEY idx_sbc_ai_voice_contact (tenant_id,contact_id,created_at),
   CONSTRAINT chk_sbc_ai_voice_session_status CHECK (status IN
    ('PENDING','ORIGINATION_UNKNOWN','INITIATED','RINGING','IN_PROGRESS','CANCEL_REQUESTED','CANCEL_IN_PROGRESS','CANCELLED','ENDED','FAILED'))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query('DELETE FROM sbc_ai_voice_call_sessions WHERE tenant_id=? AND id IN (?,?,?)',[tenantId,...ids]);
  await pool.execute(`INSERT INTO sbc_ai_voice_call_sessions
   (id,tenant_id,phone,idempotency_key,twilio_call_sid,status,cancellation_requested,attempt_count,created_at,updated_at)
   VALUES (?,?,?, ?,?,'CANCEL_REQUESTED',1,0,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6)),
          (?,?,?, ?,?,'CANCEL_REQUESTED',1,0,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6)),
          (?,?,?, ?,NULL,'CANCEL_REQUESTED',1,0,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))`,
   [ids[0],tenantId,'+13055550171',prefix+'-a','CA'+'a'.repeat(32),
    ids[1],tenantId,'+13055550172',prefix+'-b','CA'+'b'.repeat(32),
    ids[2],tenantId,'+13055550173',prefix+'-no-sid']);
  const a=createSessionRegistry({pool}),b=createSessionRegistry({pool});
  const [claimedA,claimedB]=await Promise.all([
   a.claimCancellationBatch({workerId:'lease-worker-a',limit:1,leaseSeconds:30}),
   b.claimCancellationBatch({workerId:'lease-worker-b',limit:1,leaseSeconds:30})
  ]);
  const firstClaims=[...claimedA,...claimedB];
  assert.equal(new Set(firstClaims.map(item=>item.id)).size,firstClaims.length,'workers must never claim the same session');
  assert.ok(firstClaims.every(item=>[ids[0],ids[1]].includes(item.id)));
  // A worker may observe both rows locked during the competing transaction's
  // short claim window. Once both transactions commit, retry the remaining work.
  const retry=firstClaims.length<2?await a.claimCancellationBatch({workerId:'lease-worker-retry',limit:2,leaseSeconds:30}):[];
  const allClaims=[...firstClaims,...retry];
  assert.equal(allClaims.length,2,'both eligible sessions must be claimable after lock contention settles');
  assert.equal(new Set(allClaims.map(item=>item.id)).size,2);
  const claimedAFirst=claimedA[0]||claimedB[0]||retry[0];
  const claimedASecond=claimedB[0]||claimedA[0]||retry[1];
  const [noSid]=await pool.query('SELECT status,lease_token FROM sbc_ai_voice_call_sessions WHERE id=? AND tenant_id=?',[ids[2],tenantId]);
  assert.equal(noSid[0].status,'CANCEL_REQUESTED');
  assert.equal(noSid[0].lease_token,null,'a pending call without provider SID is not claimable');

  const expiredId=claimedAFirst.id;
  await pool.execute(`UPDATE sbc_ai_voice_call_sessions SET lease_until=DATE_SUB(UTC_TIMESTAMP(6),INTERVAL 1 SECOND)
   WHERE id=? AND tenant_id=?`,[expiredId,tenantId]);
  const recovered=await a.claimCancellationBatch({workerId:'lease-worker-recovery',limit:1,leaseSeconds:30});
  assert.equal(recovered.length,1);
  assert.equal(recovered[0].id,expiredId,'expired lease must be recoverable after worker loss');
  assert.equal(recovered[0].attempt_count,Number(claimedAFirst.attempt_count)+1);
 } finally {
  await pool.query('DELETE FROM sbc_ai_voice_call_sessions WHERE tenant_id=? AND id IN (?,?,?)',[tenantId,...ids]).catch(()=>{});
  await pool.end();
 }
});
