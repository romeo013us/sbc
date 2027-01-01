-- SBC Priority 1: append-only evidence for AI-generated outbound sales voice consent.
-- Apply through the approved migration process. This file is not executed automatically.
CREATE TABLE IF NOT EXISTS sbc_ai_voice_consent_ledger (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  contact_id VARCHAR(120) NULL,
  phone VARCHAR(40) NOT NULL,
  channel VARCHAR(30) NOT NULL,
  purpose VARCHAR(60) NOT NULL,
  event_type VARCHAR(20) NOT NULL,
  consent_text TEXT NULL,
  consent_version VARCHAR(80) NULL,
  consent_source VARCHAR(120) NOT NULL,
  evidence_reference VARCHAR(255) NULL,
  actor_id VARCHAR(120) NULL,
  event_order BIGINT UNSIGNED NOT NULL,
  occurred_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  UNIQUE KEY uq_ai_voice_consent_event_order (tenant_id, phone, event_order),
  KEY idx_ai_voice_consent_latest (tenant_id, phone, channel, purpose, event_order),
  KEY idx_ai_voice_consent_contact (tenant_id, contact_id, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- A separate committed sequence allocator preserves event-arrival ordering
-- even when a grant waits behind an active dial lock.
CREATE TABLE IF NOT EXISTS sbc_ai_voice_consent_event_order (
  tenant_id BIGINT NOT NULL,
  phone VARCHAR(40) NOT NULL,
  event_order BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (tenant_id, phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
