CREATE TABLE IF NOT EXISTS sbc_ai_settlement_telemetry_v1 (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reservation_id VARCHAR(191) NOT NULL,
  ledger_state ENUM('committed', 'released', 'frozen') NOT NULL,
  conversation_id VARCHAR(191) NULL,
  agent_id VARCHAR(128) NULL,
  recorded_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sbc_ai_settlement_telemetry_reservation (reservation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
