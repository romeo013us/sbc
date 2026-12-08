-- SBC targeted economic schema recovery. MANUAL ONLY. Never execute as a startup migration.
-- Before execution: verify correct production database, obtain and verify an independent backup,
-- confirm exclusive writer maintenance and explicitly approve restoration. These definitions create
-- only missing tables; they do NOT restore historical rows or prove financial ledger completeness.
-- Prefer restoring original table contents from a verified backup. No DROP, TRUNCATE, DELETE or INSERT.

CREATE TABLE IF NOT EXISTS sbc_v56200_cost_ledger (id VARCHAR(120) PRIMARY KEY,tenant_id BIGINT NOT NULL,cost_type VARCHAR(80) NOT NULL,provider VARCHAR(80) NOT NULL DEFAULT '',amount DECIMAL(14,4) NOT NULL,reference_id VARCHAR(120) NOT NULL DEFAULT '',metadata_json LONGTEXT,created_at DATETIME NOT NULL,INDEX idx_cost(tenant_id,cost_type,created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_v56210_acquisition_spend (id VARCHAR(120) PRIMARY KEY,tenant_id BIGINT NOT NULL,channel VARCHAR(80) NOT NULL,amount DECIMAL(14,2) NOT NULL,month_key VARCHAR(7) NOT NULL,reference_id VARCHAR(120) NOT NULL DEFAULT '',metadata_json LONGTEXT,created_at DATETIME NOT NULL,INDEX idx_spend(tenant_id,month_key,channel)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_v56200_funnel_events (id VARCHAR(120) PRIMARY KEY,tenant_id BIGINT NOT NULL,customer_id VARCHAR(120) NOT NULL DEFAULT '',event_name VARCHAR(80) NOT NULL,event_value DECIMAL(14,2) NOT NULL DEFAULT 0,metadata_json LONGTEXT,created_at DATETIME NOT NULL,INDEX idx_funnel(tenant_id,event_name,created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_v56220_economic_ledger (
    id VARCHAR(120) PRIMARY KEY, tenant_id BIGINT NOT NULL, event_type VARCHAR(80) NOT NULL,
    entity_type VARCHAR(60) NOT NULL DEFAULT '', entity_id VARCHAR(120) NOT NULL DEFAULT '',
    amount DECIMAL(14,2) NOT NULL DEFAULT 0, direction VARCHAR(20) NOT NULL DEFAULT 'INFO',
    source VARCHAR(80) NOT NULL DEFAULT '', idempotency_key VARCHAR(180) NOT NULL,
    metadata_json LONGTEXT, created_at DATETIME NOT NULL,
    UNIQUE KEY uq_eco_idem(tenant_id,idempotency_key),
    INDEX idx_eco(tenant_id,event_type,created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_v56220_economic_snapshots (
    id VARCHAR(120) PRIMARY KEY, tenant_id BIGINT NOT NULL, snapshot_key VARCHAR(40) NOT NULL,
    gross_mrr DECIMAL(14,2) NOT NULL DEFAULT 0, operating_costs DECIMAL(14,2) NOT NULL DEFAULT 0,
    acquisition_spend DECIMAL(14,2) NOT NULL DEFAULT 0, net_mrr DECIMAL(14,2) NOT NULL DEFAULT 0,
    cash_in DECIMAL(14,2) NOT NULL DEFAULT 0, cash_out DECIMAL(14,2) NOT NULL DEFAULT 0,
    net_cash_flow DECIMAL(14,2) NOT NULL DEFAULT 0, paid_customers INT NOT NULL DEFAULT 0,
    paid_orders INT NOT NULL DEFAULT 0, active_customers INT NOT NULL DEFAULT 0,
    demos INT NOT NULL DEFAULT 0, checkouts INT NOT NULL DEFAULT 0, activated INT NOT NULL DEFAULT 0,
    exceptions INT NOT NULL DEFAULT 0, status VARCHAR(30) NOT NULL DEFAULT 'HEALTHY',
    metadata_json LONGTEXT, created_at DATETIME NOT NULL,
    UNIQUE KEY uq_eco_snapshot(tenant_id,snapshot_key),
    INDEX idx_eco_snapshot(tenant_id,created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sbc_v56220_owner_exceptions (
    id VARCHAR(120) PRIMARY KEY, tenant_id BIGINT NOT NULL, exception_type VARCHAR(100) NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'MEDIUM', status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    entity_type VARCHAR(60) NOT NULL DEFAULT '', entity_id VARCHAR(120) NOT NULL DEFAULT '',
    amount DECIMAL(14,2) NOT NULL DEFAULT 0, reason VARCHAR(500) NOT NULL,
    metadata_json LONGTEXT, created_at DATETIME NOT NULL, resolved_at DATETIME NULL,
    INDEX idx_exception(tenant_id,status,severity,created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
