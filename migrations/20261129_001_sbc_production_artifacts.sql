-- Apply through the existing authorized migration workflow, never on Preview startup.
CREATE TABLE IF NOT EXISTS sbc_production_artifacts_v1 (
 tenant_id BIGINT NOT NULL,
 task_id VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 filename VARCHAR(120) NOT NULL,
 mime_type VARCHAR(40) NOT NULL,
 byte_size INT UNSIGNED NOT NULL,
 content MEDIUMBLOB NOT NULL,
 uploaded_by VARCHAR(120) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (tenant_id,task_id,sha256)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
