-- SBC Square Payment Verification v1: additive, tenant-bound payment evidence.
CREATE TABLE IF NOT EXISTS square_orders (
  tenant_id VARCHAR(64) NOT NULL,
  square_order_id VARCHAR(128) NOT NULL,
  merchant_id VARCHAR(64) NOT NULL,
  expected_amount_cents BIGINT NOT NULL,
  currency CHAR(3) NOT NULL,
  payment_state ENUM('UNPAID', 'PARTIAL', 'PAID', 'OVERPAID_REVIEW', 'REFUND_REVIEW') NOT NULL DEFAULT 'UNPAID',
  created_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (tenant_id, square_order_id),
  UNIQUE KEY uq_sq_order_merchant_order (merchant_id, square_order_id),
  CONSTRAINT chk_sq_order_amount CHECK (expected_amount_cents > 0),
  CONSTRAINT chk_sq_order_currency CHECK (currency REGEXP '^[A-Z]{3}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS square_payment_events (
  event_id VARCHAR(128) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  square_order_id VARCHAR(128) NOT NULL,
  square_payment_id VARCHAR(128) NULL,
  event_kind ENUM('PAYMENT', 'REFUND') NOT NULL,
  payment_status VARCHAR(32) NOT NULL,
  amount_cents BIGINT NOT NULL,
  currency CHAR(3) NOT NULL,
  event_created_at_utc DATETIME(3) NOT NULL,
  raw_body_sha256 CHAR(64) NOT NULL,
  received_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (event_id),
  KEY idx_sq_pay_events_tenant_order (tenant_id, square_order_id, received_at_utc),
  CONSTRAINT fk_sq_payment_event_order
    FOREIGN KEY (tenant_id, square_order_id)
    REFERENCES square_orders (tenant_id, square_order_id),
  CONSTRAINT chk_sq_event_amount CHECK (amount_cents >= 0),
  CONSTRAINT chk_sq_event_hash CHECK (raw_body_sha256 REGEXP '^[0-9a-f]{64}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- One current row per Square payment prevents payment.updated events from being summed twice.
CREATE TABLE IF NOT EXISTS square_payment_records (
  tenant_id VARCHAR(64) NOT NULL,
  square_payment_id VARCHAR(128) NOT NULL,
  square_order_id VARCHAR(128) NOT NULL,
  payment_status VARCHAR(32) NOT NULL,
  amount_cents BIGINT NOT NULL,
  currency CHAR(3) NOT NULL,
  event_created_at_utc DATETIME(3) NOT NULL,
  updated_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (tenant_id, square_payment_id),
  UNIQUE KEY uq_sq_payment_id_global (square_payment_id),
  KEY idx_sq_payment_records_order (tenant_id, square_order_id, payment_status),
  CONSTRAINT fk_sq_payment_record_order
    FOREIGN KEY (tenant_id, square_order_id)
    REFERENCES square_orders (tenant_id, square_order_id),
  CONSTRAINT chk_sq_payment_record_amount CHECK (amount_cents >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS square_fulfillment_outbox (
  tenant_id VARCHAR(64) NOT NULL,
  square_order_id VARCHAR(128) NOT NULL,
  status ENUM('PENDING', 'DISPATCHED', 'HELD') NOT NULL DEFAULT 'PENDING',
  created_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  dispatched_at_utc DATETIME(3) NULL,
  PRIMARY KEY (tenant_id, square_order_id),
  KEY idx_sq_outbox_pending (status, created_at_utc),
  CONSTRAINT fk_sq_outbox_order
    FOREIGN KEY (tenant_id, square_order_id)
    REFERENCES square_orders (tenant_id, square_order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
