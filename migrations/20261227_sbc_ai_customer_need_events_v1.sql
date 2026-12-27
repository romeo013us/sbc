CREATE TABLE IF NOT EXISTS sbc_ai_customer_need_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL,
  customer_id VARCHAR(128) NOT NULL,
  need_code VARCHAR(80) NOT NULL,
  event_type ENUM('confirmed','revoked') NOT NULL,
  source_ref VARCHAR(190) NOT NULL,
  source_type VARCHAR(40) NOT NULL,
  evidence_summary VARCHAR(1200) NOT NULL,
  evidence_hash CHAR(64) NOT NULL,
  idempotency_key VARCHAR(190) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  actor_id VARCHAR(128) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sbc_ai_customer_need_idempotency (tenant_id, customer_id, need_code, idempotency_key),
  KEY idx_sbc_ai_customer_need_active (tenant_id, customer_id, need_code, id, event_type),
  KEY idx_sbc_ai_customer_need_source (tenant_id, customer_id, source_ref, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
