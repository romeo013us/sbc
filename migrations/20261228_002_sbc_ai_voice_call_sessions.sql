-- Durable, tenant-scoped lifecycle and cancellation outbox for AI voice calls.
-- Apply only through the approved production migration process.
CREATE TABLE IF NOT EXISTS sbc_ai_voice_call_sessions (
  id VARCHAR(80) NOT NULL PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  contact_id VARCHAR(120) NULL,
  phone VARCHAR(40) NOT NULL,
  idempotency_key VARCHAR(120) NOT NULL,
  twilio_call_sid VARCHAR(64) NULL,
  realtime_session_id VARCHAR(120) NULL,
  status VARCHAR(32) NOT NULL,
  cancellation_requested TINYINT(1) NOT NULL DEFAULT 0,
  cancellation_reason VARCHAR(80) NULL,
  attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
  lease_owner VARCHAR(120) NULL,
  lease_token VARCHAR(80) NULL,
  lease_until DATETIME(6) NULL,
  provider_status VARCHAR(40) NULL,
  last_error VARCHAR(500) NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  started_at DATETIME(6) NULL,
  ended_at DATETIME(6) NULL,
  cancelled_at DATETIME(6) NULL,
  UNIQUE KEY uq_sbc_ai_voice_session_idempotency (tenant_id,idempotency_key),
  UNIQUE KEY uq_sbc_ai_voice_session_twilio_sid (twilio_call_sid),
  KEY idx_sbc_ai_voice_cancel_work (cancellation_requested,status,lease_until,updated_at),
  KEY idx_sbc_ai_voice_tenant_phone_active (tenant_id,phone,status),
  KEY idx_sbc_ai_voice_contact (tenant_id,contact_id,created_at),
  CONSTRAINT chk_sbc_ai_voice_session_status CHECK (status IN
    ('PENDING','ORIGINATION_UNKNOWN','INITIATED','RINGING','IN_PROGRESS','CANCEL_REQUESTED','CANCEL_IN_PROGRESS','CANCELLED','ENDED','FAILED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
