-- SBC AI shared spend ledger v1
-- MySQL 8 / InnoDB. Apply through the normal reviewed database migration process.
CREATE TABLE IF NOT EXISTS sbc_ai_spend_weeks (
  week_start DATE NOT NULL,
  committed_usd DECIMAL(18,8) NOT NULL DEFAULT 0,
  reserved_usd DECIMAL(18,8) NOT NULL DEFAULT 0,
  frozen TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (week_start),
  CONSTRAINT chk_sbc_ai_spend_week_committed CHECK (committed_usd >= 0),
  CONSTRAINT chk_sbc_ai_spend_week_reserved CHECK (reserved_usd >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sbc_ai_spend_reservations (
  reservation_id CHAR(36) NOT NULL,
  idempotency_key VARCHAR(190) NOT NULL,
  provider VARCHAR(80) NOT NULL,
  category ENUM('model','search','enrichment','voice','telephony','transcription','other') NOT NULL,
  week_start DATE NOT NULL,
  max_charge_usd DECIMAL(18,8) NOT NULL,
  status ENUM('reserved','committed','released') NOT NULL,
  actual_cost_usd DECIMAL(18,8) NULL,
  provider_event_id VARCHAR(190) NULL,
  release_reason VARCHAR(190) NULL,
  created_at TIMESTAMP(3) NOT NULL,
  completed_at TIMESTAMP(3) NULL,
  PRIMARY KEY (reservation_id),
  UNIQUE KEY uq_sbc_ai_spend_reservation_idempotency (idempotency_key),
  KEY ix_sbc_ai_spend_reservation_week_status (week_start,status),
  CONSTRAINT fk_sbc_ai_spend_reservation_week FOREIGN KEY (week_start) REFERENCES sbc_ai_spend_weeks(week_start),
  CONSTRAINT chk_sbc_ai_spend_reservation_max CHECK (max_charge_usd > 0),
  CONSTRAINT chk_sbc_ai_spend_reservation_actual CHECK (actual_cost_usd IS NULL OR actual_cost_usd >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sbc_ai_spend_events (
  event_id CHAR(36) NOT NULL,
  idempotency_key VARCHAR(255) NOT NULL,
  provider VARCHAR(80) NOT NULL,
  category ENUM('model','search','enrichment','voice','telephony','transcription','other') NOT NULL,
  week_start DATE NOT NULL,
  reservation_id CHAR(36) NOT NULL,
  provider_event_id VARCHAR(190) NOT NULL,
  actual_cost_usd DECIMAL(18,8) NOT NULL,
  occurred_at TIMESTAMP(3) NOT NULL,
  status ENUM('committed') NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (event_id),
  UNIQUE KEY uq_sbc_ai_spend_event_idempotency (idempotency_key),
  KEY ix_sbc_ai_spend_event_week_category (week_start,category),
  KEY ix_sbc_ai_spend_event_reservation (reservation_id),
  CONSTRAINT fk_sbc_ai_spend_event_week FOREIGN KEY (week_start) REFERENCES sbc_ai_spend_weeks(week_start),
  CONSTRAINT fk_sbc_ai_spend_event_reservation FOREIGN KEY (reservation_id) REFERENCES sbc_ai_spend_reservations(reservation_id),
  CONSTRAINT chk_sbc_ai_spend_event_actual CHECK (actual_cost_usd >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
