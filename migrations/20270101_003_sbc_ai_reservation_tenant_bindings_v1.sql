-- Durable, immutable tenant ownership for spend reservations.
-- Apply after the canonical spend-ledger migration.
CREATE TABLE IF NOT EXISTS sbc_ai_reservation_tenant_bindings (
  reservation_id CHAR(36) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  created_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (reservation_id),
  KEY idx_sbc_res_tenant (tenant_id, reservation_id),
  CONSTRAINT fk_sbc_res_tenant_canonical
    FOREIGN KEY (reservation_id)
    REFERENCES sbc_ai_spend_reservations (reservation_id)
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
