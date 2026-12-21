CREATE TABLE IF NOT EXISTS sbc_six_payment_plans (
 id CHAR(36) NOT NULL PRIMARY KEY,
 tenant_id BIGINT NOT NULL,
 customer_id VARCHAR(80) NOT NULL,
 request_id CHAR(36) NOT NULL,
 token_hash CHAR(64) NOT NULL UNIQUE,
 customer_email_hash CHAR(64) NOT NULL,
 agreement_json LONGTEXT NOT NULL,
 agreement_hash CHAR(64) NOT NULL,
 total_cents INT UNSIGNED NOT NULL,
 vendor_cost_cents INT UNSIGNED NOT NULL,
 created_by VARCHAR(80) NOT NULL,
 signed_at DATETIME NULL,
 signer_json LONGTEXT NULL,
 status VARCHAR(32) NOT NULL DEFAULT 'PROPOSED',
 fulfillment_status VARCHAR(32) NOT NULL DEFAULT 'AWAITING_FIRST_PAYMENT',
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_sbc_six_request (tenant_id,request_id),
 KEY ix_sbc_six_customer (tenant_id,customer_id),
 KEY ix_sbc_six_status (tenant_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS sbc_six_payment_installments (
 plan_id CHAR(36) NOT NULL,
 installment_no TINYINT UNSIGNED NOT NULL,
 amount_cents INT UNSIGNED NOT NULL,
 due_date DATE NOT NULL,
 square_link_id VARCHAR(128) NULL UNIQUE,
 square_order_id VARCHAR(128) NULL UNIQUE,
 square_url VARCHAR(600) NULL,
 square_payment_id VARCHAR(128) NULL UNIQUE,
 verified_at DATETIME NULL,
 payment_status VARCHAR(32) NOT NULL DEFAULT 'UNCONFIGURED',
 PRIMARY KEY (plan_id,installment_no),
 CONSTRAINT fk_sbc_six_plan FOREIGN KEY (plan_id) REFERENCES sbc_six_payment_plans(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS sbc_six_payment_events (
 id CHAR(36) NOT NULL PRIMARY KEY,
 plan_id CHAR(36) NOT NULL,
 tenant_id BIGINT NOT NULL,
 event_type VARCHAR(50) NOT NULL,
 actor_id VARCHAR(80) NOT NULL,
 detail_json LONGTEXT NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY ix_sbc_six_events (tenant_id,plan_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
