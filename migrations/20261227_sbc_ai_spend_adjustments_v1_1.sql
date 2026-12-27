-- SBC AI shared spend ledger v1.1: append-only owner-approved adjustments.
-- Apply through the normal reviewed migration process after v1.
CREATE TABLE IF NOT EXISTS sbc_ai_spend_adjustments (
  adjustment_id CHAR(36) NOT NULL,
  idempotency_key VARCHAR(190) NOT NULL,
  provider VARCHAR(80) NOT NULL,
  category ENUM('model','search','enrichment','voice','telephony','transcription','other') NOT NULL,
  week_start DATE NOT NULL,
  amount_usd DECIMAL(18,8) NOT NULL,
  reason VARCHAR(190) NOT NULL,
  source_reference VARCHAR(190) NOT NULL,
  actor_id VARCHAR(120) NOT NULL,
  approval_id VARCHAR(190) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL,
  status ENUM('recorded') NOT NULL DEFAULT 'recorded',
  PRIMARY KEY (adjustment_id),
  UNIQUE KEY uq_sbc_ai_spend_adjustment_idempotency (idempotency_key),
  KEY ix_sbc_ai_spend_adjustment_week_category (week_start,category),
  CONSTRAINT fk_sbc_ai_spend_adjustment_week FOREIGN KEY (week_start) REFERENCES sbc_ai_spend_weeks(week_start),
  CONSTRAINT chk_sbc_ai_spend_adjustment_nonzero CHECK (amount_usd <> 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
