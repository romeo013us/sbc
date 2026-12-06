-- SBC P0 onboarding repair: exact canonical CREATE statements, no data insert/update/drop.
-- Apply first in a separate backed-up writable staging database; verify restore and readiness.
-- Production: authorized database administrator only, after staging verification and backup, in a controlled maintenance window.
-- No startup DDL. This does not enroll employees, certify training, or activate pay terms.

CREATE TABLE IF NOT EXISTS sbc_sales_credit_v1 (
 tenant_id BIGINT NOT NULL,
 order_id VARCHAR(120) NOT NULL,
 customer_id VARCHAR(120) NOT NULL,
 manager_id VARCHAR(120) NOT NULL,
 source VARCHAR(30) NOT NULL,
 gross_cents BIGINT NOT NULL,
 direct_cost_cents BIGINT NOT NULL,
 labor_cents BIGINT NOT NULL DEFAULT 0,
 processing_cents BIGINT NOT NULL DEFAULT 0,
 refund_cents BIGINT NOT NULL DEFAULT 0,
 captured_at DATETIME(3) NOT NULL,
 square_payment_hash CHAR(64) NOT NULL,
 owner_actor VARCHAR(120) NOT NULL,
 owner_evidence VARCHAR(500) NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (tenant_id, order_id),
 KEY idx_sbc_sales_credit_manager_month (tenant_id,manager_id,captured_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_commission_terms_v1 (
 tenant_id BIGINT NOT NULL,
 manager_id VARCHAR(120) NOT NULL,
 month_key CHAR(7) NOT NULL,
 tier VARCHAR(16) NOT NULL,
 agreement_reference VARCHAR(180) NOT NULL,
 confirmed_by VARCHAR(120) NOT NULL,
 confirmed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (tenant_id,manager_id,month_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_commission_statement_v1 (
 tenant_id BIGINT NOT NULL,
 manager_id VARCHAR(120) NOT NULL,
 month_key CHAR(7) NOT NULL,
 tier VARCHAR(16) NOT NULL,
 quota_cents BIGINT NOT NULL,
 revenue_cents BIGINT NOT NULL,
 profit_cents BIGINT NOT NULL,
 commission_cents BIGINT NOT NULL,
 status VARCHAR(18) NOT NULL DEFAULT 'DRAFT',
 created_by VARCHAR(120) NOT NULL,
 closed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 approved_by VARCHAR(120) NULL,
 approved_at DATETIME(3) NULL,
 paid_by VARCHAR(120) NULL,
 paid_at DATETIME(3) NULL,
 external_payment_reference VARCHAR(180) NULL,
 PRIMARY KEY (tenant_id,manager_id,month_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_commission_audit_v1 (
 id CHAR(36) NOT NULL,
 tenant_id BIGINT NOT NULL,
 manager_id VARCHAR(120) NOT NULL,
 month_key CHAR(7) NOT NULL,
 action VARCHAR(40) NOT NULL,
 actor_id VARCHAR(120) NOT NULL,
 detail_json TEXT NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (id),
 KEY idx_sbc_comm_audit_tenant (tenant_id,manager_id,month_key,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_am_workstation_profile_v2 (
 tenant_id BIGINT NOT NULL,
 manager_id VARCHAR(120) NOT NULL,
 tier VARCHAR(16) NOT NULL,
 revision INT UNSIGNED NOT NULL,
 updated_by VARCHAR(120) NOT NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (tenant_id,manager_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_am_trial_cohort_v2 (
 tenant_id BIGINT NOT NULL, cohort_id CHAR(36) NOT NULL, start_day CHAR(10) NOT NULL, end_day CHAR(10) NOT NULL,
 reserve_cents BIGINT NOT NULL, planned_base_cents BIGINT NOT NULL, created_by VARCHAR(120) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (tenant_id,cohort_id), UNIQUE KEY uq_sbc_trial_start (tenant_id,start_day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_am_trial_member_v2 (
 tenant_id BIGINT NOT NULL, manager_id VARCHAR(120) NOT NULL, cohort_id CHAR(36) NOT NULL,
 tier VARCHAR(16) NOT NULL, agreement_hash CHAR(64) NOT NULL,
 PRIMARY KEY (tenant_id,manager_id), KEY idx_sbc_trial_cohort (tenant_id,cohort_id),
 CONSTRAINT fk_sbc_trial_cohort_v2 FOREIGN KEY (tenant_id,cohort_id) REFERENCES sbc_am_trial_cohort_v2 (tenant_id,cohort_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_am_award_v2 (
 tenant_id BIGINT NOT NULL, manager_id VARCHAR(120) NOT NULL, award_code VARCHAR(40) NOT NULL,
 period_key VARCHAR(16) NOT NULL, month_key CHAR(7) NOT NULL, week_start CHAR(10) NOT NULL,
 awarded_by VARCHAR(120) NOT NULL, awarded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (tenant_id,manager_id,award_code,period_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_am_base_payroll_v2 (
 tenant_id BIGINT NOT NULL, manager_id VARCHAR(120) NOT NULL, period_index TINYINT UNSIGNED NOT NULL,
 tier VARCHAR(16) NOT NULL, period_start CHAR(10) NOT NULL, period_end CHAR(10) NOT NULL,
 training_minutes INT UNSIGNED NOT NULL, other_paid_minutes INT UNSIGNED NOT NULL,
 hourly_cents INT UNSIGNED NOT NULL, base_pay_cents BIGINT UNSIGNED NOT NULL,
 evidence_hash CHAR(64) NOT NULL, approved_by VARCHAR(120) NOT NULL,
 approved_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 status VARCHAR(40) NOT NULL DEFAULT 'APPROVED', payment_hash CHAR(64) NULL,
 paid_by VARCHAR(120) NULL, paid_at DATETIME(3) NULL,
 PRIMARY KEY (tenant_id,manager_id,period_index),
 UNIQUE KEY uq_sbc_base_pay_reference (tenant_id,payment_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
