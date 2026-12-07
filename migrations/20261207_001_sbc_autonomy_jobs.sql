-- Explicit staged migration. No production auto-DDL.
CREATE TABLE IF NOT EXISTS sbc_autonomy_jobs_v1 (
 tenant_id BIGINT NOT NULL,
 job_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 action VARCHAR(48) NOT NULL,
 day_et CHAR(10) NOT NULL,
 platform VARCHAR(16) NOT NULL,
 slot CHAR(2) NOT NULL,
 provider_id VARCHAR(225) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 status VARCHAR(24) NOT NULL DEFAULT 'QUEUED',
 attempts INT UNSIGNED NOT NULL DEFAULT 0,
 next_attempt_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 lease_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 lease_until DATETIME(3) NULL,
 reason VARCHAR(96) NULL,
 evidence_json JSON NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (tenant_id,job_key),
 KEY ix_sbc_autonomy_due (tenant_id,status,next_attempt_at),
 KEY ix_sbc_autonomy_lease (tenant_id,status,lease_until),
 KEY ix_sbc_autonomy_day (tenant_id,day_et)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
