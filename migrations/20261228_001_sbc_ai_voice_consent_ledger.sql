-- SBC Priority 1: append-only evidence for AI-generated outbound sales voice consent.
-- Apply through the approved migration process; this file is not executed automatically.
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
  occurred_at DATETIME(6) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  KEY idx_ai_voice_consent_latest (tenant_id, phone, channel, purpose, occurred_at, id),
  KEY idx_ai_voice_consent_contact (tenant_id, contact_id, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
