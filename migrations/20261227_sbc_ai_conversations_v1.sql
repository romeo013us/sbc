CREATE TABLE IF NOT EXISTS sbc_ai_conversations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL,
  customer_id VARCHAR(128) NOT NULL,
  conversation_id VARCHAR(128) NOT NULL,
  turn_id VARCHAR(128) NOT NULL,
  speaker ENUM('user','assistant') NOT NULL,
  message_text TEXT NOT NULL,
  content_hash CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sbc_ai_conversation_turn (tenant_id, customer_id, conversation_id, turn_id, speaker),
  KEY idx_sbc_ai_conversation_history (tenant_id, customer_id, conversation_id, created_at, id),
  KEY idx_sbc_ai_conversation_customer (tenant_id, customer_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
