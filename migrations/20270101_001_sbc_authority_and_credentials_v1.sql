-- SBC AI Workforce Authority & Credential Gate v1.0.0
-- Additive MySQL 8 / InnoDB migration. Apply only through reviewed staging migration flow.
-- Does not alter the PR #868, #875, #879, or #882 contracts.

CREATE TABLE IF NOT EXISTS level2_action_approvals (
  approval_id VARCHAR(64) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  execution_id VARCHAR(64) NOT NULL,
  order_intent_sha256 CHAR(64) NOT NULL,
  customer_id VARCHAR(64) NOT NULL,
  crm_record_id VARCHAR(64) NOT NULL,
  action_type VARCHAR(64) NOT NULL,
  external_destination VARCHAR(128) NOT NULL,
  package_id VARCHAR(64) NOT NULL,
  catalog_version VARCHAR(32) NOT NULL,
  approval_policy_version VARCHAR(32) NOT NULL,
  amount_cents BIGINT NOT NULL,
  discount_cents BIGINT NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL,
  payload_sha256 CHAR(64) NOT NULL,
  supervisor_verdict ENUM('APPROVED') NOT NULL,
  supervisor_reservation_id VARCHAR(64) NOT NULL,
  runtime_ttl_ms INT UNSIGNED NOT NULL,
  expires_at_utc DATETIME(3) NOT NULL,
  consumed_at_utc DATETIME(3) NULL DEFAULT NULL,
  created_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (approval_id),
  UNIQUE KEY uq_l2_approval_tenant_exec (tenant_id, execution_id),
  UNIQUE KEY uq_l2_approval_tenant_id (tenant_id, approval_id),
  KEY idx_l2_approval_intent_exp (tenant_id, order_intent_sha256, expires_at_utc),
  KEY idx_l2_approval_supervisor_reservation (supervisor_reservation_id),
  CONSTRAINT chk_l2_approval_amount CHECK (amount_cents >= 0),
  CONSTRAINT chk_l2_approval_discount CHECK (discount_cents >= 0),
  CONSTRAINT chk_l2_approval_net_nonnegative CHECK (discount_cents <= amount_cents),
  CONSTRAINT chk_l2_approval_ttl CHECK (runtime_ttl_ms > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS level2_action_executions (
  execution_id VARCHAR(64) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  approval_id VARCHAR(64) NOT NULL,
  order_intent_sha256 CHAR(64) NOT NULL,
  payload_sha256 CHAR(64) NOT NULL,
  external_idempotency_key CHAR(64) NOT NULL,
  state ENUM('APPROVED', 'CLAIMED', 'EXECUTING', 'SUCCEEDED', 'FAILED', 'UNKNOWN') NOT NULL,
  active_order_intent_key CHAR(64) GENERATED ALWAYS AS (
    CASE WHEN state IN ('CLAIMED', 'EXECUTING', 'UNKNOWN')
      THEN order_intent_sha256 ELSE NULL END
  ) STORED,
  external_ref VARCHAR(128) NULL DEFAULT NULL,
  reconciliation_required TINYINT(1) NOT NULL DEFAULT 0,
  last_error_code VARCHAR(64) NULL DEFAULT NULL,
  updated_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  created_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (execution_id),
  UNIQUE KEY uq_l2_exec_idempotency (tenant_id, external_idempotency_key),
  UNIQUE KEY uq_l2_exec_active_intent (tenant_id, active_order_intent_key),
  UNIQUE KEY uq_l2_exec_approval (approval_id),
  CONSTRAINT fk_l2_exec_approval_tenant FOREIGN KEY (tenant_id, approval_id)
    REFERENCES level2_action_approvals (tenant_id, approval_id),
  CONSTRAINT chk_l2_exec_reconciliation CHECK (reconciliation_required IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS provider_credentials (
  tenant_id VARCHAR(64) NOT NULL,
  credential_id VARCHAR(64) NOT NULL,
  credential_version INT UNSIGNED NOT NULL,
  encryption_key_version VARCHAR(32) NOT NULL,
  nonce_12 VARBINARY(12) NOT NULL,
  auth_tag_16 VARBINARY(16) NOT NULL,
  ciphertext LONGBLOB NOT NULL,
  status ENUM('active', 'disabled', 'revoked') NOT NULL DEFAULT 'active',
  created_at_utc DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  revoked_at_utc DATETIME(3) NULL DEFAULT NULL,
  PRIMARY KEY (tenant_id, credential_id, credential_version),
  UNIQUE KEY uq_provider_credential_nonce (encryption_key_version, nonce_12),
  KEY idx_provider_cred_status (tenant_id, credential_id, status),
  CONSTRAINT chk_provider_cred_nonce CHECK (OCTET_LENGTH(nonce_12) = 12),
  CONSTRAINT chk_provider_cred_tag CHECK (OCTET_LENGTH(auth_tag_16) = 16),
  CONSTRAINT chk_provider_cred_ciphertext CHECK (OCTET_LENGTH(ciphertext) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
