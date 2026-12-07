-- Apply through reviewed staging migration, not on module import.
CREATE TABLE IF NOT EXISTS sbc_autonomy_business_events_v1 (
 tenant_id BIGINT NOT NULL, event_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 event_type VARCHAR(48) NOT NULL, handoff_id VARCHAR(120) NOT NULL, customer_id VARCHAR(120) NOT NULL, manager_id VARCHAR(120) NOT NULL,
 occurred_at DATETIME(3) NOT NULL, status VARCHAR(24) NOT NULL DEFAULT 'QUEUED', reason VARCHAR(96) NULL,
 checked_at DATETIME(3) NULL, PRIMARY KEY(tenant_id,event_key),
 KEY ix_sbc_autonomy_event_pending(tenant_id,status,occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
