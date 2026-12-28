'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const mysql=require('mysql2/promise');
const consent=require('../enterprise/sbc-ai-voice-consent-v1.cjs');
const policy=require('../enterprise/sbc-voice-dial-policy.cjs');

test('MySQL revocation commits while dial lock is held; blocked grants leave ordered gaps',{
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
 const tenantId=Number(process.env.SBC_AI_VOICE_TEST_TENANT||987654321);
 const phone='+13055550147',lock=policy.lockName(tenantId,phone);
 let lockConn,held=false;
 try{
  await pool.query('DROP TABLE IF EXISTS sbc_ai_voice_consent_ledger');
  await pool.query('DROP TABLE IF EXISTS sbc_ai_voice_consent_event_order');
  await pool.query(`CREATE TABLE sbc_ai_voice_consent_event_order(
   tenant_id BIGINT NOT NULL,phone VARCHAR(40) NOT NULL,event_order BIGINT UNSIGNED NOT NULL,
   PRIMARY KEY(tenant_id,phone)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE sbc_ai_voice_consent_ledger(
   id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,tenant_id BIGINT NOT NULL,
   contact_id VARCHAR(120) NULL,phone VARCHAR(40) NOT NULL,channel VARCHAR(30) NOT NULL,
   purpose VARCHAR(60) NOT NULL,event_type VARCHAR(20) NOT NULL,consent_text TEXT NULL,
   consent_version VARCHAR(80) NULL,consent_source VARCHAR(120) NOT NULL,
   evidence_reference VARCHAR(255) NULL,actor_id VARCHAR(120) NULL,event_order BIGINT UNSIGNED NOT NULL,
   occurred_at DATETIME(6) NOT NULL,created_at DATETIME(6) NOT NULL,
   UNIQUE KEY uq_ai_voice_consent_event_order(tenant_id,phone,event_order),
   KEY idx_ai_voice_consent_latest(tenant_id,phone,channel,purpose,event_order)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  lockConn=await pool.getConnection();
  const [lockRows]=await lockConn.query('SELECT GET_LOCK(?,0) AS acquired',[lock]);
  assert.equal(lockRows[0].acquired,1);held=true;

  const revoke=consent.record({pool,tenantId,phone,granted:false,source:'customer_request',
   consentText:'Customer withdrew permission.'});
  let revocationTimer;
  await Promise.race([revoke,new Promise((_,reject)=>{revocationTimer=setTimeout(()=>reject(Error('revocation blocked behind dial lock')),5000);})])
   .finally(()=>clearTimeout(revocationTimer));
  const [afterRevoke]=await pool.query('SELECT event_order,event_type FROM sbc_ai_voice_consent_ledger WHERE tenant_id=? AND phone=?',[tenantId,phone]);
  assert.deepEqual(afterRevoke.map(x=>[Number(x.event_order),x.event_type]),[[1,'REVOKED']]);

  await assert.rejects(consent.record({pool,tenantId,phone,granted:true,source:'web_form',
   consentText:'I agree to receive AI-generated sales calls from Successful By Choice.',consentVersion:'v1'}),
   /ANOTHER_CALL_SESSION_ACTIVE/);
  const [sequenceAfterBlockedGrant]=await pool.query('SELECT event_order FROM sbc_ai_voice_consent_event_order WHERE tenant_id=? AND phone=?',[tenantId,phone]);
  assert.equal(Number(sequenceAfterBlockedGrant[0].event_order),2,'a denied grant may leave a harmless sequence gap');

  const [released]=await lockConn.query('SELECT RELEASE_LOCK(?) AS released',[lock]);
  assert.equal(released[0].released,1);held=false;
  await consent.record({pool,tenantId,phone,granted:true,source:'web_form',
   consentText:'I agree to receive AI-generated sales calls from Successful By Choice.',consentVersion:'v1'});
  const [events]=await pool.query('SELECT event_order,event_type FROM sbc_ai_voice_consent_ledger WHERE tenant_id=? AND phone=? ORDER BY event_order',[tenantId,phone]);
  assert.deepEqual(events.map(x=>[Number(x.event_order),x.event_type]),[[1,'REVOKED'],[3,'GRANTED']]);
 }finally{
  if(held&&lockConn)try{await lockConn.query('SELECT RELEASE_LOCK(?)',[lock]);}catch{}
  lockConn?.release();
  await pool.end();
 }
});
