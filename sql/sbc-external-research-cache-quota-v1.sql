-- Durable tenant-scoped cache and atomic daily provider quotas for external Business Research.
-- Apply through the normal owner-controlled schema migration process; never from request-time startup.
CREATE TABLE IF NOT EXISTS sbc_external_research_cache_quota (
  tenant_id BIGINT UNSIGNED NOT NULL,
  customer_id VARCHAR(128) NOT NULL DEFAULT '',
  input_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  provider_key VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  quota_date DATE NOT NULL,
  request_count INT UNSIGNED NOT NULL DEFAULT 0,
  packet_json MEDIUMTEXT NULL,
  expires_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (tenant_id, customer_id, input_hash, provider_key, quota_date),
  KEY idx_sbc_external_research_cache_expiry (tenant_id, customer_id, input_hash, provider_key, expires_at),
  KEY idx_sbc_external_research_quota_day (tenant_id, provider_key, quota_date),
  CONSTRAINT chk_sbc_external_research_provider CHECK (provider_key IN ('cache','places_search','places_details','exa','firecrawl')),
  CONSTRAINT chk_sbc_external_research_request_count CHECK (request_count >= 0),
  CONSTRAINT chk_sbc_external_research_cache_shape CHECK (
    (provider_key='cache' AND customer_id<>'' AND packet_json IS NOT NULL AND expires_at IS NOT NULL) OR
    (provider_key<>'cache' AND customer_id='' AND packet_json IS NULL AND expires_at IS NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
