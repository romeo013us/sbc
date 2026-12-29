'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const mysql=require('mysql2/promise');
const consent=require('../enterprise/sbc-ai-voice-consent-v1.cjs');
const policy=require('../enterprise/sbc-voice-dial-policy.cjs');
const {createSessionRegistry}=require('../enterprise/sbc-ai-voice-session-registry-v1.cjs');

test('MySQL end-to-end AI voice lifecycle: grant, authorize, originate, revoke, cancel, callback and recover',{
 skip:process.env.SBC_AI_VOICE_MYSQL_TEST!=='1'
},async()=>{
 const pool=mysql.createPool({
  host:process.env.SBC_MYSQL_HOST||'127.0.0.1',port:Number(process.env.SBC_MYSQL_PORT||3306),
  user:process.env.SBC_MYSQL_USER||'root',password:process.env.SBC_MYSQL_PASSWORD||'root',
  database:process.env.SBC_MYSQL_DATABASE||'sbc_test',connectionLimit:10,waitForConnections:true,queueLimit:0
 });
 const tenantId=Number(process.env.SBC_AI_VOICE_E2E_TENANT||987654323);
 const phone='+13055550180',contactId='ai-voice-e2e-contact',prefix='e2e-'+Date.now();
 const sessionId=prefix+'-cancel',unknownId=prefix+'-unknown';
 const sid='CA'+require('node:crypto').randomBytes(16).toString('hex');
 const recoveredSid='CA'+require('node:crypto').randomBytes(16).toString('hex');
 const registry=createSessionRegistry({pool});
 try{
  await pool.query(`CREATE TABLE IF NOT EXISTS sbc_ai_voice_consent_event_order(
   tenant_id BIGINT NOT NULL,phone VARCHAR(40) NOT NULL,event_order BIGINT UNSIGNED NOT NULL,
   PRIMARY KEY(tenant_id,phone)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS sbc_ai_voice_consent_ledger(
   id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,tenant_id BIGINT NOT NULL,contact_id VARCHAR(120) NULL,
   phone VARCHAR(40) NOT NULL,channel VARCHAR(30) NOT NULL,purpose VARCHAR(60) NOT NULL,event_type VARCHAR(20) NOT NULL,
   consent_text TEXT NULL,consent_version VARCHAR(80) NULL,consent_source VARCHAR(120) NOT NULL,
   evidence_reference VARCHAR(255) NULL,actor_id VARCHAR(120) NULL,event_order BIGINT UNSIGNED NOT NULL,
   occurred_at DATETIME(6) NOT NULL,created_at DATETIME(6) NOT NULL,
   UNIQUE KEY uq_ai_voice_consent_event_order(tenant_id,phone,event_order),
   KEY idx_ai_voice_consent_latest(tenant_id,phone,channel,purpose,event_order)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS sbc_revenue_control(
   tenant_id BIGINT NOT NULL PRIMARY KEY,global_kill TINYINT NOT NULL DEFAULT 0,
   outbound_kill TINYINT NOT NULL DEFAULT 0,sales_kill TINYINT NOT NULL DEFAULT 0) ENGINE=InnoDB`);
  await pool.query(`CREATE TABLE IF NOT EXISTS sbc_customers(
   id VARCHAR(120) NOT NULL PRIMARY KEY,tenant_id BIGINT NOT NULL,phone VARCHAR(40) NOT NULL,
   status VARCHAR(40) NOT NULL,assigned_to VARCHAR(120) NULL,
   KEY idx_e2e_customer_phone(tenant_id,phone)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS sbc_lead_consent_registry(
   tenant_id BIGINT NOT NULL,contact_id VARCHAR(120) NULL,phone VARCHAR(40) NULL,suppressed TINYINT NOT NULL DEFAULT 0,
   KEY idx_e2e_registry(tenant_id,contact_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS sbc_revenue_touch_suppression(
   tenant_id BIGINT NOT NULL,contact_id VARCHAR(120) NOT NULL,channel VARCHAR(30) NOT NULL,
   suppressed TINYINT NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS sbc_ai_voice_call_sessions(
   id VARCHAR(80) NOT NULL PRIMARY KEY,tenant_id BIGINT NOT NULL,contact_id VARCHAR(120) NULL,
   phone VARCHAR(40) NOT NULL,idempotency_key VARCHAR(120) NOT NULL,twilio_call_sid VARCHAR(64) NULL,
   realtime_session_id VARCHAR(120) NULL,status VARCHAR(32) NOT NULL,cancellation_requested TINYINT(1) NOT NULL DEFAULT 0,
   cancellation_reason VARCHAR(80) NULL,attempt_count INT UNSIGNED NOT NULL DEFAULT 0,lease_owner VARCHAR(120) NULL,
   lease_token VARCHAR(80) NULL,lease_until DATETIME(6) NULL,provider_status VARCHAR(40) NULL,last_error VARCHAR(500) NULL,
   created_at DATETIME(6) NOT NULL,updated_at DATETIME(6) NOT NULL,started_at DATETIME(6) NULL,
   ended_at DATETIME(6) NULL,cancelled_at DATETIME(6) NULL,
   UNIQUE KEY uq_sbc_ai_voice_session_idempotency(tenant_id,idempotency_key),
   UNIQUE KEY uq_sbc_ai_voice_session_twilio_sid(twilio_call_sid),
   KEY idx_sbc_ai_voice_cancel_work(cancellation_requested,status,lease_until,updated_at),
   KEY idx_sbc_ai_voice_tenant_phone_active(tenant_id,phone,status),
   KEY idx_sbc_ai_voice_contact(tenant_id,contact_id,created_at),
   CONSTRAINT chk_sbc_ai_voice_session_status CHECK(status IN
    ('PENDING','ORIGINATION_UNKNOWN','INITIATED','RINGING','IN_PROGRESS','CANCEL_REQUESTED','CANCEL_IN_PROGRESS','CANCELLED','ENDED','FAILED'))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await pool.execute('INSERT INTO sbc_revenue_control(tenant_id,global_kill,outbound_kill,sales_kill) VALUES(?,0,0,0) ON DUPLICATE KEY UPDATE global_kill=0,outbound_kill=0,sales_kill=0',[tenantId]);
  await pool.execute('INSERT INTO sbc_customers(id,tenant_id,phone,status,assigned_to) VALUES(?,?,?,\'ACTIVE\',\'owner\') ON DUPLICATE KEY UPDATE phone=VALUES(phone),status=\'ACTIVE\'',[contactId,tenantId,phone]);

  await consent.record({pool,tenantId,contactId,phone,granted:true,source:'verified_e2e_fixture',
   consentText:'I agree to receive AI-generated sales calls from Successful By Choice.',consentVersion:'e2e-v1',evidenceReference:prefix});
  await policy.withLock(pool,conn=>policy.check(conn,tenantId,phone,{lock:true,customerId:contactId,requireAiVoiceConsent:true}),policy.lockName(tenantId,phone));
  await registry.createPending({id:sessionId,tenantId,contactId,phone,idempotencyKey:prefix+'-idem'});
  const attached=await registry.attachTwilioSid({id:sessionId,tenantId,twilioCallSid:sid});
  assert.equal(attached.attached,true);

  await consent.record({pool,tenantId,contactId,phone,granted:false,source:'verified_e2e_withdrawal',consentText:'Customer withdrew AI voice permission.'});
  await assert.rejects(
   policy.withLock(pool,conn=>policy.check(conn,tenantId,phone,{lock:true,customerId:contactId,requireAiVoiceConsent:true}),policy.lockName(tenantId,phone)),
   /AI_VOICE_CONSENT_REQUIRED/
  );
  const cancelled=await registry.requestCancellation({tenantId,phone,reason:'CONSENT_REVOKED'});
  assert.equal(cancelled.requested,true);
  const [claimed]=await registry.claimCancellationBatch({workerId:'e2e-worker',limit:10,leaseSeconds:30});
  assert.ok(claimed);
  assert.equal(claimed.id,sessionId);
  // Provider is simulated at the boundary; only its terminal confirmation permits completion.
  const completed=await registry.markCancelled({id:sessionId,tenantId,leaseToken:claimed.leaseToken,providerStatus:'COMPLETED'});
  assert.equal(completed.updated,true);
  const callback=await registry.reconcileProviderStatus({id:sessionId,tenantId,twilioCallSid:sid,status:'completed'});
  assert.equal(callback.alreadyFinal,true);

  await registry.createPending({id:unknownId,tenantId,contactId,phone,idempotencyKey:prefix+'-unknown-idem'});
  const unknown=await registry.markOriginationUnknown({id:unknownId,tenantId,error:'simulated request timeout after provider acceptance'});
  assert.equal(unknown.updated,true);
  const recovered=await registry.reconcileProviderStatus({id:unknownId,tenantId,twilioCallSid:recoveredSid,status:'ringing'});
  assert.equal(recovered.updated,true);
  const [recoveredRows]=await pool.query('SELECT status,twilio_call_sid FROM sbc_ai_voice_call_sessions WHERE id=? AND tenant_id=?',[unknownId,tenantId]);
  assert.equal(recoveredRows[0].status,'RINGING');
  assert.equal(recoveredRows[0].twilio_call_sid,recoveredSid);
 }finally{
  await pool.query('DELETE FROM sbc_ai_voice_call_sessions WHERE tenant_id=? AND id IN (?,?)',[tenantId,sessionId,unknownId]).catch(()=>{});
  await pool.query('DELETE FROM sbc_ai_voice_consent_ledger WHERE tenant_id=? AND phone=?',[tenantId,phone]).catch(()=>{});
  await pool.query('DELETE FROM sbc_ai_voice_consent_event_order WHERE tenant_id=? AND phone=?',[tenantId,phone]).catch(()=>{});
  await pool.query('DELETE FROM sbc_revenue_control WHERE tenant_id=?',[tenantId]).catch(()=>{});
  await pool.query('DELETE FROM sbc_customers WHERE tenant_id=? AND id=?',[tenantId,contactId]).catch(()=>{});
  await pool.query('DELETE FROM sbc_lead_consent_registry WHERE tenant_id=? AND contact_id=?',[tenantId,contactId]).catch(()=>{});
  await pool.query('DELETE FROM sbc_revenue_touch_suppression WHERE tenant_id=? AND contact_id=?',[tenantId,contactId]).catch(()=>{});
  await pool.end();
 }
});
